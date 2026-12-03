/**
 * PayU India Server-Side Crypto & Server-to-Server Verification Utilities
 * Uses standard WebCrypto (crypto.subtle) so it runs natively on both Node.js & Cloudflare Workers.
 * NEVER import this file into 'use client' components — secrets stay strictly server-side.
 */

export type PayuEnvironment = 'test' | 'live';

export interface PayuConfig {
  key: string;
  salt: string;
  env: PayuEnvironment;
  checkoutUrl: string;
  verifyUrl: string;
}

export interface PayuInitiateFields {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  phone: string;
  surl: string;
  furl: string;
  curl?: string;
  udf1: string;
  udf2: string;
  udf3: string;
  udf4: string;
  udf5: string;
  hash: string;
}

export interface PayuCallbackPayload {
  status: string;
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  phone?: string;
  mihpayid?: string;
  mode?: string;
  bank_ref_num?: string;
  error?: string;
  error_Message?: string;
  additionalCharges?: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  hash: string;
}

export function getPayuConfig(): PayuConfig | null {
  const key = (process.env.PAYU_MERCHANT_KEY || '').trim();
  const salt = (process.env.PAYU_MERCHANT_SALT || '').trim();
  if (!key || !salt) {
    return null;
  }

  const rawEnv = (process.env.PAYU_ENV || 'test').trim().toLowerCase();
  const env: PayuEnvironment = rawEnv === 'live' || rawEnv === 'production' ? 'live' : 'test';

  return {
    key,
    salt,
    env,
    checkoutUrl:
      env === 'live'
        ? 'https://secure.payu.in/_payment'
        : 'https://test.payu.in/_payment',
    verifyUrl:
      env === 'live'
        ? 'https://info.payu.in/merchant/postservice.php?form=2'
        : 'https://test.payu.in/merchant/postservice.php?form=2',
  };
}

export async function sha512Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-512', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = (a || '').toLowerCase();
  const normB = (b || '').toLowerCase();
  if (normA.length !== normB.length || normA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * PayU Forward Hash:
 * sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)
 */
export async function computePayuForwardHash(
  fields: Omit<PayuInitiateFields, 'hash' | 'surl' | 'furl' | 'phone'>,
  salt: string
): Promise<string> {
  const hashSequence = [
    fields.key,
    fields.txnid,
    fields.amount,
    fields.productinfo,
    fields.firstname,
    fields.email,
    fields.udf1 || '',
    fields.udf2 || '',
    fields.udf3 || '',
    fields.udf4 || '',
    fields.udf5 || '',
    '',
    '',
    '',
    '',
    '',
    salt,
  ].join('|');

  return sha512Hex(hashSequence);
}

/**
 * PayU Reverse Hash Verification:
 * [additionalCharges|]SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key
 */
export async function verifyPayuReverseHash(
  payload: PayuCallbackPayload,
  config: PayuConfig
): Promise<boolean> {
  if (!payload.hash || !payload.txnid || !payload.status) return false;
  if (payload.key && payload.key !== config.key) return false;

  const baseFields = [
    config.salt,
    payload.status,
    '',
    '',
    '',
    '',
    '',
    payload.udf5 || '',
    payload.udf4 || '',
    payload.udf3 || '',
    payload.udf2 || '',
    payload.udf1 || '',
    payload.email || '',
    payload.firstname || '',
    payload.productinfo || '',
    payload.amount || '',
    payload.txnid,
    config.key,
  ];

  const sequence =
    payload.additionalCharges && payload.additionalCharges.trim() !== ''
      ? [payload.additionalCharges.trim(), ...baseFields].join('|')
      : baseFields.join('|');

  const expectedHash = await sha512Hex(sequence);
  return timingSafeEqualHex(expectedHash, payload.hash);
}

export interface PayuVerifyApiResult {
  verified: boolean;
  status: string;
  amount?: string;
  mihpayid?: string;
  mode?: string;
  bankRefNum?: string;
  errorMessage?: string;
}

/**
 * Calls PayU's Server-to-Server verify_payment WebService API so spoofed browser POSTs
 * to our callback URL can never falsify a paid order.
 */
export async function verifyPayuTransactionServerToServer(
  txnid: string,
  config: PayuConfig
): Promise<PayuVerifyApiResult> {
  try {
    const hash = await sha512Hex([config.key, 'verify_payment', txnid, config.salt].join('|'));
    const body = new URLSearchParams({
      key: config.key,
      command: 'verify_payment',
      var1: txnid,
      hash,
    });

    const res = await fetch(config.verifyUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'IFAQA-PayU-Verify/1.0 (+https://ifaqa.in)',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return { verified: false, status: 'api_error', errorMessage: `PayU verify HTTP ${res.status}` };
    }

    const json = (await res.json()) as {
      status?: number;
      transaction_details?: Record<
        string,
        {
          status?: string;
          amt?: string;
          mihpayid?: string;
          mode?: string;
          bank_ref_num?: string;
          error_Message?: string;
          error_code?: string;
        }
      >;
    };

    const details = json?.transaction_details?.[txnid];
    if (!details) {
      return { verified: false, status: 'not_found', errorMessage: 'Transaction not found at PayU.' };
    }

    const txStatus = (details.status || '').toLowerCase();
    return {
      verified: json.status === 1 && txStatus === 'success',
      status: txStatus || 'unknown',
      amount: details.amt,
      mihpayid: details.mihpayid,
      mode: details.mode,
      bankRefNum: details.bank_ref_num,
      errorMessage: details.error_Message,
    };
  } catch (err) {
    return {
      verified: false,
      status: 'network_error',
      errorMessage: err instanceof Error ? err.message : 'Unable to reach PayU verification API',
    };
  }
}

async function getReceiptSigningKey(salt: string): Promise<CryptoKey> {
  const secret = (process.env.PAYU_CALLBACK_SECRET || `${salt}:ifaqa-receipt-v1`).trim();
  const keyBytes = new TextEncoder().encode(secret);
  return crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Issues a short server-signed verification token proving `/api/payments/payu/callback`
 * authenticated the PayU transaction before redirecting to `/order-confirmation`.
 */
export async function signPayuReceiptToken(
  payload: {
    txnid: string;
    orderId: string;
    orderNumber: string;
    status: 'success' | 'failed';
    amount: string;
    mihpayid?: string;
  },
  salt: string
): Promise<string> {
  const key = await getReceiptSigningKey(salt);
  const canonical = [
    payload.txnid,
    payload.orderId,
    payload.orderNumber,
    payload.status,
    payload.amount,
    payload.mihpayid || '',
  ].join('|');
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPayuReceiptToken(
  payload: {
    txnid: string;
    orderId: string;
    orderNumber: string;
    status: 'success' | 'failed';
    amount: string;
    mihpayid?: string;
  },
  token: string,
  salt: string
): Promise<boolean> {
  if (!token) return false;
  const expected = await signPayuReceiptToken(payload, salt);
  return timingSafeEqualHex(expected, token);
}
