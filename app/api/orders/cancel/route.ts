import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseIdTokenFromRequest } from '@/lib/server-order-utils';
import {
  getFirestoreOrderAdmin,
  isServiceAccountConfigured,
  upsertFirestoreOrderAdmin,
} from '@/lib/firestore-admin-rest';
import { sendOrderCancelledEmails } from '@/lib/ses-mailer';
import type { CustomerOrder } from '@/lib/types';

function normalizePhoneTail(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Allows an authenticated customer to cancel their own order strictly while it is
 * still in 'placed' state (before Admin moves it to 'confirmed' or beyond).
 */
export async function POST(request: NextRequest) {
  const authInfo = await verifyFirebaseIdTokenFromRequest(request);
  if (!authInfo) {
    return NextResponse.json({ error: 'Please sign in to cancel your order.' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      orderId?: string;
      reason?: string;
    } | null;

    const orderId = (body?.orderId || '').trim();
    const reason = (body?.reason || 'Cancelled by customer').trim().slice(0, 300);
    if (!orderId) {
      return NextResponse.json({ error: 'Missing order ID.' }, { status: 400 });
    }

    const now = new Date().toISOString();

    if (!isServiceAccountConfigured()) {
      return NextResponse.json({
        success: true,
        persisted: false,
        orderStatus: 'cancelled',
        cancellationReason: reason,
        cancelledAt: now,
      });
    }

    const existing = await getFirestoreOrderAdmin(orderId);
    if (!existing) {
      return NextResponse.json({ error: 'Order record was not found.' }, { status: 404 });
    }

    const order = { ...(existing as unknown as CustomerOrder), id: orderId };
    const ownsByUid = order.customerId === authInfo.uid;
    const ownsByPhone =
      Boolean(authInfo.phoneNumber) &&
      normalizePhoneTail(order.customerPhone) !== '' &&
      normalizePhoneTail(order.customerPhone) === normalizePhoneTail(authInfo.phoneNumber);

    if (!ownsByUid && !ownsByPhone) {
      return NextResponse.json({ error: 'You are not authorized to cancel this order.' }, { status: 403 });
    }

    if (order.orderStatus !== 'placed') {
      return NextResponse.json(
        {
          error:
            order.orderStatus === 'cancelled'
              ? 'This order is already cancelled.'
              : `This order has already been ${order.orderStatus} and can no longer be cancelled.`,
          currentStatus: order.orderStatus,
        },
        { status: 409 }
      );
    }

    const updated = await upsertFirestoreOrderAdmin(
      orderId,
      {
        orderStatus: 'cancelled',
        cancellationReason: reason,
        cancelledBy: 'customer',
        cancelledAt: now,
        updatedAt: now,
      },
      true
    );

    if (!updated) {
      return NextResponse.json(
        { error: 'Unable to update order status right now. Please try again.' },
        { status: 500 }
      );
    }

    const cancelledOrder: CustomerOrder = {
      ...order,
      orderStatus: 'cancelled',
      cancellationReason: reason,
      cancelledBy: 'customer',
      cancelledAt: now,
      updatedAt: now,
    };

    await Promise.allSettled([sendOrderCancelledEmails(cancelledOrder, reason)]);

    return NextResponse.json({
      success: true,
      persisted: true,
      order: cancelledOrder,
    });
  } catch (err) {
    console.error('[Order Cancel Error]', err);
    return NextResponse.json(
      { error: 'Unable to cancel order right now. Please try again.' },
      { status: 500 }
    );
  }
}
