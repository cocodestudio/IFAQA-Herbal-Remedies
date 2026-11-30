import type { Metadata } from 'next';
import { BRAND, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: `Your Cart | ${BRAND.name}`,
  description: 'Review your herbal remedies before checkout.',
  path: '/cart',
  noIndex: true,
});

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return children;
}
