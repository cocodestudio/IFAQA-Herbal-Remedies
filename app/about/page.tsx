import type { Metadata } from 'next';
import {
  BRAND,
  SITE_URL,
  buildBreadcrumbSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { AboutView } from '@/components/views/AboutView';

export const metadata: Metadata = buildPageMetadata({
  title: `About IFAQA Herbal Remedies — Saharanpur Unani & Ayurvedic Dispensary`,
  description:
    'Learn how IFAQA Herbal Remedies in Saharanpur prepares small-batch Unani & Ayurvedic Majun, Safoof, Sharbat, Arq, and Raughan from whole botanicals with zero steroids or chemical fillers.',
  path: '/about',
  image: '/images/about-spoons-craft.jpg',
  keywords: [
    'About IFAQA Herbal Remedies',
    'Saharanpur Unani dispensary',
    'Authentic Unani dawakhana India',
    'Chemical free Ayurvedic formulations',
    'Small batch herbal compounding India',
  ],
});

export default function AboutPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'About', path: '/about' },
        ])}
      />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'AboutPage',
          url: `${SITE_URL}/about`,
          name: `About ${BRAND.name}`,
          description:
            'Authentic Unani and Ayurvedic medicines compounded from whole wildcrafted herbs, roots, spices, and natural forest honey in Saharanpur.',
          mainEntity: { '@id': `${SITE_URL}/#organization` },
        }}
      />
      <AboutView />
    </>
  );
}
