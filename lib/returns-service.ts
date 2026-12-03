import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth as firebaseAuth, db } from './firebase';
import {
  CustomerOrder,
  HerbalRemedy,
  OrderItem,
  ReturnRequestItem,
  ReturnRequestRecord,
  ReturnRequestType,
} from './types';

export interface ItemReturnEligibility {
  returnAllowed: boolean;
  replacementAllowed: boolean;
  windowDays: number;
  isWithinWindow: boolean;
  daysRemaining: number;
  expiresAtIso: string | null;
  alreadyRequested: boolean;
  canReturnNow: boolean;
  canReplaceNow: boolean;
  canRequestNow: boolean;
}

export interface OrderReturnEligibility {
  canRequest: boolean;
  canReturn: boolean;
  canReplace: boolean;
  maxDaysRemaining: number;
  eligibleItemsCount: number;
}

export function evaluateItemReturnEligibility(
  order: CustomerOrder,
  item: OrderItem,
  liveRemedy: HerbalRemedy | undefined,
  existingRequests: ReturnRequestRecord[]
): ItemReturnEligibility {
  const returnAllowed = liveRemedy
    ? Boolean(liveRemedy.returnAllowed)
    : Boolean(item.returnAllowed);
  const replacementAllowed = liveRemedy
    ? Boolean(liveRemedy.replacementAllowed)
    : Boolean(item.replacementAllowed);

  const rawWindow = liveRemedy?.returnWindowDays ?? item.returnWindowDays ?? 7;
  const windowDays =
    typeof rawWindow === 'number' && Number.isFinite(rawWindow) && rawWindow > 0
      ? Math.min(30, Math.round(rawWindow))
      : 7;

  const anchorIso = order.deliveredAt || order.updatedAt || order.createdAt;
  const anchorMs = new Date(anchorIso).getTime();
  const expiresAtMs = !Number.isNaN(anchorMs)
    ? anchorMs + windowDays * 24 * 60 * 60 * 1000
    : NaN;
  const nowMs = Date.now();
  const isWithinWindow =
    order.orderStatus === 'delivered' &&
    !Number.isNaN(expiresAtMs) &&
    nowMs <= expiresAtMs;
  const daysRemaining = isWithinWindow
    ? Math.max(1, Math.ceil((expiresAtMs - nowMs) / (24 * 60 * 60 * 1000)))
    : 0;

  const alreadyRequested = existingRequests.some(
    (req) =>
      (req.orderId === order.id || req.orderNumber === order.orderNumber) &&
      req.items.some((ri) => ri.remedyId === item.remedyId)
  );

  const canReturnNow = isWithinWindow && !alreadyRequested && returnAllowed;
  const canReplaceNow = isWithinWindow && !alreadyRequested && replacementAllowed;

  return {
    returnAllowed,
    replacementAllowed,
    windowDays,
    isWithinWindow,
    daysRemaining,
    expiresAtIso: !Number.isNaN(expiresAtMs)
      ? new Date(expiresAtMs).toISOString()
      : null,
    alreadyRequested,
    canReturnNow,
    canReplaceNow,
    canRequestNow: canReturnNow || canReplaceNow,
  };
}

export function evaluateOrderReturnEligibility(
  order: CustomerOrder,
  remediesMap: Map<string, HerbalRemedy>,
  existingRequests: ReturnRequestRecord[]
): OrderReturnEligibility {
  if (order.orderStatus !== 'delivered') {
    return {
      canRequest: false,
      canReturn: false,
      canReplace: false,
      maxDaysRemaining: 0,
      eligibleItemsCount: 0,
    };
  }

  let canReturn = false;
  let canReplace = false;
  let maxDaysRemaining = 0;
  let eligibleItemsCount = 0;

  for (const item of order.items) {
    const elig = evaluateItemReturnEligibility(
      order,
      item,
      remediesMap.get(item.remedyId),
      existingRequests
    );
    if (elig.canReturnNow) canReturn = true;
    if (elig.canReplaceNow) canReplace = true;
    if (elig.canRequestNow) {
      eligibleItemsCount += 1;
      if (elig.daysRemaining > maxDaysRemaining) {
        maxDaysRemaining = elig.daysRemaining;
      }
    }
  }

  return {
    canRequest: canReturn || canReplace,
    canReturn,
    canReplace,
    maxDaysRemaining,
    eligibleItemsCount,
  };
}

const LOCAL_RETURNS_KEY = 'ifaqa_customer_return_requests';

function readLocalReturnRequests(uid?: string): ReturnRequestRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_RETURNS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as ReturnRequestRecord[];
    if (!Array.isArray(list)) return [];
    return uid ? list.filter((r) => r.customerId === uid) : list;
  } catch {
    return [];
  }
}

