import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { auth } from '../../lib/firebase';
import type { PaymentOrderSummary } from './YoupiBillingSection';

interface PaymentReturnScreenProps {
  onBackToApp: () => void;
}

export function PaymentReturnScreen({ onBackToApp }: PaymentReturnScreenProps) {
  const [orderId] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('orderId') || params.get('order_id') || '').trim();
  });
  const [order, setOrder] = useState<PaymentOrderSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const checkStatus = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      setError('No order reference found in this return URL.');
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      setLoading(false);
      setError('Please sign in to verify this order’s status.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const resp = await fetch(
        `/api/payment/orders/${encodeURIComponent(orderId)}?refresh=1`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!resp.ok) {
        setError('Could not find this payment order for your account.');
        return;
      }
      const data = (await resp.json()) as { order: PaymentOrderSummary };
      setOrder(data.order);
    } catch {
      setError('Unable to reach server to verify payment settlement.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const verifiedPaid = Boolean(order?.subscriptionActivated);
  const isTerminalFail = order && ['FAILED', 'EXPIRED', 'CANCELLED'].includes(order.status);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex items-center gap-3">
          {loading ? (
            <Loader2 className="w-7 h-7 animate-spin text-[var(--text-secondary)]" />
          ) : verifiedPaid ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-500" />
          ) : isTerminalFail ? (
            <XCircle className="w-7 h-7 text-rose-500" />
          ) : (
            <Clock className="w-7 h-7 text-amber-500" />
          )}
          <div>
            <h1 className="text-base font-semibold">
              {loading
                ? 'Verifying payment settlement…'
                : verifiedPaid
                  ? 'Payment Reconciled & Active'
                  : isTerminalFail
                    ? `Payment ${order?.status}`
                    : 'Awaiting Bank Reconciliation'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Order: {orderId || 'Unavailable'}
            </p>
          </div>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          {verifiedPaid
            ? `Your ${order?.planName} plan (₹${order?.amount} INR) has been verified on the server${order?.utr ? ` (UTR ${order.utr})` : ''}.`
            : error
              ? error
              : 'Redirecting back to SCARVEX does not confirm payment by itself. Your plan unlocks automatically once the server verifies the signed RECONCILED settlement event.'}
        </p>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={() => void checkStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Check Again
          </button>
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to SCARVEX
          </button>
        </div>
      </div>
    </div>
  );
}
