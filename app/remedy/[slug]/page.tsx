import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getServerRemedyBySlug } from '@/lib/storefront-server';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildPageMetadata,
  buildProductSchema,
  buildRemedyMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { RemedyDetailView } from '@/components/views/RemedyDetailView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || '').toLowerCase().trim();
  const { remedy } = await getServerRemedyBySlug(cleanSlug);

  if (!remedy) {
    return buildPageMetadata({
      title: `Remedy Not Found | ${BRAND.name}`,
      description: 'Requested herbal formulation could not be found.',
      path: `/remedy/${cleanSlug}`,
      noIndex: true,
    });
  }

  return buildRemedyMetadata(remedy);
}

export default async function RemedyDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const cleanSlug = decodeURIComponent(slug || '').toLowerCase().trim();
  const { remedy, relatedRemedies, source } = await getServerRemedyBySlug(cleanSlug);

  if (!remedy && source === 'firestore') {
    notFound();
  }

  return (
    <>
      {remedy && (
        <>
          <JsonLd
            data={buildBreadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Catalog', path: '/catalog' },
              {
                name: remedy.categoryName || 'Remedies',
                path: `/catalog/${remedy.categoryId || ''}`,
              },
              { name: remedy.name, path: `/remedy/${remedy.slug}` },
            ])}
          />
          <JsonLd data={buildProductSchema(remedy)} />
        </>
      )}
      <RemedyDetailView
        initialRemedy={remedy}
        initialRelatedRemedies={relatedRemedies}
      />
    </>
  );
}
