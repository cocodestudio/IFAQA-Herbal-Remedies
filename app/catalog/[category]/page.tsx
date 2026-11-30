import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getServerCategoryBySlug } from '@/lib/storefront-server';
import {
  buildBreadcrumbSchema,
  buildCategoryMetadata,
  buildItemListSchema,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { CategoryCatalogView } from '@/components/views/CategoryCatalogView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: slug } = await params;
  const cleanSlug = decodeURIComponent(slug || '').toLowerCase().trim();
  const { category, remedies } = await getServerCategoryBySlug(cleanSlug);

  if (!category) {
    return buildCategoryMetadata(null, cleanSlug, 0);
  }

  const count = remedies.filter(
    (r) =>
      r.isAvailable !== false &&
      (r.categoryId === category.id || r.categoryId === category.slug)
  ).length;

  return buildCategoryMetadata(category, cleanSlug, count);
}

export default async function CategoryCatalogPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category: slug } = await params;
  const cleanSlug = decodeURIComponent(slug || '').toLowerCase().trim();
  const { category, remedies, categories, source } = await getServerCategoryBySlug(cleanSlug);

  if (!category && source === 'firestore') {
    notFound();
  }

  const categoryRemedies = category
    ? remedies.filter(
        (r) =>
          r.isAvailable !== false &&
          (r.categoryId === category.id || r.categoryId === category.slug)
      )
    : [];

  return (
    <>
      {category && (
        <>
          <JsonLd
            data={buildBreadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Catalog', path: '/catalog' },
              { name: category.name, path: `/catalog/${category.slug}` },
            ])}
          />
          <JsonLd
            data={buildItemListSchema(
              categoryRemedies,
              `${category.name} (${category.romanName})`,
              `/catalog/${category.slug}`
            )}
          />
        </>
      )}
      <CategoryCatalogView
        initialRemedies={remedies}
        initialCategories={categories}
      />
    </>
  );
}
