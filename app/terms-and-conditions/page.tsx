import type { Metadata } from 'next';
import {
  BRAND,
  buildBreadcrumbSchema,
  buildPageMetadata,
} from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { LegalPolicyConfig, LegalPolicyView } from '@/components/views/LegalPolicyView';

export const metadata: Metadata = buildPageMetadata({
  title: `Terms & Conditions | ${BRAND.name}`,
  description:
    'Read the Terms and Conditions governing website access, Unani & herbal wellness orders, INR payments, pricing, intellectual property, and legal jurisdiction for IFAQA Herbal Remedies.',
  path: '/terms-and-conditions',
  keywords: [
    'IFAQA Herbal Remedies terms and conditions',
    'IFAQA legal terms India',
  ],
});

const TERMS_CONFIG: LegalPolicyConfig = {
  badge: 'Terms & Conditions',
  title: 'Terms and conditions of use & sale',
  subtitle:
    'Please read these terms carefully before browsing or placing an order on https://ifaqa.in.',
  effectiveDate: 'December 2, 2026',
  overviewTitle: 'Agreement & Regulatory Scope',
  overviewBody:
    'This website (https://ifaqa.in) is owned and operated by IFAQA Herbal Remedies ("IFAQA", "we", "us", or "our"), located at Near Mandi Wali Masjid, Bartha Kayasth Pather, Saharanpur - 247231, Uttar Pradesh, India. By accessing this storefront or purchasing any product, you agree to be bound by these Terms & Conditions, our Privacy Policy, Refund & Cancellation Policy, and Shipping & Delivery Policy in accordance with the Indian Contract Act, 1872, Information Technology Act, 2000, and Consumer Protection (E-Commerce) Rules, 2020.',
  highlights: [
    { label: 'Governing Law', value: 'Laws of India' },
    { label: 'Jurisdiction', value: 'Saharanpur, Uttar Pradesh' },
    { label: 'Payment Currency', value: 'INR (₹) via PayU / COD' },
    { label: 'Support Response', value: 'Within 48 Business Hours' },
  ],
  clauses: [
    {
      title: '1. User Eligibility & Account Responsibility',
      body: 'Orders may only be placed by individuals who are at least 18 years of age and legally competent to contract under the Indian Contract Act, 1872.',
      bullets: [
        'You agree to provide accurate name, mobile number, and complete delivery PIN/address details at checkout.',
        'OTP login sessions are strictly personal; you are responsible for maintaining confidentiality of your device and account.',
      ],
    },
    {
      title: '2. Botanical Product & Wellness Disclaimer',
      body: 'IFAQA Herbal Remedies offers classical Unani and botanical wellness formulations prepared using traditional herbal ingredients.',
      bullets: [
        'Information on product pages is educational and traditional; it does not replace diagnosis or emergency treatment from a qualified healthcare practitioner.',
        'Always review listed botanical ingredients and contraindications (such as pregnancy, lactation, hypertension, diabetes, or allergies) before consumption.',
        'Do not exceed recommended dosage printed on the container label unless advised by a qualified Hakeem or physician.',
      ],
    },
    {
      title: '3. Pricing, Taxes & Delivery Charges',
      body: 'All retail prices on our Indian storefront are listed transparently in Indian Rupees (INR ₹) inclusive of applicable statutory taxes unless stated otherwise.',
      bullets: [
        'Applicable Pan-India delivery fee (FREE delivery or fixed product courier fee) is clearly displayed on every product page, cart summary, and checkout summary prior to order confirmation.',
        'All online payments through PayU (UPI, Credit/Debit Cards, Net Banking) are billed exclusively in INR (₹).',
        'We reserve the right to update product pricing or stock availability at any time without prior notice; confirmed orders retain the price billed at checkout.',
      ],
    },
    {
      title: '4. Order Acceptance, Fraud Checks & Cancellations',
      body: 'Submitting an order constitutes an offer to purchase, which is accepted once payment verification completes or COD confirmation is issued.',
      bullets: [
        'We may cancel an order and issue a full refund for prepaid transactions if an item is out of stock, an address is unserviceable, or automated security checks flag an anomalous transaction.',
        'Customers may cancel orders prior to dispatch as detailed in our Refund & Cancellation Policy.',
      ],
    },
    {
      title: '5. Online Payments & Gateway Security',
      body: 'Prepaid transactions are processed securely through PayU India encrypted hosted checkout.',
      bullets: [
        'IFAQA never collects or stores your full debit/credit card numbers, CVV, UPI PIN, or net banking passwords.',
        'In the event of a bank debit where gateway confirmation fails, the order is marked incomplete and PayU/issuing bank reverses funds per standard banking cycles (5–7 working days).',
      ],
    },
    {
      title: '6. Intellectual Property Rights',
      body: 'All content published on https://ifaqa.in — including logos, branding, product photography, formulation descriptions, Urdu typography layouts, and code — belongs exclusively to IFAQA Herbal Remedies.',
      bullets: [
        'No trademark, product image, or editorial text may be copied, scraped, resold, or used commercially without prior written consent.',
      ],
    },
    {
      title: '7. Limitation of Liability & Force Majeure',
      body: 'To the fullest extent permitted by applicable Indian law, IFAQA’s maximum aggregate liability arising from any order shall not exceed the actual invoice amount paid for that specific order.',
      bullets: [
        'We are not liable for indirect/consequential losses or transit delays caused by natural calamities, government restrictions, strikes, or courier network disruptions beyond reasonable control.',
      ],
    },
    {
      title: '8. Governing Law & Grievance Redressal',
      body: 'These Terms are governed by and construed strictly in accordance with the laws of the Republic of India.',
      bullets: [
        'All disputes arising out of transactions on https://ifaqa.in are subject to the exclusive jurisdiction of competent courts in Saharanpur, Uttar Pradesh.',
        'Grievance Officer complaints may be sent to support@ifaqa.in or +91 97298 40336 (Mon–Sat, 9:00 AM–8:00 PM IST).',
      ],
    },
  ],
  contactTitle: 'Grievance Redressal & Merchant Verification',
  contactDesc:
    'In compliance with the Consumer Protection (E-Commerce) Rules, 2020 and IT Rules, our appointed contact desk acknowledges complaints within 48 hours:',
};

export default function TermsAndConditionsPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Terms & Conditions', path: '/terms-and-conditions' },
        ])}
      />
      <LegalPolicyView config={TERMS_CONFIG} />
    </>
  );
}
