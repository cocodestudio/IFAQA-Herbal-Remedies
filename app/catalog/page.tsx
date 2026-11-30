import type { Metadata } from 'next';
import { getServerStorefrontData } from '@/lib/storefront-server';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildItemListSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { CatalogView } from '@/components/views/CatalogView';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = buildPageMetadata({
  title: `Herbal Remedies Catalog — Unani & Ayurvedic Medicines | ${BRAND.name}`,
  description:
    'Browse 31+ classical Unani and Ayurvedic herbal formulations by health concern or form (Majun, Safoof, Sharbat, Arq, Raughan, Khamira). Prepared in Saharanpur with Pan-India COD shipping.',
  path: '/catalog',
  keywords: [
    'Unani medicine catalog India',
    'Ayurvedic herbal remedies list',
    'Digestive vitality cough joint skin immunity remedies',
    'Buy pure herbal formulations online',
  ],
});

export default async function CatalogPage() {
  const { payload } = await getServerStorefrontData();
  const activeRemedies = payload.remedies.filter((r) => r && r.isAvailable !== false);

  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Catalog', path: '/catalog' },
        ])}
      />
      <JsonLd
        data={buildItemListSchema(
          activeRemedies,
          `${BRAND.name} — Complete Herbal Catalog`,
          '/catalog'
        )}
      />
      <CatalogView
        initialRemedies={payload.remedies}
        initialCategories={payload.categories}
      />
    </>
  );
}
