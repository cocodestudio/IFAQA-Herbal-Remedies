'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Package,
  Search,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Truck,
  CheckCircle2,
  Clock,
  XCircle,
  Leaf,
  MapPin,
  Download,
  RefreshCw,
  Loader2,
  X,
  AlertCircle,
} from 'lucide-react';
import { AccountShell } from '@/components/account/AccountShell';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import {
  cancelCustomerOrder,
  getCustomerOrders,
  subscribeToCustomerOrders,
} from '@/lib/orders-service';
import { getRemedies } from '@/lib/remedies-service';
import { downloadOrderInvoicePdf } from '@/lib/invoice-pdf';
import {
  evaluateOrderReturnEligibility,
  getCustomerReturnRequests,
  subscribeToCustomerReturnRequests,
} from '@/lib/returns-service';
import {
  CustomerOrder,
  HerbalRemedy,
  OrderStatus,
  ReturnRequestRecord,
  ReturnRequestStatus,
} from '@/lib/types';
import { formatPriceINR, formatPriceUSD } from '@/lib/formatters';
import seedData from '@/lib/seed-data.json';

type FilterTab = 'all' | 'active' | 'delivered' | 'cancelled';

const STATUS_TIMELINE: OrderStatus[] = [
  'placed',
  'confirmed',
  'dispensing',
  'dispatched',
  'delivered',
];

const RETURN_STAGES: Array<{ id: ReturnRequestStatus; label: string }> = [
  { id: 'requested', label: 'Requested' },
  { id: 'under_review', label: 'In Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'pickup_scheduled', label: 'Pickup Scheduled' },
  { id: 'picked_up', label: 'Picked Up' },
  { id: 'completed', label: 'Completed' },
];

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Need to change delivery address or mobile number',
  'Need to add or modify remedies in my order',
  'Delivery timeline is longer than expected',
  'Other reason',
];

function getStatusBadge(status: OrderStatus) {
  switch (status) {
    case 'delivered':
      return {
        label: 'Delivered',
        classes: 'bg-[#E8F3EE] text-[#165A45] border-[#165A45]/20',
        icon: CheckCircle2,
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        classes: 'bg-red-50 text-red-800 border-red-200',
        icon: XCircle,
      };
    case 'dispatched':
      return {
        label: 'Dispatched',
        classes: 'bg-ifaqa-cashmere text-ifaqa-plum border-ifaqa-mauve/40',
        icon: Truck,
      };
    case 'dispensing':
      return {
        label: 'Dispensing',
        classes: 'bg-[#EEF4F1] text-[#165A45] border-[#165A45]/25',
        icon: Package,
      };
    case 'confirmed':
      return {
        label: 'Confirmed',
        classes: 'bg-[#FAF5EC] text-[#7A591C] border-[#DFBA73]',
        icon: CheckCircle2,
      };
    default:
      return {
        label: 'Placed',
        classes: 'bg-ifaqa-linen text-ifaqa-plum border-ifaqa-plum/15',
        icon: Clock,
      };
  }
}

