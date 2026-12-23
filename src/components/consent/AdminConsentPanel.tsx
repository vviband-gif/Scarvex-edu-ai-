import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  type AdminConsentOverviewResponse,
  fetchAdminConsentOverview,
} from '../../lib/consentApi';

export const AdminConsentPanel: React.FC = () => {
  const [data, setData] = useState<AdminConsentOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetchAdminConsentOverview();
      setData(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load consent overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const metrics = data
    ? [
        { label: 'Total Requests', value: data.counts.totalRequests },
        { label: 'Pending Verification', value: data.counts.pendingVerification },
        { label: 'Pending Consent', value: data.counts.pendingConsent },
        { label: 'Approved', value: data.counts.approved },
        { label: 'Rejected', value: data.counts.rejected },
        { label: 'Withdrawn', value: data.counts.withdrawn },
        { label: 'Expired', value: data.counts.expired },
        { label: 'Withdrawal Deletions', value: data.counts.withdrawalDeletionsQueued },
      ]
    : [];

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[#292929] bg-[#0B0B0D] p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#FFFFFF] font-semibold text-sm">
            <ShieldCheck className="h-4 w-4" />
            Parent &amp; Guardian Consent Oversight (Minimized PII)
          </div>
          <p className="text-[11px] text-[#A1A1AA]">
            {data?.privacyGuarantee ||
              'Aggregate consent metrics and immutable audit events only. Zero guardian identity documents or raw birth dates are exposed.'}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#292929] bg-[#16161A] px-3.5 py-2 font-semibold text-[#FFFFFF] hover:border-[#52525B]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#52525B] bg-[#181818] px-4 py-3 text-[#FFFFFF] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-4 space-y-1"
              >
                <p className="text-[10px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                  {m.label}
                </p>
                <p className="text-2xl font-semibold text-[#FFFFFF]">{m.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#FFFFFF]">
                Immutable Consent Audit Trail ({data.auditLogs.length})
              </h3>
              <span className="text-[10px] text-[#71717A]">
                Notice {data.dpdpNoticeVersion}
              </span>
            </div>

            {data.auditLogs.length === 0 ? (
              <p className="text-[11px] text-[#A1A1AA]">No consent audit events recorded yet.</p>
            ) : (
              <div className="max-h-96 overflow-y-auto divide-y divide-[#1E1E22]">
                {data.auditLogs.map((log) => (
                  <div
                    key={log.logId}
                    className="py-2.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#FFFFFF]">
                        {log.eventType}{' '}
                        <span className="font-normal text-[#A1A1AA]">
                          ({log.actorRole} • {log.outcome})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#A1A1AA]">{log.detail}</p>
                    </div>
                    <span className="text-[10px] text-[#71717A] shrink-0">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
