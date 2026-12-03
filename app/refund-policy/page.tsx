import type { Metadata } from 'next';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { LegalPolicyConfig, LegalPolicyView } from '@/components/views/LegalPolicyView';

export const metadata: Metadata = buildPageMetadata({
  title: `Refund & Cancellation Policy | ${BRAND.name}`,
  description:
    'Read IFAQA Herbal Remedies transparent order cancellation window, damaged/wrong product replacement guarantee, PayU failed payment auto-reversal, and 5-7 business day refund policy.',
  path: '/refund-policy',
  keywords: [
    'IFAQA Herbal Remedies refund policy',
    'Order cancellation herbal products India',
  ],
});

const REFUND_CONFIG: LegalPolicyConfig = {
  badge: 'Refund & Cancellation Policy',
  title: 'Refund, return & cancellation policy',
  subtitle:
    'Clear rules for pre-dispatch order cancellation, damaged/incorrect parcel replacement, and timely refunds.',
  effectiveDate: 'December 2, 2026',
  overviewTitle: 'Fair & Hygiene-First Policy',
  overviewBody:
    'Every formulation dispatched by IFAQA Herbal Remedies goes through seal and quality verification prior to shipping. Because consumable herbal and topical products are safety- and hygiene-sensitive items, we follow a strict pre-dispatch cancellation and verified transit-defect replacement/refund policy.',
  highlights: [
    { label: 'Pre-Dispatch Cancel', value: '100% Free Before Shipping' },
    { label: 'Defect / Damage Claim', value: 'Within 7 Days of Delivery' },
    { label: 'Refund Processing', value: '5–7 Business Days' },
    { label: 'Prepaid Refund Mode', value: 'Original Payment Source' },
  ],
  clauses: [
    {
      title: '1. Order Cancellation Before Dispatch',
      body: 'You can cancel your order at no charge anytime before our Saharanpur dispensary hands the parcel to the courier partner (typically within 12–24 hours of order placement).',
      bullets: [
        'Call or WhatsApp +91 97298 40336 or email support@ifaqa.in immediately with your Order Number (e.g. IFA2026...) to request cancellation.',
        'For prepaid orders cancelled before dispatch, 100% of the paid amount is initiated back to your original PayU payment source within 24–48 hours.',
        'Once AWB tracking is generated and the shipment is in transit, cancellation is no longer supported.',
      ],
    },
    {
      title: '2. Return & Replacement Eligibility (7-Day Window)',
      body: 'To protect customer safety, opened, unsealed, or partially used bottles/jars cannot be returned for hygiene reasons. We provide a free replacement or 100% refund within 7 calendar days of delivery ONLY when:',
      bullets: [
        'The product arrived with a broken seal, leakage, crushed packaging, or visible transit damage.',
        'An incorrect formulation, wrong weight/pack size, or fewer units than invoiced were delivered.',
        'The delivered item was past its printed expiry date at the time of delivery.',
      ],
    },
    {
      title: '3. Simple Verification Steps',
      body: 'To process a damage or wrong-item claim quickly without inconvenience:',
      bullets: [
        'Raise a request within 7 days of delivery via My Account → Support or email support@ifaqa.in (recommended within 48 hours of receiving the parcel).',
        'Attach clear photos (or a brief unboxing clip) showing the outer shipping label, invoice, and damaged/wrong product.',
        'Claims approved by our quality team qualify for a zero-cost replacement dispatch or full refund as preferred.',
      ],
    },
    {
      title: '4. Non-Returnable Scenarios',
      body: 'Refunds or returns cannot be approved in the following cases:',
      bullets: [
        'Container security seal is broken, opened, or tampered with after intact delivery.',
        'Dissatisfaction with natural herbal aroma, color variation, or personal taste (botanical harvests vary slightly across seasons).',
        'Parcel returned due to incorrect delivery address, unreachable mobile number, or repeated refusal to accept COD delivery.',
      ],
    },
    {
      title: '5. Failed or Duplicate Online Payments (PayU)',
      body: 'If your UPI app, card, or bank account was debited during checkout but the order confirmation shows "Payment Failed" due to network interruption:',
      bullets: [
        'Do not worry — uncaptured funds are never retained by IFAQA Herbal Remedies.',
        'PayU and your issuing bank automatically refund the debited amount directly to your source bank/card account within 5–7 working days.',
        'Contact support@ifaqa.in with your PayU Transaction Reference (`txnid`) if funds do not reflect after 7 working days.',
      ],
    },
    {
      title: '6. Refund Timelines & Settlement Method',
      body: 'Once a cancellation or return refund is approved by our team:',
      bullets: [
        'Prepaid Online Orders (UPI / Cards / Net Banking): Refunded strictly to the original payment method within 5–7 business days.',
        'Cash on Delivery (COD) Orders: Refunded via UPI or NEFT/IMPS bank transfer to the customer’s verified bank details within 5–7 business days of verification.',
        'Return pickup charges for verified transit damage or wrong dispatch are borne 100% by IFAQA Herbal Remedies.',
      ],
    },
  ],
  contactTitle: 'Cancellation & Refund Support Desk',
  contactDesc:
    'Share your Order Number (`IFA...`) with our team for immediate assistance on cancellations, replacements, or refund tracking:',
};

export default function RefundPolicyPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Refund & Cancellation Policy', path: '/refund-policy' },
        ])}
      />
      <LegalPolicyView config={REFUND_CONFIG} />
    </>
  );
}
