'use client';

import React, { useEffect, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button3D } from '@/components/ui/Button3D';
import { useCart } from '@/context/CartContext';
import {
  getFirebaseAuthHeaders,
  getOrderById,
  mirrorOrderToLocalCache,
} from '@/lib/orders-service';
import { CustomerOrder } from '@/lib/types';
import { formatPriceINR, formatPriceUSD } from '@/lib/formatters';
import { downloadOrderInvoicePdf } from '@/lib/invoice-pdf';
import { triggerNavigationProgress } from '@/lib/nav-progress';
import {
  CheckCircle2,
  XCircle,
  Download,
  Printer,
  ArrowRight,
  MapPin,
  ShieldCheck,
  RefreshCw,
  Banknote,
  PackageCheck,
  Truck,
  Sparkles,
  PhoneCall,
} from 'lucide-react';

function submitPayuForm(checkoutUrl: string, fields: Record<string, string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = checkoutUrl;
  form.style.display = 'none';
  for (const [k, v] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = k;
    input.value = v ?? '';
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

function OrderConfirmationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { clearCart } = useCart();

  const rawStatus = (searchParams.get('status') || '').toLowerCase();
  const orderNumberParam = searchParams.get('orderNumber') || '';
  const orderIdParam = searchParams.get('orderId') || '';
  const txnidParam = searchParams.get('txnid') || '';
  const mihpayidParam = searchParams.get('mihpayid') || '';
  const modeParam = searchParams.get('mode') || '';
  const bankRefParam = searchParams.get('bankRef') || '';
  const amountParam = searchParams.get('amount') || '';
  const reasonParam = searchParams.get('reason') || '';
  const paymentMethodParam = searchParams.get('paymentMethod') || '';
  const sigParam = searchParams.get('sig') || '';

  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [sigVerified, setSigVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [actionLoading, setActionLoading] = useState<'retry' | 'cod' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const clearCartRef = useRef(clearCart);
  clearCartRef.current = clearCart;
  const processedKeyRef = useRef<string>('');

  const isFailed =
    rawStatus === 'failed' ||
    rawStatus === 'failure' ||
    order?.paymentStatus === 'failed';

  useEffect(() => {
    const runKey = `${rawStatus}|${orderIdParam}|${txnidParam}|${sigParam}`;
    if (processedKeyRef.current === runKey) return;
    processedKeyRef.current = runKey;

    let active = true;

    async function hydrateOrder() {
      let pendingDraft: CustomerOrder | null = null;
      if (typeof window !== 'undefined') {
        const lookupTxn = txnidParam || localStorage.getItem('ifaqa_last_payu_txnid') || '';
        if (lookupTxn) {
          try {
            const rawDraft = localStorage.getItem(`ifaqa_pending_payu_${lookupTxn}`);
            if (rawDraft) {
              pendingDraft = JSON.parse(rawDraft) as CustomerOrder;
            }
          } catch {
            // Ignore malformed local draft
          }
        }
      }

      let dbOrder: CustomerOrder | null = null;
      if (orderIdParam) {
        dbOrder = await getOrderById(orderIdParam);
      }

      if (!active) return;

      // If coming back from PayU callback with success signature, verify HMAC & finalize cleanly
      if (rawStatus === 'success' && sigParam && txnidParam) {
        try {
          const verifyRes = await fetch('/api/payments/payu/verify-receipt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              txnid: txnidParam,
              orderId: orderIdParam,
              orderNumber: orderNumberParam,
              status: 'success',
              amount: amountParam,
              mihpayid: mihpayidParam,
              sig: sigParam,
            }),
          });
          const verifyData = (await verifyRes.json()) as { valid?: boolean };

          if (verifyData.valid) {
            if (active) setSigVerified(true);
            const baseOrder = dbOrder || pendingDraft;
            if (baseOrder) {
              const finalized: CustomerOrder = {
                ...baseOrder,
                paymentMethod: 'credit_card',
                paymentStatus: 'verified',
                payuTxnId: txnidParam,
                payuMihpayid: mihpayidParam || baseOrder.payuMihpayid,
                payuMode: modeParam || baseOrder.payuMode,
                bankRefNum: bankRefParam || baseOrder.bankRefNum,
                paidAt: baseOrder.paidAt || new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };

              // Mirror verified receipt locally for offline viewing without client-side Firestore status forging
              mirrorOrderToLocalCache(finalized);

              clearCartRef.current();
              try {
                localStorage.removeItem(`ifaqa_pending_payu_${txnidParam}`);
                localStorage.removeItem('ifaqa_last_payu_txnid');
              } catch {
                // Ignore
              }

              if (active) {
                setOrder(finalized);
                setLoading(false);
              }
              return;
            }
          }
        } catch {
          // Fall through to best available state
        }
      }

      if (rawStatus === 'failed' && pendingDraft) {
        const failedView: CustomerOrder = {
          ...pendingDraft,
          paymentStatus: 'failed',
          paymentFailureReason: reasonParam || 'Online payment could not be completed.',
        };
        if (active) {
          setOrder(dbOrder || failedView);
          setLoading(false);
        }
        return;
      }

      if (active) {
        setOrder(dbOrder || pendingDraft);
        setLoading(false);
      }
    }

    hydrateOrder();
    return () => {
      active = false;
    };
  }, [
    orderIdParam,
    orderNumberParam,
    rawStatus,
    txnidParam,
    mihpayidParam,
    modeParam,
    bankRefParam,
    amountParam,
    reasonParam,
    sigParam,
  ]);

  const formatMoney = (amount: number, currency?: 'PKR' | 'USD') =>
    currency === 'USD' ? formatPriceUSD(amount) : formatPriceINR(amount);

  const handleDownloadPdf = async () => {
    if (!order) return;
    setPdfGenerating(true);
    try {
      await downloadOrderInvoicePdf(order);
    } finally {
      setPdfGenerating(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleRetryOnlinePayment = async () => {
    setActionError(null);
    if (!order || !order.items?.length) {
      triggerNavigationProgress('/checkout');
      router.push('/checkout');
      return;
    }

    setActionLoading('retry');
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch('/api/payments/payu/initiate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customer: {
            name: order.customerName,
            phone: order.customerPhone,
            email: order.customerEmail,
          },
          shippingAddress: order.shippingAddress,
          items: order.items.map((item) => ({
            remedyId: item.remedyId,
            quantity: item.quantity,
          })),
          currency: order.currency,
        }),
      });

      const data = (await res.json()) as {
        checkoutUrl?: string;
        fields?: Record<string, string>;
        orderDraft?: CustomerOrder;
        error?: string;
      };

      if (!res.ok || !data.checkoutUrl || !data.fields) {
        throw new Error(data.error || 'Unable to restart PayU payment.');
      }

      try {
        localStorage.setItem(
          `ifaqa_pending_payu_${data.fields.txnid}`,
          JSON.stringify(data.orderDraft)
        );
        localStorage.setItem('ifaqa_last_payu_txnid', data.fields.txnid);
      } catch {
        // Ignore
      }

      submitPayuForm(data.checkoutUrl, data.fields);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to restart payment.');
      setActionLoading(null);
    }
  };

  const handleSwitchToCod = async () => {
    setActionError(null);
    if (!order || !order.items?.length) {
      triggerNavigationProgress('/checkout');
      router.push('/checkout');
      return;
    }

    setActionLoading('cod');
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customer: {
            name: order.customerName,
            phone: order.customerPhone,
            email: order.customerEmail,
          },
          shippingAddress: order.shippingAddress,
          items: order.items.map((item) => ({
            remedyId: item.remedyId,
            quantity: item.quantity,
          })),
          currency: order.currency,
        }),
      });
      const data = (await res.json()) as {
        orderId?: string;
        orderNumber?: string;
        order?: CustomerOrder;
        error?: string;
      };
      if (!res.ok || !data.orderId || !data.orderNumber || !data.order) {
        throw new Error(data.error || 'Unable to switch to COD.');
      }
      mirrorOrderToLocalCache(data.order);
      clearCart();
      const targetUrl = `/order-confirmation?status=success&paymentMethod=cash_on_delivery&orderNumber=${data.orderNumber}&orderId=${data.orderId}`;
      triggerNavigationProgress(targetUrl);
      router.push(targetUrl);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to switch to COD.');
      setActionLoading(null);
    }
  };

  const displayOrderNumber = order?.orderNumber || orderNumberParam || 'IFA-PENDING';
  const displayAmount = order
    ? formatMoney(order.totalAmount, order.currency)
    : amountParam
      ? formatPriceINR(Number(amountParam))
      : null;

  const isCodOrder =
    order?.paymentMethod === 'cash_on_delivery' ||
    paymentMethodParam === 'cash_on_delivery';

  const paymentMethodLabel = isCodOrder
    ? 'Cash on Delivery (COD)'
    : `PayU Online${order?.payuMode || modeParam ? ` (${order?.payuMode || modeParam})` : ''}`;

  if (loading && !order && !isFailed) {
    return (
      <div className="min-h-[70vh] bg-ifaqa-linen flex items-center justify-center p-6 font-sans">
        <div className="flex flex-col items-center gap-3 text-ifaqa-plum">
          <div className="w-8 h-8 rounded-full border-2 border-ifaqa-plum/15 border-t-ifaqa-plum animate-spin" />
          <span className="text-sm text-[#5A6962]">Verifying order confirmation…</span>
        </div>
      </div>
    );
  }

  if (!loading && !isFailed && !order && !sigVerified) {
    return (
      <div className="min-h-[70vh] bg-ifaqa-linen flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-2xl border border-amber-200 p-7 text-center space-y-4 shadow-luxury-card">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <h1 className="font-serif text-2xl text-ifaqa-plum">Order receipt not verified</h1>
          <p className="text-sm text-[#5A6962]">
            We could not verify an active order receipt for this link. Check your order history in My Account or return to the storefront.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/account/orders"
              className="px-4 py-2 rounded-lg bg-ifaqa-plum text-ifaqa-linen text-xs font-medium hover:bg-[#165A45] transition-colors"
            >
              View my orders
            </Link>
            <Link
              href="/"
              className="px-4 py-2 rounded-lg border border-ifaqa-plum/20 text-ifaqa-plum text-xs font-medium hover:bg-ifaqa-cashmere transition-colors"
            >
              Back to store
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[80vh] bg-ifaqa-linen font-sans">
      {/* 1. Amazon-Style Full-Width Top Alert Strip (Green on Success / Red on Failure) */}
      <div
        role="status"
        aria-live="polite"
        className={`w-full border-b-2 print:hidden ${
          isFailed
            ? 'bg-[#FEF2F2] border-[#DC2626] text-[#7F1D1D]'
            : 'bg-[#ECFDF5] border-[#165A45] text-[#064E3B]'
        }`}
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-3">
            {isFailed ? (
              <XCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5 sm:mt-0" strokeWidth={2} />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-[#165A45] shrink-0 mt-0.5 sm:mt-0" strokeWidth={2} />
            )}
            <div className="text-sm leading-snug">
              {isFailed ? (
                <>
                  <span className="font-semibold">
                    Payment failed — Your order has not been confirmed.
                  </span>{' '}
                  <span className="text-[#991B1B]">
                    {reasonParam ||
                      order?.paymentFailureReason ||
                      'Your bank or UPI app declined or cancelled the request. Cart items are saved safely.'}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-semibold">Order placed, thank you!</span>{' '}
                  <span className="text-[#065F46]">
                    {isCodOrder
                      ? 'Confirmed for Cash on Delivery — dispatches within 24 hours from Saharanpur.'
                      : 'Online payment verified via PayU — dispatches within 24 hours from Saharanpur.'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-xs font-mono font-medium">
            {isFailed ? (
              txnidParam && (
                <span className="px-2.5 py-1 rounded-md bg-white/80 border border-[#FCA5A5] text-[#991B1B]">
                  Ref: {txnidParam}
                </span>
              )
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-white/80 border border-[#A7F3D0] text-[#065F46]">
                Order #{displayOrderNumber}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Main Editorial Confirmation / Failure Workspace */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 md:py-10 print:hidden">
        {actionError && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
            <XCircle className="w-4 h-4 text-red-700 shrink-0" strokeWidth={1.5} />
            <span>{actionError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Main Column */}
          <div className="lg:col-span-8 space-y-6">
            {/* Primary Status Card */}
            <div className="bg-white rounded-2xl border border-ifaqa-plum/10 shadow-luxury-card p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-ifaqa-plum/10 pb-5">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      isFailed
                        ? 'bg-[#FEE2E2] text-[#DC2626]'
                        : 'bg-[#E8F3EE] text-[#165A45]'
                    }`}
                  >
                    {isFailed ? (
                      <XCircle className="w-6 h-6" strokeWidth={1.75} />
                    ) : (
                      <CheckCircle2 className="w-6 h-6" strokeWidth={1.75} />
                    )}
                  </div>
                  <div>
                    <h1 className="font-serif font-normal text-2xl sm:text-3xl text-ifaqa-plum leading-tight">
                      {isFailed ? 'Payment incomplete' : 'Order confirmed'}
                    </h1>
                    <p className="text-sm text-[#5A6962] mt-1">
                      {isFailed
                        ? 'You can retry online payment or switch immediately to Cash on Delivery.'
                        : `Order #${displayOrderNumber} is queued for preparation at our Saharanpur dispensary.`}
                    </p>
                  </div>
                </div>

                <div className="sm:text-end shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                      isFailed
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : isCodOrder
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-[#E8F3EE] text-[#165A45]'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>
                      {isFailed
                        ? 'Payment Failed'
                        : isCodOrder
                          ? 'COD Confirmed'
                          : 'PayU Verified'}
                    </span>
                  </span>
                  {displayAmount && (
                    <p className="font-mono text-xl font-semibold text-ifaqa-plum mt-1.5 tabular-nums">
                      {displayAmount}
                    </p>
                  )}
                </div>
              </div>

              {/* Fulfillment Pipeline (only when confirmed) */}
              {!isFailed && (
                <div>
                  <p className="text-xs font-medium text-[#5A6962] mb-3.5">
                    Dispatch & delivery timeline
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#E8F3EE]/60 border border-[#165A45]/20 flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-[#165A45] text-white flex items-center justify-center font-mono text-[11px] shrink-0">
                        1
                      </span>
                      <div>
                        <span className="font-semibold text-ifaqa-plum block">Order placed</span>
                        <span className="text-[#5A6962] text-[11px]">Confirmed</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10 flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-white border border-ifaqa-plum/15 text-[#5A6962] flex items-center justify-center shrink-0">
                        <PackageCheck className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <span className="font-medium text-ifaqa-plum block">Packed</span>
                        <span className="text-[#5A6962] text-[11px]">Within 24 hrs</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10 flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-white border border-ifaqa-plum/15 text-[#5A6962] flex items-center justify-center shrink-0">
                        <Truck className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <span className="font-medium text-ifaqa-plum block">Dispatched</span>
                        <span className="text-[#5A6962] text-[11px]">SMS tracking</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/10 flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-white border border-ifaqa-plum/15 text-[#5A6962] flex items-center justify-center shrink-0">
                        <Sparkles className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <span className="font-medium text-ifaqa-plum block">Delivered</span>
                        <span className="text-[#5A6962] text-[11px]">2–4 days avg</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Failure Recovery Callout (only when failed) */}
              {isFailed && (
                <div className="p-4 sm:p-5 rounded-xl bg-ifaqa-linen border border-ifaqa-plum/15 space-y-3">
                  <p className="text-xs font-semibold text-ifaqa-plum">
                    Recommended quick fixes
                  </p>
                  <ul className="text-xs text-[#3E524A] space-y-1.5 list-disc ps-4 leading-relaxed">
                    <li>Check if your UPI PIN or bank OTP timed out, then retry PayU payment below.</li>
                    <li>If money was debited during a failed attempt, PayU refunds it automatically within 3–5 working days.</li>
                    <li>Need instant confirmation? Switch to <strong>Cash on Delivery (COD)</strong> in one click.</li>
                  </ul>
                  <div className="pt-2 flex flex-wrap gap-2.5">
                    <Button3D
                      variant="primary"
                      size="md"
                      onClick={handleRetryOnlinePayment}
                      disabled={actionLoading !== null}
                    >
                      <RefreshCw className="w-4 h-4 me-2" strokeWidth={1.75} />
                      <span>
                        {actionLoading === 'retry' ? 'Connecting to PayU...' : 'Retry PayU payment'}
                      </span>
                    </Button3D>
                    <button
                      type="button"
                      onClick={handleSwitchToCod}
                      disabled={actionLoading !== null}
                      className="h-10 px-4 rounded-lg bg-white border border-ifaqa-plum/20 text-ifaqa-plum text-sm font-medium hover:bg-ifaqa-cashmere transition-colors inline-flex items-center gap-2"
                    >
                      <Banknote className="w-4 h-4 text-[#165A45]" strokeWidth={1.5} />
                      <span>
                        {actionLoading === 'cod' ? 'Confirming COD...' : 'Switch to Cash on Delivery'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Itemized Order Table Card */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-ifaqa-plum/10 p-6 space-y-3">
                <div className="h-5 w-40 rounded bg-ifaqa-cashmere animate-pulse" />
                <div className="h-16 w-full rounded bg-ifaqa-linen animate-pulse" />
              </div>
            ) : order ? (
              <div className="bg-white rounded-2xl border border-ifaqa-plum/10 shadow-luxury-card overflow-hidden">
                <div className="px-6 py-4 bg-ifaqa-cashmere/45 border-b border-ifaqa-plum/10 flex items-center justify-between">
                  <h2 className="font-sans text-sm font-semibold text-ifaqa-plum">
                    Ordered formulations ({order.items.length})
                  </h2>
                  <span className="text-xs font-mono text-[#5A6962]">
                    Ref: {order.orderNumber}
                  </span>
                </div>

                <div className="divide-y divide-ifaqa-plum/10">
                  {order.items.map((item, idx) => (
                    <div
                      key={`${item.remedyId}-${idx}`}
                      className="px-6 py-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={item.image || '/images/logo.png'}
                          alt={item.name}
                          className="w-12 h-12 rounded-lg object-cover border border-ifaqa-plum/10 bg-ifaqa-linen shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ifaqa-plum truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-[#5A6962] mt-0.5 font-mono">
                            SKU: {item.sku || 'IFAQA'} · Qty: {item.quantity} ×{' '}
                            {formatMoney(item.unitPrice, order.currency)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-ifaqa-plum tabular-nums shrink-0">
                        {formatMoney(item.totalPrice, order.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Right Sidebar Column */}
          <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            {/* Invoice & Quick Actions Card */}
            <div className="bg-white rounded-2xl border border-ifaqa-plum/10 shadow-luxury-card p-6 space-y-3">
              {!isFailed && order && (
                <>
                  <Button3D
                    variant="primary"
                    size="md"
                    onClick={handleDownloadPdf}
                    disabled={pdfGenerating}
                    className="w-full"
                  >
                    <Download className="w-4 h-4 me-2" strokeWidth={1.75} />
                    <span>{pdfGenerating ? 'Generating PDF...' : 'Download PDF Invoice'}</span>
                  </Button3D>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full h-10 px-4 rounded-lg bg-white border border-ifaqa-plum/15 text-ifaqa-plum text-sm font-medium hover:bg-ifaqa-cashmere transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4 text-[#5A6962]" strokeWidth={1.5} />
                    <span>Print A4 Invoice</span>
                  </button>
                </>
              )}

              <Link href="/account/orders" className="block">
                <Button3D variant="secondary" size="md" className="w-full">
                  View in My Orders
                </Button3D>
              </Link>

              <Link href="/catalog" className="block">
                <button
                  type="button"
                  className="w-full h-10 px-4 rounded-lg bg-ifaqa-linen border border-ifaqa-plum/15 text-ifaqa-plum text-sm font-medium hover:bg-ifaqa-cashmere transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span>Continue shopping</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </Link>
            </div>

            {/* Payment Receipt Breakdown */}
            {order && (
              <div className="bg-white rounded-2xl border border-ifaqa-plum/10 shadow-luxury-card p-6 space-y-3.5 text-xs">
                <h3 className="font-sans text-sm font-semibold text-ifaqa-plum border-b border-ifaqa-plum/10 pb-2.5">
                  Payment summary
                </h3>
                <div className="space-y-2 text-[#3E524A]">
                  <div className="flex items-center justify-between">
                    <span>Method</span>
                    <span className="font-medium text-ifaqa-plum">{paymentMethodLabel}</span>
                  </div>
                  {(order.payuMihpayid || mihpayidParam || order.payuTxnId || txnidParam) && (
                    <div className="flex items-center justify-between gap-2">
                      <span>Transaction ID</span>
                      <span className="font-mono text-ifaqa-plum truncate" dir="ltr">
                        {order.payuMihpayid || mihpayidParam || order.payuTxnId || txnidParam}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(order.subtotal, order.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Shipping</span>
                    <span className="font-mono tabular-nums">
                      {order.shippingFee === 0 ? (
                        <span className="text-[#165A45] font-semibold">FREE</span>
                      ) : (
                        formatMoney(order.shippingFee, order.currency)
                      )}
                    </span>
                  </div>
                  {order.discount > 0 && (
                    <div className="flex items-center justify-between text-[#165A45]">
                      <span>Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatMoney(order.discount, order.currency)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2.5 border-t border-ifaqa-plum/10 flex items-center justify-between text-sm font-semibold text-ifaqa-plum">
                    <span>{isFailed ? 'Attempted Total' : isCodOrder ? 'Total Due on Delivery' : 'Total Paid'}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(order.totalAmount, order.currency)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Shipping Address Card */}
            {order?.shippingAddress && (
              <div className="bg-white rounded-2xl border border-ifaqa-plum/10 shadow-luxury-card p-6 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-ifaqa-plum">
                  <MapPin className="w-4 h-4 text-[#5A6962]" strokeWidth={1.5} />
                  <span>Delivery address</span>
                </div>
                <p className="font-medium text-ifaqa-plum">
                  {order.shippingAddress.recipientName || order.customerName}
                </p>
                <p className="text-[#5A6962] leading-relaxed">
                  {order.shippingAddress.streetAddress}, {order.shippingAddress.city},{' '}
                  {order.shippingAddress.stateProvince} - {order.shippingAddress.postalCode},{' '}
                  {order.shippingAddress.country}
                </p>
                <p className="font-mono text-ifaqa-plum pt-1" dir="ltr">
                  {order.customerPhone}
                </p>
              </div>
            )}

            {/* Need Help Box */}
            <div className="p-4 rounded-xl bg-ifaqa-cashmere/70 border border-ifaqa-plum/10 text-xs text-[#3E524A] flex items-start gap-2.5">
              <PhoneCall className="w-4 h-4 text-ifaqa-plum shrink-0 mt-0.5" strokeWidth={1.5} />
              <div>
                <span className="font-medium text-ifaqa-plum block">Saharanpur Support Desk</span>
                <span className="font-mono">+91 97298 40336</span> · Mon–Sat, 9 AM – 8 PM IST
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Dedicated Clean A4 Printable Sheet (@media print fallback when pressing Print) */}
      {order && !isFailed && (
        <div className="hidden print:block bg-white text-black p-8 max-w-[210mm] mx-auto text-xs space-y-6">
          <div className="flex items-start justify-between border-b-2 border-[#1E3A2F] pb-4">
            <div className="space-y-1">
              <img
                src="/images/ifaqa-logo-transparent.png"
                alt="IFAQA Herbal Remedies"
                className="h-12 w-auto object-contain"
              />
              <p className="text-[11px] text-gray-600">
                Near Mandi Wali Masjid, Bartha Kayasth Pather, Saharanpur - 247231 (U.P.)
              </p>
              <p className="text-[11px] text-gray-600">
                +91 97298 40336 · support@ifaqa.in · https://ifaqa.in
              </p>
            </div>
            <div className="text-right space-y-1">
              <p className="text-2xl font-serif font-bold text-[#1E3A2F]">INVOICE</p>
              <p className="font-mono">Order #: {order.orderNumber}</p>
              <p>Date: {new Date(order.createdAt).toLocaleDateString('en-IN')}</p>
              <p className="font-semibold">
                {order.paymentStatus === 'verified' ? 'PAID (VERIFIED)' : 'CASH ON DELIVERY'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6">
            <div>
              <p className="font-bold uppercase text-[10px] text-gray-500 mb-1">Delivered To</p>
              <p className="font-semibold">{order.shippingAddress.recipientName}</p>
              <p>
                {order.shippingAddress.streetAddress}, {order.shippingAddress.city},{' '}
                {order.shippingAddress.stateProvince} - {order.shippingAddress.postalCode}
              </p>
              <p>Phone: {order.customerPhone}</p>
            </div>
            <div className="text-right">
              <p className="font-bold uppercase text-[10px] text-gray-500 mb-1">Payment Details</p>
              <p>{paymentMethodLabel}</p>
              {(order.payuMihpayid || order.payuTxnId) && (
                <p className="font-mono">Ref: {order.payuMihpayid || order.payuTxnId}</p>
              )}
            </div>
          </div>

          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#1E3A2F] text-white text-left">
                <th className="p-2">#</th>
                <th className="p-2">Formulation</th>
                <th className="p-2 text-right">Qty</th>
                <th className="p-2 text-right">Rate</th>
                <th className="p-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, idx) => (
                <tr key={idx} className="border-b border-gray-200">
                  <td className="p-2">{idx + 1}</td>
                  <td className="p-2">{item.name}</td>
                  <td className="p-2 text-right">{item.quantity}</td>
                  <td className="p-2 text-right font-mono">
                    {formatMoney(item.unitPrice, order.currency)}
                  </td>
                  <td className="p-2 text-right font-mono font-semibold">
                    {formatMoney(item.totalPrice, order.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end">
            <div className="w-64 space-y-1.5 border border-gray-300 rounded p-3">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono">{formatMoney(order.subtotal, order.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span className="font-mono">
                  {order.shippingFee === 0 ? 'FREE' : formatMoney(order.shippingFee, order.currency)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-sm border-t pt-1.5 text-[#1E3A2F]">
                <span>Grand Total</span>
                <span className="font-mono">{formatMoney(order.totalAmount, order.currency)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrderConfirmationPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-[#5A6962]">
          Loading order status...
        </div>
      }
    >
      <OrderConfirmationContent />
    </Suspense>
  );
}
