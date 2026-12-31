import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { auth } from '../../lib/firebase';

interface ReturnOrderRecord {
  orderId: string;
  planName: string;
  amountRupees: string;
  currency: 'INR';
  status: string;
  utr: string | null;
  holdReason: string | null;
  updatedAt: string;
}

interface PaymentReturnScreenProps {
  onReturnToApp: () => void;
}

export function PaymentReturnScreen({ onReturnToApp }: PaymentReturnScreenProps) {
  const [orderId] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('orderId') || '').trim();
    } catch {
      return '';
    }
  });
  const [order, setOrder] = useState<ReturnOrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const checkOrder = useCallback(async () => {
    if (!orderId) {
      setError('No order reference found in the return URL.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) {
        setError('Please sign in to verify your order status with the server.');
        setLoading(false);
        return;
      }
      const token = await user.getIdToken();
      const resp = await fetch(`/api/payment/orders/${encodeURIComponent(orderId)}?refresh=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json()) as { order?: ReturnOrderRecord; error?: string };
      if (!resp.ok || !data.order) {
        setError(data.error || 'Could not retrieve order verification status.');
        return;
      }
      setOrder(data.order);
    } catch {
      setError('Unable to reach the server to verify payment status.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void checkOrder();
  }, [checkOrder]);

  const isVerified = order?.status === 'RECONCILED';
  const isFailed =
    order?.status === 'FAILED' ||
    order?.status === 'EXPIRED' ||
    order?.status === 'CANCELLED' ||
    order?.status === 'COD_NOT_ACCEPTED';

  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-5">
        <div className="flex items-center gap-3">
          {loading ? (
            <Loader2 className="w-7 h-7 animate-spin text-[var(--text-secondary)]" />
          ) : isVerified ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          ) : isFailed ? (
            <XCircle className="w-7 h-7 text-rose-400" />
          ) : (
            <Clock className="w-7 h-7 text-amber-400" />
          )}
          <div>
            <h1 className="text-lg font-semibold">
              {loading
                ? 'Verifying Payment Status'
                : isVerified
                  ? 'Payment Verified & Active'
                  : isFailed
                    ? 'Payment Not Completed'
                    : 'Awaiting Bank Reconciliation'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Status is always confirmed directly by our server with YouPI-PG.
            </p>
          </div>
        </div>

        {orderId && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs space-y-1.5">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Order ID</span>
              <span className="font-mono text-[var(--text-primary)]">{orderId}</span>
            </div>
            {order && (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Plan</span>
                  <span className="text-[var(--text-primary)]">{order.planName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Amount</span>
                  <span className="text-[var(--text-primary)]">₹{order.amountRupees} {order.currency}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Server Status</span>
                  <span className="font-semibold text-[var(--text-primary)]">{order.status}</span>
                </div>
                {order.utr && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">UTR</span>
                    <span className="font-mono text-[var(--text-primary)]">{order.utr}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {order?.holdReason && !isVerified && (
          <p className="text-xs text-[var(--text-secondary)]">{order.holdReason}</p>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void checkOrder()}
            disabled={loading}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-check Status
          </button>
          <button
            type="button"
            onClick={onReturnToApp}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to App
          </button>
        </div>
      </div>
    </main>
  );
}
