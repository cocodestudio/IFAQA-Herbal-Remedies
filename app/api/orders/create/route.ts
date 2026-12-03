import { NextRequest, NextResponse } from 'next/server';
import {
  buildServerValidatedOrder,
  ServerOrderRequestBody,
  verifyFirebaseIdTokenFromRequest,
} from '@/lib/server-order-utils';
import {
  createFirestoreOrderAdmin,
  createFirestoreOrderPublicRest,
  isServiceAccountConfigured,
} from '@/lib/firestore-admin-rest';
import {
  sendNewOrderAdminAlertEmail,
  sendOrderPlacedCustomerEmail,
} from '@/lib/ses-mailer';

/**
 * Authoritative server-side COD order creation endpoint.
 * Prevents client-side price tampering, discount injection, and UID spoofing.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as ServerOrderRequestBody | null;
    if (!body) {
      return NextResponse.json({ error: 'Invalid order payload.' }, { status: 400 });
    }

    const authInfo = await verifyFirebaseIdTokenFromRequest(request);
    const verifiedUid = authInfo?.uid || 'guest';

    const built = await buildServerValidatedOrder(body, verifiedUid, {
      paymentMethod: 'cash_on_delivery',
    });

    if (!built.ok) {
      return NextResponse.json({ error: built.error }, { status: built.status });
    }

    const { order } = built;
    let persisted = false;

    if (isServiceAccountConfigured()) {
      persisted = await createFirestoreOrderAdmin(
        order.id,
        order as unknown as Record<string, unknown>
      );
    }

    if (!persisted) {
      persisted = await createFirestoreOrderPublicRest(
        order.id,
        order as unknown as Record<string, unknown>,
        authInfo?.idToken
      );
    }

    // Fire customer order receipt & admin alert via AWS SES (never blocks order creation)
    const [custMailRes, adminMailRes] = await Promise.allSettled([
      sendOrderPlacedCustomerEmail(order),
      sendNewOrderAdminAlertEmail(order),
    ]);

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      persisted,
      emailStatus: {
        customerEmailPresent: Boolean(order.customerEmail),
        customer:
          custMailRes.status === 'fulfilled'
            ? {
                sent: custMailRes.value.sent,
                skipped: custMailRes.value.skipped,
                ...(custMailRes.value.messageId ? { messageId: custMailRes.value.messageId } : {}),
              }
            : { sent: false },
        admin:
          adminMailRes.status === 'fulfilled'
            ? {
                sent: adminMailRes.value.sent,
                skipped: adminMailRes.value.skipped,
                ...(adminMailRes.value.messageId ? { messageId: adminMailRes.value.messageId } : {}),
              }
            : { sent: false },
      },
      order,
    });
  } catch (err) {
    console.error('[COD Order Create Error]', err);
    return NextResponse.json(
      { error: 'Unable to create order right now. Please try again.' },
      { status: 500 }
    );
  }
}
