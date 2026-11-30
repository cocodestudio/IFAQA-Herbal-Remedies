import seedData from '@/lib/seed-data.json';
import { HerbalRemedy, AilmentCategory, PromotionalBanner } from '@/lib/types';

export interface StorefrontPayload {
  remedies: HerbalRemedy[];
  categories: AilmentCategory[];
  banners: PromotionalBanner[];
  cachedAt: number;
  source: 'memory' | 'redis' | 'edge' | 'firestore' | 'seed';
}

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'ifaqa-herbal-remedies';
const REDIS_KEY = 'ifaqa:storefront:v2';
const MEMORY_FRESH_TTL_MS = 90_000;
const MEMORY_STALE_TTL_MS = 600_000;
const REDIS_TTL_SECONDS = 120;

interface MemoryEntry {
  payload: StorefrontPayload;
  expiresAt: number;
  staleUntil: number;
}

const globalStore = globalThis as typeof globalThis & {
  __ifaqaStorefrontCache?: MemoryEntry;
  __ifaqaStorefrontInflight?: Promise<StorefrontPayload>;
};

function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arrVal = v.arrayValue as { values?: unknown[] } | undefined;
    const arr = Array.isArray(arrVal?.values) ? arrVal.values : [];
    return arr.map(decodeFirestoreValue).filter((item) => item !== undefined);
  }
  if ('mapValue' in v) {
    const mapVal = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    const fields = mapVal?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, fieldVal] of Object.entries(fields)) {
      const decoded = decodeFirestoreValue(fieldVal);
      if (decoded !== undefined) out[k] = decoded;
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc<T>(doc: { name?: string; fields?: Record<string, unknown> }): T | null {
  if (!doc || !doc.name) return null;
  const parts = String(doc.name).split('/');
  const id = parts[parts.length - 1];
  const fields = doc.fields || {};
  const obj: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(fields)) {
    const decoded = decodeFirestoreValue(v);
    if (decoded !== undefined) obj[k] = decoded;
  }
  return obj as T;
}

async function fetchFirestoreCollection<T>(collectionName: string): Promise<T[]> {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${collectionName}?pageSize=300`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Firestore REST ${collectionName} returned ${res.status}`);
  }
  const json = (await res.json()) as { documents?: Array<{ name?: string; fields?: Record<string, unknown> }> };
  const docs = Array.isArray(json?.documents) ? json.documents : [];
  return docs.map((d) => decodeFirestoreDoc<T>(d)).filter(Boolean) as T[];
}

async function readUpstashRedis(): Promise<StorefrontPayload | null> {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!baseUrl || !token) return null;

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/get/${encodeURIComponent(REDIS_KEY)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string };
    if (typeof json?.result === 'string' && json.result.length > 0) {
      const parsed = JSON.parse(json.result) as StorefrontPayload;
      if (parsed && Array.isArray(parsed.remedies)) {
        return { ...parsed, source: 'redis' };
      }
    }
  } catch {
    // Graceful Redis fallback
  }
  return null;
}

