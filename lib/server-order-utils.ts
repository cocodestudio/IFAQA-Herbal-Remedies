import { NextRequest } from 'next/server';
import { getServerStorefrontData } from '@/lib/storefront-server';
import { calculateShippingFee } from '@/lib/orders-service';
import {
  getFirestoreDocAdmin,
  isServiceAccountConfigured,
} from '@/lib/firestore-admin-rest';
import {
  generateOrderNumber,
  normalizePhoneToE164,
  validatePostalCode,
} from '@/lib/formatters';
import { firebaseConfig } from '@/lib/firebase';
import { CustomerOrder, OrderItem, PaymentMethod, ShippingAddress } from '@/lib/types';

export interface ServerOrderRequestBody {
  customer?: {
    name?: string;
    phone?: string;
    email?: string;
  };
  shippingAddress?: ShippingAddress;
  items?: Array<{
    remedyId: string;
    quantity: number;
  }>;
  currency?: 'PKR' | 'USD';
}

const ALLOWED_PUBLIC_HOST_SUFFIXES = ['.ifaqa.in', '.workers.dev'];
const ALLOWED_EXACT_HOSTS = new Set(['ifaqa.in', 'www.ifaqa.in', 'localhost', '127.0.0.1']);

/**
 * Resolves the canonical public origin without trusting arbitrary spoofed proxy headers.
 */
