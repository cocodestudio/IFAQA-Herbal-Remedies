import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { auth as firebaseAuth, db } from './firebase';
import { CustomerOrder, OrderItem, ShippingAddress } from './types';
import { validateE164Phone, validatePostalCode, generateOrderNumber, roundUsdCents } from './formatters';
export { roundUsdCents } from './formatters';

export interface AssembleOrderInput {
  customer: {
    uid?: string;
    name: string;
    phone: string;
    email?: string;
  };
  shippingAddress: ShippingAddress;
  items: Array<{
    remedyId: string;
    sku: string;
    name: string;
    urduName: string;
    unitPrice: number;
    quantity: number;
    totalPrice: number;
    image: string;
  }>;
  currency?: 'PKR' | 'USD';
  paymentMethod?: 'cash_on_delivery' | 'bank_transfer' | 'credit_card';
  discount?: number;
}

export function validateShippingAddress(address: ShippingAddress): { valid: boolean; error?: string } {
  const required: Array<keyof ShippingAddress> = ['recipientName', 'streetAddress', 'city', 'stateProvince', 'postalCode', 'country'];
  for (const field of required) {
    if (!address[field] || typeof address[field] !== 'string' || address[field].trim() === '') {
      return { valid: false, error: `Missing or empty required address field: ${field}` };
    }
  }
  if (!validatePostalCode(address.postalCode)) {
    return { valid: false, error: 'Invalid postal code format' };
  }
  return { valid: true };
}

/**
 * Returns a single remedy's configured Pan-India delivery fee in INR.
 * Free delivery returns 0; fixed custom charges return that integer rupee amount.
 */
export function getRemedyDeliveryChargePKR(item?: {
  freeDelivery?: boolean;
  deliveryChargePKR?: number;
}): number {
  if (!item || item.freeDelivery === true) return 0;
  if (
    typeof item.deliveryChargePKR === 'number' &&
    Number.isFinite(item.deliveryChargePKR) &&
    item.deliveryChargePKR > 0
  ) {
    return Math.round(item.deliveryChargePKR);
  }
  return 0;
}

/**
 * Computes order-level shipping fee across cart/order items:
 * - INR ('PKR'): 0 when all items are Free Delivery; otherwise the highest item delivery charge in cart.
 * - Export USD orders: flat $15.
 */
export function calculateShippingFee(
  subtotal: number,
  currency: 'PKR' | 'USD',
  items?: Array<{ freeDelivery?: boolean; deliveryChargePKR?: number }>
): number {
  if (currency === 'USD') {
    return 15.0;
  }
  if (Array.isArray(items) && items.length > 0) {
    let maxCharge = 0;
    for (const item of items) {
      const fee = getRemedyDeliveryChargePKR(item);
      if (fee > maxCharge) maxCharge = fee;
    }
    return maxCharge;
  }
  return subtotal >= 0 ? 0 : 0;
}

