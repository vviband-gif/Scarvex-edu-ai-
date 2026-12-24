import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  FileWarning,
  HardDrive,
  Loader2,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useStudy } from '../context/StudyContext';
import { auth, db } from '../lib/firebase';
import { AdminSeoAuditPanel } from './AdminSeoAuditPanel';
import { AdminCompliancePanel } from './AdminCompliancePanel';
import { AdminConsentPanel } from './consent/AdminConsentPanel';

const ADMIN_EMAIL = 'vviband@gmail.com';

interface AdminOverviewData {
  adminEmail: string;
  generatedAt: string;
  runtime: {
    status: string;
    nodeVersion: string;
    uptimeSec: number;
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
  traffic: {
    totalApiRequests: number;
    totalAiRequests: number;
    totalRateLimited: number;
    totalErrors: number;
  };
  cache: {
    entries: number;
    maxEntries: number;
    ttlMs: number;
  };
  connect: {
    activeRooms: number;
    activeClassroomPeers: number;
    onlineUsers: number;
    uploadedFilesCount: number;
    uploadedTotalBytes: number;
  };
  providers: Array<{
    id: string;
    name: string;
    configured: boolean;
    mode: string;
    detail: string;
  }>;
  envChecklist: Array<{
    key: string;
    required: boolean;
    configured: boolean;
  }>;
}

interface ServerAuditEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  actorUid?: string;
}

interface TeacherRequestRow {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  institution: string;
  subjectSpecialty: string;
  status: string;
}

