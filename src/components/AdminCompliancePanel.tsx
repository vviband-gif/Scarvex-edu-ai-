import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileWarning,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { useStudy } from '../context/StudyContext';

interface CompliancePayload {
  notice?: string;
  dpdpTimeline?: string;
  readinessChecklist: Array<{
    id: string;
    domain: string;
    control: string;
    status: string;
    detail?: string;
  }>;
  thirdPartyProcessors: Array<{
    id: string;
    name: string;
    purpose: string;
    dataCategories: string;
    transferNote: string;
    dpaStatus: string;
  }>;
  dataProcessingInventory: Array<{
    id: string;
    activity: string;
    lawfulBasis: string;
    retention: string;
    categories: string;
  }>;
  retentionSchedule: Array<{
    category: string;
    period: string;
    deletionTrigger: string;
  }>;
  marketingOptOutCount: number;
  securityAlerts: Array<{
    id: string;
    timestamp: string;
    level: string;
    category: string;
    message: string;
  }>;
  incidents: Array<{
    id: string;
    title: string;
    severity: string;
    category: string;
    summary: string;
    status: string;
    createdAt: string;
  }>;
  missingDependencies: string[];
}

interface PrivacyRequestRow {
  docPath: string;
  ownerId: string;
  referenceCode: string;
  requestType: string;
  status: string;
  subject: string;
  createdAtLabel: string;
}

interface IncidentDocRow {
  id: string;
  title: string;
  severity: string;
  category: string;
  summary: string;
  status: string;
  createdAtLabel: string;
}

