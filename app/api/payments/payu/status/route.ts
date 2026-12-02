import { NextResponse } from 'next/server';
import { getPayuConfig } from '@/lib/payu';
import { isServiceAccountConfigured } from '@/lib/firestore-admin-rest';

export async function GET() {
  const cfg = getPayuConfig();
  return NextResponse.json(
    {
      configured: Boolean(cfg),
      env: cfg?.env || 'test',
      serviceAccountConfigured: isServiceAccountConfigured(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
