import type { Metadata } from 'next';
import type { AilmentCategory, HerbalRemedy } from '@/lib/types';
import { StorefrontPayload } from '@/lib/storefront-server';

const rawConfiguredUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_STOREFRONT_URL ||
  ''
).trim();

export const SITE_URL =
  rawConfiguredUrl &&
  !rawConfiguredUrl.includes('localhost') &&
  !rawConfiguredUrl.includes('127.0.0.1') &&
  !rawConfiguredUrl.endsWith('.workers.dev')
    ? rawConfiguredUrl.replace(/\/$/, '')
    : 'https://ifaqa.in';

export const BRAND = {
  name: 'IFAQA Herbal Remedies',
  shortName: 'IFAQA',
  legalName: 'IFAQA Herbal Remedies',
  tagline: 'Pure Unani & Ayurvedic Formulations',
  email: 'support@ifaqa.in',
  phone: '+91 97298 40336',
  phoneHref: '+919729840336',
  addressLine: 'Near Mandi Wali Masjid, Bartha Kayasth Pather',
  city: 'Saharanpur',
  state: 'Uttar Pradesh',
  postalCode: '247231',
  country: 'IN',
  countryName: 'India',
  fullAddress: 'Near Mandi Wali Masjid, Bartha Kayasth Pather, Saharanpur - 247231 (U.P.), India',
  hoursDisplay: 'Monday to Saturday, 9:00 AM to 8:00 PM IST',
  openingHoursSchema: 'Mo-Sa 09:00-20:00',
  logoPath: '/images/logo.png',
  defaultOgImagePath: '/images/hero-mortar-botanical.jpg',
} as const;

export const DEFAULT_SEO_KEYWORDS: string[] = [
  'IFAQA Herbal Remedies',
  'IFAQA',
  'Unani medicine online India',
  'Ayurvedic herbal remedies India',
  'authentic Unani dawakhana Saharanpur',
  'buy Unani medicines online',
  'herbal medicines Saharanpur',
  'chemical free herbal remedies',
  'pure botanical remedies India',
  'Majun herbal electuary',
  'Safoof herbal powder',
  'Sharbat herbal syrup',
  'Arq botanical distillate',
  'Khamira Unani tonic',
  'Raughan herbal massage oil',
  'Marham herbal balm',
  'natural digestive medicine',
  'herbal vitality tonic',
  'Unani cough syrup',
  'joint pain herbal oil',
  'blood purifier Sharbat',
  'natural immunity booster',
  'Cash on Delivery herbal medicine India',
];

export const CATEGORY_SEO_KEYWORDS: Record<string, string[]> = {
  hazim: [
    'Unani digestive medicine',
    'Jawarish for digestion',
    'herbal acidity gas relief',
    'Safoof Hazim powder',
    'natural constipation liver care',
    'stomach bloating Ayurvedic remedy',
  ],
  muqawwi: [
    'Unani vitality tonic',
    'Majoon energy stamina booster',
    'natural strength restorative herbs',
    'Khamira heart brain tonic',
    'herbal weakness recovery medicine',
  ],
  sual: [
    'Unani herbal cough syrup',
    'Sharbat Sual throat relief',
    'bronchial respiratory care herbs',
    'natural chest congestion remedy',
    'dry cough Ayurvedic Sharbat',
  ],
  mafasil: [
    'herbal joint pain oil',
    'Raughan arthritis relief',
    'Unani muscle stiffness oil',
    'knee pain Ayurvedic massage oil',
    'natural musculoskeletal pain balm',
  ],
  jild: [
    'Unani blood purifier syrup',
    'Sharbat Musaffi clear skin',
    'herbal acne eczema remedy',
    'natural skin detox tonic',
    'Marham herbal skin ointment',
  ],
  'quwwat-e-mudafiat': [
    'Unani immunity booster',
    'Khamira Marwareed wellness',
    'natural immune defense herbs',
    'seasonal wellness tonic India',
    'constitutional vitality medicine',
  ],
};

