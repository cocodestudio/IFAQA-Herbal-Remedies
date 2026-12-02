import { collection, getDocs } from 'firebase/firestore';
import { db, firebaseConfig } from './firebase';
import { HerbalRemedy, AilmentCategory, PromotionalBanner } from './types';

export const isFallbackMode = (): boolean => {
  if (typeof process !== 'undefined') {
    if (process.env.NEXT_PUBLIC_MOCK_FALLBACK === 'true') return true;
    const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || firebaseConfig.apiKey;
    if (!key || key.includes('mock') || key.includes('Dummy')) return true;
  }
  return false;
};

const LEGACY_STORAGE_KEY = 'ifaqa_storefront_swr_v2';
const STORAGE_KEY = 'ifaqa_storefront_live_v3';
const MEMORY_FRESH_TTL_MS = 120_000;
const SWR_STALE_TTL_MS = 60_000;
const MAX_PERSISTED_AGE_MS = 24 * 60 * 60 * 1000;

export interface StorefrontSnapshot {
  remedies: HerbalRemedy[];
  categories: AilmentCategory[];
  banners: PromotionalBanner[];
  savedAt: number;
  fromCache: boolean;
}

let cachedRemedies: HerbalRemedy[] | null = null;
let remediesTimestamp = 0;

let cachedCategories: AilmentCategory[] | null = null;
let categoriesTimestamp = 0;

let cachedBanners: PromotionalBanner[] | null = null;
let bannersTimestamp = 0;

let inflightBootstrap: Promise<StorefrontSnapshot | null> | null = null;
let inflightRemedies: Promise<HerbalRemedy[]> | null = null;
let inflightCategories: Promise<AilmentCategory[]> | null = null;
let inflightBanners: Promise<PromotionalBanner[]> | null = null;

function getEmptySnapshot(): StorefrontSnapshot {
  return {
    remedies: [],
    categories: [],
    banners: [],
    savedAt: 0,
    fromCache: false,
  };
}

function persistSnapshot(snapshot: Omit<StorefrontSnapshot, 'fromCache'>): void {
  cachedRemedies = snapshot.remedies;
  cachedCategories = snapshot.categories;
  cachedBanners = snapshot.banners;
  remediesTimestamp = snapshot.savedAt;
  categoriesTimestamp = snapshot.savedAt;
  bannersTimestamp = snapshot.savedAt;

  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function readPersistedSnapshot(): StorefrontSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StorefrontSnapshot>;
    if (
      !parsed ||
      !Array.isArray(parsed.remedies) ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.banners)
    ) {
      return null;
    }
    const age = Date.now() - Number(parsed.savedAt || 0);
    if (age > MAX_PERSISTED_AGE_MS) return null;
    return {
      remedies: parsed.remedies,
      categories: parsed.categories,
      banners: parsed.banners,
      savedAt: Number(parsed.savedAt || 0),
      fromCache: true,
    };
  } catch {
    return null;
  }
}

export function hasWarmMemoryCache(): boolean {
  return Boolean(cachedRemedies && cachedCategories && cachedBanners);
}

export function getCachedStorefrontSnapshot(): StorefrontSnapshot {
  if (cachedRemedies && cachedCategories && cachedBanners) {
    return {
      remedies: cachedRemedies,
      categories: cachedCategories,
      banners: cachedBanners,
      savedAt: remediesTimestamp,
      fromCache: true,
    };
  }

  const stored = readPersistedSnapshot();
  if (stored) {
    cachedRemedies = stored.remedies;
    cachedCategories = stored.categories;
    cachedBanners = stored.banners;
    remediesTimestamp = stored.savedAt;
    categoriesTimestamp = stored.savedAt;
    bannersTimestamp = stored.savedAt;
    return stored;
  }

  return getEmptySnapshot();
}

export function invalidateStorefrontCache(): void {
  cachedRemedies = null;
  cachedCategories = null;
  cachedBanners = null;
  remediesTimestamp = 0;
  categoriesTimestamp = 0;
  bannersTimestamp = 0;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

async function fetchEdgeStorefront(forceRefresh = false): Promise<StorefrontSnapshot | null> {
  if (typeof window === 'undefined' || isFallbackMode()) return null;
  if (inflightBootstrap && !forceRefresh) return inflightBootstrap;

  const job = (async (): Promise<StorefrontSnapshot | null> => {
    try {
      const url = forceRefresh ? '/api/storefront?refresh=1' : '/api/storefront';
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !Array.isArray(data.remedies)) {
        return null;
      }
      const snapshot: Omit<StorefrontSnapshot, 'fromCache'> = {
        remedies: data.remedies,
        categories: Array.isArray(data.categories) ? data.categories : [],
        banners: Array.isArray(data.banners) ? data.banners : [],
        savedAt: Date.now(),
      };
      persistSnapshot(snapshot);
      return { ...snapshot, fromCache: false };
    } catch {
      return null;
    } finally {
      inflightBootstrap = null;
    }
  })();

  inflightBootstrap = job;
  return job;
}

