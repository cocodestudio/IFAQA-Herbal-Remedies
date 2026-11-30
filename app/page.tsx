import type { Metadata } from 'next';
import { getServerStorefrontData } from '@/lib/storefront-server';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildItemListSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { HomeView } from '@/components/views/HomeView';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: `${BRAND.name} | Pure Unani & Ayurvedic Medicines Online India`,
  description:
    'Shop authentic Unani and Ayurvedic remedies from Saharanpur: Majun, Safoof, Sharbat, Arq, Khamira, and Raughan made from whole natural herbs with Cash on Delivery across India.',
  path: '/',
  image: BRAND.defaultOgImagePath,
  keywords: [
    'Unani medicine online India',
    'Ayurvedic herbal store Saharanpur',
    'IFAQA Herbal Remedies online shop',
    'Buy Majun Safoof Sharbat online',
  ],
});

export default async function HomePage() {
  const { payload } = await getServerStorefrontData();
  const activeRemedies = payload.remedies.filter((r) => r && r.isAvailable !== false);
  const featured = activeRemedies.filter((r) => r.isFeatured || r.isBestSeller).slice(0, 12);

  return (
    <>
      <JsonLd data={buildBreadcrumbSchema([{ name: 'Home', path: '/' }])} />
      <JsonLd
        data={buildItemListSchema(
          featured.length > 0 ? featured : activeRemedies.slice(0, 12),
          `${BRAND.name} — Featured Formulations`,
          '/'
        )}
      />
      <HomeView
        initialRemedies={payload.remedies}
        initialCategories={payload.categories}
        initialBanners={payload.banners}
      />
    </>
  );
}