export const CONTACT_FAQS = [
  {
    q: 'How do I select the right herbal remedy?',
    a: 'Browse our catalog by health concern (Digestive, Vitality, Respiratory, Joint care, Skin, or Immunity), or send us a message above describing your need and we will guide you clearly.',
  },
  {
    q: 'How long does delivery from Saharanpur take?',
    a: 'Orders placed before evening dispatch leave our Saharanpur dispensary within 24 hours. North India deliveries typically arrive in 1–2 business days, metros in 2–4 days, and remote districts in 4–6 days.',
  },
  {
    q: 'Do you offer Cash on Delivery (COD) and online payment?',
    a: 'Yes. Cash on Delivery is available across serviceable Indian pincodes alongside prepaid card and bank transfer options at checkout.',
  },
  {
    q: 'How should I take Majun, Safoof, or Sharbat?',
    a: 'Every bottle and jar carries exact dose and timing on the label (for example, 1 teaspoon with lukewarm water or milk after meals). If you take prescription medicines, consult your doctor first.',
  },
  {
    q: 'Do your products contain chemical steroids or preservatives?',
    a: 'Never. All 31 formulations are made strictly with whole dried herbs, wild roots, spices, and natural forest honey with zero chemical steroids or artificial colors.',
  },
  {
    q: 'How should I store the herbal jars and what is the shelf life?',
    a: 'Keep lids tightly closed in a cool, dry cabinet away from direct sunlight and wet spoons. Standard unopened shelf life is up to 24 months as stamped on each label.',
  },
  {
    q: 'How do I track my order after placing it?',
    a: 'Your Order ID (e.g., IFA202610001) appears right after checkout, and courier tracking is sent to your mobile number upon dispatch. Signed-in customers can view live order status inside Account > My Orders.',
  },
  {
    q: 'What if a bottle arrives damaged or spilled in transit?',
    a: 'Take a clear photo within 48 hours of delivery and send it on our helpline (+91 97298 40336) or support form with your Order ID—we replace transit-damaged packages quickly.',
  },
] as const;

