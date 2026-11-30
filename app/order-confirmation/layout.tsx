import type { Metadata } from 'next';
import { BRAND, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: `Order Confirmation | ${BRAND.name}`,
  description: 'Order receipt and dispatch confirmation.',
  path: '/order-confirmation',
  noIndex: true,
});

export default function OrderConfirmationLayout({ children }: { children: React.ReactNode }) {
  return children;
}