export function AdminCompliancePanel() {
  const { user } = useStudy();
  const [payload, setPayload] = useState<CompliancePayload | null>(null);
  const [privacyReqs, setPrivacyReqs] = useState<PrivacyRequestRow[]>([]);
  const [incidentDocs, setIncidentDocs] = useState<IncidentDocRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Incident creation form
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [incCategory, setIncCategory] = useState<
    'security' | 'privacy' | 'child_safety' | 'ai_safety' | 'availability' | 'other'
  >('security');
  const [incSummary, setIncSummary] = useState('');
  const [creatingInc, setCreatingInc] = useState(false);

  const loadCompliance = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/compliance', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Compliance API returned ${res.status}`);
      }
      const data = (await res.json()) as CompliancePayload;
      setPayload(data);

      try {
        const reqSnap = await getDocs(query(collectionGroup(db, 'privacy_requests'), limit(40)));
        const rows: PrivacyRequestRow[] = reqSnap.docs.map((d) => {
          const v = d.data();
          const ts = v.createdAt?.toDate ? v.createdAt.toDate() : null;
          return {
            docPath: d.ref.path,
            ownerId: String(v.ownerId || ''),
            referenceCode: String(v.referenceCode || d.id),
            requestType: String(v.requestType || 'privacy'),
            status: String(v.status || 'submitted'),
            subject: String(v.subject || ''),
            createdAtLabel: ts ? ts.toLocaleDateString() : 'Recent',
          };
        });
        setPrivacyReqs(rows);
      } catch {
        // CollectionGroup index may still be warming
      }

      try {
        const incSnap = await getDocs(
          query(collection(db, 'compliance_incidents'), orderBy('createdAt', 'desc'), limit(30)),
        );
        setIncidentDocs(
          incSnap.docs.map((d) => {
            const v = d.data();
            const ts = v.createdAt?.toDate ? v.createdAt.toDate() : null;
            return {
              id: String(v.incidentId || d.id),
              title: String(v.title || 'Incident'),
              severity: String(v.severity || 'medium'),
              category: String(v.category || 'security'),
              summary: String(v.summary || ''),
              status: String(v.status || 'open'),
              createdAtLabel: ts ? ts.toLocaleDateString() : 'Recent',
            };
          }),
        );
      } catch {
        // Empty collection or index warming
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load compliance dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCompliance();
  }, [loadCompliance]);

  const handleUpdatePrivacyRequest = async (
    row: PrivacyRequestRow,
    nextStatus: 'in_review' | 'completed',
  ) => {
    setBusyId(row.docPath);
    setNotice(null);
    setError(null);
    try {
      await updateDoc(doc(db, row.docPath), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setPrivacyReqs((prev) =>
        prev.map((r) => (r.docPath === row.docPath ? { ...r, status: nextStatus } : r)),
      );
      setNotice(`Updated request ${row.referenceCode} to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update privacy request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !user || !incTitle.trim() || !incSummary.trim()) return;
    setCreatingInc(true);
    setNotice(null);
    setError(null);
    try {
      const incidentId = `INC-${Date.now().toString(36).toUpperCase()}`;
      const idToken = await auth.currentUser.getIdToken();
      await fetch('/api/admin/compliance/incidents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          title: incTitle.trim(),
          severity: incSeverity,
          category: incCategory,
          summary: incSummary.trim(),
        }),
      });

      await setDoc(doc(db, 'compliance_incidents', incidentId), {
        incidentId,
        title: incTitle.trim().slice(0, 160),
        severity: incSeverity,
        category: incCategory,
        summary: incSummary.trim().slice(0, 2000),
        status: 'open',
        reportedByUid: user.uid,
        reportedByEmail: String(user.email || '').slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setIncTitle('');
      setIncSummary('');
      setNotice(`Incident ${incidentId} logged to persistent Firestore register and server audit buffer.`);
      await loadCompliance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log compliance incident.');
    } finally {
      setCreatingInc(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Honest Legal Disclaimer Banner */}
      <div className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text)] inline-flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-[var(--accent)]" />
            Technical Readiness Dashboard — Not Official Legal Certification
          </p>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            {payload?.dpdpTimeline ||
              'India DPDP Act 2023 substantive processing obligations are scheduled to commence on 13 May 2027. Final legal compliance requires qualified counsel review and operator-verified entity details.'}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadCompliance()}
          className="shrink-0 min-h-[38px] px-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text)] inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Compliance
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs text-[var(--text)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--accent)]" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] text-xs text-[var(--text)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--accent)]" />
          <span>{notice}</span>
        </div>
      )}

      {loading && !payload ? (
        <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
          Loading compliance inventory...
        </div>
      ) : payload ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-muted)]">Checklist Controls</p>
              <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {payload.readinessChecklist.length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-muted)]">Privacy Requests</p>
              <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {privacyReqs.length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-muted)]">CAN-SPAM Opt-Outs</p>
              <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {payload.marketingOptOutCount}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-muted)]">Logged Incidents</p>
              <p className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {incidentDocs.length}
              </p>
            </div>
          </div>

          {/* Pending Privacy & Grievance Requests */}
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
              Privacy Rights &amp; Grievance Queue
            </h3>
            {privacyReqs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No student privacy requests in the queue.</p>
            ) : (
              <div className="space-y-2">
                {privacyReqs.map((r) => (
                  <div
                    key={r.docPath}
                    className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)] truncate">
                        {r.referenceCode} · {r.requestType} ({r.status})
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {r.subject} · {r.createdAtLabel}
                      </p>
                    </div>
                    {r.status !== 'completed' && r.status !== 'cancelled' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === r.docPath}
                          onClick={() => void handleUpdatePrivacyRequest(r, 'in_review')}
                          className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                        >
                          In Review
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.docPath}
                          onClick={() => void handleUpdatePrivacyRequest(r, 'completed')}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-semibold"
                        >
                          Mark Completed
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Readiness Checklist */}
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
              Compliance Readiness Checklist (Technical Controls)
            </h3>
            <div className="grid gap-2 md:grid-cols-2">
              {payload.readinessChecklist.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-primary)]">{item.control}</span>
                    <span className="text-[10px] uppercase tracking-wider text-[var(--accent)] shrink-0">
                      {item.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {item.domain}
                    {item.detail ? ` — ${item.detail}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Third-Party Processors & Data Processing Inventory */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <Globe className="w-4 h-4 text-[var(--accent)]" />
                Third-Party Processor Inventory
              </h3>
              <div className="space-y-2">
                {payload.thirdPartyProcessors.map((proc) => (
                  <div
                    key={proc.id}
                    className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs space-y-0.5"
                  >
                    <p className="font-medium text-[var(--text-primary)]">{proc.name}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">{proc.purpose}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      DPA: {proc.dpaStatus} · {proc.transferNote}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <Database className="w-4 h-4 text-[var(--accent)]" />
                Data Retention &amp; Processing Records
              </h3>
              <div className="space-y-2">
                {payload.retentionSchedule.map((ret) => (
                  <div
                    key={ret.category}
                    className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs space-y-0.5"
                  >
                    <p className="font-medium text-[var(--text-primary)]">{ret.category}</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Period: {ret.period}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">Trigger: {ret.deletionTrigger}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Incident Register & Security Alerts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-[var(--accent)]" />
                Incident Register (Persistent)
              </h3>
              <form onSubmit={(e) => void handleCreateIncident(e)} className="space-y-2 text-xs">
                <input
                  type="text"
                  required
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  placeholder="Incident title"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={incSeverity}
                    onChange={(e) => setIncSeverity(e.target.value as typeof incSeverity)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                  >
                    <option value="low">Severity: Low</option>
                    <option value="medium">Severity: Medium</option>
                    <option value="high">Severity: High</option>
                    <option value="critical">Severity: Critical</option>
                  </select>
                  <select
                    value={incCategory}
                    onChange={(e) => setIncCategory(e.target.value as typeof incCategory)}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                  >
                    <option value="security">Security</option>
                    <option value="privacy">Privacy</option>
                    <option value="child_safety">Child Safety</option>
                    <option value="ai_safety">AI Safety</option>
                    <option value="availability">Availability</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  value={incSummary}
                  onChange={(e) => setIncSummary(e.target.value)}
                  placeholder="Containment summary and next steps"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  disabled={creatingInc}
                  className="px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {creatingInc ? 'Logging...' : 'Log Incident'}
                </button>
              </form>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {incidentDocs.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">No incidents recorded.</p>
                ) : (
                  incidentDocs.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px]"
                    >
                      <p className="font-medium text-[var(--text-primary)]">
                        {inc.id} · {inc.title} ({inc.severity})
                      </p>
                      <p className="text-[var(--text-muted)]">{inc.summary}</p>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--accent)]" />
                Security Alerts &amp; Missing Dependencies
              </h3>
              <div className="space-y-1.5">
                {payload.missingDependencies.map((dep) => (
                  <div
                    key={dep}
                    className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
                  >
                    {dep}
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)] max-h-44 overflow-y-auto">
                {payload.securityAlerts.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    No active security alerts in the server audit ring buffer.
                  </p>
                ) : (
                  payload.securityAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px]"
                    >
                      <span className="font-semibold text-[var(--text-primary)]">[{a.level}]</span>{' '}
                      <span className="text-[var(--text-secondary)]">{a.message}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
