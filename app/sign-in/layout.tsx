import type { Metadata } from 'next';
import { BRAND, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: `Sign In | ${BRAND.name}`,
  description: 'Sign in with mobile OTP to manage your orders and addresses.',
  path: '/sign-in',
  noIndex: true,
});

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
