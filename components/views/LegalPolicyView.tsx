'use client';

import React from 'react';
import Link from 'next/link';
import { Button3D } from '@/components/ui/Button3D';
import { ArrowRight, CheckCircle2 } from 'lucide-react';

export interface PolicyClause {
  title: string;
  body: string;
  bullets?: string[];
}

export interface LegalPolicyConfig {
  badge: string;
  title: string;
  subtitle: string;
  effectiveDate: string;
  overviewTitle: string;
  overviewBody: string;
  highlights?: Array<{ label: string; value: string }>;
  clauses: PolicyClause[];
  contactTitle: string;
  contactDesc: string;
}

export function LegalPolicyView({ config }: { config: LegalPolicyConfig }) {
  return (
    <div className="min-h-screen bg-ifaqa-linen select-none pb-20 w-full font-sans">
      <section className="w-full border-b border-ifaqa-plum/10 bg-ifaqa-linen py-10 md:py-16 px-4 sm:px-6 lg:px-10">
        <div className="max-w-[1440px] mx-auto space-y-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#5A6962]">
            <Link href="/" className="hover:text-ifaqa-plum transition-colors">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-ifaqa-plum font-medium">{config.badge}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-mono px-2.5 py-1 rounded-md bg-ifaqa-cashmere text-ifaqa-plum border border-ifaqa-plum/10">
              Effective: {config.effectiveDate}
            </span>
          </div>
          <h1 className="font-serif font-normal text-3xl sm:text-5xl text-ifaqa-plum leading-tight">
            {config.title}
          </h1>
          <p className="text-base sm:text-lg text-[#3E524A] leading-relaxed max-w-3xl">
            {config.subtitle}
          </p>
        </div>
      </section>

      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12 md:py-16 space-y-10">
        {/* Overview */}
        <div className="p-6 sm:p-8 rounded-2xl bg-white border border-ifaqa-plum/10 shadow-luxury-card space-y-4">
          <h2 className="font-serif font-normal text-2xl text-ifaqa-plum">
            {config.overviewTitle}
          </h2>
          <p className="text-sm sm:text-base text-[#3E524A] leading-relaxed max-w-4xl">
            {config.overviewBody}
          </p>

          {config.highlights && config.highlights.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              {config.highlights.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10"
                >
                  <span className="text-[11px] uppercase tracking-wider text-[#5A6962] block">
                    {item.label}
                  </span>
                  <span className="text-sm font-semibold text-ifaqa-plum block mt-0.5">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Legal Clauses Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {config.clauses.map((clause, idx) => (
            <article
              key={idx}
              className="p-6 rounded-xl bg-white border border-ifaqa-plum/10 space-y-3"
            >
              <h3 className="text-base font-semibold text-ifaqa-plum">
                {clause.title}
              </h3>
              <p className="text-sm text-[#3E524A] leading-relaxed">
                {clause.body}
              </p>
              {clause.bullets && clause.bullets.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {clause.bullets.map((bullet, bIdx) => (
                    <li
                      key={bIdx}
                      className="flex items-start gap-2 text-xs sm:text-sm text-[#5A6962] leading-relaxed"
                    >
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[#165A45] shrink-0 mt-1"
                        strokeWidth={1.75}
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>

        {/* Grievance & Merchant Details */}
        <div className="p-6 sm:p-8 rounded-2xl bg-ifaqa-cashmere border border-ifaqa-plum/10 space-y-4">
          <h3 className="font-serif font-normal text-2xl text-ifaqa-plum">
            {config.contactTitle}
          </h3>
          <p className="text-sm text-[#3E524A] leading-relaxed max-w-3xl">
            {config.contactDesc}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-sm">
            <div className="p-4 rounded-xl bg-white border border-ifaqa-plum/10">
              <span className="text-xs text-[#5A6962] block">Registered Merchant & Address</span>
              <span className="font-medium text-ifaqa-plum block mt-1">
                IFAQA Herbal Remedies, Near Mandi Wali Masjid, Bartha Kayasth Pather, Saharanpur - 247231 (U.P.), India
              </span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-ifaqa-plum/10">
              <span className="text-xs text-[#5A6962] block">Customer & Grievance Email</span>
              <a
                href="mailto:support@ifaqa.in"
                dir="ltr"
                className="font-mono text-ifaqa-plum hover:underline block mt-1 break-all"
              >
                support@ifaqa.in
              </a>
              <span className="text-xs text-[#5A6962] block mt-1">
                Ack within 48 hrs · Resolution within 30 days
              </span>
            </div>
            <div className="p-4 rounded-xl bg-white border border-ifaqa-plum/10">
              <span className="text-xs text-[#5A6962] block">Customer Helpline (Mon–Sat, 9 AM–8 PM IST)</span>
              <a
                href="tel:+919729840336"
                dir="ltr"
                className="font-mono text-ifaqa-plum hover:underline block mt-1 tabular-nums"
              >
                +91 97298 40336
              </a>
            </div>
          </div>
        </div>

        {/* Related Policies & Action Strip */}
        <div className="p-6 sm:p-10 rounded-2xl bg-white border border-ifaqa-plum/10 flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center lg:text-start">
            <h4 className="font-serif font-normal text-2xl text-ifaqa-plum">
              Need help with an order, return, or delivery?
            </h4>
            <p className="text-sm text-[#5A6962]">
              Reach our Saharanpur support desk or review our other legal policies.
            </p>
            <div className="flex flex-wrap justify-center lg:justify-start gap-4 pt-1 text-xs font-medium text-[#165A45]">
              <Link href="/terms-and-conditions" className="hover:underline">
                Terms &amp; Conditions
              </Link>
              <Link href="/refund-policy" className="hover:underline">
                Refund &amp; Cancellation Policy
              </Link>
              <Link href="/shipping-policy" className="hover:underline">
                Shipping &amp; Delivery Policy
              </Link>
              <Link href="/privacy-policy" className="hover:underline">
                Privacy Policy
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link href="/contact">
              <Button3D variant="primary" size="md">
                <span>Contact support</span>
                <ArrowRight className="w-4 h-4 ms-2" strokeWidth={1.5} />
              </Button3D>
            </Link>
            <Link href="/catalog">
              <Button3D variant="outline" size="md">
                Browse products
              </Button3D>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