interface ModerationReportRow {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: string;
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function AdminControlCenterView() {
  const { user, isGuest } = useStudy();
  const isVerifiedAdmin = Boolean(
    user && !isGuest && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL,
  );

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [auditLogs, setAuditLogs] = useState<ServerAuditEntry[]>([]);
  const [teacherRequests, setTeacherRequests] = useState<TeacherRequestRow[]>([]);
  const [moderationReports, setModerationReports] = useState<ModerationReportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminTab, setAdminTab] = useState<'operations' | 'compliance' | 'consent'>('operations');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    if (!isVerifiedAdmin || !auth.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const headers = { Authorization: `Bearer ${idToken}` };

      const [ovRes, logRes] = await Promise.all([
        fetch('/api/admin/overview', { headers }),
        fetch('/api/admin/audit-logs?limit=40', { headers }),
      ]);

      if (!ovRes.ok) {
        const body = await ovRes.json().catch(() => ({}));
        throw new Error(body.error || `Admin overview failed (${ovRes.status})`);
      }

      const ovJson = (await ovRes.json()) as AdminOverviewData;
      setOverview(ovJson);

      if (logRes.ok) {
        const logJson = (await logRes.json()) as { entries?: ServerAuditEntry[] };
        setAuditLogs(Array.isArray(logJson.entries) ? logJson.entries : []);
      }

      // Load Firestore Teacher Verification Requests (user_permissions) & Moderation Reports (reports)
      try {
        const trSnap = await getDocs(
          query(
            collection(db, 'user_permissions'),
            where('teacherVerificationStatus', '==', 'pending'),
            limit(25),
          ),
        );
        setTeacherRequests(
          trSnap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              userId: String(v.userId || d.id),
              displayName: String(v.institutionName ? `Educator (${v.institutionName})` : 'Educator Applicant'),
              email: '',
              institution: String(v.institutionName || 'Not specified'),
              subjectSpecialty: String(v.teacherNote || 'General').slice(0, 80),
              status: String(v.teacherVerificationStatus || 'pending'),
            };
          }),
        );
      } catch {
        // collection may be empty or index warming
      }

      try {
        const mrSnap = await getDocs(
          query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(25)),
        );
        setModerationReports(
          mrSnap.docs.map((d) => {
            const v = d.data();
            return {
              id: d.id,
              reporterId: String(v.reporterId || ''),
              targetType: String(v.targetType || 'content'),
              targetId: String(v.targetId || ''),
              reason: String(v.reason || 'Reported item'),
              status: String(v.status || 'open'),
            };
          }),
        );
      } catch {
        // collection may be empty
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin control center.');
    } finally {
      setLoading(false);
    }
  }, [isVerifiedAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleClearCache = async () => {
    if (!auth.currentUser) return;
    setActionBusy('cache');
    setNotice(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/cache/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) throw new Error('Failed to clear response cache.');
      const data = (await res.json()) as { cleared?: number };
      setNotice(`Cleared ${data.cleared ?? 0} cached AI responses.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cache flush failed.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleTeacherDecision = async (reqRow: TeacherRequestRow, nextStatus: 'approved' | 'rejected') => {
    setActionBusy(`tr_${reqRow.id}`);
    setNotice(null);
    try {
      const ruleStatus = nextStatus === 'approved' ? 'approved' : 'revoked';
      await updateDoc(doc(db, 'user_permissions', reqRow.userId), {
        role: nextStatus === 'approved' ? 'teacher' : 'student',
        verifiedTeacher: nextStatus === 'approved',
        teacherVerificationStatus: ruleStatus,
        canCreateClassrooms: nextStatus === 'approved',
        canStartLiveClasses: nextStatus === 'approved',
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'approved') {
        try {
          await updateDoc(doc(db, 'user_profiles', reqRow.userId), {
            role: 'teacher',
            verifiedTeacher: true,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // user_profiles doc may not exist yet
        }
      }
      setTeacherRequests((prev) =>
        prev.map((r) => (r.id === reqRow.id ? { ...r, status: ruleStatus } : r)),
      );
      setNotice(`Marked ${reqRow.displayName}'s teacher verification request as ${ruleStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update teacher request.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleModerationDecision = async (reportId: string, nextStatus: 'resolved' | 'dismissed') => {
    setActionBusy(`mr_${reportId}`);
    setNotice(null);
    try {
      await updateDoc(doc(db, 'reports', reportId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setModerationReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status: nextStatus } : r)),
      );
      setNotice(`Updated moderation report ${reportId} to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update moderation report.');
    } finally {
      setActionBusy(null);
    }
  };

  if (!isVerifiedAdmin) {
    return (
      <div className="max-w-xl mx-auto p-6 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-[#D0D0D0] mx-auto" />
        <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
          Administrator Access Restricted
        </h2>
        <p className="text-xs text-[var(--text-secondary)]">
          This control center is protected by both client and cryptographic server-side administrator verification.
          Sign in with an authorized platform administrator account to continue.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#222222] border border-[#292929] flex items-center justify-center text-[#D0D0D0] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              SCARVEX Admin Control Center
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Verified administrator session ({user?.email}) · Live backend telemetry, provider diagnostics, moderation &amp; approvals
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAdminData()}
            className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-hairline)] pb-3">
        <button
          type="button"
          onClick={() => setAdminTab('operations')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
            adminTab === 'operations'
              ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Operations &amp; SEO
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('compliance')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
            adminTab === 'compliance'
              ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Compliance &amp; Privacy
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('consent')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
            adminTab === 'consent'
              ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Parent Consent
        </button>
      </div>

      {adminTab === 'compliance' ? (
        <AdminCompliancePanel />
      ) : adminTab === 'consent' ? (
        <AdminConsentPanel />
      ) : loading && !overview ? (
        <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
          Loading live server metrics...
        </div>
      ) : overview ? (
        <>
          {/* Runtime KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1">
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Server Uptime
              </p>
              <p className="font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                {formatUptime(overview.runtime.uptimeSec)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                Node {overview.runtime.nodeVersion} · {overview.runtime.heapUsedMb} MB heap
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1">
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#D0D0D0]" />
                API / AI Requests
              </p>
              <p className="font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                {overview.traffic.totalApiRequests} / {overview.traffic.totalAiRequests}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                {overview.traffic.totalRateLimited} rate-limited · {overview.traffic.totalErrors} errors
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1">
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Connect Live Presence
              </p>
              <p className="font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                {overview.connect.onlineUsers} online
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                {overview.connect.activeRooms} active rooms · {overview.connect.activeClassroomPeers} peers
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1">
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Uploads &amp; AI Cache
              </p>
              <p className="font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                {overview.connect.uploadedFilesCount} files
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                {(overview.connect.uploadedTotalBytes / (1024 * 1024)).toFixed(2)} MB · {overview.cache.entries}/{overview.cache.maxEntries} cached
              </p>
            </div>
          </div>

          {/* Providers & Environment Readiness */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <section className="lg:col-span-7 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#D0D0D0]" />
                  AI &amp; Platform Provider Status
                </h3>
                <button
                  type="button"
                  disabled={actionBusy === 'cache'}
                  onClick={() => void handleClearCache()}
                  className="min-h-[32px] px-3 rounded-lg bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Flush AI Cache ({overview.cache.entries})
                </button>
              </div>
              <div className="space-y-2">
                {overview.providers.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">{p.name}</p>
                      <p className="text-[11px] font-mono text-[#D0D0D0]">{p.mode}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{p.detail}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                        p.configured
                          ? 'bg-[#181818] text-[#D0D0D0]'
                          : 'bg-[#181818] text-[#FFFFFF]'
                      }`}
                    >
                      {p.configured ? 'Active' : 'Unconfigured'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="lg:col-span-5 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <Database className="w-4 h-4 text-[#D0D0D0]" />
                Environment Readiness (No Secrets Exposed)
              </h3>
              <div className="space-y-2">
                {overview.envChecklist.map((item) => (
                  <div
                    key={item.key}
                    className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">
                        {item.key}
                      </span>
                      {item.required && (
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-[#222222] text-[#FFFFFF]">
                          Required
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-medium inline-flex items-center gap-1 shrink-0 ${
                        item.configured ? 'text-[#D0D0D0]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {item.configured ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5" /> Optional / Missing
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Teacher Verification Approvals & Safety Moderation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#D0D0D0]" />
                Teacher Verification Requests ({teacherRequests.length})
              </h3>
              {teacherRequests.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4">
                  No pending teacher verification requests in Firestore.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {teacherRequests.map((reqRow) => (
                    <div
                      key={reqRow.id}
                      className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {reqRow.displayName} · {reqRow.institution}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {reqRow.email} · {reqRow.subjectSpecialty} · Status: {reqRow.status}
                        </p>
                      </div>
                      {reqRow.status === 'pending' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={actionBusy === `tr_${reqRow.id}`}
                            onClick={() => void handleTeacherDecision(reqRow, 'approved')}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy === `tr_${reqRow.id}`}
                            onClick={() => void handleTeacherDecision(reqRow, 'rejected')}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[#222222] border border-[#292929] text-[#FFFFFF] text-[11px] font-semibold"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-[#D0D0D0]" />
                Safety &amp; Moderation Queue ({moderationReports.length})
              </h3>
              {moderationReports.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4">
                  No open safety or moderation reports.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {moderationReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          [{rep.targetType}] {rep.reason}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                          Target: {rep.targetId} · Status: {rep.status}
                        </p>
                      </div>
                      {rep.status === 'open' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={actionBusy === `mr_${rep.id}`}
                            onClick={() => void handleModerationDecision(rep.id, 'resolved')}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold"
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy === `mr_${rep.id}`}
                            onClick={() => void handleModerationDecision(rep.id, 'dismissed')}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] text-[11px]"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Structured Server Audit Log */}
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Recent Server Audit &amp; Security Events ({auditLogs.length})
            </h3>
            <div className="max-h-64 overflow-y-auto space-y-1.5 font-mono text-[11px]">
              {auditLogs.length === 0 ? (
                <p className="text-[var(--text-muted)]">No audit events recorded since server boot.</p>
              ) : (
                auditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-start gap-2.5"
                  >
                    <span
                      className={`uppercase font-bold shrink-0 px-1.5 py-0.5 rounded text-[9px] ${
                        entry.level === 'error'
                          ? 'bg-[#222222] text-[#FFFFFF]'
                          : entry.level === 'security'
                            ? 'bg-[#222222] text-[#FFFFFF]'
                            : 'bg-[#222222] text-[#FFFFFF]'
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="text-[var(--text-muted)] shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="text-[#D0D0D0] shrink-0">[{entry.category}]</span>
                    <span className="text-[var(--text-primary)] break-all">{entry.message}</span>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Automated Technical SEO Audit & Search Console Readiness */}
          <AdminSeoAuditPanel />
        </>
      ) : null}
    </div>
  );
}