/**
 * Single deduplicated live storefront loader backed by Redis / Edge / Firestore.
 */
export async function getStorefrontData(forceRefresh = false): Promise<StorefrontSnapshot> {
  const now = Date.now();
  const current = getCachedStorefrontSnapshot();

  if (!forceRefresh && current.fromCache && now - current.savedAt < SWR_STALE_TTL_MS) {
    return current;
  }

  const edge = await fetchEdgeStorefront(forceRefresh);
  if (edge) return edge;

  const [remedies, categories, banners] = await Promise.all([
    getRemedies(forceRefresh),
    getCategories(forceRefresh),
    getBanners(forceRefresh),
  ]);
  const snapshot: Omit<StorefrontSnapshot, 'fromCache'> = {
    remedies,
    categories,
    banners,
    savedAt: Date.now(),
  };
  persistSnapshot(snapshot);
  return { ...snapshot, fromCache: false };
}

export async function getRemedies(forceRefresh = false): Promise<HerbalRemedy[]> {
  const now = Date.now();
  if (!forceRefresh && cachedRemedies !== null && now - remediesTimestamp < MEMORY_FRESH_TTL_MS) {
    return cachedRemedies;
  }

  if (!forceRefresh) {
    const persisted = readPersistedSnapshot();
    if (persisted && now - persisted.savedAt < SWR_STALE_TTL_MS) {
      cachedRemedies = persisted.remedies;
      remediesTimestamp = persisted.savedAt;
      return cachedRemedies;
    }
  }

  if (inflightRemedies && !forceRefresh) return inflightRemedies;

  const job = (async (): Promise<HerbalRemedy[]> => {
    const edge = await fetchEdgeStorefront(forceRefresh);
    if (edge) return edge.remedies;

    if (!isFallbackMode() && db) {
      try {
        const snap = await getDocs(collection(db, 'remedies'));
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id } as HerbalRemedy));
        list.sort((a, b) => {
          const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return tB - tA;
        });
        cachedRemedies = list;
        remediesTimestamp = Date.now();
        return cachedRemedies;
      } catch (e) {
        console.warn('Firestore remedies fetch failed:', e);
      }
    }

    const fallback = readPersistedSnapshot()?.remedies || [];
    cachedRemedies = fallback;
    remediesTimestamp = Date.now();
    return cachedRemedies;
  })().finally(() => {
    inflightRemedies = null;
  });

  inflightRemedies = job;
  return job;
}

export async function getRemedyBySlug(slug: string): Promise<HerbalRemedy | null> {
  const cleanSlug = (slug || '').toLowerCase().trim();
  if (!cleanSlug) return null;

  const all = await getRemedies();
  return (
    all.find((r) => (r.slug || '').toLowerCase() === cleanSlug || r.id.toLowerCase() === cleanSlug) ||
    null
  );
}

export async function getRemediesByCategory(categoryId: string): Promise<HerbalRemedy[]> {
  const all = await getRemedies();
  const active = all.filter((r) => r.isAvailable !== false);
  if (!categoryId || categoryId === 'all') return active;
  return active.filter((r) => r.categoryId === categoryId);
}

