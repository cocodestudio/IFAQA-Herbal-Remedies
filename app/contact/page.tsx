import type { Metadata } from 'next';
import {
  BRAND,
  CONTACT_FAQS,
  SITE_URL,
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { ContactView } from '@/components/views/ContactView';

export const metadata: Metadata = buildPageMetadata({
  title: `Contact & Customer Care — Helpline, Saharanpur Address & FAQs | ${BRAND.name}`,
  description:
    'Contact IFAQA Herbal Remedies in Saharanpur (+91 97298 40336, support@ifaqa.in) for Unani dosage help, Pan-India delivery timelines, Cash on Delivery (COD), and order tracking FAQs.',
  path: '/contact',
  keywords: [
    'IFAQA Herbal Remedies contact number',
    'IFAQA Saharanpur address',
    'Unani medicine dosage help India',
    'Herbal remedies COD delivery FAQ',
  ],
});

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Contact', path: '/contact' },
        ])}
      />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          url: `${SITE_URL}/contact`,
          name: `Contact ${BRAND.name}`,
          mainEntity: { '@id': `${SITE_URL}/#organization` },
        }}
      />
      <JsonLd data={buildFaqSchema(CONTACT_FAQS)} />
      <ContactView />
    </>
  );
}