export function resolveSafePublicOrigin(request: NextRequest): string {
  const configured = (
    process.env.NEXT_PUBLIC_STOREFRONT_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ''
  ).trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }

  const nextUrlOrigin = request.nextUrl.origin;
  const reqHost = request.nextUrl.hostname.toLowerCase();
  if (
    ALLOWED_EXACT_HOSTS.has(reqHost) ||
    ALLOWED_PUBLIC_HOST_SUFFIXES.some((s) => reqHost.endsWith(s))
  ) {
    return nextUrlOrigin;
  }

  return 'https://ifaqa.in';
}

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || firebaseConfig.projectId || 'ifaqa-herbal-remedies';
const GOOGLE_SECURETOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const globalCustomerJwkCache = globalThis as typeof globalThis & {
  __ifaqaWebsiteGoogleJwks?: { keys: Record<string, JsonWebKey>; expiresAt: number };
};

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getWebsiteGoogleJwks(): Promise<Record<string, JsonWebKey>> {
  const now = Date.now();
  if (
    globalCustomerJwkCache.__ifaqaWebsiteGoogleJwks &&
    globalCustomerJwkCache.__ifaqaWebsiteGoogleJwks.expiresAt > now
  ) {
    return globalCustomerJwkCache.__ifaqaWebsiteGoogleJwks.keys;
  }

  const res = await fetch(GOOGLE_SECURETOKEN_JWKS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return {};

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = (maxAgeMatch ? Number(maxAgeMatch[1]) : 300) * 1000;

  const data = (await res.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
  const map: Record<string, JsonWebKey> = {};
  for (const k of data.keys || []) {
    if (k.kid) map[k.kid] = k;
  }
  globalCustomerJwkCache.__ifaqaWebsiteGoogleJwks = { keys: map, expiresAt: now + maxAgeMs };
  return map;
}

/**
 * Verifies a Firebase Auth Bearer ID token cryptographically via Google's public JWKs.
 * Works regardless of HTTP-Referer restrictions on the Firebase browser API key.
 */
export async function verifyFirebaseIdTokenFromRequest(
  request: NextRequest
): Promise<{ uid: string; idToken: string; phoneNumber?: string } | null> {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;

  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerSeg))) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadSeg))) as {
      aud?: string;
      iss?: string;
      sub?: string;
      phone_number?: string;
      exp?: number;
      iat?: number;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    const jwks = await getWebsiteGoogleJwks();
    const jwk = jwks[header.kid];
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(sigSeg);
    const dataBytes = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes.buffer as ArrayBuffer,
      dataBytes
    );
    if (!valid) return null;
    return {
      uid: payload.sub,
      idToken,
      phoneNumber:
        typeof payload.phone_number === 'string'
          ? payload.phone_number
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Validates checkout inputs and builds a server-priced order draft using authoritative catalog data.
 * Forces `paymentStatus: 'pending'`, `discount: 0`, and server-generated `orderId`/`orderNumber`.
 */
export async function buildServerValidatedOrder(
  body: ServerOrderRequestBody,
  verifiedUid: string,
  options: {
    paymentMethod: PaymentMethod;
    forceInrForGateway?: boolean;
    txnid?: string;
  }
): Promise<
  | { ok: true; order: CustomerOrder; billingCurrency: 'PKR' | 'USD' }
  | { ok: false; status: number; error: string }
> {
  const customerName = (body.customer?.name || '').trim();
  const formattedPhone = normalizePhoneToE164(body.customer?.phone || '');
  let customerEmail = (body.customer?.email || '').trim();
  const addr = body.shippingAddress;

  // Automatically resolve customer's saved My Account email from Firestore if checkout left it blank
  if (!customerEmail && verifiedUid && verifiedUid !== 'guest' && isServiceAccountConfigured()) {
    try {
      const custDoc = await getFirestoreDocAdmin('customers', verifiedUid);
      const profile = custDoc?.profile as Record<string, unknown> | undefined;
      const savedEmail = String(profile?.email || custDoc?.email || '').trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(savedEmail)) {
        customerEmail = savedEmail;
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // PayU India processes in INR ('PKR' internal catalog code); never allow USD numeric underpayment on PayU
  const currency: 'PKR' | 'USD' = options.forceInrForGateway
    ? 'PKR'
    : body.currency === 'USD'
      ? 'USD'
      : 'PKR';

  if (customerName.length < 2) {
    return { ok: false, status: 400, error: 'Enter your full name.' };
  }
  if (!formattedPhone) {
    return {
      ok: false,
      status: 400,
      error: 'Enter a valid 10-digit mobile number (e.g. +91 98765 43210).',
    };
  }
  if (
    !addr ||
    !addr.streetAddress?.trim() ||
    !addr.city?.trim() ||
    !addr.stateProvince?.trim() ||
    !validatePostalCode(addr.postalCode || '')
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Complete shipping address and valid PIN code are required.',
    };
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
    return { ok: false, status: 400, error: 'Cart must contain between 1 and 50 items.' };
  }

  const { payload: storefront } = await getServerStorefrontData();
  const catalogMap = new Map(storefront.remedies.map((r) => [r.id, r]));

  const verifiedItems: OrderItem[] = [];
  const shippingCatalogRefs: Array<{ freeDelivery?: boolean; deliveryChargePKR?: number }> = [];
  for (const reqItem of body.items) {
    const remedy = catalogMap.get(reqItem.remedyId);
    const qty = Math.max(1, Math.min(25, Math.floor(Number(reqItem.quantity) || 0)));
    if (!remedy || remedy.isAvailable === false || qty < 1) {
      return {
        ok: false,
        status: 400,
        error: `One or more items in your cart are unavailable (${reqItem.remedyId}).`,
      };
    }

    const unitPrice = currency === 'USD' ? Number(remedy.priceUSD) : Number(remedy.pricePKR);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return {
        ok: false,
        status: 400,
        error: `Invalid catalog pricing for ${remedy.name}.`,
      };
    }

    const totalPrice =
      currency === 'USD'
        ? Math.round(unitPrice * 100 * qty) / 100
        : Math.round(unitPrice * qty);

    shippingCatalogRefs.push({
      freeDelivery: remedy.freeDelivery,
      deliveryChargePKR: remedy.deliveryChargePKR,
    });

    verifiedItems.push({
      remedyId: remedy.id,
      sku: remedy.sku || remedy.id,
      name: remedy.name,
      urduName: remedy.urduName || '',
      unitPrice,
      quantity: qty,
      totalPrice,
      image: remedy.primaryImage || remedy.images?.[0] || '/images/logo.png',
      size: remedy.packaging?.size,
      returnAllowed: Boolean(remedy.returnAllowed),
      replacementAllowed: Boolean(remedy.replacementAllowed),
      returnWindowDays:
        typeof remedy.returnWindowDays === 'number' && remedy.returnWindowDays > 0
          ? remedy.returnWindowDays
          : 7,
    });
  }

  const subtotal =
    currency === 'USD'
      ? Math.round(verifiedItems.reduce((s, i) => s + Math.round(i.totalPrice * 100), 0)) / 100
      : verifiedItems.reduce((s, i) => s + i.totalPrice, 0);
  const shippingFee = calculateShippingFee(subtotal, currency, shippingCatalogRefs);
  const discount = 0;
  const totalAmount =
    currency === 'USD'
      ? Math.round((subtotal + shippingFee - discount) * 100) / 100
      : subtotal + shippingFee - discount;

  const uniqueSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.floor(100000 + Math.random() * 900000).toString();

  const orderId = `order_${Date.now()}_${uniqueSuffix}`;
  const orderNumber = generateOrderNumber();
  const nowIso = new Date().toISOString();

  const order: CustomerOrder = {
    id: orderId,
    orderNumber,
    customerId: verifiedUid || 'guest',
    customerName,
    customerPhone: formattedPhone,
    customerEmail,
    shippingAddress: {
      recipientName: (addr.recipientName || customerName).trim(),
      streetAddress: addr.streetAddress.trim(),
      apartmentSuite: addr.apartmentSuite?.trim() || '',
      city: addr.city.trim(),
      stateProvince: addr.stateProvince.trim(),
      postalCode: addr.postalCode.trim(),
      country: (addr.country || 'India').trim(),
    },
    items: verifiedItems,
    subtotal,
    shippingFee,
    discount,
    totalAmount,
    currency,
    paymentMethod: options.paymentMethod,
    paymentStatus: 'pending',
    orderStatus: 'placed',
    ...(options.txnid ? { payuTxnId: options.txnid } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { ok: true, order, billingCurrency: currency };
}
