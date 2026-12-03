import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseIdTokenFromRequest } from '@/lib/server-order-utils';
import {
  getFirestoreOrderAdmin,
  isServiceAccountConfigured,
} from '@/lib/firestore-admin-rest';
import { sendReturnSubmittedEmails } from '@/lib/ses-mailer';
import type { ReturnRequestRecord } from '@/lib/types';

/**
 * Authenticated customer endpoint to dispatch Amazon SES confirmation + Admin Alert
 * right after submitting a return or replacement request.
 */
export async function POST(request: NextRequest) {
  const authInfo = await verifyFirebaseIdTokenFromRequest(request);
  if (!authInfo) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      record?: ReturnRequestRecord;
    } | null;

    const record = body?.record;
    if (!record || !record.id || !record.orderId || !record.orderNumber) {
      return NextResponse.json({ error: 'Invalid return request payload.' }, { status: 400 });
    }

    // Strict ownership enforcement against Firebase Auth UID
    if (record.customerId !== authInfo.uid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let resolvedEmail = record.customerEmail;
    if (!resolvedEmail && isServiceAccountConfigured()) {
      const orderDoc = await getFirestoreOrderAdmin(record.orderId).catch(() => null);
      if (orderDoc && typeof orderDoc.customerEmail === 'string') {
        resolvedEmail = orderDoc.customerEmail;
      }
    }

    const result = await sendReturnSubmittedEmails(record, resolvedEmail);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.warn('[Return Notify Error]', err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
