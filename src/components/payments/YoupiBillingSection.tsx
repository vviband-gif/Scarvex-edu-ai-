import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { auth } from '../../lib/firebase';

export interface PaymentPlan {
  id: string;
  name: string;
  subtitle: string;
  amountRupees: string;
  amountPaise: number;
  currency: 'INR';
  durationDays: number;
  billingLabel: string;
  features: readonly string[];
}

export interface PaymentOrderSummary {
  orderId: string;
  paymentId: string | null;
  planId: string;
  planName: string;
  durationDays: number;
  amount: string;
  amountPaise: number;
  currency: 'INR';
  method: string;
  status: string;
  settlementState: string;
  verificationLevel: number;
  utr: string;
  checkoutUrl: string;
  subscriptionActivated: boolean;
  gatewayVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionSummary {
  userId: string;
  planId: string;
  planName: string;
  status: 'active' | 'expired';
  lastOrderId: string;
  lastPaymentId: string;
  lastUtr: string;
  startsAt: string;
  expiresAt: string;
  updatedAt: string;
}

interface PlansResponse {
  configured: boolean;
  webhooksConfigured: boolean;
  sdkScriptUrl: string;
  merchantId: string;
  returnUrl: string;
  plans: PaymentPlan[];
}

interface YoupiWindowSdk {
  pay: (opts: {
    checkoutUrl: string;
    orderId: string;
    order_id: string;
    amount: string;
    currency: 'INR';
    name: string;
    description: string;
    handler?: () => void;
    onClose?: () => void;
  }) => Promise<unknown> | unknown;
}

declare global {
  interface Window {
    Youpi?: YoupiWindowSdk;
  }
}

function safeHttpsCheckoutUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') return parsed.href;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

function loadYoupiScript(sdkScriptUrl: string, merchantId: string): Promise<boolean> {
  if (!sdkScriptUrl || typeof document === 'undefined') return Promise.resolve(false);
  const safeUrl = safeHttpsCheckoutUrl(sdkScriptUrl);
  if (!safeUrl) return Promise.resolve(false);
  if (window.Youpi) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-scarvex-youpi-sdk="true"]`,
    );
    if (existing) {
      if (window.Youpi) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(window.Youpi)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = safeUrl;
    script.async = true;
    script.setAttribute('data-scarvex-youpi-sdk', 'true');
    script.setAttribute('data-currency', 'INR');
    if (merchantId) script.setAttribute('data-merchant-id', merchantId);
    script.onload = () => resolve(Boolean(window.Youpi));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

function statusBadgeMeta(order: PaymentOrderSummary): {
  label: string;
  tone: string;
} {
  if (order.subscriptionActivated || (order.status === 'RECONCILED' && order.settlementState === 'RECONCILED')) {
    return {
      label: 'Reconciled · Paid',
      tone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
    };
  }
  switch (order.status) {
    case 'OBSERVED_SUCCESS':
      return {
        label: 'Alert Matched · Awaiting Reconciliation',
        tone: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'MANUAL_REVIEW':
      return {
        label: 'Held for Manual Review',
        tone: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'FAILED':
      return {
        label: 'Failed',
        tone: 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300',
      };
    case 'EXPIRED':
      return {
        label: 'Expired',
        tone: 'border-zinc-500/40 bg-zinc-500/10 text-[var(--text-secondary)]',
      };
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        tone: 'border-zinc-500/40 bg-zinc-500/10 text-[var(--text-secondary)]',
      };
    default:
      return {
        label: order.status || 'Pending',
        tone: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
      };
  }
}

export function YoupiBillingSection() {
  const [plansMeta, setPlansMeta] = useState<PlansResponse | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [orders, setOrders] = useState<PaymentOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [busyCancelId, setBusyCancelId] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<PaymentOrderSummary | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string> | null> => {
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken();
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const fetchAccountBilling = useCallback(async () => {
    const headers = await getAuthHeaders();
    if (!headers) {
      setIsSignedIn(false);
      setOrders([]);
      setSubscription(null);
      return;
    }
    setIsSignedIn(true);
    const [subRes, ordRes] = await Promise.all([
      fetch('/api/payment/subscription', { headers }),
      fetch('/api/payment/orders', { headers }),
    ]);
    if (subRes.ok) {
      const subData = (await subRes.json()) as { subscription: SubscriptionSummary | null };
      setSubscription(subData.subscription);
    }
    if (ordRes.ok) {
      const ordData = (await ordRes.json()) as { orders: PaymentOrderSummary[] };
      setOrders(ordData.orders || []);
    }
  }, [getAuthHeaders]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const plansRes = await fetch('/api/payment/plans');
      if (plansRes.ok) {
        const data = (await plansRes.json()) as PlansResponse;
        setPlansMeta(data);
        if (data.configured && data.sdkScriptUrl) {
          void loadYoupiScript(data.sdkScriptUrl, data.merchantId);
        }
      }
      await fetchAccountBilling();
    } catch {
      setErrorMessage('Could not load billing status. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [fetchAccountBilling]);

  useEffect(() => {
    void loadAll();
    return () => stopPolling();
  }, [loadAll, stopPolling]);

  const pollOrderStatus = useCallback(
    (orderId: string) => {
      stopPolling();
      let attempts = 0;
      const runCheck = async () => {
        attempts += 1;
        const headers = await getAuthHeaders();
        if (!headers) {
          stopPolling();
          return;
        }
        try {
          const resp = await fetch(
            `/api/payment/orders/${encodeURIComponent(orderId)}?refresh=1`,
            { headers },
          );
          if (!resp.ok) return;
          const data = (await resp.json()) as {
            order: PaymentOrderSummary;
            subscription: SubscriptionSummary | null;
          };
          setActiveOrder(data.order);
          setSubscription(data.subscription);
          setOrders((prev) => {
            const exists = prev.some((o) => o.orderId === data.order.orderId);
            if (!exists) return [data.order, ...prev];
            return prev.map((o) => (o.orderId === data.order.orderId ? data.order : o));
          });
          if (data.order.subscriptionActivated) {
            setStatusMessage(
              'Payment verified and reconciled by the server. Your subscription is now active.',
            );
            stopPolling();
          } else if (data.order.status === 'OBSERVED_SUCCESS') {
            setStatusMessage(
              'UPI payment alert matched. Waiting for bank reconciliation before activating your plan.',
            );
          } else if (data.order.status === 'MANUAL_REVIEW') {
            setStatusMessage(
              'Order is held for manual bank verification. Your plan will unlock once reconciled.',
            );
            stopPolling();
          } else if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(data.order.status)) {
            setStatusMessage(`Payment session ${data.order.status.toLowerCase()}. No charge confirmed.`);
            stopPolling();
          }
        } catch {
          // Retry on next interval
        }
        if (attempts >= 36) stopPolling();
      };
      void runCheck();
      pollTimerRef.current = window.setInterval(() => {
        void runCheck();
      }, 5000);
    },
    [getAuthHeaders, stopPolling],
  );

  // Listen to YOUPI browser CustomEvents strictly to trigger authoritative server re-check
  useEffect(() => {
    const triggerServerRecheck = (evt: Event) => {
      const detail = (evt as CustomEvent<{ order_id?: string; orderId?: string }>).detail;
      const oid = detail?.orderId || detail?.order_id || activeOrder?.orderId;
      if (oid) {
        setStatusMessage('Checking authoritative payment status with server...');
        pollOrderStatus(oid);
      }
    };
    const eventNames = [
      'youpi:payment:success',
      'youpi:payment:failed',
      'youpi:payment:suspicious',
      'youpi:payment:expired',
      'youpi:payment:cancelled',
    ];
    for (const name of eventNames) window.addEventListener(name, triggerServerRecheck);
    return () => {
      for (const name of eventNames) window.removeEventListener(name, triggerServerRecheck);
    };
  }, [activeOrder?.orderId, pollOrderStatus]);

  const handleStartCheckout = async (plan: PaymentPlan) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const headers = await getAuthHeaders();
    if (!headers) {
      setErrorMessage('Please sign in with your SCARVEX account before starting UPI checkout.');
      return;
    }

    setBusyPlanId(plan.id);
    try {
      const resp = await fetch('/api/payment/session', {
        method: 'POST',
        headers,
        body: JSON.stringify({ planId: plan.id }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        order?: PaymentOrderSummary;
        sdkScriptUrl?: string;
        merchantId?: string;
      };
      if (!resp.ok || !data.order) {
        setErrorMessage(data.error || 'Could not start UPI checkout session.');
        return;
      }

      const order = data.order;
      setActiveOrder(order);
      setOrders((prev) => [order, ...prev.filter((o) => o.orderId !== order.orderId)]);
      pollOrderStatus(order.orderId);

      const safeUrl = safeHttpsCheckoutUrl(order.checkoutUrl);
      if (!safeUrl) {
        setErrorMessage('Gateway returned an invalid checkout URL.');
        return;
      }

      const sdkLoaded = await loadYoupiScript(data.sdkScriptUrl || '', data.merchantId || '');
      if (sdkLoaded && window.Youpi) {
        // Browser callback never unlocks access; it only prompts an authoritative server check.
        await window.Youpi.pay({
          checkoutUrl: safeUrl,
          orderId: order.orderId,
          order_id: order.orderId,
          amount: order.amount,
          currency: 'INR',
          name: 'SCARVEX EDU AI',
          description: plan.name,
          handler: () => {
            setStatusMessage('Verifying payment settlement with server...');
            pollOrderStatus(order.orderId);
          },
          onClose: () => {
            pollOrderStatus(order.orderId);
          },
        });
      } else {
        setStatusMessage(
          'Payment session created. Tap "Open UPI Checkout" below to complete payment on your phone.',
        );
      }
    } catch {
      setErrorMessage('Network error while contacting payment server.');
    } finally {
      setBusyPlanId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const headers = await getAuthHeaders();
    if (!headers) return;
    setBusyCancelId(orderId);
    setErrorMessage(null);
    try {
      const resp = await fetch(`/api/payment/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
        headers,
      });
      const data = (await resp.json().catch(() => ({}))) as {
        order?: PaymentOrderSummary;
        error?: string;
      };
      if (!resp.ok || !data.order) {
        setErrorMessage(data.error || 'Could not cancel this order.');
        return;
      }
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? data.order! : o)));
      if (activeOrder?.orderId === orderId) setActiveOrder(data.order);
      stopPolling();
    } finally {
      setBusyCancelId(null);
    }
  };

  const isActiveSub = subscription?.status === 'active';

  return (
    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[var(--text-primary)]" />
            <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
              Plans &amp; UPI Billing (INR)
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Powered by self-hosted YOUPI PG V2. Plans activate only after verified bank
            reconciliation — never from browser redirects.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Active Subscription Banner */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isActiveSub ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
          ) : (
            <ShieldCheck className="w-5 h-5 text-[var(--text-secondary)] shrink-0" />
          )}
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {isActiveSub ? subscription.planName : 'Free Plan Active'}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {isActiveSub
                ? `Valid until ${new Date(subscription.expiresAt).toLocaleDateString('en-IN')} · UTR ${subscription.lastUtr || 'Recorded'}`
                : 'Upgrade anytime via UPI QR or mobile UPI app with zero auto-debit.'}
            </p>
          </div>
        </div>
        {isActiveSub && (
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
            Reconciled
          </span>
        )}
      </div>

      {/* Honest Gateway Configuration Notice */}
      {plansMeta && !plansMeta.configured && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">YOUPI PG V2 Gateway Not Connected Yet</p>
            <p className="mt-0.5 opacity-90">
              Checkout stays locked until your server sets <code>YOUPI_API_URL</code>,{' '}
              <code>YOUPI_MERCHANT_ID</code>, <code>YOUPI_MERCHANT_API_KEY</code>, and{' '}
              <code>YOUPI_WEBHOOK_SECRET</code>. No mock payments are processed.
            </p>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-800 dark:text-sky-200 flex items-start gap-2">
          <Clock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Active Checkout Fallback Link (mobile UPI app friendly) */}
      {activeOrder &&
        !activeOrder.subscriptionActivated &&
        !['FAILED', 'EXPIRED', 'CANCELLED'].includes(activeOrder.status) &&
        safeHttpsCheckoutUrl(activeOrder.checkoutUrl) && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-semibold text-[var(--text-primary)]">
                Pending Order: {activeOrder.orderId} (₹{activeOrder.amount} INR)
              </p>
              <p className="text-[var(--text-secondary)]">
                Status: {statusBadgeMeta(activeOrder).label}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={safeHttpsCheckoutUrl(activeOrder.checkoutUrl)!}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium"
              >
                Open UPI Checkout
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => void handleCancelOrder(activeOrder.orderId)}
                disabled={busyCancelId === activeOrder.orderId}
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {busyCancelId === activeOrder.orderId ? 'Cancelling…' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

      {/* Plan Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(plansMeta?.plans || []).map((plan) => {
          const disabled =
            loading || busyPlanId !== null || !plansMeta?.configured || !isSignedIn;
          return (
            <div
              key={plan.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">{plan.name}</p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{plan.subtitle}</p>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-[var(--text-primary)]">
                    ₹{plan.amountRupees}
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    INR {plan.billingLabel}
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={() => void handleStartCheckout(plan)}
                className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold transition-opacity bg-[var(--text-primary)] text-[var(--bg-canvas)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
              >
                {busyPlanId === plan.id ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Creating UPI Session…
                  </>
                ) : !isSignedIn ? (
                  'Sign In to Pay via UPI'
                ) : !plansMeta?.configured ? (
                  'Gateway Setup Required'
                ) : (
                  `Pay ₹${plan.amountRupees} via UPI`
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Transaction History */}
      {orders.length > 0 && (
        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
          <h4 className="text-xs font-semibold text-[var(--text-primary)]">Transaction History</h4>
          <div className="space-y-2">
            {orders.slice(0, 8).map((ord) => {
              const badge = statusBadgeMeta(ord);
              const canCancel =
                !ord.subscriptionActivated &&
                !['FAILED', 'EXPIRED', 'CANCELLED', 'RECONCILED'].includes(ord.status);
              return (
                <div
                  key={ord.orderId}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      {ord.planName} · ₹{ord.amount} INR
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {ord.orderId} · {new Date(ord.createdAt).toLocaleString('en-IN')}
                      {ord.utr ? ` · UTR ${ord.utr}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${badge.tone}`}>
                      {badge.label}
                    </span>
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => void handleCancelOrder(ord.orderId)}
                        disabled={busyCancelId === ord.orderId}
                        className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
