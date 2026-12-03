'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Check,
  Clock,
  Copy,
  Download,
  Leaf,
  LifeBuoy,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { AccountShell } from '@/components/account/AccountShell';
import { useAuth } from '@/context/AuthContext';
import { getCustomerOrders, getOrderById } from '@/lib/orders-service';
import { getRemedies } from '@/lib/remedies-service';
import { downloadOrderInvoicePdf } from '@/lib/invoice-pdf';
import {
  createReturnRequest,
  evaluateItemReturnEligibility,
  evaluateOrderReturnEligibility,
  getCustomerReturnRequests,
} from '@/lib/returns-service';
import {
  CustomerOrder,
  HerbalRemedy,
  ReturnRequestRecord,
  ReturnRequestType,
} from '@/lib/types';
import { formatPriceINR, formatPriceUSD } from '@/lib/formatters';

const REASON_OPTIONS = [
  'Damaged or leaked packaging upon arrival',
  'Wrong formulation or pack size received',
  'Seal broken or tampered container',
  'Missing items or incorrect quantity',
  'Quality or formulation concern',
  'Other reason (specified below)',
];

export default function OrderReturnRequestPage() {
  const params = useParams();
  const router = useRouter();
  const rawOrderId = params?.id as string;
  const orderId = rawOrderId ? decodeURIComponent(rawOrderId) : '';
  const { user } = useAuth();

  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [remediesMap, setRemediesMap] = useState<Map<string, HerbalRemedy>>(
    new Map()
  );
  const [existingRequests, setExistingRequests] = useState<
    ReturnRequestRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [requestType, setRequestType] =
    useState<ReturnRequestType>('replacement');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reason, setReason] = useState<string>(REASON_OPTIONS[0]);
  const [customerNote, setCustomerNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] =
    useState<ReturnRequestRecord | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleCopyRef = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadPdf = async () => {
    if (!order) return;
    setDownloadingPdf(true);
    try {
      await downloadOrderInvoicePdf(order);
    } finally {
      setDownloadingPdf(false);
    }
  };

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user || !orderId) {
        if (active) setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);

      try {
        const [customerOrders, directOrder, liveRemedies, pastReturns] =
          await Promise.all([
            getCustomerOrders(user.uid, user.phoneNumber),
            getOrderById(orderId).catch(() => null),
            getRemedies(true).catch(() => []),
            getCustomerReturnRequests(user.uid),
          ]);

        if (!active) return;

        const foundOrder =
          customerOrders.find(
            (o) => o.id === orderId || o.orderNumber === orderId
          ) || directOrder;

        if (!foundOrder) {
          setError('We could not find this order under your account.');
          setLoading(false);
          return;
        }

        const rMap = new Map<string, HerbalRemedy>();
        for (const r of liveRemedies) {
          if (r?.id) rMap.set(r.id, r);
        }

        setOrder(foundOrder);
        setRemediesMap(rMap);
        setExistingRequests(pastReturns);

        const orderElig = evaluateOrderReturnEligibility(
          foundOrder,
          rMap,
          pastReturns
        );
        const initialType: ReturnRequestType = orderElig.canReplace
          ? 'replacement'
          : 'return';
        setRequestType(initialType);

        const defaultItems = foundOrder.items
          .filter((item) => {
            const itemElig = evaluateItemReturnEligibility(
              foundOrder,
              item,
              rMap.get(item.remedyId),
              pastReturns
            );
            return initialType === 'replacement'
              ? itemElig.canReplaceNow
              : itemElig.canReturnNow;
          })
          .map((i) => i.remedyId);
        setSelectedIds(defaultItems);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load order details.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user, orderId]);

  const orderEligibility = useMemo(() => {
    if (!order) {
      return {
        canRequest: false,
        canReturn: false,
        canReplace: false,
        maxDaysRemaining: 0,
        eligibleItemsCount: 0,
      };
    }
    return evaluateOrderReturnEligibility(order, remediesMap, existingRequests);
  }, [order, remediesMap, existingRequests]);

  const switchRequestType = (nextType: ReturnRequestType) => {
    if (!order) return;
    setRequestType(nextType);
    const matching = order.items
      .filter((item) => {
        const elig = evaluateItemReturnEligibility(
          order,
          item,
          remediesMap.get(item.remedyId),
          existingRequests
        );
        return nextType === 'replacement'
          ? elig.canReplaceNow
          : elig.canReturnNow;
      })
      .map((i) => i.remedyId);
    setSelectedIds(matching);
    setSubmitError(null);
  };

  const selectedItemsTotal = useMemo(() => {
    if (!order) return 0;
    return order.items
      .filter((i) => selectedIds.includes(i.remedyId))
      .reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  }, [order, selectedIds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;

    const chosenItems = order.items
      .filter((item) => {
        if (!selectedIds.includes(item.remedyId)) return false;
        const elig = evaluateItemReturnEligibility(
          order,
          item,
          remediesMap.get(item.remedyId),
          existingRequests
        );
        return requestType === 'replacement'
          ? elig.canReplaceNow
          : elig.canReturnNow;
      })
      .map((i) => ({
        remedyId: i.remedyId,
        sku: i.sku,
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      }));

    if (chosenItems.length === 0) {
      setSubmitError('Please select at least one eligible product to continue.');
      return;
    }

    if (!customerNote.trim() && reason === REASON_OPTIONS[REASON_OPTIONS.length - 1]) {
      setSubmitError('Please write a brief explanation in the details box.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createReturnRequest({
        order,
        type: requestType,
        items: chosenItems,
        reason,
        customerNote,
      });
      setSubmittedRecord(created);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your request right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccountShell
      title="Return & Replacement Request"
      subtitle="Select eligible formulations from your delivered order, share your reason, and track review stages."
    >
      <div>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#5A6962] hover:text-ifaqa-plum transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.6} />
          <span>Back to My Orders</span>
        </Link>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-ifaqa-plum/10 p-10 text-center space-y-3 shadow-luxury-card">
          <Loader2 className="w-7 h-7 animate-spin text-ifaqa-plum mx-auto" />
          <p className="text-sm text-[#5A6962]">
            Verifying return &amp; replacement eligibility...
          </p>
        </div>
      ) : error || !order ? (
        <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-4 shadow-luxury-card">
          <AlertCircle className="w-8 h-8 text-red-700 mx-auto" />
          <div className="space-y-1">
            <h2 className="font-serif text-xl text-ifaqa-plum">
              Order Unavailable
            </h2>
            <p className="text-sm text-[#5A6962]">
              {error || 'Unable to locate this order.'}
            </p>
          </div>
          <Link
            href="/account/orders"
            className="inline-flex items-center h-10 px-5 rounded-lg bg-ifaqa-plum text-ifaqa-linen text-xs font-medium hover:bg-ifaqa-blackberry transition-colors"
          >
            Return to My Orders
          </Link>
        </div>
      ) : submittedRecord ? (
        <div className="space-y-5 w-full">
          <style
            dangerouslySetInnerHTML={{
              __html: `
                @keyframes ifaqaFadeSlideUp {
                  0% { opacity: 0; transform: translateY(12px) scale(0.99); }
                  100% { opacity: 1; transform: translateY(0) scale(1); }
                }
                @keyframes ifaqaSealPop {
                  0% { opacity: 0; transform: scale(0.84); }
                  100% { opacity: 1; transform: scale(1); }
                }
                @keyframes ifaqaCheckDraw {
                  0% { stroke-dashoffset: 36; }
                  100% { stroke-dashoffset: 0; }
                }
                @keyframes ifaqaRingHalo {
                  0% { opacity: 0.55; transform: scale(0.95); }
                  100% { opacity: 0; transform: scale(1.45); }
                }
                .ifaqa-stagger-1 {
                  animation: ifaqaFadeSlideUp 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
                }
                .ifaqa-stagger-2 {
                  animation: ifaqaFadeSlideUp 460ms cubic-bezier(0.22, 1, 0.36, 1) 75ms both;
                }
                .ifaqa-stagger-3 {
                  animation: ifaqaFadeSlideUp 480ms cubic-bezier(0.22, 1, 0.36, 1) 140ms both;
                }
                .ifaqa-seal-anim {
                  animation: ifaqaSealPop 420ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both;
                }
                .ifaqa-check-path {
                  stroke-dasharray: 36;
                  stroke-dashoffset: 0;
                  animation: ifaqaCheckDraw 420ms cubic-bezier(0.22, 1, 0.36, 1) 180ms backwards;
                }
                .ifaqa-ring-halo {
                  animation: ifaqaRingHalo 1200ms cubic-bezier(0.22, 1, 0.36, 1) 180ms 1 both;
                }
                @media (prefers-reduced-motion: reduce) {
                  .ifaqa-stagger-1, .ifaqa-stagger-2, .ifaqa-stagger-3, .ifaqa-seal-anim, .ifaqa-check-path, .ifaqa-ring-halo {
                    animation: none !important;
                  }
                }
              `,
            }}
          />

          {/* Full-Width Botanical Confirmation Hero Card */}
          <section className="ifaqa-stagger-1 relative overflow-hidden rounded-2xl border border-[#165A45]/20 bg-[#0B2D22] text-ifaqa-linen shadow-luxury-card">
            <div className="h-1 w-full bg-gradient-to-r from-[#C7A35D]/70 via-[#E8D5AE] to-[#C7A35D]/70" />
            <div className="p-6 sm:p-8 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                {/* Animated Botanical Check Seal */}
                <div className="relative w-16 h-16 shrink-0 flex items-center justify-center ifaqa-seal-anim">
                  <span className="ifaqa-ring-halo absolute inset-0 rounded-2xl border border-[#DFBA73]/60 pointer-events-none" />
                  <div className="w-16 h-16 rounded-2xl bg-[#165A45] border border-[#DFBA73]/40 flex items-center justify-center shadow-inner">
                    <svg
                      viewBox="0 0 32 32"
                      className="w-8 h-8 text-[#F4E9D2]"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M7 16.5L13.2 22.5L25 10"
                        stroke="currentColor"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="ifaqa-check-path"
                      />
                    </svg>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyRef(submittedRecord.requestNumber)}
                      title="Copy request reference"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 font-mono text-xs font-semibold text-[#F4E9D2] transition-colors active:scale-[0.97]"
                    >
                      <span>{submittedRecord.requestNumber}</span>
                      {copiedRef ? (
                        <Check className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <Copy className="w-3 h-3 text-white/70" />
                      )}
                    </button>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-300/25 text-[11px] font-medium text-emerald-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                      Submitted · Pending Desk Review
                    </span>
                  </div>

                  <h2 className="font-serif text-2xl sm:text-3xl text-white tracking-tight leading-snug">
                    {submittedRecord.type === 'replacement'
                      ? 'Replacement Request Confirmed'
                      : 'Return Request Confirmed'}
                  </h2>
                  <p className="text-xs sm:text-sm text-ifaqa-linen/80 max-w-2xl leading-relaxed">
                    Received by our Saharanpur dispensary desk for Order{' '}
                    <span className="font-mono font-semibold text-white">
                      #{order.orderNumber}
                    </span>{' '}
                    on{' '}
                    {new Date(submittedRecord.createdAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    . Every stage update syncs live in My Orders.
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf}
                  className="h-10 px-4 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-all active:scale-[0.98] inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {downloadingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                  )}
                  <span>Invoice PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/account/orders')}
                  className="h-10 px-5 rounded-xl bg-[#F4E9D2] hover:bg-white text-[#0B2D22] text-xs font-semibold transition-all active:scale-[0.98] inline-flex items-center gap-2 shadow-xs"
                >
                  <span>Track Live in My Orders</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.8} />
                </button>
              </div>
            </div>
          </section>

          {/* Two-Column Full-Width Structured Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left 7 Columns: Live 6-Stage Pipeline + Formulations */}
            <div className="lg:col-span-7 space-y-5 ifaqa-stagger-2">
              {/* Stage Progression Preview */}
              <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
                <div className="flex items-center justify-between border-b border-ifaqa-plum/10 pb-3">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider font-mono text-[#5A6962]">
                      What Happens Next
                    </span>
                    <h3 className="font-serif text-xl text-ifaqa-plum">
                      {submittedRecord.type === 'replacement'
                        ? 'Replacement Resolution Pipeline'
                        : 'Return & Refund Pipeline'}
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-ifaqa-cashmere text-ifaqa-plum">
                    Stage 1 of 6
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      step: '01',
                      title: 'Request Logged',
                      desc: 'Saved to dispensary queue',
                      active: true,
                    },
                    {
                      step: '02',
                      title: 'Desk Review',
                      desc: 'Verified within 24 hrs',
                      active: false,
                    },
                    {
                      step: '03',
                      title: 'Approved',
                      desc: 'Resolution authorized',
                      active: false,
                    },
                    {
                      step: '04',
                      title: 'Pickup Scheduled',
                      desc: 'Courier slot & AWB shared',
                      active: false,
                    },
                    {
                      step: '05',
                      title: 'Picked Up',
                      desc: 'Package collected & checked',
                      active: false,
                    },
                    {
                      step: '06',
                      title:
                        submittedRecord.type === 'replacement'
                          ? 'Replacement Shipped'
                          : 'Refund Issued',
                      desc:
                        submittedRecord.type === 'replacement'
                          ? 'Fresh unit dispatched'
                          : 'Credited to source / UPI',
                      active: false,
                    },
                  ].map((st) => (
                    <div
                      key={st.step}
                      className={`p-3 rounded-xl border transition-colors ${
                        st.active
                          ? 'border-[#165A45]/35 bg-[#E8F3EE]/70'
                          : 'border-ifaqa-plum/10 bg-ifaqa-linen/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            st.active ? 'text-[#165A45]' : 'text-[#5A6962]'
                          }`}
                        >
                          STEP {st.step}
                        </span>
                        {st.active && (
                          <span className="w-2 h-2 rounded-full bg-[#165A45]" />
                        )}
                      </div>
                      <div
                        className={`text-xs font-semibold ${
                          st.active ? 'text-[#0B2D22]' : 'text-ifaqa-plum'
                        }`}
                      >
                        {st.title}
                      </div>
                      <div className="text-[11px] text-[#5A6962] mt-0.5 leading-snug">
                        {st.desc}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Formulations Included */}
              <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
                <div className="flex items-center justify-between border-b border-ifaqa-plum/10 pb-3">
                  <h3 className="font-serif text-xl text-ifaqa-plum flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#5A6962]" strokeWidth={1.6} />
                    <span>Formulations in This Request</span>
                  </h3>
                  <span className="font-mono text-xs text-[#5A6962]">
                    {submittedRecord.items.length} item
                    {submittedRecord.items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="divide-y divide-ifaqa-plum/10">
                  {submittedRecord.items.map((item) => {
                    const origItem = order.items.find(
                      (oi) => oi.remedyId === item.remedyId
                    );
                    return (
                      <div
                        key={item.remedyId}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-12 h-12 rounded-lg bg-white border border-ifaqa-plum/10 shrink-0 overflow-hidden flex items-center justify-center">
                            {origItem?.image ? (
                              <Image
                                src={origItem.image}
                                alt={item.name}
                                fill
                                sizes="48px"
                                className="object-contain p-1"
                              />
                            ) : (
                              <Leaf className="w-4 h-4 text-[#5A6962]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-ifaqa-plum truncate">
                              {item.name}
                            </div>
                            <div className="text-xs font-mono text-[#5A6962]">
                              Qty: {item.quantity} · SKU: {item.sku}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-semibold text-ifaqa-plum shrink-0">
                          {order.currency === 'USD'
                            ? formatPriceUSD(item.unitPrice * item.quantity)
                            : formatPriceINR(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-ifaqa-plum/10 flex items-center justify-between text-sm">
                  <span className="font-medium text-[#5A6962]">
                    {submittedRecord.type === 'replacement'
                      ? 'Total Replacement Value'
                      : 'Total Refund Amount'}
                  </span>
                  <span className="font-mono text-base font-bold text-ifaqa-plum">
                    {order.currency === 'USD'
                      ? formatPriceUSD(submittedRecord.refundAmount)
                      : formatPriceINR(submittedRecord.refundAmount)}
                  </span>
                </div>
              </section>
            </div>

            {/* Right 5 Columns: Reason Recap + Pickup Address + Support */}
            <div className="lg:col-span-5 space-y-5 ifaqa-stagger-3">
              <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
                <div className="border-b border-ifaqa-plum/10 pb-3">
                  <span className="text-[11px] uppercase tracking-wider font-mono text-[#5A6962]">
                    Request Record
                  </span>
                  <h3 className="font-serif text-xl text-ifaqa-plum">
                    Submitted Details
                  </h3>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5A6962]">Resolution Type</span>
                      <span className="font-semibold text-ifaqa-plum capitalize">
                        {submittedRecord.type === 'replacement'
                          ? 'Replacement'
                          : 'Return for Refund'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5A6962]">Order Reference</span>
                      <span className="font-mono font-semibold text-ifaqa-plum">
                        #{order.orderNumber}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-ifaqa-plum/10">
                      <span className="text-[#5A6962] block mb-0.5">
                        Selected Reason
                      </span>
                      <span className="font-medium text-ifaqa-plum leading-snug block">
                        {submittedRecord.reason}
                      </span>
                    </div>
                    {submittedRecord.customerNote && (
                      <div className="pt-1.5 border-t border-ifaqa-plum/10">
                        <span className="text-[#5A6962] block mb-0.5">
                          Your Note
                        </span>
                        <p className="text-[#3E524A] italic leading-relaxed">
                          &ldquo;{submittedRecord.customerNote}&rdquo;
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Pickup / Return Address */}
                  <div className="p-3.5 rounded-xl bg-white border border-ifaqa-plum/10 space-y-1.5">
                    <span className="font-semibold text-ifaqa-plum flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#5A6962]" strokeWidth={1.6} />
                      Pickup &amp; Delivery Address
                    </span>
                    <p className="text-[#5A6962] leading-relaxed">
                      <span className="text-ifaqa-plum font-medium block">
                        {order.shippingAddress.recipientName || order.customerName}
                      </span>
                      {order.shippingAddress.streetAddress}
                      {order.shippingAddress.apartmentSuite
                        ? `, ${order.shippingAddress.apartmentSuite}`
                        : ''}
                      <br />
                      {order.shippingAddress.city}, {order.shippingAddress.stateProvince} -{' '}
                      {order.shippingAddress.postalCode}
                      <br />
                      <span className="font-mono text-ifaqa-plum">
                        Ph: {order.customerPhone}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-ifaqa-plum/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#5A6962] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#165A45]" />
                    Dispensary Care Desk
                  </span>
                  <Link
                    href={`/account/support?order=${encodeURIComponent(order.orderNumber)}`}
                    className="inline-flex items-center gap-1.5 font-medium text-ifaqa-plum hover:underline"
                  >
                    <LifeBuoy className="w-3.5 h-3.5 text-[#5A6962]" />
                    <span>Need urgent assistance?</span>
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : !orderEligibility.canRequest ? (
        <div className="bg-white rounded-2xl border border-ifaqa-plum/10 p-8 sm:p-10 text-center space-y-4 shadow-luxury-card">
          <div className="w-12 h-12 rounded-xl bg-ifaqa-cashmere text-[#5A6962] flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl text-ifaqa-plum">
              Return / Replacement Window Closed
            </h2>
            <p className="text-sm text-[#5A6962] max-w-md mx-auto leading-relaxed">
              {order.orderStatus !== 'delivered'
                ? 'Return or replacement requests become available once your order is delivered.'
                : 'The return & replacement window configured for the items in this order has expired, or all eligible items already have an active request.'}
            </p>
          </div>
          <Link
            href="/account/orders"
            className="inline-flex items-center h-10 px-5 rounded-lg bg-ifaqa-plum text-ifaqa-linen text-xs font-medium hover:bg-ifaqa-blackberry transition-colors"
          >
            Back to My Orders
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Columns: Selection & Written Reason */}
          <div className="lg:col-span-7 space-y-5">
            {/* Step 1: Request Type */}
            <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
              <div className="flex items-center justify-between border-b border-ifaqa-plum/10 pb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-mono text-[#5A6962]">
                    Step 01
                  </span>
                  <h2 className="font-serif text-xl text-ifaqa-plum">
                    Choose Resolution Type
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8F3EE] text-[#165A45] text-[11px] font-medium">
                  <Clock className="w-3 h-3" />
                  <span>
                    {orderEligibility.maxDaysRemaining} day
                    {orderEligibility.maxDaysRemaining === 1 ? '' : 's'} left
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {orderEligibility.canReplace && (
                  <button
                    type="button"
                    onClick={() => switchRequestType('replacement')}
                    className={`p-4 rounded-xl border text-left transition-all ${
                      requestType === 'replacement'
                        ? 'border-ifaqa-plum bg-ifaqa-plum/5 ring-1 ring-ifaqa-plum'
                        : 'border-ifaqa-plum/15 bg-white hover:bg-ifaqa-linen/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-ifaqa-plum inline-flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4" />
                        Replacement
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          requestType === 'replacement'
                            ? 'border-ifaqa-plum bg-ifaqa-plum'
                            : 'border-ifaqa-plum/30'
                        }`}
                      >
                        {requestType === 'replacement' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-[#5A6962] mt-1.5 leading-relaxed">
                      Receive a fresh sealed unit dispatched at no additional cost after verification.
                    </p>
                  </button>
                )}

                {orderEligibility.canReturn && (
                  <button
                    type="button"
                    onClick={() => switchRequestType('return')}
                    className={`p-4 rounded-xl border text-left transition-all ${
                      requestType === 'return'
                        ? 'border-ifaqa-plum bg-ifaqa-plum/5 ring-1 ring-ifaqa-plum'
                        : 'border-ifaqa-plum/15 bg-white hover:bg-ifaqa-linen/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-ifaqa-plum inline-flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4" />
                        Return for Refund
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          requestType === 'return'
                            ? 'border-ifaqa-plum bg-ifaqa-plum'
                            : 'border-ifaqa-plum/30'
                        }`}
                      >
                        {requestType === 'return' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        )}
                      </span>
                    </div>
                    <p className="text-xs text-[#5A6962] mt-1.5 leading-relaxed">
                      Schedule reverse pickup and receive your refund via original payment mode or bank/UPI.
                    </p>
                  </button>
                )}
              </div>
            </section>

            {/* Step 2: Select Eligible Products */}
            <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
              <div className="border-b border-ifaqa-plum/10 pb-3">
                <span className="text-[11px] uppercase tracking-wider font-mono text-[#5A6962]">
                  Step 02
                </span>
                <h2 className="font-serif text-xl text-ifaqa-plum">
                  Select Item(s) from Order #{order.orderNumber}
                </h2>
              </div>

              <div className="space-y-2.5">
                {order.items.map((item) => {
                  const elig = evaluateItemReturnEligibility(
                    order,
                    item,
                    remediesMap.get(item.remedyId),
                    existingRequests
                  );
                  const eligibleForSelectedType =
                    requestType === 'replacement'
                      ? elig.canReplaceNow
                      : elig.canReturnNow;
                  const checked =
                    eligibleForSelectedType &&
                    selectedIds.includes(item.remedyId);

                  let disabledReason = '';
                  if (elig.alreadyRequested) {
                    disabledReason = 'A request has already been submitted for this item.';
                  } else if (!elig.isWithinWindow) {
                    disabledReason = `${elig.windowDays}-day window has expired.`;
                  } else if (!eligibleForSelectedType) {
                    disabledReason =
                      requestType === 'replacement'
                        ? 'Replacement is not enabled for this formulation.'
                        : 'Return refund is not enabled for this formulation.';
                  }

                  return (
                    <label
                      key={item.remedyId}
                      className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                        eligibleForSelectedType
                          ? checked
                            ? 'border-ifaqa-plum bg-ifaqa-linen/70 cursor-pointer'
                            : 'border-ifaqa-plum/15 bg-white hover:bg-ifaqa-linen/40 cursor-pointer'
                          : 'border-ifaqa-plum/10 bg-gray-50 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!eligibleForSelectedType}
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((prev) => [...prev, item.remedyId]);
                            } else {
                              setSelectedIds((prev) =>
                                prev.filter((id) => id !== item.remedyId)
                              );
                            }
                          }}
                          className="w-4 h-4 rounded accent-[#165A45] shrink-0"
                        />
                        <div className="relative w-12 h-12 rounded-lg bg-white border border-ifaqa-plum/10 shrink-0 overflow-hidden flex items-center justify-center">
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt={item.name}
                              fill
                              sizes="48px"
                              className="object-contain p-1"
                            />
                          ) : (
                            <Leaf className="w-4 h-4 text-[#5A6962]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-ifaqa-plum truncate">
                            {item.name}
                          </div>
                          <div className="text-xs font-mono text-[#5A6962]">
                            Qty: {item.quantity} · SKU: {item.sku}
                          </div>
                          {eligibleForSelectedType ? (
                            <div className="text-[11px] text-[#165A45] font-medium mt-0.5">
                              Eligible · {elig.daysRemaining} day
                              {elig.daysRemaining === 1 ? '' : 's'} remaining ({elig.windowDays}-day policy)
                            </div>
                          ) : (
                            <div className="text-[11px] text-red-700 mt-0.5">
                              {disabledReason}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-ifaqa-plum shrink-0">
                        {order.currency === 'USD'
                          ? formatPriceUSD(item.totalPrice)
                          : formatPriceINR(item.totalPrice)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Step 3: Reason & Description */}
            <section className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-4">
              <div className="border-b border-ifaqa-plum/10 pb-3">
                <span className="text-[11px] uppercase tracking-wider font-mono text-[#5A6962]">
                  Step 03
                </span>
                <h2 className="font-serif text-xl text-ifaqa-plum">
                  Tell Us What Happened
                </h2>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-ifaqa-plum mb-1.5">
                    Primary Reason *
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-ifaqa-plum/15 bg-white text-sm text-ifaqa-plum focus:outline-none focus:border-ifaqa-plum"
                  >
                    {REASON_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ifaqa-plum mb-1.5">
                    Detailed Reason &amp; Package Condition
                  </label>
                  <textarea
                    rows={4}
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Describe packaging damage, seal issue, batch number, or why you need this return/replacement..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-ifaqa-plum/15 bg-white text-sm text-ifaqa-plum focus:outline-none focus:border-ifaqa-plum leading-relaxed"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Right 5 Columns: Sticky Summary & Submit */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-2xl border border-ifaqa-plum/10 p-5 sm:p-6 shadow-luxury-card space-y-5 lg:sticky lg:top-24">
              <div className="border-b border-ifaqa-plum/10 pb-3">
                <h3 className="font-serif text-xl text-ifaqa-plum">
                  Request Summary
                </h3>
                <p className="text-xs font-mono text-[#5A6962] mt-0.5">
                  Order #{order.orderNumber}
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5A6962]">Resolution Type</span>
                  <span className="font-semibold text-ifaqa-plum capitalize">
                    {requestType === 'replacement'
                      ? 'Product Replacement'
                      : 'Return (Refund)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6962]">Selected Formulations</span>
                  <span className="font-mono font-semibold text-ifaqa-plum">
                    {selectedIds.length} item(s)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A6962]">
                    {requestType === 'replacement'
                      ? 'Replacement Value'
                      : 'Estimated Refund'}
                  </span>
                  <span className="font-mono font-semibold text-sm text-ifaqa-plum">
                    {order.currency === 'USD'
                      ? formatPriceUSD(selectedItemsTotal)
                      : formatPriceINR(selectedItemsTotal)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10 text-xs text-[#3E524A] flex items-start gap-2.5 leading-relaxed">
                <ShieldCheck
                  className="w-4 h-4 text-[#165A45] shrink-0 mt-0.5"
                  strokeWidth={1.6}
                />
                <span>
                  Once submitted, our dispensary team reviews your request, schedules reverse pickup when needed, and updates every milestone live on your My Orders page.
                </span>
              </div>

              {submitError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || selectedIds.length === 0}
                className="w-full h-11 px-5 rounded-xl bg-ifaqa-plum text-ifaqa-linen hover:bg-ifaqa-blackberry text-sm font-medium transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'Submitting Request...'
                    : requestType === 'replacement'
                    ? 'Submit Replacement Request'
                    : 'Submit Return Request'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}
    </AccountShell>
  );
}
