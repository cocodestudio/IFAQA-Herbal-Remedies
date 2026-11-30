import { NextResponse } from 'next/server';
import { getServerStorefrontData } from '@/lib/storefront-server';
import { buildLlmsFullTxt } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { payload } = await getServerStorefrontData();
  const body = buildLlmsFullTxt(payload);

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600',
      'X-Robots-Tag': 'all',
    },
  });
}