function mirrorReturnRequestsToLocal(requests: ReturnRequestRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalReturnRequests();
    const map = new Map<string, ReturnRequestRecord>();
    for (const item of existing) {
      map.set(item.id, item);
    }
    for (const item of requests) {
      map.set(item.id, item);
    }
    window.localStorage.setItem(
      LOCAL_RETURNS_KEY,
      JSON.stringify(Array.from(map.values()))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export interface SubmitReturnRequestInput {
  order: CustomerOrder;
  type: ReturnRequestType;
  items: ReturnRequestItem[];
  reason: string;
  customerNote?: string;
}

export async function createReturnRequest(
  input: SubmitReturnRequestInput
): Promise<ReturnRequestRecord> {
  const currentUid = firebaseAuth?.currentUser?.uid || input.order.customerId;
  if (!currentUid || currentUid === 'guest') {
    throw new Error('Please sign in to submit a return or replacement request.');
  }

  if (!input.items || input.items.length === 0) {
    throw new Error('Select at least one eligible item.');
  }

  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error('Please choose a reason for your request.');
  }

  const now = new Date().toISOString();
  const prefix = input.type === 'replacement' ? 'RPL' : 'RET';
  const rand = Math.floor(100000 + Math.random() * 900000);
  const id = `${prefix.toLowerCase()}_${Date.now()}_${rand}`;
  const requestNumber = `${prefix}-${new Date().getFullYear().toString().slice(-2)}${rand}`;

  const refundAmount = input.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  const customerEmail =
    (input.order.customerEmail || firebaseAuth?.currentUser?.email || '').trim() || undefined;

  const record: ReturnRequestRecord = {
    id,
    requestNumber,
    orderId: input.order.id,
    orderNumber: input.order.orderNumber,
    customerId: currentUid,
    customerName: input.order.shippingAddress?.recipientName || input.order.customerName,
    customerPhone: input.order.customerPhone,
    ...(customerEmail ? { customerEmail } : {}),
    type: input.type,
    status: 'requested',
    reason: cleanReason,
    ...(input.customerNote?.trim()
      ? { customerNote: input.customerNote.trim().slice(0, 1000) }
      : {}),
    items: input.items,
    refundAmount,
    currency: input.order.currency || 'PKR',
    createdAt: now,
    updatedAt: now,
  };

  if (db && process.env.NEXT_PUBLIC_MOCK_FALLBACK !== 'true') {
    await setDoc(doc(db, 'returnRequests', record.id), record);
  }

  mirrorReturnRequestsToLocal([record]);

  // Trigger non-blocking customer confirmation + support@ifaqa.in admin alert email
  if (typeof window !== 'undefined' && firebaseAuth?.currentUser) {
    try {
      const idToken = await firebaseAuth.currentUser.getIdToken();
      if (idToken) {
        void fetch('/api/returns/notify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ record }),
        }).catch(() => {});
      }
    } catch {
      // Ignore notification errors so submission stays seamless
    }
  }

  return record;
}

export async function getCustomerReturnRequests(
  uid?: string
): Promise<ReturnRequestRecord[]> {
  const effectiveUid = firebaseAuth?.currentUser?.uid || uid;
  const results = new Map<string, ReturnRequestRecord>();

  for (const localRec of readLocalReturnRequests(effectiveUid)) {
    results.set(localRec.id, localRec);
  }

  if (
    db &&
    process.env.NEXT_PUBLIC_MOCK_FALLBACK !== 'true' &&
    effectiveUid &&
    effectiveUid !== 'guest'
  ) {
    try {
      const q = query(
        collection(db, 'returnRequests'),
        where('customerId', '==', effectiveUid)
      );
      const snap = await getDocs(q);
      const remoteList: ReturnRequestRecord[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as ReturnRequestRecord;
        const item = { ...data, id: data.id || docSnap.id };
        results.set(item.id, item);
        remoteList.push(item);
      });
      if (remoteList.length > 0) {
        mirrorReturnRequestsToLocal(remoteList);
      }
    } catch (err) {
      console.warn('Firestore returnRequests query notice:', err);
    }
  }

  return Array.from(results.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Live Firestore listener for customer's return & replacement requests so Admin
 * stage updates reflect immediately on the Website Orders screen.
 */
export function subscribeToCustomerReturnRequests(
  uid: string,
  onUpdate: (requests: ReturnRequestRecord[]) => void
): () => void {
  if (
    !db ||
    process.env.NEXT_PUBLIC_MOCK_FALLBACK === 'true' ||
    !uid ||
    uid === 'guest'
  ) {
    return () => {};
  }

  try {
    const q = query(
      collection(db, 'returnRequests'),
      where('customerId', '==', uid)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: ReturnRequestRecord[] = snap.docs
          .map((d) => ({ ...(d.data() as ReturnRequestRecord), id: d.id }))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        mirrorReturnRequestsToLocal(list);
        onUpdate(list);
      },
      (err) => {
        console.warn('Firestore returnRequests listener notice:', err);
      }
    );
  } catch {
    return () => {};
  }
}
