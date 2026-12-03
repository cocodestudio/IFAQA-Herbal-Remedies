import { NextRequest, NextResponse } from 'next/server';
import {
  getPayuConfig,
  PayuCallbackPayload,
  signPayuReceiptToken,
  verifyPayuReverseHash,
  verifyPayuTransactionServerToServer,
} from '@/lib/payu';
import {
  createFirestoreOrderAdmin,
  getFirestoreOrderAdmin,
  getPaymentIntentAdmin,
  isServiceAccountConfigured,
  updatePaymentIntentAdmin,
  upsertFirestoreOrderAdmin,
} from '@/lib/firestore-admin-rest';
import { resolveSafePublicOrigin } from '@/lib/server-order-utils';
import {
  sendNewOrderAdminAlertEmail,
  sendOrderPlacedCustomerEmail,
} from '@/lib/ses-mailer';
import type { CustomerOrder } from '@/lib/types';

export async function POST(request: NextRequest) {
  const origin = resolveSafePublicOrigin(request);
  const payuConfig = getPayuConfig();

  if (!payuConfig) {
    return NextResponse.redirect(
      new URL(
        `/order-confirmation?status=failed&reason=${encodeURIComponent(
          'Payment gateway configuration missing on server.'
        )}`,
        origin
      ),
      303
    );
  }

  try {
    const formData = await request.formData();
    const getField = (name: string) => String(formData.get(name) ?? '').trim();

    const payload: PayuCallbackPayload = {
      status: getField('status').toLowerCase(),
      key: getField('key'),
      txnid: getField('txnid'),
      amount: getField('amount'),
      productinfo: getField('productinfo'),
      firstname: getField('firstname'),
      email: getField('email'),
      phone: getField('phone'),
      mihpayid: getField('mihpayid'),
      mode: getField('mode'),
      bank_ref_num: getField('bank_ref_num'),
      error: getField('error'),
      error_Message: getField('error_Message'),
      additionalCharges: getField('additionalCharges'),
      udf1: getField('udf1'),
      udf2: getField('udf2'),
      udf3: getField('udf3'),
      udf4: getField('udf4'),
      udf5: getField('udf5'),
      hash: getField('hash'),
    };

    const orderId = payload.udf1 || '';
    const orderNumber = payload.udf2 || '';

    // 1. Fetch authoritative staged intent (`paymentIntents/{txnid}`) or legacy order doc
    const serviceAccountReady = isServiceAccountConfigured();
    const stagedIntent =
      serviceAccountReady && payload.txnid
        ? await getPaymentIntentAdmin(payload.txnid)
        : null;
    const existingOrder =
      serviceAccountReady && orderId ? await getFirestoreOrderAdmin(orderId) : null;

    const authoritativeSource = stagedIntent || existingOrder;

    if (serviceAccountReady && authoritativeSource) {
      const storedTxnId = String(
        authoritativeSource.payuTxnId || authoritativeSource.txnid || ''
      );
      if (!storedTxnId || storedTxnId !== payload.txnid) {
        const mismatchUrl = new URL('/order-confirmation', origin);
        mismatchUrl.searchParams.set('status', 'failed');
        mismatchUrl.searchParams.set('paymentMethod', 'credit_card');
        mismatchUrl.searchParams.set('orderId', orderId);
        if (orderNumber) mismatchUrl.searchParams.set('orderNumber', orderNumber);
        mismatchUrl.searchParams.set('reason', 'Transaction ID mismatch with order record.');
        return NextResponse.redirect(mismatchUrl, 303);
      }
    }

    // 2. Verify PayU Reverse SHA-512 Cryptographic Signature & Merchant Key
    const hashValid =
      payload.key === payuConfig.key &&
      (await verifyPayuReverseHash(payload, payuConfig));
    if (!hashValid) {
      if (serviceAccountReady && stagedIntent) {
        await updatePaymentIntentAdmin(payload.txnid, {
          intentStatus: 'failed',
          paymentFailureReason: 'Security hash verification failed.',
          updatedAt: new Date().toISOString(),
        });
      }
      if (serviceAccountReady && existingOrder && existingOrder.paymentStatus !== 'verified') {
        await upsertFirestoreOrderAdmin(
          orderId,
          {
            paymentStatus: 'failed',
            orderStatus: 'cancelled',
            paymentFailureReason: 'Security hash verification failed.',
            updatedAt: new Date().toISOString(),
          },
          true
        );
      }
      const failUrl = new URL('/order-confirmation', origin);
      failUrl.searchParams.set('status', 'failed');
      failUrl.searchParams.set('paymentMethod', 'credit_card');
      if (orderId) failUrl.searchParams.set('orderId', orderId);
      if (orderNumber) failUrl.searchParams.set('orderNumber', orderNumber);
      if (payload.txnid) failUrl.searchParams.set('txnid', payload.txnid);
      failUrl.searchParams.set(
        'reason',
        'Payment verification signature mismatch. If money was debited, it will be refunded automatically.'
      );
      return NextResponse.redirect(failUrl, 303);
    }

    const expectedAmount = authoritativeSource
      ? Number(authoritativeSource.totalAmount || 0)
      : Number(payload.udf4 || 0);
    const payloadAmount = Number(payload.amount || 0);
    const payloadAmountMatches =
      Number.isFinite(payloadAmount) &&
      payloadAmount > 0 &&
      Number.isFinite(expectedAmount) &&
      expectedAmount > 0 &&
      Math.abs(payloadAmount - expectedAmount) <= 0.05;

    // 3. Confirm gateway status + Server-to-Server verify_payment API
    let finalSuccess = payload.status === 'success' && payloadAmountMatches;
    let verifiedMihpayid = payload.mihpayid || '';
    let verifiedMode = payload.mode || '';
    let verifiedBankRef = payload.bank_ref_num || '';
    let failureReason = !payloadAmountMatches && payload.status === 'success'
      ? 'Payment amount mismatch detected against your order total.'
      : payload.error_Message ||
        (payload.status === 'cancel' || payload.status === 'usercancelled'
          ? 'You cancelled the payment on the PayU checkout page.'
          : 'Payment could not be completed by your bank or UPI app.');

    if (finalSuccess) {
      const s2s = await verifyPayuTransactionServerToServer(payload.txnid, payuConfig);
      const s2sBlockedByWaf = s2s.status === 'api_error' || s2s.status === 'network_error';

      if (s2s.verified) {
        const s2sAmount = Number(s2s.amount);
        const s2sAmountMatches =
          Number.isFinite(s2sAmount) &&
          s2sAmount > 0 &&
          Number.isFinite(expectedAmount) &&
          expectedAmount > 0 &&
          Math.abs(s2sAmount - expectedAmount) <= 0.05;

        if (!s2sAmountMatches) {
          finalSuccess = false;
          failureReason = 'Payment amount mismatch detected during server verification.';
        } else {
          verifiedMihpayid = s2s.mihpayid || verifiedMihpayid;
          verifiedMode = s2s.mode || verifiedMode;
          verifiedBankRef = s2s.bankRefNum || verifiedBankRef;
        }
      } else if (s2sBlockedByWaf && Boolean(payload.mihpayid)) {
        // PayU WAF occasionally returns HTTP 403 to Cloudflare Worker egress IPs on postservice.php.
        // Reverse SHA-512 hash (signed with private PAYU_MERCHANT_SALT), key, txnid, amount & mihpayid are already verified.
        console.warn('[PayU S2S WAF Fallback]', s2s.errorMessage || s2s.status);
      } else {
        finalSuccess = false;
        failureReason =
          s2s.errorMessage || 'Transaction could not be confirmed with PayU server.';
      }
    }

    const finalStatus: 'success' | 'failed' = finalSuccess ? 'success' : 'failed';
    const nowIso = new Date().toISOString();
    const wasAlreadyVerified =
      Boolean(existingOrder && existingOrder.paymentStatus === 'verified') ||
      Boolean(stagedIntent && stagedIntent.intentStatus === 'converted');
    let emailOrderTarget: CustomerOrder | null = null;

    if (serviceAccountReady) {
      if (finalSuccess) {
        // Only create an order in `orders/` ONCE payment is strictly verified!
        if (!existingOrder && stagedIntent) {
          const {
            intentStatus: _intentStatus,
            expiresAt: _expiresAt,
            txnid: _txnid,
            paymentFailureReason: _failReason,
            ...cleanDraft
          } = stagedIntent;

          const createdOrderObj = {
            ...cleanDraft,
            id: orderId,
            paymentMethod: 'credit_card' as const,
            paymentStatus: 'verified' as const,
            orderStatus: 'placed' as const,
            payuTxnId: payload.txnid,
            payuMihpayid: verifiedMihpayid,
            payuMode: verifiedMode,
            bankRefNum: verifiedBankRef,
            paidAt: nowIso,
            updatedAt: nowIso,
          };

          await createFirestoreOrderAdmin(
            orderId,
            createdOrderObj as unknown as Record<string, unknown>
          );
          emailOrderTarget = createdOrderObj as unknown as CustomerOrder;
        } else if (existingOrder && existingOrder.paymentStatus !== 'verified') {
          // Only upgrade pending/failed legacy record; never overwrite already-fulfilled statuses
          await upsertFirestoreOrderAdmin(
            orderId,
            {
              paymentStatus: 'verified',
              payuTxnId: payload.txnid,
              payuMihpayid: verifiedMihpayid,
              payuMode: verifiedMode,
              bankRefNum: verifiedBankRef,
              paidAt: existingOrder.paidAt || nowIso,
              updatedAt: nowIso,
            },
            true
          );
          emailOrderTarget = {
            ...(existingOrder as unknown as CustomerOrder),
            id: orderId,
            paymentStatus: 'verified',
          };
        }

        if (stagedIntent && stagedIntent.intentStatus !== 'converted') {
          await updatePaymentIntentAdmin(payload.txnid, {
            intentStatus: 'converted',
            orderId,
            payuMihpayid: verifiedMihpayid,
            convertedAt: nowIso,
            updatedAt: nowIso,
          });
        }
      } else {
        // Payment failed/cancelled: keep it strictly inside `paymentIntents` and NEVER create a `placed` order!
        if (stagedIntent) {
          await updatePaymentIntentAdmin(payload.txnid, {
            intentStatus: 'failed',
            payuMihpayid: verifiedMihpayid,
            paymentFailureReason: failureReason,
            updatedAt: nowIso,
          });
        }
        if (existingOrder && existingOrder.paymentStatus !== 'verified') {
          await upsertFirestoreOrderAdmin(
            orderId,
            {
              paymentStatus: 'failed',
              orderStatus: 'cancelled',
              payuTxnId: payload.txnid,
              payuMihpayid: verifiedMihpayid,
              paymentFailureReason: failureReason,
              updatedAt: nowIso,
            },
            true
          );
        }
      }
    }

    // Send verified customer order confirmation & admin alert email once (skip duplicate callback replays)
    if (finalSuccess && !wasAlreadyVerified && emailOrderTarget) {
      await Promise.allSettled([
        sendOrderPlacedCustomerEmail(emailOrderTarget),
        sendNewOrderAdminAlertEmail(emailOrderTarget),
      ]);
    }

    const receiptAmount =
      authoritativeSource && Number(authoritativeSource.totalAmount) > 0
        ? Number(authoritativeSource.totalAmount).toFixed(2)
        : payload.udf4 || payload.amount || '0.00';

    const sig = await signPayuReceiptToken(
      {
        txnid: payload.txnid,
        orderId,
        orderNumber,
        status: finalStatus,
        amount: receiptAmount,
        mihpayid: verifiedMihpayid,
      },
      payuConfig.salt
    );

    const redirectUrl = new URL('/order-confirmation', origin);
    redirectUrl.searchParams.set('status', finalStatus);
    redirectUrl.searchParams.set('paymentMethod', 'credit_card');
    if (orderId) redirectUrl.searchParams.set('orderId', orderId);
    if (orderNumber) redirectUrl.searchParams.set('orderNumber', orderNumber);
    if (payload.txnid) redirectUrl.searchParams.set('txnid', payload.txnid);
    if (verifiedMihpayid) redirectUrl.searchParams.set('mihpayid', verifiedMihpayid);
    if (verifiedMode) redirectUrl.searchParams.set('mode', verifiedMode);
    if (verifiedBankRef) redirectUrl.searchParams.set('bankRef', verifiedBankRef);
    redirectUrl.searchParams.set('amount', receiptAmount);
    if (!finalSuccess) {
      redirectUrl.searchParams.set('reason', failureReason);
    }
    redirectUrl.searchParams.set('sig', sig);

    return NextResponse.redirect(redirectUrl, 303);
  } catch (err) {
    console.error('[PayU Callback Error]', err);
    const failUrl = new URL('/order-confirmation', origin);
    failUrl.searchParams.set('status', 'failed');
    failUrl.searchParams.set('paymentMethod', 'credit_card');
    failUrl.searchParams.set('reason', 'Unexpected error while processing payment callback.');
    return NextResponse.redirect(failUrl, 303);
  }
}

export async function GET(request: NextRequest) {
  const origin = resolveSafePublicOrigin(request);
  return NextResponse.redirect(new URL('/checkout', origin), 303);
}
