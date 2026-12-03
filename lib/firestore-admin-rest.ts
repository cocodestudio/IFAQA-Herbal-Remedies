/**
 * Edge-compatible (WebCrypto RS256) Firestore Admin REST helper.
 * Allows Cloudflare Workers to safely create/update verified payment orders
 * when FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY are configured,
 * with zero Node-only firebase-admin / eval dependencies.
 */

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'ifaqa-herbal-remedies';

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function base64UrlEncode(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem.replace(/\\n/g, '\n');
  const base64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function isServiceAccountConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_CLIENT_EMAIL?.trim() &&
      process.env.FIREBASE_PRIVATE_KEY?.trim()
  );
}

async function getGoogleAccessToken(): Promise<string | null> {
  if (!isServiceAccountConfigured()) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && nowSec < cachedAccessToken.expiresAt - 60) {
    return cachedAccessToken.token;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL!.trim();
  const privateKeyPem = process.env.FIREBASE_PRIVATE_KEY!.trim();

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedJwt)
  );

  const assertion = `${unsignedJwt}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(5000),
  });

  if (!tokenRes.ok) return null;
  const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenJson.access_token) return null;

  cachedAccessToken = {
    token: tokenJson.access_token,
    expiresAt: nowSec + (tokenJson.expires_in || 3600),
  };
  return tokenJson.access_token;
}

export function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map(encodeFirestoreValue),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arrVal = v.arrayValue as { values?: unknown[] } | undefined;
    const arr = Array.isArray(arrVal?.values) ? arrVal.values : [];
    return arr.map(decodeFirestoreValue).filter((item) => item !== undefined);
  }
  if ('mapValue' in v) {
    const mapVal = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    const fields = mapVal?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, fieldVal] of Object.entries(fields)) {
      const decoded = decodeFirestoreValue(fieldVal);
      if (decoded !== undefined) out[k] = decoded;
    }
    return out;
  }
  return undefined;
}

/**
 * Reads an existing Firestore document from a collection using Admin Service Account credentials.
 */
export async function getFirestoreDocAdmin(
  collectionName: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  if (!docId || !collectionName) return null;
  const token = await getGoogleAccessToken();
  if (!token) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;

  const json = (await res.json()) as { fields?: Record<string, unknown> };
  if (!json?.fields) return null;
  const decoded: Record<string, unknown> = { id: docId };
  for (const [k, v] of Object.entries(json.fields)) {
    const val = decodeFirestoreValue(v);
    if (val !== undefined) decoded[k] = val;
  }
  return decoded;
}

/**
 * Create-only Firestore Admin REST helper (`POST ?documentId=...`), failing with HTTP 409
 * if the document ID already exists so existing documents can never be overwritten.
 */
export async function createFirestoreDocAdmin(
  collectionName: string,
  docId: string,
  docPayload: Record<string, unknown>
): Promise<boolean> {
  const token = await getGoogleAccessToken();
  if (!token) return false;

  const encodedFields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(docPayload)) {
    if (v !== undefined) {
      encodedFields[k] = encodeFirestoreValue(v);
    }
  }

  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collectionName)}?documentId=${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodedFields }),
    signal: AbortSignal.timeout(5000),
  });

  return res.ok;
}

/**
 * Updates fields on a Firestore document using Admin Service Account credentials.
 */
export async function upsertFirestoreDocAdmin(
  collectionName: string,
  docId: string,
  fields: Record<string, unknown>,
  requireExisting = false
): Promise<boolean> {
  const token = await getGoogleAccessToken();
  if (!token) return false;

  const encodedFields: Record<string, unknown> = {};
  const fieldPaths: string[] = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      encodedFields[k] = encodeFirestoreValue(v);
      fieldPaths.push(k);
    }
  }

  const params = new URLSearchParams();
  for (const fp of fieldPaths) {
    params.append('updateMask.fieldPaths', fp);
  }
  if (requireExisting) {
    params.set('currentDocument.exists', 'true');
  }

  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?${params.toString()}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodedFields }),
    signal: AbortSignal.timeout(5000),
  });

  return res.ok;
}

/**
 * Reads an existing order document using Admin Service Account credentials.
 */
export async function getFirestoreOrderAdmin(
  orderId: string
): Promise<Record<string, unknown> | null> {
  return getFirestoreDocAdmin('orders', orderId);
}

/**
 * Create-only Firestore Admin REST helper for orders.
 */
export async function createFirestoreOrderAdmin(
  orderId: string,
  orderDoc: Record<string, unknown>
): Promise<boolean> {
  return createFirestoreDocAdmin('orders', orderId, orderDoc);
}

/**
 * Updates fields on an existing Firestore order document.
 */
export async function upsertFirestoreOrderAdmin(
  orderId: string,
  fields: Record<string, unknown>,
  requireExisting = false
): Promise<boolean> {
  return upsertFirestoreDocAdmin('orders', orderId, fields, requireExisting);
}

export async function createPaymentIntentAdmin(
  txnid: string,
  intentDoc: Record<string, unknown>
): Promise<boolean> {
  return createFirestoreDocAdmin('paymentIntents', txnid, intentDoc);
}

export async function getPaymentIntentAdmin(
  txnid: string
): Promise<Record<string, unknown> | null> {
  return getFirestoreDocAdmin('paymentIntents', txnid);
}

export async function updatePaymentIntentAdmin(
  txnid: string,
  fields: Record<string, unknown>
): Promise<boolean> {
  return upsertFirestoreDocAdmin('paymentIntents', txnid, fields, true);
}

/**
 * Create-only Firestore REST helper scoped by Security Rules (forwards optional verified ID token).
 */
export async function createFirestoreOrderPublicRest(
  orderId: string,
  orderDoc: Record<string, unknown>,
  idToken?: string
): Promise<boolean> {
  const encodedFields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(orderDoc)) {
    if (v !== undefined) {
      encodedFields[k] = encodeFirestoreValue(v);
    }
  }

  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/orders?documentId=${encodeURIComponent(orderId)}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields: encodedFields }),
    signal: AbortSignal.timeout(5000),
  });

  return res.ok;
}

/**
 * Queries Firestore `orders` for a verified customer (by UID and optional verified phone number)
 * using Admin Service Account credentials so phone-matched or guest orders sync live statuses cleanly.
 */
export async function queryFirestoreOrdersByCustomerAdmin(
  uid: string,
  phoneNumber?: string
): Promise<Array<Record<string, unknown>>> {
  const token = await getGoogleAccessToken();
  if (!token) return [];

  const runFieldQuery = async (
    fieldPath: string,
    value: string
  ): Promise<Array<Record<string, unknown>>> => {
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents:runQuery`;
    const body = {
      structuredQuery: {
        from: [{ collectionId: 'orders' }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit: 100,
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;

    const out: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const parts = String(row.document.name || '').split('/');
      const docId = parts[parts.length - 1];
      const obj: Record<string, unknown> = { id: docId };
      for (const [k, v] of Object.entries(row.document.fields)) {
        const val = decodeFirestoreValue(v);
        if (val !== undefined) obj[k] = val;
      }
      if (obj.id) out.push(obj);
    }
    return out;
  };

  const results = new Map<string, Record<string, unknown>>();
  const queries: Array<Promise<Array<Record<string, unknown>>>> = [];
  if (uid) queries.push(runFieldQuery('customerId', uid));
  const cleanPhone = (phoneNumber || '').replace(/\s+/g, '');
  if (cleanPhone) queries.push(runFieldQuery('customerPhone', cleanPhone));

  const batches = await Promise.all(queries);
  for (const list of batches) {
    for (const docItem of list) {
      const id = String(docItem.id || '');
      if (id) results.set(id, docItem);
    }
  }

  return Array.from(results.values());
}