export function toAbsoluteUrl(pathOrUrl?: string | null): string {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') {
    return `${SITE_URL}${BRAND.defaultOgImagePath}`;
  }
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return `${SITE_URL}${BRAND.defaultOgImagePath}`;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `${SITE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildPageMetadata({
  title,
  description,
  path,
  keywords = [],
  image = BRAND.defaultOgImagePath,
  noIndex = false,
  ogType = 'website',
}: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  image?: string;
  noIndex?: boolean;
  ogType?: 'website' | 'article';
}): Metadata {
  const canonicalUrl = toAbsoluteUrl(path);
  const absoluteImage = toAbsoluteUrl(image);
  const mergedKeywords = Array.from(new Set([...keywords, ...DEFAULT_SEO_KEYWORDS]));

  return {
    title,
    description,
    keywords: mergedKeywords,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: noIndex
      ? { index: false, follow: false, nocache: true }
      : {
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
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: BRAND.name,
      locale: 'en_IN',
      type: ogType,
      images: [
        {
          url: absoluteImage,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [absoluteImage],
    },
  };
}

export function buildCategoryMetadata(
  category: AilmentCategory | null,
  slug: string,
  itemCount: number
): Metadata {
  if (!category) {
    const cleanName = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return buildPageMetadata({
      title: `${cleanName} Herbal Remedies | ${BRAND.name}`,
      description: `Explore authentic Unani and Ayurvedic ${cleanName.toLowerCase()} remedies prepared in Saharanpur with Cash on Delivery across India.`,
      path: `/catalog/${slug}`,
      keywords: CATEGORY_SEO_KEYWORDS[slug] || [],
    });
  }

  const catKeywords = CATEGORY_SEO_KEYWORDS[category.slug] || [];
  const title = `${category.name} (${category.romanName}) Remedies | ${BRAND.name}`;
  const description = `${category.tagline}. Shop ${itemCount > 0 ? `${itemCount} ` : ''}authentic Unani & Ayurvedic ${category.name.toLowerCase()} formulations (${category.urduName}) dispatched within 24 hours from Saharanpur across India.`;

  return buildPageMetadata({
    title,
    description,
    path: `/catalog/${category.slug}`,
    image: category.bannerImage || BRAND.defaultOgImagePath,
    keywords: [
      category.name,
      category.romanName,
      category.urduName,
      `Buy ${category.romanName} remedies online`,
      `${category.name} Unani medicine India`,
      ...catKeywords,
    ],
  });
}

export function buildRemedyMetadata(remedy: HerbalRemedy): Metadata {
  const title = `${remedy.name} (${remedy.form}) — Buy Online | ${BRAND.name}`;
  const ingredientNames = (remedy.herbalIngredients || [])
    .slice(0, 4)
    .map((i) => i.commonName)
    .filter(Boolean);
  const indicationsText = (remedy.therapeuticIndications || []).slice(0, 3).join(', ');
  const description = `${remedy.shortDescription} Price: ₹${remedy.pricePKR} (${remedy.packaging?.size || 'Standard pack'}). ${
    indicationsText ? `Supports: ${indicationsText}. ` : ''
  }${ingredientNames.length > 0 ? `Key herbs: ${ingredientNames.join(', ')}. ` : ''}100% botanical Unani formulation with COD & Pan-India shipping from Saharanpur.`;

  const productKeywords = [
    remedy.name,
    `Buy ${remedy.name} online`,
    `${remedy.name} price India`,
    `${remedy.name} dosage ingredients`,
    remedy.romanUrduName,
    remedy.urduName,
    remedy.form,
    remedy.categoryName,
    remedy.sku,
    ...(remedy.therapeuticIndications || []),
    ...(remedy.herbalIngredients || []).flatMap((i) => [i.commonName, i.botanicalName].filter(Boolean)),
  ].filter(Boolean);

  return buildPageMetadata({
    title,
    description: description.slice(0, 300),
    path: `/remedy/${remedy.slug}`,
    image: remedy.primaryImage || remedy.images?.[0] || BRAND.defaultOgImagePath,
    keywords: productKeywords,
  });
}

export function buildOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': ['Organization', 'Store', 'LocalBusiness'],
    '@id': `${SITE_URL}/#organization`,
    name: BRAND.name,
    alternateName: ['IFAQA', 'IFAQA Dawakhana', 'IFAQA Herbal Remedies Saharanpur'],
    url: SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: toAbsoluteUrl(BRAND.logoPath),
    },
    image: toAbsoluteUrl(BRAND.defaultOgImagePath),
    description:
      'Authentic Unani and Ayurvedic herbal dispensary in Saharanpur crafting small-batch Majun, Safoof, Sharbat, Arq, Khamira, Raughan, and Marham from whole botanicals with zero steroids.',
    telephone: BRAND.phoneHref,
    email: BRAND.email,
    priceRange: '₹₹',
    currenciesAccepted: 'INR',
    paymentAccepted: 'Cash on Delivery, UPI, Credit Card, Debit Card, Net Banking',
    address: {
      '@type': 'PostalAddress',
      streetAddress: BRAND.addressLine,
      addressLocality: BRAND.city,
      addressRegion: BRAND.state,
      postalCode: BRAND.postalCode,
      addressCountry: BRAND.country,
    },
    openingHours: BRAND.openingHoursSchema,
    areaServed: {
      '@type': 'Country',
      name: 'India',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: BRAND.phoneHref,
      email: BRAND.email,
      contactType: 'customer service',
      areaServed: 'IN',
      availableLanguage: ['English', 'Hindi', 'Urdu'],
    },
  };
}

