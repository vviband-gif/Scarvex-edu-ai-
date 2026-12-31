import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  adminApiRequest,
  formatRelativeTime,
  type AdminIdentity,
  type AttackingIpRow,
  type ProbeCategoryRow,
  type SecurityEventRow,
  type SecuritySeverity,
} from './types';

function SeverityBadge({ severity }: { severity: SecuritySeverity }) {
  const styles: Record<SecuritySeverity, string> = {
    critical: 'bg-red-50 text-[#DC2626] border-red-200',
    high: 'bg-red-50/70 text-[#DC2626] border-red-200/80',
    medium: 'bg-amber-50 text-[#D97706] border-amber-200',
    low: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium capitalize ${styles[severity]}`}>
      {severity}
    </span>
  );
}

function StatusBadge({ status }: { status: AttackingIpRow['status'] }) {
  const styles: Record<AttackingIpRow['status'], string> = {
    Blocked: 'bg-red-50 text-[#DC2626] border-red-200',
    'Rate-Limited': 'bg-amber-50 text-[#D97706] border-amber-200',
    Monitored: 'bg-purple-50 text-[#6D28D9] border-purple-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${styles[status]}`}>
      {status}
    </span>
  );
}

interface SecurityThreatsSectionProps {
  apiBase: string;
  admin: AdminIdentity;
  onUnauthorized: () => void;
}