export async function getCategories(forceRefresh = false): Promise<AilmentCategory[]> {
  const now = Date.now();
  if (!forceRefresh && cachedCategories !== null && now - categoriesTimestamp < MEMORY_FRESH_TTL_MS) {
    return cachedCategories;
  }

  if (!forceRefresh) {
    const persisted = readPersistedSnapshot();
    if (persisted && now - persisted.savedAt < SWR_STALE_TTL_MS) {
      cachedCategories = persisted.categories;
      categoriesTimestamp = persisted.savedAt;
      return cachedCategories;
    }
  }

  if (inflightCategories && !forceRefresh) return inflightCategories;

  const job = (async (): Promise<AilmentCategory[]> => {
    const edge = await fetchEdgeStorefront(forceRefresh);
    if (edge) return edge.categories;

    if (!isFallbackMode() && db) {
      try {
        const snap = await getDocs(collection(db, 'ailments'));
        const categories = snap.docs
          .map((d) => ({ ...d.data(), id: d.id } as AilmentCategory))
          .filter((c) => c && c.name && c.isActive !== false)
          .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
        cachedCategories = categories;
        categoriesTimestamp = Date.now();
        return cachedCategories;
      } catch (e) {
        console.warn('Firestore categories fetch failed:', e);
      }
    }
    const categories = readPersistedSnapshot()?.categories || [];
    cachedCategories = [...categories]
      .filter((c) => c.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
    categoriesTimestamp = Date.now();
    return cachedCategories;
  })().finally(() => {
    inflightCategories = null;
  });

  inflightCategories = job;
  return job;
}

export async function getCategoryBySlug(slug: string): Promise<AilmentCategory | null> {
  const categories = await getCategories();
  const cleanSlug = (slug || '').toLowerCase().trim();
  return categories.find((c) => c.slug === cleanSlug || c.id === cleanSlug) || null;
}

export async function getBanners(forceRefresh = false): Promise<PromotionalBanner[]> {
  const now = Date.now();
  if (!forceRefresh && cachedBanners !== null && now - bannersTimestamp < MEMORY_FRESH_TTL_MS) {
    return cachedBanners;
  }

  if (!forceRefresh) {
    const persisted = readPersistedSnapshot();
    if (persisted && persisted.banners && now - persisted.savedAt < SWR_STALE_TTL_MS) {
      cachedBanners = persisted.banners;
      bannersTimestamp = persisted.savedAt;
      return cachedBanners;
    }
  }

  if (inflightBanners && !forceRefresh) return inflightBanners;

  const job = (async (): Promise<PromotionalBanner[]> => {
    const edge = await fetchEdgeStorefront(forceRefresh);
    if (edge) return edge.banners;

    if (!isFallbackMode() && db) {
      try {
        const snap = await getDocs(collection(db, 'banners'));
        const banners = snap.docs
          .map((d) => ({ ...d.data(), id: d.id } as PromotionalBanner))
          .filter((b) => b.isActive)
          .sort((a, b) => (a.priorityOrder ?? 99) - (b.priorityOrder ?? 99));
        cachedBanners = banners;
        bannersTimestamp = Date.now();
        return cachedBanners;
      } catch (e) {
        console.warn('Firestore banners fetch failed:', e);
      }
    }
    const banners = readPersistedSnapshot()?.banners || [];
    cachedBanners = [...banners]
      .filter((b) => b.isActive)
      .sort((a, b) => (a.priorityOrder ?? 99) - (b.priorityOrder ?? 99));
    bannersTimestamp = Date.now();
    return cachedBanners;
  })().finally(() => {
    inflightBanners = null;
  });

  inflightBanners = job;
  return job;
}

const DEFAULT_CATEGORY_IMAGES: Record<string, string> = {
  hazim: '/images/cat-hazim.webp',
  muqawwi: '/images/cat-muqawwi.webp',
  sual: '/images/cat-sual.webp',
  mafasil: '/images/cat-mafasil.webp',
  jild: '/images/cat-jild.webp',
  'quwwat-e-mudafiat': '/images/cat-quwwat-e-mudafiat.webp',
};

export function resolveCategoryBanner(category: Partial<AilmentCategory>): string {
  const img = (category.bannerImage || '').trim();
  if (
    img &&
    (img.startsWith('http://') ||
      img.startsWith('https://') ||
      img.startsWith('data:') ||
      img.startsWith('/images/'))
  ) {
    return img;
  }
  const key = (category.slug || category.id || '').toLowerCase();
  return DEFAULT_CATEGORY_IMAGES[key] || '/images/hero-mortar-botanical.webp';
}

export function filterRemedies(
  remedies: HerbalRemedy[],
  {
    category,
    search,
    inStockOnly,
    form,
  }: { category?: string; search?: string; inStockOnly?: boolean; form?: string } = {}
): HerbalRemedy[] {
  return remedies.filter((r) => {
    if (r.isAvailable === false) return false;
    if (category && category !== 'all' && r.categoryId !== category) return false;
    if (form && form !== 'all' && r.form !== form) return false;
    if (inStockOnly && (!r.isAvailable || r.stockQuantity <= 0)) return false;
    if (search && search.trim() !== '') {
      const sanitized = search.trim().slice(0, 100).toLowerCase();
      const matchesName = r.name.toLowerCase().includes(sanitized);
      const matchesRomanUrdu = (r.romanUrduName || '').toLowerCase().includes(sanitized);
      const matchesUrdu = (r.urduName || '').includes(search.trim());
      const matchesDesc = (r.shortDescription || '').toLowerCase().includes(sanitized);
      const matchesIndications = (r.therapeuticIndications || []).some((ind) =>
        ind.toLowerCase().includes(sanitized)
      );
      const matchesIngredients = (r.herbalIngredients || []).some(
        (ing) =>
          ing.commonName.toLowerCase().includes(sanitized) ||
          ing.botanicalName.toLowerCase().includes(sanitized)
      );
      if (
        !matchesName &&
        !matchesRomanUrdu &&
        !matchesUrdu &&
        !matchesDesc &&
        !matchesIndications &&
        !matchesIngredients
      )
        return false;
    }
    return true;
  });
}