export function buildWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: BRAND.name,
    description:
      'Shop pure Unani and Ayurvedic herbal remedies online — handcrafted in Saharanpur and delivered across India.',
    publisher: {
      '@id': `${SITE_URL}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_URL}/catalog?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path),
    })),
  };
}

export function buildItemListSchema(
  remedies: HerbalRemedy[],
  listName: string,
  path: string
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: listName,
    url: toAbsoluteUrl(path),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: remedies.length,
      itemListElement: remedies.slice(0, 24).map((remedy, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: toAbsoluteUrl(`/remedy/${remedy.slug}`),
        name: remedy.name,
        image: toAbsoluteUrl(remedy.primaryImage),
      })),
    },
  };
}

export function buildProductSchema(remedy: HerbalRemedy) {
  const imageUrls = Array.from(
    new Set(
      [remedy.primaryImage, ...(remedy.images || [])]
        .filter((u): u is string => Boolean(u && typeof u === 'string'))
        .map((u) => toAbsoluteUrl(u))
    )
  );

  const inStock = remedy.isAvailable !== false && (remedy.stockQuantity ?? 1) > 0;
  const priceValidUntil = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${toAbsoluteUrl(`/remedy/${remedy.slug}`)}#product`,
    name: remedy.name,
    alternateName: [remedy.romanUrduName, remedy.urduName].filter(Boolean),
    sku: remedy.sku || remedy.id,
    mpn: remedy.sku || remedy.id,
    image: imageUrls,
    description: remedy.longDescription || remedy.shortDescription,
    category: remedy.categoryName,
    brand: {
      '@type': 'Brand',
      name: BRAND.name,
    },
    manufacturer: {
      '@id': `${SITE_URL}/#organization`,
    },
    additionalProperty: [
      {
        '@type': 'PropertyValue',
        name: 'Dosage Form',
        value: remedy.form,
      },
      ...(remedy.packaging?.size
        ? [
            {
              '@type': 'PropertyValue',
              name: 'Net Quantity',
              value: remedy.packaging.size,
            },
          ]
        : []),
      ...(remedy.herbalIngredients?.length
        ? [
            {
              '@type': 'PropertyValue',
              name: 'Key Botanicals',
              value: remedy.herbalIngredients.map((i) => i.commonName).join(', '),
            },
          ]
        : []),
    ],
    offers: {
      '@type': 'Offer',
      url: toAbsoluteUrl(`/remedy/${remedy.slug}`),
      priceCurrency: 'INR',
      price: Number(remedy.pricePKR) || 0,
      priceValidUntil,
      itemCondition: 'https://schema.org/NewCondition',
      availability: inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      seller: {
        '@id': `${SITE_URL}/#organization`,
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'IN',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 0,
            maxValue: 1,
            unitCode: 'DAY',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 6,
            unitCode: 'DAY',
          },
        },
      },
    },
  };

  if (remedy.rating > 0 && remedy.reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(remedy.rating.toFixed(1)),
      reviewCount: remedy.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export function buildFaqSchema(
  faqs: ReadonlyArray<{ readonly q: string; readonly a: string }>
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

/**
 * Generates concise llmstxt.org-compliant /llms.txt Markdown summary.
 */
export function buildLlmsTxt(data: StorefrontPayload): string {
  const activeRemedies = data.remedies.filter((r) => r && r.isAvailable !== false);
  const categories = data.categories.filter((c) => c && c.isActive !== false);
  const featured = activeRemedies.filter((r) => r.isFeatured || r.isBestSeller).slice(0, 12);

  const lines: string[] = [
    `# ${BRAND.name}`,
    '',
    `> Authentic Unani and Ayurvedic herbal dispensary based in Saharanpur, Uttar Pradesh, India. We compound small-batch botanical remedies (Majun, Safoof, Sharbat, Arq, Khamira, Raughan, and Marham) from whole dried herbs, seeds, roots, spices, and natural forest honey with zero chemical steroids, artificial colors, or synthetic fillers.`,
    '',
    `- **Canonical Website**: ${SITE_URL}`,
    `- **Complete AI Catalog**: ${SITE_URL}/llms-full.txt`,
    `- **XML Sitemap**: ${SITE_URL}/sitemap.xml`,
    `- **Dispensary Location**: ${BRAND.fullAddress}`,
    `- **Helpline**: ${BRAND.phone} (${BRAND.hoursDisplay})`,
    `- **Support Email**: ${BRAND.email}`,
    `- **Dispatch & Payment**: Dispatched within 24 hours across India; Cash on Delivery (COD) and online payment supported.`,
    '',
    '## Core Storefront Pages',
    '',
    `- [Homepage](${SITE_URL}/): Overview of IFAQA Unani & Ayurvedic formulations, health categories, and bestsellers.`,
    `- [Full Herbal Catalog](${SITE_URL}/catalog): Search and filter all ${activeRemedies.length} herbal remedies by category and dosage form.`,
    `- [About Our Dispensary](${SITE_URL}/about): Saharanpur heritage, 4-stage compounding process, and zero-steroid purity standard.`,
    `- [Contact & FAQs](${SITE_URL}/contact): Customer support desk, transit timelines, dosage help, and frequently asked questions.`,
    `- [Privacy Policy](${SITE_URL}/privacy-policy): Customer order privacy and discreet packaging policy.`,
    '',
    '## Health Categories',
    '',
    ...categories.map(
      (cat) =>
        `- [${cat.name} (${cat.romanName})](${SITE_URL}/catalog/${cat.slug}): ${cat.tagline}`
    ),
    '',
    '## Featured Formulations',
    '',
    ...featured.map(
      (r) =>
        `- [${r.name}](${SITE_URL}/remedy/${r.slug}) (${r.form}, ₹${r.pricePKR} / ${r.packaging?.size || 'pack'}): ${r.shortDescription}`
    ),
    '',
    '## Extended Context',
    '',
    `- For full botanical ingredient tables, therapeutic indications, dosage instructions, packaging sizes, and FAQs for all ${activeRemedies.length} products, read [${SITE_URL}/llms-full.txt](${SITE_URL}/llms-full.txt).`,
    '',
  ];

  return lines.join('\n');
}

/**
 * Generates comprehensive /llms-full.txt Markdown reference for AI search engines and assistants.
 */
export function buildLlmsFullTxt(data: StorefrontPayload): string {
  const activeRemedies = data.remedies.filter((r) => r && r.isAvailable !== false);
  const categories = data.categories.filter((c) => c && c.isActive !== false);

  const lines: string[] = [
    `# ${BRAND.name} — Complete Botanical Catalog & AI Reference`,
    '',
    `> ${BRAND.tagline}. Prepared cleanly in Saharanpur (U.P., India) using classical Unani and Ayurvedic compounding methods with 100% whole botanicals and zero synthetic steroids or artificial coloring.`,
    '',
    '## Brand & Fulfillment Summary',
    '',
    `- **Brand**: ${BRAND.name}`,
    `- **Website**: ${SITE_URL}`,
    `- **Address**: ${BRAND.fullAddress}`,
    `- **Phone**: ${BRAND.phone}`,
    `- **Hours**: ${BRAND.hoursDisplay}`,
    `- **Email**: ${BRAND.email}`,
    `- **Dispatch SLA**: Within 24 business hours from Saharanpur`,
    `- **Delivery Window**: 1–2 business days (North India), 2–4 days (Metro cities), 4–6 days (Remote & hill districts)`,
    `- **Payment Methods**: Cash on Delivery (COD), UPI, Card & Online Bank Transfer`,
    `- **Packaging**: Moisture-locked UV-protective containers with discreet plain outer shipping boxes`,
    `- **Total Active Formulations**: ${activeRemedies.length}`,
    '',
    '## Health Categories',
    '',
    ...categories.map(
      (cat) =>
        `### ${cat.name} (${cat.romanName} / ${cat.urduName})\n- **URL**: ${SITE_URL}/catalog/${cat.slug}\n- **Tagline**: ${cat.tagline}\n- **Overview**: ${cat.description}\n`
    ),
    '## Complete Remedies Index',
    '',
  ];

  for (const r of activeRemedies) {
    const ingredients = (r.herbalIngredients || [])
      .map((i) => `${i.commonName}${i.botanicalName ? ` (*${i.botanicalName}*)` : ''}${i.proportion ? ` — ${i.proportion}` : ''}`)
      .join('; ');
    const indications = (r.therapeuticIndications || []).join(', ');

    lines.push(`### ${r.name}${r.urduName ? ` (${r.urduName})` : ''}`);
    lines.push(`- **URL**: ${SITE_URL}/remedy/${r.slug}`);
    lines.push(`- **SKU**: ${r.sku || r.id}`);
    lines.push(`- **Category**: ${r.categoryName}`);
    lines.push(`- **Dosage Form**: ${r.form}`);
    lines.push(`- **Pack Size & Container**: ${r.packaging?.size || 'Standard'} — ${r.packaging?.containerType || 'Sealed Container'}`);
    lines.push(`- **Price**: ₹${r.pricePKR} INR`);
    lines.push(`- **Availability**: ${r.stockQuantity > 0 ? 'In Stock' : 'Out of Stock'}`);
    lines.push(`- **Summary**: ${r.shortDescription}`);
    if (r.longDescription) lines.push(`- **Traditional Profile**: ${r.longDescription}`);
    if (indications) lines.push(`- **Therapeutic Indications**: ${indications}`);
    if (ingredients) lines.push(`- **Botanical Ingredients**: ${ingredients}`);
    if (r.dosageInstructions) {
      lines.push(
        `- **Dosage**: ${r.dosageInstructions.amount}, ${r.dosageInstructions.timing} (${r.dosageInstructions.anupana})`
      );
      if (r.dosageInstructions.contraindications?.length) {
        lines.push(`- **Precautions**: ${r.dosageInstructions.contraindications.join('; ')}`);
      }
    }
    lines.push('');
  }

  lines.push('## Frequently Asked Questions');
  lines.push('');
  for (const faq of CONTACT_FAQS) {
    lines.push(`### ${faq.q}`);
    lines.push(faq.a);
    lines.push('');
  }

  return lines.join('\n');
}
