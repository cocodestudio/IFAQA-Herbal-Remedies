import type { Metadata } from 'next';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { LegalPolicyConfig, LegalPolicyView } from '@/components/views/LegalPolicyView';

export const metadata: Metadata = buildPageMetadata({
  title: `Shipping & Delivery Policy | ${BRAND.name}`,
  description:
    'Learn about IFAQA Herbal Remedies dispatch timelines from Saharanpur (U.P.), Pan-India courier partners, free & per-product shipping charges, COD availability, and discreet tamper-sealed packaging.',
  path: '/shipping-policy',
  keywords: [
    'IFAQA Herbal Remedies shipping policy',
    'Pan India herbal delivery timeline',
  ],
});

const SHIPPING_CONFIG: LegalPolicyConfig = {
  badge: 'Shipping & Delivery Policy',
  title: 'Shipping & Pan-India delivery policy',
  subtitle:
    'Transparent dispatch times, courier coverage, shipping charges, and tamper-evident packaging standards.',
  effectiveDate: 'December 2, 2026',
  overviewTitle: 'Dispatch from Saharanpur Across India',
  overviewBody:
    'All formulations ordered on https://ifaqa.in are packed and dispatched directly from our facility at Bartha Kayasth Pather, Saharanpur - 247231, Uttar Pradesh, India. We ship across India using trusted national courier networks with full order tracking.',
  highlights: [
    { label: 'Dispatch Time', value: '24–48 Hours (Mon–Sat)' },
    { label: 'Metro Delivery', value: '3–5 Business Days' },
    { label: 'North India / NCR', value: '2–4 Business Days' },
    { label: 'Packaging', value: 'Discreet & Tamper-Sealed' },
  ],
  clauses: [
    {
      title: '1. Order Processing & Dispatch Window',
      body: 'Confirmed prepaid orders and verified Cash on Delivery (COD) orders are packed and handed to courier partners cleanly within 1–2 business days (24–48 hours).',
      bullets: [
        'Orders placed before 2:00 PM IST on working days (Monday–Saturday) are prioritized for same-day or next-day dispatch.',
        'Orders placed on Sundays or national/gazetted holidays are processed on the next working day.',
      ],
    },
    {
      title: '2. Estimated Pan-India Delivery Timelines',
      body: 'Once dispatched from Saharanpur, typical courier delivery timelines across India are:',
      bullets: [
        'Uttar Pradesh, Delhi NCR, Haryana, Punjab, Uttarakhand: 2–4 business days.',
        'Major Metro Cities (Mumbai, Bengaluru, Hyderabad, Chennai, Pune, Ahmedabad, Kolkata): 3–5 business days.',
        'Rest of India, North-East & Remote/Rural PIN Codes: 5–8 business days depending on local India Post / courier reach.',
      ],
    },
    {
      title: '3. Shipping Charges & Free Delivery',
      body: 'Shipping fees are displayed clearly before you enter payment details — with zero surprise fees at checkout:',
      bullets: [
        'Products marked "FREE delivery" ship anywhere across serviceable Indian PIN codes at ₹0 delivery cost.',
        'Products carrying a fixed domestic shipping fee (e.g. ₹40) show that exact fee on the product card, product page, cart, and order summary.',
        'If your cart contains multiple products, the order applies at most the single highest configured item delivery fee (never multiplied per bottle/jar).',
      ],
    },
    {
      title: '4. Courier Partners & Shipment Tracking',
      body: 'We dispatch parcels through verified logistics partners based on fastest serviceability to your PIN code:',
      bullets: [
        'Primary carriers: Delhivery, BlueDart, DTDC, and India Post Speed Post (for remote PIN codes).',
        'Once shipped, your Air Waybill (AWB) tracking number and courier name appear in My Account → Orders and are shared via notification.',
      ],
    },
    {
      title: '5. Discreet, Tamper-Evident Packaging',
      body: 'Every herbal glass jar, syrup bottle, or powder tin is protected against moisture, breakage, and privacy intrusion:',
      bullets: [
        'Containers are individually sealed and cushioned inside sturdy protective cartons.',
        'Parcels ship in plain discreet outer packaging — product health indications are never printed on the outer courier shipping label.',
        'If you notice a torn outer carton or broken tamper tape upon arrival, please refuse delivery or record a quick unboxing photo and contact support@ifaqa.in.',
      ],
    },
    {
      title: '6. Cash on Delivery (COD) & Failed Delivery Attempts',
      body: 'Cash on Delivery is supported on serviceable Indian PIN codes alongside instant online payments.',
      bullets: [
        'Couriers typically make up to 3 delivery attempts; please ensure your phone number is reachable to receive OTP/delivery calls.',
        'Shipments returned to Saharanpur (RTO) due to incorrect address or repeated unavailability may incur standard courier re-dispatch charges.',
      ],
    },
  ],
  contactTitle: 'Shipping & Tracking Assistance',
  contactDesc:
    'If your parcel is delayed beyond estimated timelines or needs an address correction before dispatch, contact our dispatch desk:',
};

export default function ShippingPolicyPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Shipping & Delivery Policy', path: '/shipping-policy' },
        ])}
      />
      <LegalPolicyView config={SHIPPING_CONFIG} />
    </>
  );
}
