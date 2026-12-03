import type { MetadataRoute } from 'next';
import { getServerStorefrontData } from '@/lib/storefront-server';
import { SITE_URL, toAbsoluteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';

function parseDate(raw?: string): Date {
  if (!raw) return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { payload } = await getServerStorefrontData();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
      images: [toAbsoluteUrl('/images/hero-mortar-botanical.jpg'), toAbsoluteUrl('/images/logo.png')],
    },
    {
      url: `${SITE_URL}/catalog`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.95,
    },
    {
      url: `${SITE_URL}/about`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.8,
      images: [toAbsoluteUrl('/images/about-spoons-craft.jpg'), toAbsoluteUrl('/images/about-artisan-mortar.jpg')],
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/privacy-policy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/terms-and-conditions`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/refund-policy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/shipping-policy`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = payload.categories
    .filter((cat) => cat && cat.slug && cat.isActive !== false)
    .map((cat) => ({
      url: `${SITE_URL}/catalog/${encodeURIComponent(cat.slug)}`,
      lastModified: parseDate(cat.updatedAt || cat.createdAt),
      changeFrequency: 'weekly',
      priority: 0.85,
      ...(cat.bannerImage ? { images: [toAbsoluteUrl(cat.bannerImage)] } : {}),
    }));

  const remedyRoutes: MetadataRoute.Sitemap = payload.remedies
    .filter((r) => r && r.slug && r.isAvailable !== false)
    .map((remedy) => ({
      url: `${SITE_URL}/remedy/${encodeURIComponent(remedy.slug)}`,
      lastModified: parseDate(remedy.updatedAt || remedy.createdAt),
      changeFrequency: 'weekly',
      priority: remedy.isFeatured || remedy.isBestSeller ? 0.9 : 0.8,
      images: Array.from(
        new Set(
          [remedy.primaryImage, ...(remedy.images || [])]
            .filter((img): img is string => Boolean(img && typeof img === 'string'))
            .map((img) => toAbsoluteUrl(img))
        )
      ),
    }));

  return [...staticRoutes, ...categoryRoutes, ...remedyRoutes];
}
