import { NextRequest, NextResponse } from 'next/server';
import { getServerStorefrontData } from '@/lib/storefront-server';

export async function GET(request: NextRequest) {
  const bypass = request.nextUrl.searchParams.get('refresh') === '1';

  if (!bypass) {
    const defaultCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
    const { payload, cacheStatus } = await getServerStorefrontData();

    if (cacheStatus === 'HIT-MEMORY') {
      return NextResponse.json(payload, {
        headers: {
          'Cache-Control': 'public, max-age=30, s-maxage=90, stale-while-revalidate=300',
          'X-Storefront-Cache': 'HIT-MEMORY',
        },
      });
    }

    if (cacheStatus === 'STALE-MEMORY') {
      return NextResponse.json(payload, {
        headers: {
          'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
          'X-Storefront-Cache': 'STALE-MEMORY',
        },
      });
    }

    if (defaultCache) {
      try {
        const edgeMatch = await defaultCache.match(request.url);
        if (edgeMatch) {
          return edgeMatch;
        }
      } catch {
        // Ignore Edge cache lookup error
      }
    }

    const response = NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=30, s-maxage=90, stale-while-revalidate=300',
        'X-Storefront-Cache': `MISS-${payload.source.toUpperCase()}`,
      },
    });

    if (defaultCache && payload.source !== 'seed') {
      try {
        await defaultCache.put(request.url, response.clone());
      } catch {
        // Ignore Edge cache write error
      }
    }

    return response;
  }

  const { payload } = await getServerStorefrontData({ bypassCache: true });
  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Storefront-Cache': `REFRESH-${payload.source.toUpperCase()}`,
    },
  });
}
