import type { Metadata } from 'next';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { PrivacyPolicyView } from '@/components/views/PrivacyPolicyView';

export const metadata: Metadata = buildPageMetadata({
  title: `Privacy Policy & Discreet Packaging | ${BRAND.name}`,
  description:
    'Read how IFAQA Herbal Remedies protects customer privacy, processes encrypted payments, and dispatches every herbal parcel in discreet outer packaging across India.',
  path: '/privacy-policy',
  keywords: [
    'IFAQA Herbal Remedies privacy policy',
    'Discreet herbal packaging India',
  ],
});

export default function PrivacyPolicyPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Privacy Policy', path: '/privacy-policy' },
        ])}
      />
      <PrivacyPolicyView />
    </>
  );
}