async function writeUpstashRedis(payload: StorefrontPayload): Promise<void> {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!baseUrl || !token) return;

  try {
    await fetch(
      `${baseUrl.replace(/\/$/, '')}/set/${encodeURIComponent(REDIS_KEY)}?EX=${REDIS_TTL_SECONDS}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(1500),
      }
    );
  } catch {
    // Non-blocking cache write
  }
}

export function getSeedStorefrontPayload(): StorefrontPayload {
  return {
    remedies: seedData.remedies as unknown as HerbalRemedy[],
    categories: [...(seedData.categories as unknown as AilmentCategory[])]
      .filter((c) => c.isActive !== false)
      .sort((a, b) => a.displayOrder - b.displayOrder),
    banners: [...(seedData.banners as unknown as PromotionalBanner[])]
      .filter((b) => b.isActive)
      .sort((a, b) => a.priorityOrder - b.priorityOrder),
    cachedAt: Date.now(),
    source: 'seed',
  };
}

export async function loadFreshStorefrontFromOrigin(): Promise<StorefrontPayload> {
  if (globalStore.__ifaqaStorefrontInflight) {
    return globalStore.__ifaqaStorefrontInflight;
  }

  const job = (async (): Promise<StorefrontPayload> => {
    const redisHit = await readUpstashRedis();
    if (redisHit) {
      const now = Date.now();
      globalStore.__ifaqaStorefrontCache = {
        payload: redisHit,
        expiresAt: now + MEMORY_FRESH_TTL_MS,
        staleUntil: now + MEMORY_STALE_TTL_MS,
      };
      return redisHit;
    }

    try {
      const [rawRemedies, rawCategories, rawBanners] = await Promise.all([
        fetchFirestoreCollection<HerbalRemedy>('remedies'),
        fetchFirestoreCollection<AilmentCategory>('ailments'),
        fetchFirestoreCollection<PromotionalBanner>('banners'),
      ]);

      const remedies =
        rawRemedies.length > 0
          ? rawRemedies.sort((a, b) => {
              const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
              const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
              return tB - tA;
            })
          : (seedData.remedies as unknown as HerbalRemedy[]);

      const categories =
        rawCategories.length > 0
          ? rawCategories
              .filter((c) => c && c.name && c.isActive !== false)
              .sort((a, b) => a.displayOrder - b.displayOrder)
          : [...(seedData.categories as unknown as AilmentCategory[])]
              .filter((c) => c.isActive !== false)
              .sort((a, b) => a.displayOrder - b.displayOrder);

      const banners =
        rawBanners.length > 0
          ? rawBanners.filter((b) => b.isActive).sort((a, b) => a.priorityOrder - b.priorityOrder)
          : [...(seedData.banners as unknown as PromotionalBanner[])]
              .filter((b) => b.isActive)
              .sort((a, b) => a.priorityOrder - b.priorityOrder);

      const now = Date.now();
      const payload: StorefrontPayload = {
        remedies,
        categories,
        banners,
        cachedAt: now,
        source: rawRemedies.length > 0 ? 'firestore' : 'seed',
      };

      globalStore.__ifaqaStorefrontCache = {
        payload,
        expiresAt: now + MEMORY_FRESH_TTL_MS,
        staleUntil: now + MEMORY_STALE_TTL_MS,
      };
      void writeUpstashRedis(payload);
      return payload;
    } catch {
      return getSeedStorefrontPayload();
    } finally {
      globalStore.__ifaqaStorefrontInflight = undefined;
    }
  })();

  globalStore.__ifaqaStorefrontInflight = job;
  return job;
}

/**
 * Shared server-side storefront lookup with warm isolate memory + SWR + Redis + seed fallback.
 */
export async function getServerStorefrontData(options?: {
  bypassCache?: boolean;
}): Promise<{ payload: StorefrontPayload; cacheStatus: 'HIT-MEMORY' | 'STALE-MEMORY' | 'ORIGIN' }> {
  const now = Date.now();
  if (!options?.bypassCache) {
    const entry = globalStore.__ifaqaStorefrontCache;
    if (entry && now < entry.expiresAt) {
      return {
        payload: { ...entry.payload, source: 'memory' },
        cacheStatus: 'HIT-MEMORY',
      };
    }
    if (entry && now < entry.staleUntil) {
      void loadFreshStorefrontFromOrigin();
      return {
        payload: { ...entry.payload, source: 'memory' },
        cacheStatus: 'STALE-MEMORY',
      };
    }
  }

  const payload = await loadFreshStorefrontFromOrigin();
  return { payload, cacheStatus: 'ORIGIN' };
}

export async function getServerRemedyBySlug(slug: string): Promise<{
  remedy: HerbalRemedy | null;
  relatedRemedies: HerbalRemedy[];
  source: StorefrontPayload['source'];
}> {
  const clean = slug.toLowerCase().trim();
  const { payload } = await getServerStorefrontData();
  const matched =
    payload.remedies.find((r) => r.slug?.toLowerCase() === clean || r.id?.toLowerCase() === clean) ||
    null;
  const relatedRemedies = matched
    ? payload.remedies
        .filter((r) => r.categoryId === matched.categoryId && r.id !== matched.id && r.isAvailable !== false)
        .slice(0, 4)
    : [];

  return { remedy: matched, relatedRemedies, source: payload.source };
}

export async function getServerCategoryBySlug(categorySlug: string): Promise<{
  category: AilmentCategory | null;
  remedies: HerbalRemedy[];
  categories: AilmentCategory[];
  source: StorefrontPayload['source'];
}> {
  const clean = categorySlug.toLowerCase().trim();
  const { payload } = await getServerStorefrontData();
  const matched =
    payload.categories.find((c) => c.slug?.toLowerCase() === clean || c.id?.toLowerCase() === clean) ||
    null;

  return {
    category: matched,
    remedies: payload.remedies,
    categories: payload.categories,
    source: payload.source,
  };
}
