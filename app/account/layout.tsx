import type { Metadata } from 'next';
import { BRAND, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: `My Account | ${BRAND.name}`,
  description: 'Manage your IFAQA Herbal Remedies orders, addresses, and support requests.',
  path: '/account',
  noIndex: true,
});

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