export function assembleCustomerOrder(input: AssembleOrderInput): CustomerOrder {
  const addrVal = validateShippingAddress(input.shippingAddress);
  if (!addrVal.valid) {
    throw new Error(addrVal.error);
  }

  if (!validateE164Phone(input.customer.phone)) {
    throw new Error(`Invalid customer phone number: ${input.customer.phone}. Must be in E.164 international format (e.g. +919876543210).`);
  }

  if (!input.items || input.items.length === 0) {
    throw new Error("Order must contain at least one remedy item");
  }

  const currency = input.currency || 'PKR';
  let subtotal = 0;

  if (currency === 'USD') {
    const subtotalCents = input.items.reduce((sum, item) => {
      const priceCents = Math.round(item.unitPrice * 100);
      return sum + (priceCents * item.quantity);
    }, 0);
    subtotal = subtotalCents / 100;
  } else {
    subtotal = input.items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0);
  }

  const shippingFee = calculateShippingFee(subtotal, currency);
  const discount = input.discount || 0;
  const totalAmount = currency === 'USD' 
    ? Math.round((subtotal + shippingFee - discount) * 100) / 100
    : subtotal + shippingFee - discount;

  const orderId = `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  const order: CustomerOrder = {
    id: orderId,
    orderNumber: generateOrderNumber(),
    customerId: input.customer.uid || 'guest',
    customerName: input.customer.name,
    customerPhone: input.customer.phone,
    customerEmail: input.customer.email || '',
    shippingAddress: input.shippingAddress,
    items: input.items,
    subtotal,
    shippingFee,
    discount,
    totalAmount,
    currency,
    paymentMethod: input.paymentMethod || 'cash_on_delivery',
    paymentStatus: 'pending',
    orderStatus: 'placed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return order;
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const idToken = await firebaseAuth?.currentUser?.getIdToken();
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
  } catch {
    // Guest or offline fallback
  }
  return headers;
}

export function mirrorOrderToLocalCache(order: CustomerOrder): void {
  if (typeof window === 'undefined') return;
  try {
    const existing: CustomerOrder[] = JSON.parse(
      localStorage.getItem('ifaqa_customer_orders') || '[]'
    );
    const deduped = [order, ...existing.filter((o) => o.id !== order.id)];
    localStorage.setItem('ifaqa_customer_orders', JSON.stringify(deduped));
  } catch (e) {
    console.warn('Failed saving order to localStorage mirror:', e);
  }
}

export async function placeCustomerOrder(order: CustomerOrder): Promise<{ success: boolean; orderId: string; orderNumber: string }> {
  // Validate total arithmetic
  const expectedTotal = order.currency === 'USD'
    ? Math.round((order.subtotal + order.shippingFee - order.discount) * 100) / 100
    : order.subtotal + order.shippingFee - order.discount;

  if (Math.abs(order.totalAmount - expectedTotal) > 0.01 || order.totalAmount <= 0) {
    throw new Error("Order arithmetic mismatch: totalAmount must equal subtotal + shippingFee - discount and be positive.");
  }

  let persistedOrder: CustomerOrder = { ...order };

  // Use active Firebase Auth UID when signed in, otherwise order's customerId / 'guest'
  if (db && process.env.NEXT_PUBLIC_MOCK_FALLBACK !== 'true') {
    try {
      const realUid = firebaseAuth?.currentUser?.uid;
      const firestoreOrder: CustomerOrder = {
        ...persistedOrder,
        // Firestore rules allow create only for authenticated uid matching customerId or literal 'guest'
        customerId: realUid ? realUid : 'guest',
      };

      await setDoc(doc(db, 'orders', firestoreOrder.id), firestoreOrder);
      persistedOrder = {
        ...persistedOrder,
        customerId: realUid || persistedOrder.customerId || 'guest',
      };
    } catch (err) {
      console.warn("Firestore order write notice:", err);
    }
  }

  // Always mirror order to local storage so My Orders & Order Confirmation work cleanly offline too
  if (typeof window !== 'undefined') {
    try {
      const existing: CustomerOrder[] = JSON.parse(localStorage.getItem('ifaqa_customer_orders') || '[]');
      const deduped = [persistedOrder, ...existing.filter((o) => o.id !== persistedOrder.id)];
      localStorage.setItem('ifaqa_customer_orders', JSON.stringify(deduped));
    } catch (e) {
      console.warn("Failed saving order to localStorage mirror:", e);
    }
  }

  return { success: true, orderId: persistedOrder.id, orderNumber: persistedOrder.orderNumber };
}

export async function getOrderById(orderId: string): Promise<CustomerOrder | null> {
  if (!orderId) return null;

  if (db && process.env.NEXT_PUBLIC_MOCK_FALLBACK !== 'true') {
    try {
      const snap = await getDoc(doc(db, 'orders', orderId));
      if (snap.exists()) {
        return { ...(snap.data() as CustomerOrder), id: snap.id };
      }
    } catch {
      // Guest order reads fall back cleanly to local receipt cache
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const localOrders: CustomerOrder[] = JSON.parse(localStorage.getItem('ifaqa_customer_orders') || '[]');
      return localOrders.find((o) => o.id === orderId) || null;
    } catch {
      return null;
    }
  }
  return null;
}

function isConfirmedCustomerOrder(order: CustomerOrder): boolean {
  // Never surface failed or incomplete online card attempts as placed customer orders
  if (order.paymentMethod === 'credit_card' && order.paymentStatus !== 'verified') {
    return false;
  }
  return true;
}

export function mergeOrdersIntoLocalCache(freshOrders: CustomerOrder[]): void {
  if (typeof window === 'undefined' || freshOrders.length === 0) return;
  try {
    const existing: CustomerOrder[] = JSON.parse(
      localStorage.getItem('ifaqa_customer_orders') || '[]'
    );
    const map = new Map<string, CustomerOrder>();
    for (const o of existing) {
      if (o?.id && isConfirmedCustomerOrder(o)) map.set(o.id, o);
    }
    for (const o of freshOrders) {
      if (o?.id && isConfirmedCustomerOrder(o)) map.set(o.id, o);
    }
    localStorage.setItem(
      'ifaqa_customer_orders',
      JSON.stringify(Array.from(map.values()))
    );
  } catch (e) {
    console.warn('Failed updating localStorage order mirror:', e);
  }
}

/**
 * Fetches orders belonging to a signed-in customer by UID & verified phone number,
 * prioritizing live Firestore statuses over cached copies and syncing updates cleanly.
 */
export async function getCustomerOrders(uid?: string, phone?: string): Promise<CustomerOrder[]> {
  const normalizedPhone = (phone || '').replace(/\s+/g, '');
  const results = new Map<string, CustomerOrder>();

  if (typeof window !== 'undefined') {
    try {
      const localOrders: CustomerOrder[] = JSON.parse(localStorage.getItem('ifaqa_customer_orders') || '[]');
      for (const order of localOrders) {
        const orderPhone = (order.customerPhone || '').replace(/\s+/g, '');
        if ((uid && order.customerId === uid) || (normalizedPhone && orderPhone === normalizedPhone)) {
          results.set(order.id, order);
        }
      }
    } catch {
      // Ignore parse issues
    }
  }

  const effectiveUid = firebaseAuth?.currentUser?.uid || uid;
  const freshRemoteOrders: CustomerOrder[] = [];

  // 1. Direct authenticated client Firestore query strictly matching customerId == auth.uid
  if (db && process.env.NEXT_PUBLIC_MOCK_FALLBACK !== 'true' && effectiveUid && effectiveUid !== 'guest') {
    try {
      const ordersRef = collection(db, 'orders');
      const snap = await getDocs(query(ordersRef, where('customerId', '==', effectiveUid)));
      snap.forEach((docSnap) => {
        const data = docSnap.data() as CustomerOrder;
        const hydrated = { ...data, id: data.id || docSnap.id };
        results.set(hydrated.id, hydrated);
        freshRemoteOrders.push(hydrated);
      });
    } catch (err) {
      console.warn('Firestore customer orders UID query notice:', err);
    }
  }

  // 2. Authoritative server lookup (picks up any guest/phone-matched orders too)
  if (typeof window !== 'undefined' && firebaseAuth?.currentUser) {
    try {
      const idToken = await firebaseAuth.currentUser.getIdToken();
      if (idToken) {
        const res = await fetch('/api/orders/my', {
          method: 'GET',
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        });
        if (res.ok) {
          const payload = (await res.json()) as { orders?: CustomerOrder[] };
          for (const srvOrder of payload.orders || []) {
            if (srvOrder?.id) {
              results.set(srvOrder.id, srvOrder);
              freshRemoteOrders.push(srvOrder);
            }
          }
        }
      }
    } catch {
      // Safe fallback to direct Firestore + localStorage results
    }
  }

  // Sync live statuses back to local cache so stale 'placed' snapshots don't linger
  if (freshRemoteOrders.length > 0) {
    mergeOrdersIntoLocalCache(freshRemoteOrders);
  }

  return Array.from(results.values())
    .filter(isConfirmedCustomerOrder)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Live Firestore listener on customer's orders so stage updates made in Admin
 * ('confirmed', 'dispensing', 'dispatched', 'delivered', tracking) reflect immediately.
 */
export function subscribeToCustomerOrders(
  uid: string,
  onOrdersUpdate: (orders: CustomerOrder[]) => void
): () => void {
  if (!db || process.env.NEXT_PUBLIC_MOCK_FALLBACK === 'true' || !uid || uid === 'guest') {
    return () => {};
  }

  try {
    const q = query(collection(db, 'orders'), where('customerId', '==', uid));
    return onSnapshot(
      q,
      (snap) => {
        const list: CustomerOrder[] = snap.docs
          .map((d) => {
            const data = d.data() as CustomerOrder;
            return { ...data, id: data.id || d.id };
          })
          .filter(isConfirmedCustomerOrder);
        if (list.length > 0) {
          mergeOrdersIntoLocalCache(list);
          onOrdersUpdate(list);
        }
      },
      (err) => {
        console.warn('Firestore orders realtime listener notice:', err);
      }
    );
  } catch {
    return () => {};
  }
}

/**
 * Cancels an order strictly while it is in 'placed' status (before Admin confirms it).
 * Calls the verified backend route and synchronizes localStorage cache cleanly.
 */
export async function cancelCustomerOrder(
  order: CustomerOrder,
  reason: string
): Promise<CustomerOrder> {
  if (order.orderStatus !== 'placed') {
    throw new Error('This order has already been confirmed and can no longer be cancelled.');
  }

  const headers = await getFirebaseAuthHeaders();
  if (!headers.Authorization) {
    throw new Error('Please sign in again to cancel this order.');
  }

  const res = await fetch('/api/orders/cancel', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      orderId: order.id,
      reason: reason.trim() || 'Cancelled by customer',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    order?: CustomerOrder;
    error?: string;
    cancellationReason?: string;
    cancelledAt?: string;
  };

  if (!res.ok || !payload.success) {
    throw new Error(payload.error || 'Unable to cancel this order.');
  }

  const now = payload.cancelledAt || new Date().toISOString();
  const updatedOrder: CustomerOrder = payload.order || {
    ...order,
    orderStatus: 'cancelled',
    cancellationReason: payload.cancellationReason || reason.trim() || 'Cancelled by customer',
    cancelledBy: 'customer',
    cancelledAt: now,
    updatedAt: now,
  };

  mergeOrdersIntoLocalCache([updatedOrder]);
  return updatedOrder;
}
