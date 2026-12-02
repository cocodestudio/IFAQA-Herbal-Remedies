import { NextRequest, NextResponse } from 'next/server';
import { getPayuConfig, verifyPayuReceiptToken } from '@/lib/payu';

export async function POST(request: NextRequest) {
  const cfg = getPayuConfig();
  if (!cfg) {
    return NextResponse.json({ valid: false }, { status: 200 });
  }

  try {
    const body = (await request.json()) as {
      txnid?: string;
      orderId?: string;
      orderNumber?: string;
      status?: 'success' | 'failed';
      amount?: string;
      mihpayid?: string;
      sig?: string;
    };

    const valid = await verifyPayuReceiptToken(
      {
        txnid: body.txnid || '',
        orderId: body.orderId || '',
        orderNumber: body.orderNumber || '',
        status: body.status === 'success' ? 'success' : 'failed',
        amount: body.amount || '',
        mihpayid: body.mihpayid || '',
      },
      body.sig || '',
      cfg.salt
    );

    return NextResponse.json({ valid });
  } catch {
    return NextResponse.json({ valid: false });
  }
}
