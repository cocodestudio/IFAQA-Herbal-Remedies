import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseIdTokenFromRequest } from '@/lib/server-order-utils';
import {
  isServiceAccountConfigured,
  queryFirestoreOrdersByCustomerAdmin,
} from '@/lib/firestore-admin-rest';

/**
 * Authoritative live order lookup for the authenticated customer.
 * Matches orders by verified Firebase UID and verified token phone_number.
 */
export async function GET(request: NextRequest) {
  const authInfo = await verifyFirebaseIdTokenFromRequest(request);
  if (!authInfo) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!isServiceAccountConfigured()) {
    return NextResponse.json(
      { orders: [], source: 'client-fallback' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const orders = await queryFirestoreOrdersByCustomerAdmin(
      authInfo.uid,
      authInfo.phoneNumber
    );
    return NextResponse.json(
      { orders, source: 'admin-rest' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[Customer Orders GET Error]', err);
    return NextResponse.json(
      { orders: [], error: 'Unable to fetch orders' },
      { status: 500 }
    );
  }
}
