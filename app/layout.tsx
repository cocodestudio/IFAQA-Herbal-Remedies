import type { Metadata, Viewport } from 'next';
import { Newsreader, Plus_Jakarta_Sans, IBM_Plex_Mono, Noto_Nastaliq_Urdu } from 'next/font/google';
import './globals.css';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { PhoneOtpModal } from '@/components/auth/PhoneOtpModal';
import { CartProvider } from '@/context/CartContext';
import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { LuxuryPageLoader } from '@/components/ui/LuxuryPageLoader';
import { SectionErrorBoundary } from '@/components/ui/SectionErrorBoundary';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  BRAND,
  DEFAULT_SEO_KEYWORDS,
  SITE_URL,
  buildOrganizationSchema,
  buildWebSiteSchema,
  toAbsoluteUrl,
} from '@/lib/seo';
import { Suspense } from 'react';

const displaySerif = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-display',
  display: 'swap',
});

const interfaceSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const metaMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

const urduNastaliq = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-urdu',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: BRAND.name,
  title: `${BRAND.name} | Pure Unani & Ayurvedic Remedies India`,
  description:
    'Shop authentic Unani and Ayurvedic herbal powders, electuaries (Majun), syrups (Sharbat), and botanical oils crafted in small batches in Saharanpur with Pan-India delivery and Cash on Delivery.',
  keywords: DEFAULT_SEO_KEYWORDS,
  authors: [{ name: BRAND.name, url: SITE_URL }],
  creator: BRAND.name,
  publisher: BRAND.name,
  category: 'Health & Herbal Medicine',
  alternates: {
    canonical: SITE_URL,
    types: {
      'text/plain': [
        { url: `${SITE_URL}/llms.txt`, title: 'IFAQA LLMs Store Summary' },
        { url: `${SITE_URL}/llms-full.txt`, title: 'IFAQA LLMs Complete Catalog' },
      ],
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: BRAND.name,
    title: `${BRAND.name} | Pure Unani & Ayurvedic Remedies India`,
    description:
      'Authentic Unani & Ayurvedic formulations crafted in Saharanpur from whole botanicals, natural forest honey, and zero synthetic steroids.',
    images: [
      {
        url: toAbsoluteUrl(BRAND.defaultOgImagePath),
        alt: `${BRAND.name} — Pure Unani & Ayurvedic Dispensary`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND.name} | Pure Unani & Ayurvedic Remedies India`,
    description:
      'Traditional Unani & Ayurvedic Majun, Safoof, Sharbat, Arq, and Raughan crafted cleanly in Saharanpur and shipped across India.',
    images: [toAbsoluteUrl(BRAND.defaultOgImagePath)],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/site.webmanifest',
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${displaySerif.variable} ${interfaceSans.variable} ${metaMono.variable} ${urduNastaliq.variable}`}
    >
      <body className="bg-ifaqa-linen text-ifaqa-plum antialiased min-h-screen flex flex-col font-sans overflow-x-clip selection:bg-ifaqa-plum selection:text-ifaqa-linen">
        <JsonLd data={buildOrganizationSchema()} />
        <JsonLd data={buildWebSiteSchema()} />
        <LanguageProvider>
          <AuthProvider>
            <CartProvider>
              <Suspense fallback={null}>
                <LuxuryPageLoader />
              </Suspense>
              <SectionErrorBoundary sectionName="Header">
                <Header />
              </SectionErrorBoundary>
              <main className="flex-1 w-full min-h-[calc(100vh-4.5rem)] overflow-x-clip">
                <SectionErrorBoundary sectionName="PageContent">
                  {children}
                </SectionErrorBoundary>
              </main>
              <SectionErrorBoundary sectionName="Footer">
                <Footer />
              </SectionErrorBoundary>
              <CartDrawer />
              <PhoneOtpModal />
            </CartProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
