import { NextRequest, NextResponse } from 'next/server';
import { getServerStorefrontData } from '@/lib/storefront-server';

const REFRESH_COOLDOWN_MS = 15_000;
const globalRefreshState = globalThis as typeof globalThis & {
  __ifaqaLastRefreshAt?: number;
};

export async function GET(request: NextRequest) {
  const wantsRefresh = request.nextUrl.searchParams.get('refresh') === '1';
  const configuredSecret = (process.env.STOREFRONT_REFRESH_SECRET || '').trim();
  const providedSecret = (request.headers.get('x-refresh-secret') || '').trim();
  const secretOk = !configuredSecret || (providedSecret !== '' && providedSecret === configuredSecret);
  const now = Date.now();
  const inCooldown =
    typeof globalRefreshState.__ifaqaLastRefreshAt === 'number' &&
    now - globalRefreshState.__ifaqaLastRefreshAt < REFRESH_COOLDOWN_MS;
  const bypass = wantsRefresh && secretOk && !inCooldown;

  if (bypass) {
    globalRefreshState.__ifaqaLastRefreshAt = now;
  }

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

    if (defaultCache && payload.source !== 'empty') {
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