export const SecurityThreatsSection: React.FC<SecurityThreatsSectionProps> = ({
  apiBase,
  admin,
  onUnauthorized,
}) => {
  const [ips, setIps] = useState<AttackingIpRow[]>([]);
  const [categories, setCategories] = useState<ProbeCategoryRow[]>([]);
  const [totalCatEvents, setTotalCatEvents] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'monitored' | 'rate-limited' | 'blocked'>('all');
  const [sortBy, setSortBy] = useState<'count' | 'ip' | 'lastSeen' | 'status'>('count');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Detail drawer state
  const [drawerIp, setDrawerIp] = useState<string | null>(null);
  const [drawerEvents, setDrawerEvents] = useState<SecurityEventRow[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);

  // Manual block modal state
  const [blockTarget, setBlockTarget] = useState<string | null>(null);
  const [blockReason, setBlockReason] = useState('');
  const [blockDuration, setBlockDuration] = useState<number>(24);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = new URLSearchParams({
      search,
      status: statusFilter,
      sort: sortBy,
      dir: sortDir,
    });
    const [ipRes, catRes] = await Promise.all([
      adminApiRequest<{ rows: AttackingIpRow[] }>(apiBase, `/threats/ips?${qs.toString()}`),
      adminApiRequest<{ categories: ProbeCategoryRow[]; total: number }>(apiBase, '/threats/categories'),
    ]);
    setLoading(false);
    if (ipRes.status === 404 || catRes.status === 404) {
      onUnauthorized();
      return;
    }
    if (!ipRes.ok || !catRes.ok) {
      setError(ipRes.error || catRes.error || 'Failed to load security telemetry.');
      return;
    }
    setIps(ipRes.data?.rows || []);
    setCategories(catRes.data?.categories || []);
    setTotalCatEvents(catRes.data?.total || 0);
  }, [apiBase, search, statusFilter, sortBy, sortDir, onUnauthorized]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchData();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchData]);

  const openIpDrawer = async (ip: string) => {
    setDrawerIp(ip);
    setDrawerLoading(true);
    setDrawerEvents([]);
    const res = await adminApiRequest<{ events: SecurityEventRow[] }>(
      apiBase,
      `/threats/ips/${encodeURIComponent(ip)}/logs`,
    );
    setDrawerLoading(false);
    if (res.status === 404) {
      onUnauthorized();
      return;
    }
    if (res.ok && res.data) {
      setDrawerEvents(res.data.events);
    }
  };

  const handleSort = (col: 'count' | 'ip' | 'lastSeen' | 'status') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleBlockConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockTarget) return;
    setActionBusy(true);
    setFeedback('');
    const res = await adminApiRequest(apiBase, '/threats/ips/block', {
      method: 'POST',
      csrfToken: admin.csrfToken,
      body: {
        ip: blockTarget.trim(),
        reason: blockReason.trim() || 'Blocked from Security Command Panel',
        durationHours: blockDuration,
      },
    });
    setActionBusy(false);
    if (!res.ok) {
      setFeedback(res.error || 'Failed to block IP.');
      return;
    }
    setBlockTarget(null);
    setBlockReason('');
    setFeedback(`Blocked ${blockTarget}.`);
    fetchData();
  };

  const handleUnblock = async (ip: string) => {
    setActionBusy(true);
    setFeedback('');
    const res = await adminApiRequest(apiBase, '/threats/ips/unblock', {
      method: 'POST',
      csrfToken: admin.csrfToken,
      body: { ip },
    });
    setActionBusy(false);
    if (!res.ok) {
      setFeedback(res.error || 'Failed to unblock IP.');
      return;
    }
    setFeedback(`Unblocked ${ip}.`);
    fetchData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0B0D12]">Security &amp; Threats</h2>
          <p className="text-xs text-slate-500">
            Real WAF edge detections, rate-limit events, and probe breakdown from the last 30 days.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBlockTarget('');
              setBlockReason('');
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-medium transition-colors"
          >
            <Ban className="w-3.5 h-3.5" />
            Block IP
          </button>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-[#DC2626]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl bg-purple-50 border border-purple-200 px-4 py-2.5 text-xs text-[#6D28D9] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* A. Attacking IPs (Last 30 Days) */}
      <section className="rounded-xl bg-white border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0B0D12]">Attacking IPs (Last 30 Days)</h3>
            <p className="text-xs text-slate-500">Click any row to inspect sanitized request headers and timestamps.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, path, category..."
                className="h-8 pl-8 pr-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs w-52 focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/25"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="blocked">Blocked</option>
              <option value="rate-limited">Rate-Limited</option>
              <option value="monitored">Monitored</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8F9FB] border-b border-[#E5E7EB] text-slate-500 font-medium">
                <th className="px-4 py-2.5">
                  <button type="button" onClick={() => handleSort('ip')} className="inline-flex items-center gap-1 hover:text-[#0B0D12]">
                    IP Address <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button type="button" onClick={() => handleSort('count')} className="inline-flex items-center gap-1 hover:text-[#0B0D12]">
                    Request Count <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5">Top Targeted Path</th>
                <th className="px-4 py-2.5">Threat Category</th>
                <th className="px-4 py-2.5">
                  <button type="button" onClick={() => handleSort('lastSeen')} className="inline-flex items-center gap-1 hover:text-[#0B0D12]">
                    Last Seen <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1 hover:text-[#0B0D12]">
                    Status <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading real security events...
                  </td>
                </tr>
              ) : ips.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <CheckCircle2 className="w-6 h-6 text-[#6D28D9]" />
                      <p className="text-xs font-medium text-[#0B0D12]">No attacking IPs recorded yet</p>
                      <p className="text-[11px] text-slate-400">
                        Blocked probes and suspicious requests will appear here automatically as they occur.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                ips.map((row) => (
                  <tr
                    key={row.ip}
                    onClick={() => openIpDrawer(row.ip)}
                    className="hover:bg-[#F8F9FB] cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-mono font-medium text-[#0B0D12] whitespace-nowrap">
                      {row.ip}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{row.requestCount}</td>
                    <td className="px-4 py-3 font-mono text-slate-600 max-w-[220px] truncate">
                      {row.topTargetedPath}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-700">{row.threatCategory.replace(/_/g, ' ')}</span>
                        <SeverityBadge severity={row.severity} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatRelativeTime(row.lastSeen)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openIpDrawer(row.ip)}
                          className="h-7 px-2 rounded-md border border-[#E5E7EB] bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          View Log
                        </button>
                        {row.status === 'Blocked' ? (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleUnblock(row.ip)}
                            className="h-7 px-2 rounded-md border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[#6D28D9]"
                          >
                            Unblock
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => {
                              setBlockTarget(row.ip);
                              setBlockReason(`Repeated ${row.threatCategory.replace(/_/g, ' ')} probes`);
                            }}
                            className="h-7 px-2 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626]"
                          >
                            Block IP
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* B. Where the Probes Concentrated (Exact 10 Vectors) */}
      <section className="rounded-xl bg-white border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0B0D12]">Where the Probes Concentrated</h3>
            <p className="text-xs text-slate-500">
              Category breakdown across all 10 monitored attack vectors ({totalCatEvents} recorded events).
            </p>
          </div>
          <ShieldAlert className="w-4 h-4 text-[#6D28D9]" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8F9FB] border-b border-[#E5E7EB] text-slate-500 font-medium">
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Recorded Events</th>
                <th className="px-4 py-2.5 w-48">Share (%)</th>
                <th className="px-4 py-2.5">Severity</th>
                <th className="px-4 py-2.5">Sample Pattern</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {categories.map((cat) => (
                <tr key={cat.id} className="hover:bg-[#F8F9FB]">
                  <td className="px-4 py-2.5 font-medium text-[#0B0D12]">{cat.category}</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-700">{cat.recordedEvents}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, cat.sharePercent)}%`,
                            backgroundColor:
                              cat.severity === 'critical' || cat.severity === 'high'
                                ? '#DC2626'
                                : cat.severity === 'medium'
                                  ? '#D97706'
                                  : '#6D28D9',
                          }}
                        />
                      </div>
                      <span className="tabular-nums text-slate-600 w-10 text-right">
                        {cat.sharePercent}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <SeverityBadge severity={cat.severity} />
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {cat.samplePattern}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Slide-Over Detail Drawer (XSS-safe React text bindings only) */}
      {drawerIp && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setDrawerIp(null)}>
          <aside
            className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-[#E5E7EB] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-[#0B0D12] font-mono">{drawerIp}</h4>
                <p className="text-xs text-slate-500">Recent sanitized request headers, User-Agent &amp; timestamps</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerIp(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FB]">
              {drawerLoading ? (
                <p className="text-xs text-slate-500 text-center py-8">Loading IP event log...</p>
              ) : drawerEvents.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">No recorded request events for this IP.</p>
              ) : (
                drawerEvents.map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-white border border-[#E5E7EB] p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#0B0D12]">
                        {ev.method} {ev.path}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <SeverityBadge severity={ev.severity} />
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          HTTP {ev.statusCode}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {new Date(ev.timestamp).toLocaleString()} · {ev.category.replace(/_/g, ' ')} · {ev.matchedPattern}
                    </p>
                    <div className="rounded-lg bg-[#F8F9FB] border border-[#E5E7EB] p-2 space-y-1 font-mono text-[11px] text-slate-600 break-all">
                      <p>
                        <span className="text-slate-400">user-agent:</span> {ev.userAgent || '(empty)'}
                      </p>
                      {Object.entries(ev.headers || {}).map(([k, v]) => (
                        <p key={k}>
                          <span className="text-slate-400">{k}:</span> {v}
                        </p>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Block IP Modal */}
      {blockTarget !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={() => setBlockTarget(null)}>
          <form
            onSubmit={handleBlockConfirm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white border border-[#E5E7EB] p-5 shadow-2xl space-y-4"
          >
            <h4 className="text-sm font-semibold text-[#0B0D12]">Block IP Address</h4>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">IPv4 / IPv6 Address</label>
              <input
                type="text"
                required
                value={blockTarget}
                onChange={(e) => setBlockTarget(e.target.value)}
                placeholder="203.0.113.42"
                className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Reason</label>
              <input
                type="text"
                required
                minLength={3}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Automated vulnerability scanner"
                className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Duration</label>
              <select
                value={blockDuration}
                onChange={(e) => setBlockDuration(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
              >
                <option value={1}>1 hour</option>
                <option value={24}>24 hours</option>
                <option value={168}>7 days</option>
                <option value={720}>30 days</option>
                <option value={0}>Permanent (until manually unblocked)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlockTarget(null)}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-medium disabled:opacity-60"
              >
                {actionBusy ? 'Blocking...' : 'Confirm Block'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
