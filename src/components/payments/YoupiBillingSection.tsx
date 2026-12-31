import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { auth } from '../../lib/firebase';

interface PlanDefinition {
  id: 'scholar_monthly' | 'pro_yearly' | 'campus_pack';
  name: string;
  tagline: string;
  amountRupees: string;
  amountPaise: string;
  currency: 'INR';
  durationDays: number;
  features: string[];
}

interface PaymentConfigResponse {
  configured: boolean;
  checkoutOrigin: string | null;
  checkoutSdkUrl: string | null;
  currency: 'INR';
  requireGatewayRecheck: boolean;
  plans: PlanDefinition[];
  statusMessage: string;
}

interface OrderRecord {
  orderId: string;
  planId: PlanDefinition['id'];
  planName: string;
  amountRupees: string;
  amountPaise: string;
  currency: 'INR';
  durationDays: number;
  status: string;
  paymentId: string | null;
  checkoutUrl: string | null;
  method: string | null;
  utr: string | null;
  gatewayStatus: string | null;
  settlementState: string | null;
  holdReason: string | null;
  createdAt: string;
  updatedAt: string;
  reconciledAt: string | null;
  lastCheckedAt: string | null;
}

interface SubscriptionRecord {
  planId: PlanDefinition['id'];
  planName: string;
  status: 'ACTIVE' | 'EXPIRED';
  orderId: string;
  paymentId: string;
  amountPaise: string;
  currency: 'INR';
  activatedAt: string;
  expiresAt: string;
}

declare global {
  interface Window {
    Youpi?: {
      pay?: (options: Record<string, unknown>) => void;
    };
  }
}

const NON_TERMINAL_STATUSES = new Set([
  'CREATED',
  'PENDING',
  'PROCESSING',
  'OBSERVED_SUCCESS',
  'MANUAL_REVIEW',
  'HOLD_MISMATCH',
]);

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'RECONCILED':
      return 'Verified & Active';
    case 'OBSERVED_SUCCESS':
      return 'Awaiting Bank Reconciliation';
    case 'MANUAL_REVIEW':
      return 'Manual Review';
    case 'HOLD_MISMATCH':
      return 'Verification Hold';
    case 'COD_NOT_ACCEPTED':
      return 'COD Not Accepted';
    case 'PROCESSING':
      return 'Bank Verification in Progress';
    case 'PENDING':
      return 'Pending Payment';
    case 'CANCELLED':
      return 'Cancelled';
    case 'EXPIRED':
      return 'Expired';
    case 'FAILED':
      return 'Failed';
    default:
      return status;
  }
}

function statusBadgeClasses(status: string): string {
  if (status === 'RECONCILED') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (status === 'FAILED' || status === 'CANCELLED' || status === 'EXPIRED' || status === 'COD_NOT_ACCEPTED') {
    return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  }
  if (status === 'MANUAL_REVIEW' || status === 'HOLD_MISMATCH' || status === 'OBSERVED_SUCCESS') {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  }
  return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
}

