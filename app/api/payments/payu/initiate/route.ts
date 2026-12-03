import { NextRequest, NextResponse } from 'next/server';
import { computePayuForwardHash, getPayuConfig } from '@/lib/payu';
import {
  createPaymentIntentAdmin,
  isServiceAccountConfigured,
} from '@/lib/firestore-admin-rest';
import {
  buildServerValidatedOrder,
  resolveSafePublicOrigin,
  ServerOrderRequestBody,
  verifyFirebaseIdTokenFromRequest,
} from '@/lib/server-order-utils';

export async function POST(request: NextRequest) {
  try {
    const payuConfig = getPayuConfig();
    if (!payuConfig) {
      return NextResponse.json(
        {
          error:
            'PayU gateway credentials are not configured on the server yet. Please set PAYU_MERCHANT_KEY and PAYU_MERCHANT_SALT in environment variables.',
          code: 'PAYU_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => null)) as ServerOrderRequestBody | null;
    if (!body) {
      return NextResponse.json({ error: 'Invalid checkout request payload.' }, { status: 400 });
    }

    const authInfo = await verifyFirebaseIdTokenFromRequest(request);
    const customerUid = authInfo?.uid || 'guest';

    const randomTxnBytes =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
        : String(Math.floor(100000 + Math.random() * 900000));
    const txnid = `IFQ${Date.now()}${randomTxnBytes}`;

    // Always charge PayU India in INR ('PKR' internal catalog code) using server catalog prices
    const built = await buildServerValidatedOrder(body, customerUid, {
      paymentMethod: 'credit_card',
      forceInrForGateway: true,
      txnid,
    });

    if (!built.ok) {
      return NextResponse.json({ error: built.error }, { status: built.status });
    }

    const orderDraft = built.order;
    const customerEmail = orderDraft.customerEmail || 'customer@ifaqa.in';
    const amountStr = orderDraft.totalAmount.toFixed(2);

    // Stage validated order draft in `paymentIntents` (NEVER create a `placed` order in `orders` until payment succeeds)
    if (isServiceAccountConfigured()) {
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      await createPaymentIntentAdmin(txnid, {
        ...(orderDraft as unknown as Record<string, unknown>),
        txnid,
        intentStatus: 'initiated',
        expiresAt,
      });
    }

    const origin = resolveSafePublicOrigin(request);
    const callbackUrl = `${origin}/api/payments/payu/callback`;
    const productinfo = `IFAQA Order ${orderDraft.orderNumber}`.slice(0, 90);
    const firstname =
      orderDraft.customerName
        .split(/\s+/)[0]
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .slice(0, 40) || 'Customer';

    const udf1 = orderDraft.id;
    const udf2 = orderDraft.orderNumber;
    const udf3 = customerUid;
    const udf4 = amountStr;
    const udf5 = orderDraft.currency;

    const hash = await computePayuForwardHash(
      {
        key: payuConfig.key,
        txnid,
        amount: amountStr,
        productinfo,
        firstname,
        email: customerEmail,
        udf1,
        udf2,
        udf3,
        udf4,
        udf5,
      },
      payuConfig.salt
    );

    return NextResponse.json({
      checkoutUrl: payuConfig.checkoutUrl,
      env: payuConfig.env,
      fields: {
        key: payuConfig.key,
        txnid,
        amount: amountStr,
        productinfo,
        firstname,
        email: customerEmail,
        phone: orderDraft.customerPhone.replace(/^\+91/, ''),
        surl: callbackUrl,
        furl: callbackUrl,
        curl: callbackUrl,
        udf1,
        udf2,
        udf3,
        udf4,
        udf5,
        hash,
      },
      orderDraft,
    });
  } catch (err) {
    console.error('[PayU Initiate Error]', err);
    return NextResponse.json(
      { error: 'Unable to start PayU payment. Please try again.' },
      { status: 500 }
    );
  }
}
