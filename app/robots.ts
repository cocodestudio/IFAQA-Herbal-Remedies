import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

const DISALLOWED_PATHS = [
  '/api/',
  '/account/',
  '/cart',
  '/checkout',
  '/login',
  '/sign-in',
  '/order-confirmation',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/catalog', '/catalog/', '/remedy/', '/about', '/contact', '/privacy-policy', '/llms.txt', '/llms-full.txt'],
        disallow: DISALLOWED_PATHS,
      },
      {
        userAgent: [
          'GPTBot',
          'ChatGPT-User',
          'OAI-SearchBot',
          'ClaudeBot',
          'anthropic-ai',
          'PerplexityBot',
          'Google-Extended',
        ],
        allow: ['/', '/catalog', '/catalog/', '/remedy/', '/about', '/contact', '/llms.txt', '/llms-full.txt'],
        disallow: DISALLOWED_PATHS,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