function loadYoupiSdk(sdkUrl: string, expectedOrigin: string): Promise<boolean> {
  if (window.Youpi && typeof window.Youpi.pay === 'function') {
    return Promise.resolve(true);
  }
  try {
    const parsed = new URL(sdkUrl);
    if (parsed.origin !== expectedOrigin) return Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-youpi-sdk="true"]');
    if (existing) {
      if (window.Youpi && typeof window.Youpi.pay === 'function') {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(window.Youpi?.pay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = sdkUrl;
    script.async = true;
    script.dataset.youpiSdk = 'true';
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve(Boolean(window.Youpi?.pay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function YoupiBillingSection() {
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activePlanLoading, setActivePlanLoading] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const loadConfigAndBilling = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const cfgResp = await fetch('/api/payment/config');
      if (cfgResp.ok) {
        const cfgData = (await cfgResp.json()) as PaymentConfigResponse;
        setConfig(cfgData);
      }

      const headers = await getAuthHeaders();
      if (headers.Authorization) {
        const subResp = await fetch('/api/payment/subscription', { headers });
        if (subResp.ok) {
          const data = (await subResp.json()) as {
            subscription: SubscriptionRecord | null;
            orders: OrderRecord[];
          };
          setSubscription(data.subscription);
          setOrders(data.orders || []);
        }
      }
    } catch {
      setError('Unable to load billing details right now. Please retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const pollOrderStatus = useCallback(
    async (orderId: string) => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;
        const resp = await fetch(`/api/payment/orders/${encodeURIComponent(orderId)}?refresh=1`, {
          headers,
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { order: OrderRecord };
        setActiveOrder(data.order);
        setOrders((prev) => {
          const idx = prev.findIndex((o) => o.orderId === data.order.orderId);
          if (idx === -1) return [data.order, ...prev];
          const next = [...prev];
          next[idx] = data.order;
          return next;
        });

        if (data.order.status === 'RECONCILED') {
          setNotice('Payment verified by bank reconciliation. Your plan is now active.');
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          await loadConfigAndBilling(true);
        } else if (!NON_TERMINAL_STATUSES.has(data.order.status)) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
        }
      } catch {
        // silent retry on next interval
      }
    },
    [loadConfigAndBilling],
  );

  useEffect(() => {
    loadConfigAndBilling(false);
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [loadConfigAndBilling]);

  const startPollingOrder = useCallback(
    (orderId: string) => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      void pollOrderStatus(orderId);
      pollTimerRef.current = window.setInterval(() => {
        void pollOrderStatus(orderId);
      }, 5000);
    },
    [pollOrderStatus],
  );

  const handleCheckout = async (plan: PlanDefinition) => {
    setError(null);
    setNotice(null);

    if (!auth.currentUser) {
      setError('Please sign in to start a verified UPI checkout.');
      return;
    }
    if (!config?.configured) {
      setError('Gateway Not Connected Yet — configure YouPI-PG server secrets first.');
      return;
    }

    setActivePlanLoading(plan.id);
    try {
      const headers = await getAuthHeaders();
      const returnUrl = `${window.location.origin}/complete`;
      const resp = await fetch('/api/payment/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ planId: plan.id, returnUrl }),
      });

      const data = (await resp.json()) as { order?: OrderRecord; error?: string };
      if (!resp.ok || !data.order) {
        setError(data.error || 'Unable to start UPI checkout session.');
        return;
      }

      const order = data.order;
      setActiveOrder(order);
      setOrders((prev) => [order, ...prev.filter((o) => o.orderId !== order.orderId)]);
      startPollingOrder(order.orderId);

      // Browser SDK modal is strictly for UX; plan activation always waits for server-verified RECONCILED status.
      if (config.checkoutSdkUrl && config.checkoutOrigin && order.paymentId) {
        const sdkLoaded = await loadYoupiSdk(config.checkoutSdkUrl, config.checkoutOrigin);
        if (sdkLoaded && window.Youpi && typeof window.Youpi.pay === 'function') {
          window.Youpi.pay({
            paymentId: order.paymentId,
            orderId: order.orderId,
            amount: order.amountRupees,
            currency: 'INR',
            checkoutUrl: order.checkoutUrl,
            onSuccess: () => {
              setNotice('Payment notification received. Confirming bank reconciliation with server…');
              void pollOrderStatus(order.orderId);
            },
            onClose: () => {
              void pollOrderStatus(order.orderId);
            },
          });
          return;
        }
      }

      if (order.checkoutUrl) {
        setNotice('Checkout session created. Use the Open UPI Checkout link below on mobile or desktop.');
      }
    } catch {
      setError('Unable to reach the payment server. Please retry.');
    } finally {
      setActivePlanLoading(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingOrderId(orderId);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`/api/payment/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json()) as { order?: OrderRecord; error?: string };
      if (!resp.ok || !data.order) {
        setError(data.error || 'Unable to cancel this payment session.');
        return;
      }
      setActiveOrder((prev) => (prev?.orderId === orderId ? data.order! : prev));
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? data.order! : o)));
      setNotice('Payment session cancelled.');
    } catch {
      setError('Unable to cancel payment session right now.');
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <section
      aria-labelledby="youpi-billing-heading"
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[var(--text-primary)]" />
            <h2 id="youpi-billing-heading" className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Plans &amp; UPI Billing (INR)
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Powered by YouPI-PG V2. Access activates only after server-verified bank reconciliation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadConfigAndBilling(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
        >
          {refreshing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh Status
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading billing configuration…
        </div>
      ) : (
        <>
          {!config?.configured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-semibold text-amber-200">Gateway Not Connected Yet</p>
                <p className="text-amber-100/80">
                  Real UPI checkout stays disabled until your server environment configures{' '}
                  <span className="font-mono text-[11px]">YOUPI_API_URL</span>,{' '}
                  <span className="font-mono text-[11px]">YOUPI_CHECKOUT_URL</span>,{' '}
                  <span className="font-mono text-[11px]">YOUPI_MERCHANT_ID</span>,{' '}
                  <span className="font-mono text-[11px]">YOUPI_MERCHANT_API_KEY</span>, and{' '}
                  <span className="font-mono text-[11px]">YOUPI_WEBHOOK_SECRET</span>. No simulated charges are ever created.
                </p>
              </div>
            </div>
          )}

          {subscription && (
            <div
              className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                subscription.status === 'ACTIVE'
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`w-5 h-5 ${subscription.status === 'ACTIVE' ? 'text-emerald-300' : 'text-[var(--text-secondary)]'}`}
                />
                <div className="text-xs sm:text-sm">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Current Plan: {subscription.planName}{' '}
                    <span className="ml-1.5 text-[11px] font-medium opacity-80">({subscription.status})</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    Valid through {new Date(subscription.expiresAt).toLocaleDateString()} · Order{' '}
                    <span className="font-mono">{subscription.orderId}</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(config?.plans || []).map((plan) => (
              <div
                key={plan.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">{plan.name}</h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">{plan.tagline}</p>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-[var(--text-primary)]">₹{plan.amountRupees}</span>
                    <span className="text-xs text-[var(--text-secondary)]">/ {plan.durationDays} days</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleCheckout(plan)}
                  disabled={!config?.configured || activePlanLoading !== null || !auth.currentUser}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--text-primary)] text-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {activePlanLoading === plan.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {config?.configured
                    ? auth.currentUser
                      ? `Pay ₹${plan.amountRupees} via UPI`
                      : 'Sign in to Pay'
                    : 'Gateway Not Connected'}
                </button>
              </div>
            ))}
          </div>

          {activeOrder && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm">
                  <span className="font-semibold text-[var(--text-primary)]">Active Order: </span>
                  <span className="font-mono text-[var(--text-secondary)]">{activeOrder.orderId}</span>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClasses(activeOrder.status)}`}>
                  <Clock className="w-3 h-3" />
                  {formatStatusLabel(activeOrder.status)}
                </span>
              </div>
              {activeOrder.holdReason && (
                <p className="text-xs text-[var(--text-secondary)]">{activeOrder.holdReason}</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {activeOrder.checkoutUrl && NON_TERMINAL_STATUSES.has(activeOrder.status) && (
                  <a
                    href={activeOrder.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold"
                  >
                    Open UPI Checkout
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void pollOrderStatus(activeOrder.orderId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Re-check Gateway
                </button>
                {NON_TERMINAL_STATUSES.has(activeOrder.status) && activeOrder.status !== 'PROCESSING' && (
                  <button
                    type="button"
                    onClick={() => void handleCancelOrder(activeOrder.orderId)}
                    disabled={cancellingOrderId === activeOrder.orderId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
                  >
                    {cancellingOrderId === activeOrder.orderId ? 'Cancelling…' : 'Cancel Session'}
                  </button>
                )}
              </div>
            </div>
          )}

          {orders.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Recent Payment Orders
              </h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Order ID</th>
                      <th className="py-2 px-3 font-medium">Plan</th>
                      <th className="py-2 px-3 font-medium">Amount</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 px-3 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {orders.map((ord) => (
                      <tr key={ord.orderId} className="hover:bg-[var(--bg-canvas)]/50">
                        <td className="py-2 px-3 font-mono text-[var(--text-primary)]">{ord.orderId}</td>
                        <td className="py-2 px-3 text-[var(--text-secondary)]">{ord.planName}</td>
                        <td className="py-2 px-3 text-[var(--text-primary)]">₹{ord.amountRupees}</td>
                        <td className="py-2 px-3">
                          <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClasses(ord.status)}`}>
                            {formatStatusLabel(ord.status)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[var(--text-secondary)]">
                          {new Date(ord.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
