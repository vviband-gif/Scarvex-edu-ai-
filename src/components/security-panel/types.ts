export type PanelSection =
  | 'overview'
  | 'security'
  | 'users'
  | 'content'
  | 'analytics'
  | 'audit'
  | 'settings';

export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface AdminIdentity {
  email: string;
  uid: string;
  csrfToken: string;
  expiresAt: number;
}

export interface AuthStatusResponse {
  initialized: boolean;
  allowlistConfigured: boolean;
  authenticated: boolean;
  mfaPending: boolean;
  idleTimeoutMinutes: number;
  admin?: AdminIdentity;
}

export interface KpiDelta {
  total30d: number;
  last24h: number;
}

export interface SecurityEventRow {
  id: string;
  timestamp: string;
  ip: string;
  method: string;
  path: string;
  category: string;
  severity: SecuritySeverity;
  actionTaken: 'monitored' | 'rate_limited' | 'blocked';
  statusCode: number;
  userAgent: string;
  headers: Record<string, string>;
  matchedPattern: string;
}

export interface OverviewResponse {
  kpis: {
    totalRequests: KpiDelta;
    blockedProbes: KpiDelta;
    uniqueAttackingIps: KpiDelta;
    failedAdminLogins: KpiDelta;
    activeUsers: KpiDelta;
    liveErrors5xx: KpiDelta;
  };
  health: {
    uptimeSec: number;
    memoryRssMb: number;
    memoryHeapMb: number;
    nodeVersion: string;
    lastBootAt: string;
    wafActive: boolean;
    activeAdminSessions: number;
    blockedIpCount: number;
  };
  recentAlerts: SecurityEventRow[];
}

export interface AttackingIpRow {
  ip: string;
  requestCount: number;
  topTargetedPath: string;
  threatCategory: string;
  lastSeen: string;
  severity: SecuritySeverity;
  status: 'Monitored' | 'Rate-Limited' | 'Blocked';
}

export interface ProbeCategoryRow {
  id: string;
  category: string;
  recordedEvents: number;
  sharePercent: number;
  severity: SecuritySeverity;
  samplePattern: string;
}

export interface ManagedUserRow {
  id: string;
  email: string;
  name: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  status: 'active' | 'suspended' | 'banned';
  lastSeenAt: string;
  moderationNote: string;
  updatedAt: string;
}

export interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'teachers';
  severity: 'info' | 'warning';
  createdBy: string;
  createdAt: string;
}

export interface ContentResponse {
  catalog: {
    totalLessons: number;
    total3dModels: number;
    totalPdfModules: number;
  };
  announcements: AnnouncementRow[];
}

export interface AnalyticsResponse {
  activeAdminSessions: number;
  days: Array<{
    date: string;
    requests: number;
    errors5xx: number;
    blockedProbes: number;
    pageViews: number;
  }>;
  devices: {
    desktop: number;
    mobile: number;
    tablet: number;
    bot: number;
  };
}

export interface AuditLogRow {
  id: string;
  timestamp: string;
  adminId: string;
  adminEmail: string;
  ip: string;
  action: string;
  targetResource: string;
  outcome: 'success' | 'denied' | 'failed';
  details: Record<string, string | number | boolean>;
  prevHash: string;
  entryHash: string;
}

export interface SettingsResponse {
  settings: {
    idleTimeoutMinutes: number;
    maxFailedLogins: number;
    lockoutMinutes: number;
    rateLimitPerMin: number;
    wafBlockEnabled: boolean;
    autoBlockThreshold: number;
    trustedWafHeaders: boolean;
  };
  adminBasePathConfigured: boolean;
  allowlist: {
    emails: string[];
    uidCount: number;
  };
  securityChecks: {
    cspEnabled: boolean;
    csrfEnabled: boolean;
    mfaRequired: boolean;
    hashChainedAuditLog: boolean;
    owaspZapHook: { command: string; lastScan: string | null };
    mobsfHook: { command: string; lastScan: string | null };
  };
}

export function readInjectedAdminBasePath(): string | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const meta = document.querySelector('meta[name="sx-cmd-base"]');
  const content = meta?.getAttribute('content')?.trim() || '';
  if (!content || !content.startsWith('/')) return null;
  const current = window.location.pathname.replace(/\/+$/, '') || '/';
  const expected = content.replace(/\/+$/, '') || '/';
  return current === expected ? expected : null;
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return `${Math.max(0, diffSec)}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }
  return `${h}h ${m}m`;
}

export async function adminApiRequest<T>(
  apiBase: string,
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    csrfToken?: string;
  },
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const method = options?.method || 'GET';
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options?.csrfToken && method !== 'GET') {
    headers['X-CSRF-Token'] = options.csrfToken;
  }
  try {
    const res = await fetch(`${apiBase}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === 'string' ? json.error : `Request failed (${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: json as T };
  } catch {
    return { ok: false, status: 0, error: 'Network error communicating with security server.' };
  }
}