export default function AccountOrdersPage() {
  const { user } = useAuth();
  const { addToCart, openCart } = useCart();

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequestRecord[]>([]);
  const [remediesMap, setRemediesMap] = useState<Map<string, HerbalRemedy>>(new Map());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Order cancellation dialog state (only available before Admin confirms)
  const [cancelTargetOrder, setCancelTargetOrder] = useState<CustomerOrder | null>(null);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [cancelNote, setCancelNote] = useState<string>('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const openCancelDialog = (order: CustomerOrder) => {
    setCancelTargetOrder(order);
    setCancelReason(CANCEL_REASONS[0]);
    setCancelNote('');
    setCancelError(null);
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetOrder) return;

    const finalReason =
      cancelReason === 'Other reason' && cancelNote.trim()
        ? cancelNote.trim()
        : cancelNote.trim()
          ? `${cancelReason} — ${cancelNote.trim()}`
          : cancelReason;

    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelCustomerOrder(cancelTargetOrder, finalReason);
      setOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
      setCancelTargetOrder(null);
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : 'Unable to cancel this order right now.'
      );
      // Re-sync orders in case Admin just moved it past 'placed'
      void loadAllOrderData(true);
    } finally {
      setCancelling(false);
    }
  };

  const loadAllOrderData = async (isManualRefresh = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const [ordersData, returnsData, liveRemedies] = await Promise.all([
        getCustomerOrders(user.uid, user.phoneNumber),
        getCustomerReturnRequests(user.uid),
        getRemedies(true).catch(() => []),
      ]);

      setOrders(ordersData);
      setReturnRequests(returnsData);
      const map = new Map<string, HerbalRemedy>();
      for (const r of liveRemedies) {
        if (r?.id) map.set(r.id, r);
      }
      setRemediesMap(map);
      if (ordersData.length > 0 && !expandedOrderId) {
        setExpandedOrderId(ordersData[0].id);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllOrderData(false);
    if (!user?.uid) return;

    const unsubOrders = subscribeToCustomerOrders(user.uid, (liveOrders) => {
      setOrders((prev) => {
        const merged = new Map<string, CustomerOrder>();
        for (const o of prev) merged.set(o.id, o);
        for (const o of liveOrders) merged.set(o.id, o);
        return Array.from(merged.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
    });

    const unsubReturns = subscribeToCustomerReturnRequests(user.uid, (liveReturns) => {
      setReturnRequests(liveReturns);
    });

    return () => {
      unsubOrders();
      unsubReturns();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleDownloadInvoice = async (order: CustomerOrder) => {
    setDownloadingId(order.id);
    try {
      await downloadOrderInvoicePdf(order);
    } catch (err) {
      console.error('Invoice PDF download failed:', err);
    } finally {
      setDownloadingId(null);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (activeTab === 'delivered' && order.orderStatus !== 'delivered') return false;
      if (activeTab === 'cancelled' && order.orderStatus !== 'cancelled') return false;
      if (
        activeTab === 'active' &&
        (order.orderStatus === 'delivered' || order.orderStatus === 'cancelled')
      ) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesNumber = order.orderNumber.toLowerCase().includes(q);
        const matchesItem = order.items.some((item) => item.name.toLowerCase().includes(q));
        return matchesNumber || matchesItem;
      }
      return true;
    });
  }, [orders, activeTab, searchQuery]);

  const handleReorder = (order: CustomerOrder) => {
    const allRemedies = seedData.remedies as unknown as HerbalRemedy[];
    order.items.forEach((item) => {
      const found =
        allRemedies.find((r) => r.id === item.remedyId || r.sku === item.sku) ||
        ({
          id: item.remedyId,
          sku: item.sku,
          name: item.name,
          urduName: item.urduName,
          romanUrduName: item.name,
          slug: item.remedyId,
          categoryId: 'hazim',
          categoryName: 'Herbal Remedy',
          shortDescription: item.name,
          longDescription: item.name,
          therapeuticIndications: [],
          herbalIngredients: [],
          dosageInstructions: {
            amount: 'As directed',
            timing: 'Daily',
            anupana: 'Lukewarm water',
            contraindications: [],
          },
          form: 'Majun',
          packaging: { size: item.size || 'Standard', containerType: 'Sealed Jar' },
          pricePKR: item.unitPrice,
          priceUSD: Math.max(4, Math.round(item.unitPrice / 80)),
          stockQuantity: 10,
          isAvailable: true,
          isFeatured: false,
          isBestSeller: false,
          rating: 5,
          reviewCount: 0,
          images: item.image ? [item.image] : [],
          primaryImage: item.image || '',
        } as HerbalRemedy);

      addToCart(found, item.quantity);
    });
    openCart();
  };

  return (
    <AccountShell
      title="My Orders"
      subtitle="Track delivery progress, inspect itemized totals, and reorder your previous herbal remedies."
    >
      {/* Filter Tabs & Search */}
      <div className="bg-white rounded-xl border border-ifaqa-plum/10 p-4 shadow-luxury-card flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `All (${orders.length})` },
              {
                id: 'active',
                label: `In Progress (${orders.filter((o) => o.orderStatus !== 'delivered' && o.orderStatus !== 'cancelled').length})`,
              },
              {
                id: 'delivered',
                label: `Delivered (${orders.filter((o) => o.orderStatus === 'delivered').length})`,
              },
              {
                id: 'cancelled',
                label: `Cancelled (${orders.filter((o) => o.orderStatus === 'cancelled').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-ifaqa-plum text-ifaqa-linen'
                  : 'bg-ifaqa-linen text-[#5A6962] hover:text-ifaqa-plum'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-60">
            <Search className="w-4 h-4 text-[#5A6962] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.5} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order # or remedy"
              className="w-full h-9 ps-9 pe-3 rounded-lg border border-ifaqa-plum/15 focus:border-ifaqa-plum focus:outline-none text-xs text-ifaqa-plum bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => loadAllOrderData(true)}
            disabled={refreshing || loading}
            title="Refresh live order status"
            className="h-9 px-3 rounded-lg border border-ifaqa-plum/15 bg-white text-xs font-medium text-ifaqa-plum hover:bg-ifaqa-cashmere transition-colors inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Orders List / Empty State */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white rounded-xl border border-ifaqa-plum/10 p-6 h-40 animate-pulse" />
          ))}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-xl border border-ifaqa-plum/10 p-10 text-center shadow-luxury-card space-y-4">
          <div className="w-12 h-12 rounded-xl bg-ifaqa-cashmere text-[#5A6962] flex items-center justify-center mx-auto">
            <Package className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl text-ifaqa-plum">
              {orders.length === 0 ? 'No orders placed yet' : 'No matching orders found'}
            </h2>
            <p className="text-sm text-[#5A6962] max-w-md mx-auto">
              {orders.length === 0
                ? 'Orders placed from your account will appear here with courier tracking and itemized receipts.'
                : 'Try clearing the order filter tab or search query.'}
            </p>
          </div>
          <div className="pt-1">
            {orders.length === 0 ? (
              <Link
                href="/catalog"
                className="inline-flex items-center h-10 px-5 rounded-lg bg-ifaqa-plum text-ifaqa-linen hover:bg-ifaqa-blackberry text-sm font-medium transition-colors"
              >
                Browse herbal catalog
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('all');
                  setSearchQuery('');
                }}
                className="inline-flex items-center h-10 px-5 rounded-lg bg-ifaqa-cashmere text-ifaqa-plum text-sm font-medium hover:bg-[#EDE5D5] transition-colors"
              >
                Show all orders
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const statusInfo = getStatusBadge(order.orderStatus);
            const StatusIcon = statusInfo.icon;
            const isExpanded = expandedOrderId === order.id;
            const formattedPrice =
              order.currency === 'USD'
                ? formatPriceUSD(order.totalAmount)
                : formatPriceINR(order.totalAmount);
            const currentStageIndex = STATUS_TIMELINE.indexOf(order.orderStatus);

            return (
              <div
                key={order.id}
                className="bg-white rounded-xl border border-ifaqa-plum/10 shadow-luxury-card overflow-hidden"
              >
                {/* Order Summary Header */}
                <div className="p-4 sm:p-5 bg-ifaqa-linen/70 border-b border-ifaqa-plum/10 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="flex flex-wrap items-center gap-5 sm:gap-8">
                    <div>
                      <span className="text-[#5A6962] block">Order ID</span>
                      <span className="font-mono font-semibold text-ifaqa-plum text-sm tabular-nums" dir="ltr">
                        {order.orderNumber}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6962] block">Placed on</span>
                      <span className="font-medium text-ifaqa-plum">
                        {new Date(order.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6962] block">Total</span>
                      <span className="font-mono font-semibold text-ifaqa-plum text-sm tabular-nums">
                        {formattedPrice}
                      </span>
                    </div>
                    <div className="hidden sm:block">
                      <span className="text-[#5A6962] block">Deliver to</span>
                      <span className="font-medium text-ifaqa-plum">
                        {order.shippingAddress.city}, {order.shippingAddress.postalCode}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium ${statusInfo.classes}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{statusInfo.label}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                      className="h-8 px-2.5 rounded-lg border border-ifaqa-plum/15 bg-white text-ifaqa-plum hover:bg-ifaqa-cashmere inline-flex items-center gap-1 font-medium transition-colors"
                    >
                      <span>{isExpanded ? 'Hide' : 'Details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Items Preview + Actions */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="divide-y divide-ifaqa-plum/10">
                    {order.items.map((item, idx) => (
                      <div
                        key={`${order.id}-${idx}`}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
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
                              <Leaf className="w-4 h-4 text-[#5A6962]" strokeWidth={1.5} />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ifaqa-plum truncate">
                              {item.name}
                            </p>
                            <p className="text-xs text-[#5A6962] font-mono tabular-nums">
                              Qty: {item.quantity} ·{' '}
                              {order.currency === 'USD'
                                ? formatPriceUSD(item.unitPrice)
                                : formatPriceINR(item.unitPrice)}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-semibold text-ifaqa-plum tabular-nums shrink-0">
                          {order.currency === 'USD'
                            ? formatPriceUSD(item.totalPrice)
                            : formatPriceINR(item.totalPrice)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Expanded Timeline + Address */}
                  {isExpanded && (
                    <div className="pt-4 border-t border-ifaqa-plum/10 space-y-5">
                      {order.orderStatus !== 'cancelled' && (
                        <div>
                          <div className="text-xs font-medium text-[#5A6962] mb-3">
                            Fulfillment progress
                          </div>
                          <div className="grid grid-cols-5 gap-2">
                            {STATUS_TIMELINE.map((stage, idx) => {
                              const done = currentStageIndex >= idx;
                              return (
                                <div key={stage} className="space-y-1.5">
                                  <div
                                    className={`h-1.5 rounded-sm ${
                                      done ? 'bg-ifaqa-plum' : 'bg-ifaqa-plum/10'
                                    }`}
                                  />
                                  <span
                                    className={`block text-[11px] capitalize ${
                                      done ? 'text-ifaqa-plum font-medium' : 'text-[#5A6962]'
                                    }`}
                                  >
                                    {stage}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-ifaqa-linen border border-ifaqa-plum/10 text-xs">
                        <div className="space-y-1">
                          <span className="font-medium text-ifaqa-plum flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#5A6962]" strokeWidth={1.5} />
                            Delivery address
                          </span>
                          <p className="text-[#5A6962] leading-relaxed">
                            {order.shippingAddress.recipientName}
                            <br />
                            {order.shippingAddress.streetAddress}, {order.shippingAddress.city}
                            <br />
                            {order.shippingAddress.stateProvince} -{' '}
                            {order.shippingAddress.postalCode}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <span className="font-medium text-ifaqa-plum block">Payment summary</span>
                          <p className="text-[#5A6962]">
                            Method:{' '}
                            <span className="text-ifaqa-plum font-medium">
                              {order.paymentMethod === 'cash_on_delivery'
                                ? 'Cash on Delivery'
                                : order.paymentMethod === 'credit_card'
                                ? 'Card / UPI'
                                : 'Bank Transfer'}
                            </span>
                          </p>
                          <p className="text-[#5A6962] font-mono tabular-nums">
                            Shipping:{' '}
                            {order.currency === 'USD'
                              ? formatPriceUSD(order.shippingFee)
                              : formatPriceINR(order.shippingFee)}
                          </p>
                          {(order.courierName || order.trackingNumber) && (
                            <div className="pt-1.5 mt-1.5 border-t border-ifaqa-plum/10 space-y-0.5">
                              {order.courierName && (
                                <p className="text-[#5A6962]">
                                  Courier:{' '}
                                  <span className="text-ifaqa-plum font-medium">
                                    {order.courierName}
                                  </span>
                                </p>
                              )}
                              {order.trackingNumber && (
                                <p className="text-[#5A6962] font-mono tabular-nums">
                                  Tracking ID:{' '}
                                  <span className="text-ifaqa-plum font-semibold">
                                    {order.trackingNumber}
                                  </span>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Return / Replacement Request Tracker (when submitted) */}
                  {(() => {
                    const orderReturns = returnRequests.filter(
                      (r) =>
                        r.orderId === order.id ||
                        r.orderNumber === order.orderNumber
                    );
                    if (orderReturns.length === 0) return null;
                    return (
                      <div className="space-y-3 pt-2">
                        {orderReturns.map((req) => {
                          const stageIdx = RETURN_STAGES.findIndex(
                            (s) => s.id === req.status
                          );
                          return (
                            <div
                              key={req.id}
                              className="p-3.5 rounded-lg border border-ifaqa-plum/15 bg-ifaqa-linen/80 space-y-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <RotateCcw className="w-3.5 h-3.5 text-ifaqa-plum" />
                                  <span className="font-mono font-semibold text-ifaqa-plum">
                                    {req.requestNumber}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-white border border-ifaqa-plum/15 text-[11px] font-medium capitalize text-ifaqa-plum">
                                    {req.type}
                                  </span>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize border ${
                                    req.status === 'completed'
                                      ? 'bg-[#E8F3EE] text-[#165A45] border-[#165A45]/25'
                                      : req.status === 'rejected'
                                      ? 'bg-red-50 text-red-800 border-red-200'
                                      : 'bg-white text-ifaqa-plum border-ifaqa-plum/15'
                                  }`}
                                >
                                  {req.status.replace(/_/g, ' ')}
                                </span>
                              </div>

                              <div className="text-[#5A6962]">
                                Items:{' '}
                                <span className="text-ifaqa-plum font-medium">
                                  {req.items
                                    .map((i) => `${i.name} (x${i.quantity})`)
                                    .join(', ')}
                                </span>{' '}
                                · Reason: {req.reason}
                              </div>

                              {req.status !== 'rejected' && (
                                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                                  {RETURN_STAGES.map((st, idx) => {
                                    const reached = stageIdx >= idx;
                                    return (
                                      <div key={st.id} className="space-y-1">
                                        <div
                                          className={`h-1.5 rounded-sm ${
                                            reached
                                              ? 'bg-[#165A45]'
                                              : 'bg-ifaqa-plum/10'
                                          }`}
                                        />
                                        <span
                                          className={`block text-[10px] ${
                                            reached
                                              ? 'text-[#165A45] font-semibold'
                                              : 'text-[#5A6962]'
                                          }`}
                                        >
                                          {st.label}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {(req.adminNote ||
                                req.courierName ||
                                req.pickupTrackingNumber) && (
                                <div className="p-2.5 rounded bg-white border border-ifaqa-plum/10 text-[11px] space-y-0.5 text-[#3E524A]">
                                  {req.courierName && (
                                    <div>
                                      Pickup / Replacement Courier:{' '}
                                      <strong className="text-ifaqa-plum">
                                        {req.courierName}
                                      </strong>
                                      {req.pickupTrackingNumber
                                        ? ` (${req.pickupTrackingNumber})`
                                        : ''}
                                    </div>
                                  )}
                                  {req.adminNote && (
                                    <div>Dispensary Note: {req.adminNote}</div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Card Footer Buttons */}
                  <div className="pt-3 border-t border-ifaqa-plum/10 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(order)}
                        disabled={downloadingId === order.id}
                        className="h-9 px-3.5 rounded-lg border border-ifaqa-plum/20 bg-white hover:bg-ifaqa-cashmere text-ifaqa-plum text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {downloadingId === order.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                        )}
                        <span>
                          {downloadingId === order.id
                            ? 'Downloading PDF...'
                            : 'Download Invoice (PDF)'}
                        </span>
                      </button>

                      {(() => {
                        const elig = evaluateOrderReturnEligibility(
                          order,
                          remediesMap,
                          returnRequests
                        );
                        if (!elig.canRequest) return null;
                        return (
                          <Link
                            href={`/account/orders/${encodeURIComponent(order.id)}/return`}
                            className="h-9 px-3.5 rounded-lg border border-[#165A45]/30 bg-[#E8F3EE] hover:bg-[#D5ECE2] text-[#165A45] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} />
                            <span>
                              Return / Replacement
                              {elig.maxDaysRemaining > 0
                                ? ` (${elig.maxDaysRemaining}d left)`
                                : ''}
                            </span>
                          </Link>
                        );
                      })()}

                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        className="h-9 px-3.5 rounded-lg bg-ifaqa-plum text-ifaqa-linen hover:bg-ifaqa-blackberry text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Reorder items</span>
                      </button>

                      {/* Cancel Order: strictly visible only before Admin confirms ('placed') */}
                      {order.orderStatus === 'placed' && (
                        <button
                          type="button"
                          onClick={() => openCancelDialog(order)}
                          className="h-9 px-3.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" strokeWidth={1.6} />
                          <span>Cancel Order</span>
                        </button>
                      )}
                    </div>

                    <Link
                      href={`/account/support?order=${encodeURIComponent(order.orderNumber)}`}
                      className="text-xs font-medium text-[#5A6962] hover:text-ifaqa-plum underline"
                    >
                      Need help with this order?
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancelTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cancel Order Confirmation"
        >
          <div className="bg-white rounded-2xl border border-ifaqa-plum/15 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-ifaqa-plum/10 flex items-center justify-between bg-ifaqa-linen/70">
              <div>
                <h3 className="font-serif text-lg text-ifaqa-plum">
                  Cancel Order #{cancelTargetOrder.orderNumber}
                </h3>
                <p className="text-xs text-[#5A6962]">
                  Available only before dispensary confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTargetOrder(null)}
                className="w-8 h-8 rounded-lg border border-ifaqa-plum/15 bg-white text-ifaqa-plum hover:bg-ifaqa-cashmere inline-flex items-center justify-center"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancelOrder} className="p-5 space-y-4 text-xs">
              {cancelError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{cancelError}</span>
                </div>
              )}

              <div>
                <label className="block font-medium text-ifaqa-plum mb-1.5">
                  Reason for cancellation
                </label>
                <select
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-ifaqa-plum/15 bg-white text-ifaqa-plum text-xs focus:outline-none focus:border-ifaqa-plum"
                >
                  {CANCEL_REASONS.map((reasonOpt) => (
                    <option key={reasonOpt} value={reasonOpt}>
                      {reasonOpt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-ifaqa-plum mb-1.5">
                  Additional note (optional)
                </label>
                <textarea
                  rows={3}
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                  placeholder="Share any details if you would like to reorder or modify..."
                  className="w-full px-3 py-2 rounded-lg border border-ifaqa-plum/15 bg-white text-ifaqa-plum text-xs focus:outline-none focus:border-ifaqa-plum"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-ifaqa-plum/10">
                <button
                  type="button"
                  onClick={() => setCancelTargetOrder(null)}
                  disabled={cancelling}
                  className="h-9 px-4 rounded-lg border border-ifaqa-plum/15 bg-white text-ifaqa-plum font-medium hover:bg-ifaqa-cashmere disabled:opacity-50"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="h-9 px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white font-medium disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{cancelling ? 'Cancelling...' : 'Confirm Cancellation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AccountShell>
  );
}
