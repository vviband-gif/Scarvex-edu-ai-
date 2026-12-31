import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileWarning,
  Globe,
  Lock,
  Megaphone,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  adminApiRequest,
  formatRelativeTime,
  formatUptime,
  type AdminIdentity,
  type AnalyticsResponse,
  type AuditLogRow,
  type ContentResponse,
  type ManagedUserRow,
  type OverviewResponse,
  type SettingsResponse,
} from './types';

interface SectionCommonProps {
  apiBase: string;
  admin: AdminIdentity;
  onUnauthorized: () => void;
}

// ---------------------------------------------------------------------------
// 1. OVERVIEW
// ---------------------------------------------------------------------------
export const OverviewSection: React.FC<SectionCommonProps & { onJumpSecurity: () => void }> = ({
  apiBase,
  onUnauthorized,
  onJumpSecurity,
}) => {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await adminApiRequest<OverviewResponse>(apiBase, '/overview');
    setLoading(false);
    if (res.status === 404) {
      onUnauthorized();
      return;
    }
    if (!res.ok || !res.data) {
      setError(res.error || 'Failed to load overview metrics.');
      return;
    }
    setData(res.data);
  }, [apiBase, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const cards = data
    ? [
        {
          label: 'Total Requests (30d)',
          value: data.kpis.totalRequests.total30d,
          delta: `${data.kpis.totalRequests.last24h} in 24h`,
          accent: 'text-[#0B0D12]',
          icon: Activity,
          iconBg: 'bg-purple-50 text-[#6D28D9]',
        },
        {
          label: 'Blocked / Suspicious Probes',
          value: data.kpis.blockedProbes.total30d,
          delta: `${data.kpis.blockedProbes.last24h} in 24h`,
          accent: data.kpis.blockedProbes.total30d > 0 ? 'text-[#DC2626]' : 'text-[#0B0D12]',
          icon: ShieldCheck,
          iconBg: data.kpis.blockedProbes.total30d > 0 ? 'bg-red-50 text-[#DC2626]' : 'bg-slate-100 text-slate-600',
        },
        {
          label: 'Unique Attacking IPs (30d)',
          value: data.kpis.uniqueAttackingIps.total30d,
          delta: `${data.kpis.uniqueAttackingIps.last24h} in 24h`,
          accent: data.kpis.uniqueAttackingIps.total30d > 0 ? 'text-[#D97706]' : 'text-[#0B0D12]',
          icon: Globe,
          iconBg: data.kpis.uniqueAttackingIps.total30d > 0 ? 'bg-amber-50 text-[#D97706]' : 'bg-slate-100 text-slate-600',
        },
        {
          label: 'Failed Admin Logins',
          value: data.kpis.failedAdminLogins.total30d,
          delta: `${data.kpis.failedAdminLogins.last24h} in 24h`,
          accent: data.kpis.failedAdminLogins.total30d > 0 ? 'text-[#DC2626]' : 'text-[#0B0D12]',
          icon: Lock,
          iconBg: data.kpis.failedAdminLogins.total30d > 0 ? 'bg-red-50 text-[#DC2626]' : 'bg-slate-100 text-slate-600',
        },
        {
          label: 'Active Students / Users',
          value: data.kpis.activeUsers.total30d,
          delta: `${data.kpis.activeUsers.last24h} in 24h`,
          accent: 'text-[#0B0D12]',
          icon: Users,
          iconBg: 'bg-purple-50 text-[#6D28D9]',
        },
        {
          label: 'Live Platform Errors (5xx)',
          value: data.kpis.liveErrors5xx.total30d,
          delta: `${data.kpis.liveErrors5xx.last24h} in 24h`,
          accent: data.kpis.liveErrors5xx.total30d > 0 ? 'text-[#DC2626]' : 'text-[#0B0D12]',
          icon: FileWarning,
          iconBg: data.kpis.liveErrors5xx.total30d > 0 ? 'bg-red-50 text-[#DC2626]' : 'bg-slate-100 text-slate-600',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0B0D12]">Overview</h2>
          <p className="text-xs text-slate-500">Live server telemetry, security posture, and recent high-severity alerts.</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] hover:bg-slate-50 text-xs font-medium text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-[#DC2626]">{error}</div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-[#E5E7EB] p-5" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl bg-white border border-[#E5E7EB] p-5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-500">{card.label}</p>
                    <p className={`text-2xl font-semibold tabular-nums tracking-tight ${card.accent}`}>
                      {card.value.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-slate-400">{card.delta}</p>
                  </div>
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B0D12]">
                <Server className="w-4 h-4 text-[#6D28D9]" />
                System Health
              </div>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                  <dt className="text-slate-500">Uptime</dt>
                  <dd className="font-mono font-medium text-[#0B0D12]">{formatUptime(data.health.uptimeSec)}</dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                  <dt className="text-slate-500">Memory (RSS / Heap)</dt>
                  <dd className="font-mono text-[#0B0D12]">
                    {data.health.memoryRssMb} MB / {data.health.memoryHeapMb} MB
                  </dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                  <dt className="text-slate-500">WAF Probe Blocker</dt>
                  <dd className={data.health.wafActive ? 'font-medium text-[#6D28D9]' : 'font-medium text-[#D97706]'}>
                    {data.health.wafActive ? 'Enforcing' : 'Monitor Only'}
                  </dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                  <dt className="text-slate-500">Blocked IPs</dt>
                  <dd className="font-mono text-[#0B0D12]">{data.health.blockedIpCount}</dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                  <dt className="text-slate-500">Active Admin Sessions</dt>
                  <dd className="font-mono text-[#0B0D12]">{data.health.activeAdminSessions}</dd>
                </div>
                <div className="flex justify-between py-1">
                  <dt className="text-slate-500">Runtime</dt>
                  <dd className="font-mono text-slate-600">{data.health.nodeVersion}</dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-2 rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0B0D12]">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
                  Recent High-Severity Alerts
                </div>
                <button
                  type="button"
                  onClick={onJumpSecurity}
                  className="text-xs font-medium text-[#6D28D9] hover:underline"
                >
                  Open Security &amp; Threats
                </button>
              </div>
              {data.recentAlerts.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <CheckCircle2 className="w-6 h-6 text-[#6D28D9] mx-auto" />
                  <p className="text-xs font-medium text-[#0B0D12]">No high-severity alerts recorded</p>
                  <p className="text-[11px] text-slate-400">
                    Critical and high-severity probes will surface here immediately.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] text-xs">
                  {data.recentAlerts.map((alert) => (
                    <li key={alert.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-[#0B0D12] truncate">
                          {alert.method} {alert.path}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {alert.ip} · {alert.category.replace(/_/g, ' ')} · {alert.matchedPattern}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#DC2626] text-[10px] font-medium uppercase">
                          {alert.severity}
                        </span>
                        <span className="text-[11px] text-slate-400">{formatRelativeTime(alert.timestamp)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. USERS & ROLES
// ---------------------------------------------------------------------------
export const UsersRolesSection: React.FC<SectionCommonProps> = ({ apiBase, admin, onUnauthorized }) => {
  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ search, role: roleFilter });
    const res = await adminApiRequest<{ users: ManagedUserRow[] }>(apiBase, `/users?${qs.toString()}`);
    setLoading(false);
    if (res.status === 404) {
      onUnauthorized();
      return;
    }
    if (res.ok && res.data) setUsers(res.data.users);
  }, [apiBase, search, roleFilter, onUnauthorized]);

  useEffect(() => {
    const t = window.setTimeout(load, 150);
    return () => window.clearTimeout(t);
  }, [load]);

  const moderate = async (email: string, status: ManagedUserRow['status']) => {
    setFeedback('');
    const res = await adminApiRequest(apiBase, `/users/${encodeURIComponent(email)}/moderate`, {
      method: 'POST',
      csrfToken: admin.csrfToken,
      body: { status, note: `Updated to ${status} by admin panel` },
    });
    if (!res.ok) {
      setFeedback(res.error || 'Action failed.');
      return;
    }
    setFeedback(`Account ${email} marked as ${status}.`);
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-[#0B0D12]">Users &amp; Roles</h2>
        <p className="text-xs text-slate-500">Audit verified accounts and apply suspend, ban, or restore actions.</p>
      </div>
      {feedback && (
        <div className="rounded-lg bg-purple-50 border border-purple-200 px-3 py-2 text-xs text-[#6D28D9]">
          {feedback}
        </div>
      )}
      <div className="rounded-xl bg-white border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex flex-wrap gap-2 justify-between items-center">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email or name..."
              className="h-8 pl-8 pr-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs w-56"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
          >
            <option value="all">All Roles</option>
            <option value="ADMIN">Admins</option>
            <option value="TEACHER">Teachers</option>
            <option value="STUDENT">Students</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8F9FB] border-b border-[#E5E7EB] text-slate-500 font-medium">
                <th className="px-4 py-2.5">Account</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Last Seen</th>
                <th className="px-4 py-2.5 text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">Loading accounts...</td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No user accounts recorded yet.</td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.email} className="hover:bg-[#F8F9FB]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0B0D12]">{u.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-[#6D28D9] text-[11px] font-medium">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[11px] font-medium capitalize ${
                          u.status === 'active'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : u.status === 'suspended'
                              ? 'bg-amber-50 text-[#D97706] border-amber-200'
                              : 'bg-red-50 text-[#DC2626] border-red-200'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatRelativeTime(u.lastSeenAt)}</td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {u.email !== admin.email && (
                        <>
                          {u.status !== 'active' && (
                            <button
                              type="button"
                              onClick={() => moderate(u.email, 'active')}
                              className="h-7 px-2 rounded-md border border-purple-200 bg-purple-50 text-[#6D28D9]"
                            >
                              Restore
                            </button>
                          )}
                          {u.status !== 'suspended' && (
                            <button
                              type="button"
                              onClick={() => moderate(u.email, 'suspended')}
                              className="h-7 px-2 rounded-md border border-amber-200 bg-amber-50 text-[#D97706]"
                            >
                              Suspend
                            </button>
                          )}
                          {u.status !== 'banned' && (
                            <button
                              type="button"
                              onClick={() => moderate(u.email, 'banned')}
                              className="h-7 px-2 rounded-md border border-red-200 bg-red-50 text-[#DC2626]"
                            >
                              Ban
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. CONTENT & MODULES
// ---------------------------------------------------------------------------
export const ContentModulesSection: React.FC<SectionCommonProps> = ({ apiBase, admin, onUnauthorized }) => {
  const [data, setData] = useState<ContentResponse | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'students' | 'teachers'>('all');
  const [severity, setSeverity] = useState<'info' | 'warning'>('info');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await adminApiRequest<ContentResponse>(apiBase, '/content');
    if (res.status === 404) {
      onUnauthorized();
      return;
    }
    if (res.ok && res.data) setData(res.data);
  }, [apiBase, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await adminApiRequest(apiBase, '/content/announcements', {
      method: 'POST',
      csrfToken: admin.csrfToken,
      body: { title, body, audience, severity },
    });
    setBusy(false);
    if (res.ok) {
      setTitle('');
      setBody('');
      load();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await adminApiRequest(apiBase, `/content/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      csrfToken: admin.csrfToken,
    });
    if (res.ok) load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#0B0D12]">Content &amp; Modules</h2>
        <p className="text-xs text-slate-500">Real SCARVEX EDU AI module counts and platform announcements.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-white border border-[#E5E7EB] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Active Lesson Views</p>
            <p className="text-2xl font-semibold text-[#0B0D12] tabular-nums">{data?.catalog.totalLessons ?? '—'}</p>
          </div>
          <BookOpen className="w-5 h-5 text-[#6D28D9]" />
        </div>
        <div className="rounded-xl bg-white border border-[#E5E7EB] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">3D &amp; Lab Modules</p>
            <p className="text-2xl font-semibold text-[#0B0D12] tabular-nums">{data?.catalog.total3dModels ?? '—'}</p>
          </div>
          <Server className="w-5 h-5 text-[#6D28D9]" />
        </div>
        <div className="rounded-xl bg-white border border-[#E5E7EB] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">PDF &amp; Notes Workspaces</p>
            <p className="text-2xl font-semibold text-[#0B0D12] tabular-nums">{data?.catalog.totalPdfModules ?? '—'}</p>
          </div>
          <Megaphone className="w-5 h-5 text-[#6D28D9]" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleCreate} className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0B0D12]">Publish Announcement</h3>
          <input
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement title"
            className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
          />
          <textarea
            required
            minLength={5}
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Message body..."
            className="w-full p-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs resize-none"
          />
          <div className="flex flex-wrap gap-2">
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as typeof audience)}
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
            >
              <option value="all">All Users</option>
              <option value="students">Students</option>
              <option value="teachers">Teachers</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as typeof severity)}
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="ml-auto h-9 px-4 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-medium disabled:opacity-60"
            >
              {busy ? 'Publishing...' : 'Publish'}
            </button>
          </div>
        </form>

        <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0B0D12]">Published Announcements</h3>
          {!data?.announcements.length ? (
            <p className="text-xs text-slate-400 py-6 text-center">No announcements published yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {data.announcements.map((a) => (
                <li key={a.id} className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] p-3 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[#0B0D12]">{a.title}</p>
                    <button
                      type="button"
                      onClick={() => handleDelete(a.id)}
                      className="text-slate-400 hover:text-[#DC2626]"
                      title="Delete announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-slate-600">{a.body}</p>
                  <p className="text-[11px] text-slate-400">
                    {a.audience} · {a.severity} · {formatRelativeTime(a.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. TRAFFIC & ANALYTICS
// ---------------------------------------------------------------------------
export const AnalyticsSection: React.FC<SectionCommonProps> = ({ apiBase, onUnauthorized }) => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);

  useEffect(() => {
    adminApiRequest<AnalyticsResponse>(apiBase, '/analytics').then((res) => {
      if (res.status === 404) {
        onUnauthorized();
        return;
      }
      if (res.ok && res.data) setData(res.data);
    });
  }, [apiBase, onUnauthorized]);

  const maxReq = Math.max(1, ...(data?.days.map((d) => d.requests) || [1]));
  const totalDevices = data
    ? data.devices.desktop + data.devices.mobile + data.devices.tablet + data.devices.bot
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#0B0D12]">Traffic &amp; Analytics</h2>
        <p className="text-xs text-slate-500">Real 14-day request volume, page views, and device/platform breakdown.</p>
      </div>

      <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0B0D12] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#6D28D9]" />
            Requests (Last 14 Days)
          </h3>
          <span className="text-xs text-slate-500">
            Active admin sessions: <strong className="text-[#0B0D12]">{data?.activeAdminSessions ?? 0}</strong>
          </span>
        </div>
        <div className="h-44 flex items-end gap-1.5 pt-4">
          {(data?.days || []).map((d) => {
            const pct = Math.round((d.requests / maxReq) * 100);
            return (
              <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group">
                <div className="w-full flex-1 flex items-end">
                  <div
                    title={`${d.date}: ${d.requests} req, ${d.blockedProbes} blocked, ${d.errors5xx} 5xx`}
                    className="w-full rounded-t-md bg-[#6D28D9] hover:bg-[#5B21B6] transition-all min-h-[2px]"
                    style={{ height: `${Math.max(2, pct)}%` }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 truncate w-full text-center">
                  {d.date.slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {(['desktop', 'mobile', 'tablet', 'bot'] as const).map((k) => {
          const val = data?.devices[k] ?? 0;
          const pct = totalDevices > 0 ? Math.round((val / totalDevices) * 100) : 0;
          return (
            <div key={k} className="rounded-xl bg-white border border-[#E5E7EB] p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500 capitalize">{k}</p>
              <p className="text-xl font-semibold text-[#0B0D12] tabular-nums">{val.toLocaleString()}</p>
              <p className="text-[11px] text-slate-400">{pct}% of page views</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. AUDIT LOGS (Immutable Append-Only)
// ---------------------------------------------------------------------------
export const AuditLogsSection: React.FC<SectionCommonProps> = ({ apiBase, onUnauthorized }) => {
  const [entries, setEntries] = useState<AuditLogRow[]>([]);
  const [chainValid, setChainValid] = useState(true);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ search, outcome });
    const res = await adminApiRequest<{ entries: AuditLogRow[]; chainValid: boolean }>(
      apiBase,
      `/audit-logs?${qs.toString()}`,
    );
    setLoading(false);
    if (res.status === 404) {
      onUnauthorized();
      return;
    }
    if (res.ok && res.data) {
      setEntries(res.data.entries);
      setChainValid(res.data.chainValid);
    }
  }, [apiBase, search, outcome, onUnauthorized]);

  useEffect(() => {
    const t = window.setTimeout(load, 150);
    return () => window.clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0B0D12]">Audit Logs</h2>
          <p className="text-xs text-slate-500">
            Immutable append-only log with SHA-256 hash chaining.{' '}
            <span className={chainValid ? 'text-[#6D28D9] font-medium' : 'text-[#DC2626] font-medium'}>
              {chainValid ? 'Chain verified' : 'Integrity warning'}
            </span>
          </p>
        </div>
        <a
          href={`${apiBase}/audit-logs/export`}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] hover:bg-slate-50 text-xs font-medium text-slate-700"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </a>
      </div>

      <div className="rounded-xl bg-white border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] flex flex-wrap gap-2 items-center justify-between">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter actor, IP, action..."
              className="h-8 pl-8 pr-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs w-56"
            />
          </div>
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-xs"
          >
            <option value="">All Outcomes</option>
            <option value="success">Success</option>
            <option value="denied">Denied</option>
            <option value="failed">Failed</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8F9FB] border-b border-[#E5E7EB] text-slate-500 font-medium">
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Admin</th>
                <th className="px-4 py-2.5">IP</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target Resource</th>
                <th className="px-4 py-2.5">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading immutable log...</td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No audit entries yet.</td>
                </tr>
              ) : (
                entries.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F8F9FB]">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(row.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-[#0B0D12]">{row.adminEmail || row.adminId}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{row.ip}</td>
                    <td className="px-4 py-2.5 font-mono font-medium text-[#0B0D12]">{row.action}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 max-w-[200px] truncate">{row.targetResource}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-medium uppercase ${
                          row.outcome === 'success'
                            ? 'bg-purple-50 border-purple-200 text-[#6D28D9]'
                            : row.outcome === 'denied'
                              ? 'bg-amber-50 border-amber-200 text-[#D97706]'
                              : 'bg-red-50 border-red-200 text-[#DC2626]'
                        }`}
                      >
                        {row.outcome}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. SETTINGS (Step-Up TOTP Required + OWASP ZAP / MobSF Integration Hooks)
// ---------------------------------------------------------------------------
export const SettingsSection: React.FC<SectionCommonProps> = ({ apiBase, admin, onUnauthorized }) => {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [form, setForm] = useState<SettingsResponse['settings'] | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    adminApiRequest<SettingsResponse>(apiBase, '/settings').then((res) => {
      if (res.status === 404) {
        onUnauthorized();
        return;
      }
      if (res.ok && res.data) {
        setData(res.data);
        setForm(res.data.settings);
      }
    });
  }, [apiBase, onUnauthorized]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    const res = await adminApiRequest<{ settings: SettingsResponse['settings'] }>(apiBase, '/settings', {
      method: 'POST',
      csrfToken: admin.csrfToken,
      body: { ...form, totpCode: totpCode.trim() },
    });
    setSaving(false);
    if (!res.ok || !res.data) {
      setMsg({ type: 'err', text: res.error || 'Failed to update settings.' });
      return;
    }
    setForm(res.data.settings);
    setTotpCode('');
    setMsg({ type: 'ok', text: 'Security settings updated and logged.' });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#0B0D12]">Settings</h2>
        <p className="text-xs text-slate-500">
          Security rules require step-up TOTP verification. Admin allowlist is managed strictly via environment variables.
        </p>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            msg.type === 'ok'
              ? 'bg-purple-50 border-purple-200 text-[#6D28D9]'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {form && (
          <form onSubmit={handleSave} className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#0B0D12]">Edge WAF &amp; Session Rules</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">Idle Timeout (min)</span>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={form.idleTimeoutMinutes}
                  onChange={(e) => setForm({ ...form, idleTimeoutMinutes: Number(e.target.value) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Max Failed Logins</span>
                <input
                  type="number"
                  min={3}
                  max={15}
                  value={form.maxFailedLogins}
                  onChange={(e) => setForm({ ...form, maxFailedLogins: Number(e.target.value) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Lockout Duration (min)</span>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={form.lockoutMinutes}
                  onChange={(e) => setForm({ ...form, lockoutMinutes: Number(e.target.value) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Auto-Block Threshold (0=off)</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={form.autoBlockThreshold}
                  onChange={(e) => setForm({ ...form, autoBlockThreshold: Number(e.target.value) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB]"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={form.wafBlockEnabled}
                onChange={(e) => setForm({ ...form, wafBlockEnabled: e.target.checked })}
                className="rounded border-slate-300 text-[#6D28D9]"
              />
              Actively block probe vectors at Express edge (uncheck for monitor-only)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={form.trustedWafHeaders}
                onChange={(e) => setForm({ ...form, trustedWafHeaders: e.target.checked })}
                className="rounded border-slate-300 text-[#6D28D9]"
              />
              Trust SafeLine / Cloudflare proxy IP headers (only behind verified WAF)
            </label>
            <div className="pt-2 border-t border-[#E5E7EB] flex flex-wrap items-end gap-3">
              <label className="space-y-1 flex-1 min-w-[160px] text-xs">
                <span className="font-medium text-slate-700">Step-up TOTP Code (required)</span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] font-mono tracking-widest"
                />
              </label>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs font-medium disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Apply Changes'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-4">
          <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-2.5 text-xs">
            <h3 className="text-sm font-semibold text-[#0B0D12]">Allowed Admin List (Read-Only)</h3>
            <p className="text-slate-500">Loaded strictly from server environment variables.</p>
            <ul className="space-y-1.5">
              {(data?.allowlist.emails || []).map((em) => (
                <li key={em} className="font-mono px-2.5 py-1.5 rounded-lg bg-[#F8F9FB] border border-[#E5E7EB] text-[#0B0D12]">
                  {em}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-slate-400">
              Configured UIDs: {data?.allowlist.uidCount ?? 0} · Custom ADMIN_BASE_PATH:{' '}
              {data?.adminBasePathConfigured ? 'Yes' : 'Default'}
            </p>
          </div>

          <div className="rounded-xl bg-white border border-[#E5E7EB] p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-[#0B0D12]">Periodic Security Testing Hooks</h3>
            <div className="space-y-1">
              <p className="font-medium text-slate-700">OWASP ZAP (DAST Baseline)</p>
              <code className="block p-2 rounded-lg bg-[#0B0D12] text-slate-200 font-mono text-[11px] overflow-x-auto">
                {data?.securityChecks.owaspZapHook.command}
              </code>
            </div>
            <div className="space-y-1">
              <p className="font-medium text-slate-700">MobSF (Android APK Static &amp; Dynamic Scan)</p>
              <code className="block p-2 rounded-lg bg-[#0B0D12] text-slate-200 font-mono text-[11px] overflow-x-auto">
                {data?.securityChecks.mobsfHook.command}
              </code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
