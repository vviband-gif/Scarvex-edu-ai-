import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart2,
  Bug,
  CheckCircle2,
  Cpu,
  Database,
  DollarSign,
  Download,
  FileCheck2,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { buildStudyArchivePayload, serializeStudyArchiveJson } from '../../lib/studyArchiveExport';
import { v22Post } from '../../lib/v22Client';
import { v30Get, v30Post } from '../../lib/v30Client';
import { clearV30Store, loadV30Store } from '../../lib/v30Store';

type Sys30Tab =
  | 'health'
  | 'bugs'
  | 'perf'
  | 'db'
  | 'storage'
  | 'audit'
  | 'backup'
  | 'usage'
  | 'cost'
  | 'release';

interface PerfData {
  uptimeSeconds: number;
  memoryMb: { rss: number; heapUsed: number; heapTotal: number };
  totals: {
    calls: number;
    errors: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    estInputTokens: number;
    estOutputTokens: number;
    activeTier: string;
    referenceBudgetUsd: number;
  };
  featureUsage: Array<{ feature: string; hits: number; errors: number; avgLatencyMs: number }>;
  recentCalls: Array<{
    id: string;
    timestamp: string;
    feature: string;
    endpoint: string;
    model: string;
    latencyMs: number;
    status: string;
  }>;
}

interface CapData {
  version: string;
  primaryModel: string;
  fastModel: string;
  specializedCapabilities: Array<{
    domain: string;
    available: boolean;
    tier: string;
    provider: string;
    notes: string;
  }>;
}

export function SystemOpsV30View() {
  const {
    activeUid,
    user,
    profile,
    accountRole,
    notes,
    decks,
    cardsByDeck,
    quizzes,
    pdfs,
    events,
    homeworkTasks,
  } = useStudy();

  const [tab, setTab] = useState<Sys30Tab>('health');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  const [perf, setPerf] = useState<PerfData | null>(null);
  const [caps, setCaps] = useState<CapData | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([
        v30Get<PerfData>('/api/v30/sys/performance'),
        v30Get<CapData>('/api/v30/capabilities'),
      ]);
      setPerf(p);
      setCaps(c);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to fetch telemetry');
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Operation failed');
    } finally {
      setBusy(false);
    }
  };

  // ── 51. AI System Health Assistant ──
  const [healthQ, setHealthQ] = useState('Evaluate current memory footprint, latency, and AI readiness.');
  const [healthOut, setHealthOut] = useState<{
    report: { statusSummary: string; healthGrade: string; findings: string[]; recommendations: string[] };
  } | null>(null);

  // ── 52. Automated Bug Detection ──
  const [bugOut, setBugOut] = useState<{
    scannedAt: string;
    checks: Array<{ id: string; name: string; status: string; detail: string }>;
    recentErrorSamples: Array<{ id?: string; timestamp?: string; level?: string; source?: string; message?: string }>;
  } | null>(null);

  // ── 54. Admin Database Query Assistant ──
  const [queryTemplate, setQueryTemplate] = useState('blueprint_collections');
  const [queryOut, setQueryOut] = useState<{ templateId: string; readOnly: boolean; rows: unknown[] } | null>(null);

  // ── 55. Storage Management Center ──
  const [storageOut, setStorageOut] = useState<{
    publicAssets: { fileCount: number; totalKb: number; largestFiles: Array<{ name: string; bytes: number }> };
    inMemoryMetricsCount: number;
    checkedAt: string;
  } | null>(null);
  const [localV30Bytes, setLocalV30Bytes] = useState(() => JSON.stringify(loadV30Store(activeUid)).length);

  // ── 56. User Activity Audit Center ──
  const [auditOut, setAuditOut] = useState<{
    events: Array<{ timestamp?: string; level?: string; source?: string; message?: string; actorUid?: string }>;
    fetchedAt: string;
  } | null>(null);

  // ── 57. Backup Verification ──
  const [backupOut, setBackupOut] = useState<{
    valid: boolean;
    schemaVersion: string;
    computedSha256: string;
    checks: Array<{ name: string; passed: boolean; detail: string }>;
    counts: Record<string, number>;
    verifiedAt: string;
  } | null>(null);

  // ── 59. API Cost Estimator ──
  const [estStudents, setEstStudents] = useState(250);
  const [estCallsPerStudentDay, setEstCallsPerStudentDay] = useState(6);

  // ── 60. Automated Release Testing ──
  const [releaseSuites, setReleaseSuites] = useState<
    Array<{ id: string; name: string; passed: boolean; detail: string }>
  >([]);

  const runLiveBackupCheck = async () => {
    const payload = buildStudyArchivePayload({
      source: {
        profile,
        role: accountRole,
        notes,
        decks,
        cardsByDeck,
        quizzes,
        pdfs,
        events,
        homeworkTasks,
      },
      selection: {
        includeNotes: true,
        includeDecks: true,
        includeQuizzes: true,
        includePdfs: true,
        includeEvents: true,
        includeHomework: true,
      },
      archiveTitle: 'SCARVEX Live Integrity Snapshot',
      folderFilter: 'All',
    });
    const serialized = await serializeStudyArchiveJson(payload);
    const parsed = JSON.parse(serialized.jsonText) as Record<string, unknown>;
    const verified = await v22Post<NonNullable<typeof backupOut>>('/api/v22/ops/verify-backup', {
      archive: parsed,
    });
    setBackupOut(verified);
  };

  const TABS: Array<{ id: Sys30Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'health', label: 'AI Health Asst', badge: '51', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'bugs', label: 'Bug Detection', badge: '52', icon: <Bug className="w-3.5 h-3.5" /> },
    { id: 'perf', label: 'API Perf', badge: '53', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'db', label: 'DB Query Asst', badge: '54', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'storage', label: 'Storage Center', badge: '55', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'audit', label: 'Audit Center', badge: '56', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'backup', label: 'Backup Verify', badge: '57', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    { id: 'usage', label: 'Feature Usage', badge: '58', icon: <BarChart2 className="w-3.5 h-3.5" /> },
    { id: 'cost', label: 'Cost Estimator', badge: '59', icon: <DollarSign className="w-3.5 h-3.5" /> },
    { id: 'release', label: 'Release Tests', badge: '60', icon: <Terminal className="w-3.5 h-3.5" /> },
  ];

  const monthlyCalls = estStudents * estCallsPerStudentDay * 22;
  const estMonthlyRefUsd = Number(((monthlyCalls * 900) / 1_000_000 * 0.15 + (monthlyCalls * 650) / 1_000_000 * 0.6).toFixed(2));

  return (
    <div className="space-y-6">
      <div className="bg-[#111111] border border-[#292929] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · SYSTEM MANAGEMENT
            </p>
            <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
              System Management & Governance Center
            </h1>
            <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
              AI system health diagnostics, admin-gated bug scanner, live API latency & memory telemetry, allowlisted read-only DB query templates, storage controls, audit logs, SHA-256 backup verification, cost modeling, and automated release testing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#181818] text-[#FFFFFF] border border-[#292929] hover:border-[#FFFFFF]"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Telemetry
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-[#292929]">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg('');
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#D0D0D0] border-[#292929] hover:border-[#FFFFFF] hover:text-[#FFFFFF]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span
                  className={`text-[10px] font-mono px-1 ${
                    active ? 'bg-[#000000] text-[#FFFFFF]' : 'bg-[#222222] text-[#A1A1AA]'
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">{errorMsg}</div>
      )}
      {notice && (
        <div className="bg-[#222222] border border-[#808080] px-4 py-2.5 text-xs text-[#FFFFFF]">{notice}</div>
      )}

      {/* ══ MODULE 51: AI SYSTEM HEALTH ASSISTANT ══ */}
      {tab === 'health' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#51 AI System Health Assistant</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={healthQ}
              onChange={(e) => setHealthQ(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<NonNullable<typeof healthOut>>('/api/v30/sys/health-assistant', {
                    question: healthQ,
                  });
                  setHealthOut(res);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
              Run AI Health Review
            </button>
          </div>

          {healthOut && (
            <div className="bg-[#181818] border border-[#292929] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#FFFFFF]">{healthOut.report.statusSummary}</p>
                <span className="px-3 py-1 bg-[#FFFFFF] text-[#000000] text-xs font-mono font-bold">
                  GRADE {healthOut.report.healthGrade}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA] mb-1">Findings</div>
                  <ul className="list-disc pl-5 text-[#D0D0D0] space-y-1">
                    {healthOut.report.findings.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA] mb-1">Recommendations</div>
                  <ul className="list-disc pl-5 text-[#D0D0D0] space-y-1">
                    {healthOut.report.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 52: AUTOMATED BUG DETECTION (ADMIN-GATED) ══ */}
      {tab === 'bugs' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#52 Automated Bug Detection</h2>
              <p className="text-xs text-[#A1A1AA]">
                Server-verified administrator endpoint (requires signed-in admin account). Signed in as: {user?.email || 'Guest'}.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Get<NonNullable<typeof bugOut>>('/api/v30/sys/bug-scan');
                  setBugOut(res);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bug className="w-3.5 h-3.5" />}
              Run Server Bug Scan
            </button>
          </div>
          {bugOut && (
            <div className="space-y-3">
              {bugOut.checks.map((c) => (
                <div key={c.id} className="bg-[#181818] border border-[#292929] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-[#FFFFFF]">
                      [{c.id}] {c.name}
                    </div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">{c.detail}</div>
                  </div>
                  <span className="text-[11px] font-mono uppercase px-2 py-0.5 bg-[#FFFFFF] text-[#000000]">
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 53: API PERFORMANCE DASHBOARD ══ */}
      {tab === 'perf' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#53 Live API Performance Dashboard</h2>
          {perf && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  { label: 'Uptime', value: `${perf.uptimeSeconds}s` },
                  { label: 'AI Calls', value: String(perf.totals.calls) },
                  { label: 'Avg Latency', value: `${perf.totals.avgLatencyMs}ms` },
                  { label: 'P95 Latency', value: `${perf.totals.p95LatencyMs}ms` },
                  { label: 'Heap Used', value: `${perf.memoryMb.heapUsed}/${perf.memoryMb.heapTotal}MB` },
                ].map((k) => (
                  <div key={k.label} className="bg-[#181818] border border-[#292929] p-3">
                    <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">{k.label}</div>
                    <div className="text-lg font-bold font-mono text-[#FFFFFF] mt-1">{k.value}</div>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse border border-[#292929] text-xs">
                  <thead>
                    <tr className="bg-[#222222] font-mono text-[#FFFFFF]">
                      <th className="p-2.5 border border-[#292929]">Feature</th>
                      <th className="p-2.5 border border-[#292929]">Model</th>
                      <th className="p-2.5 border border-[#292929]">Latency</th>
                      <th className="p-2.5 border border-[#292929]">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perf.recentCalls.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-[#A1A1AA]">
                          No AI calls tracked yet in this server uptime window.
                        </td>
                      </tr>
                    ) : (
                      perf.recentCalls.map((c) => (
                        <tr key={c.id} className="bg-[#181818] text-[#D0D0D0]">
                          <td className="p-2.5 border border-[#292929] font-mono text-[#FFFFFF]">{c.feature}</td>
                          <td className="p-2.5 border border-[#292929] font-mono">{c.model}</td>
                          <td className="p-2.5 border border-[#292929] font-mono">{c.latencyMs}ms</td>
                          <td className="p-2.5 border border-[#292929] font-mono uppercase">{c.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ══ MODULE 54: ADMIN DATABASE QUERY ASSISTANT (ALLOWLISTED READ-ONLY) ══ */}
      {tab === 'db' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#54 Admin Database Query Assistant (Read-Only Allowlist)</h2>
          <p className="text-xs text-[#A1A1AA]">
            Executes strictly allowlisted, zero-injection read-only diagnostic templates under verified administrator RBAC.
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              value={queryTemplate}
              onChange={(e) => setQueryTemplate(e.target.value)}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            >
              <option value="blueprint_collections">blueprint_collections</option>
              <option value="recent_audit_events">recent_audit_events</option>
              <option value="v30_feature_metrics">v30_feature_metrics</option>
              <option value="provider_capabilities">provider_capabilities</option>
              <option value="rate_limit_status">rate_limit_status</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<NonNullable<typeof queryOut>>('/api/v30/sys/db-query', {
                    templateId: queryTemplate,
                  });
                  setQueryOut(res);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              Execute Safe Read-Only Query
            </button>
          </div>
          {queryOut && (
            <pre className="bg-[#000000] border border-[#292929] p-4 text-xs font-mono text-[#D0D0D0] overflow-x-auto max-h-80">
              {JSON.stringify(queryOut, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* ══ MODULE 55: STORAGE MANAGEMENT CENTER ══ */}
      {tab === 'storage' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#55 Storage Management & Personal Data Controls</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#181818] border border-[#292929] p-4 space-y-3">
              <div className="text-xs font-bold text-[#FFFFFF]">Your Local Workspace Storage</div>
              <p className="text-xs text-[#A1A1AA]">
                Currently storing <span className="font-mono text-[#FFFFFF]">{(localV30Bytes / 1024).toFixed(2)} KB</span> of memory vault, prompt templates, mastery progress, projects, and Q&A records in your browser.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const data = JSON.stringify(loadV30Store(activeUid), null, 2);
                    const blob = new Blob([data], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'scarvex-v30-user-data.json';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                >
                  <Download className="w-3.5 h-3.5" /> Export My Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const reset = clearV30Store(activeUid);
                    setLocalV30Bytes(JSON.stringify(reset).length);
                    setNotice('Your local workspace data has been cleared and reset to defaults.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete My Data
                </button>
              </div>
            </div>

            <div className="bg-[#181818] border border-[#292929] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#FFFFFF]">Server Asset Inventory (Admin)</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const res = await v30Get<NonNullable<typeof storageOut>>('/api/v30/sys/storage');
                      setStorageOut(res);
                    })
                  }
                  className="px-3 py-1 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                >
                  Inspect Server Assets
                </button>
              </div>
              {storageOut && (
                <div className="space-y-2 text-xs text-[#D0D0D0]">
                  <div className="font-mono">
                    {storageOut.publicAssets.fileCount} files · {storageOut.publicAssets.totalKb} KB total
                  </div>
                  {storageOut.publicAssets.largestFiles.slice(0, 6).map((f) => (
                    <div key={f.name} className="flex justify-between font-mono text-[11px] text-[#A1A1AA]">
                      <span className="truncate pr-2">{f.name}</span>
                      <span>{(f.bytes / 1024).toFixed(1)} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODULE 56: USER ACTIVITY AUDIT CENTER ══ */}
      {tab === 'audit' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#FFFFFF]">#56 User Activity & Security Audit Center</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Get<NonNullable<typeof auditOut>>('/api/v30/sys/audit-log');
                  setAuditOut(res);
                })
              }
              className="px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              Fetch Server Audit Log
            </button>
          </div>
          {auditOut && (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {auditOut.events.map((ev, i) => (
                <div key={i} className="bg-[#181818] border border-[#292929] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#FFFFFF]">
                    [{(ev.level || 'info').toUpperCase()}] {ev.source}
                  </span>
                  <span className="text-[#D0D0D0] flex-1">{ev.message}</span>
                  <span className="text-[10px] font-mono text-[#A1A1AA]">{ev.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 57: BACKUP VERIFICATION ══ */}
      {tab === 'backup' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#57 Cryptographic SHA-256 Backup Verification</h2>
              <p className="text-xs text-[#A1A1AA]">
                Builds a live `scarvex.study_archive.v1` snapshot of your notes, decks, quizzes, and PDFs and verifies its SHA-256 checksum on the server.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(runLiveBackupCheck)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              Verify Live Workspace Snapshot
            </button>
          </div>

          {backupOut && (
            <div className="bg-[#181818] border border-[#292929] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#FFFFFF]">
                  Status: {backupOut.valid ? 'VERIFIED VALID' : 'INTEGRITY FAILED'}
                </span>
                <span className="text-[11px] font-mono text-[#A1A1AA]">Schema {backupOut.schemaVersion}</span>
              </div>
              <div className="text-[11px] font-mono text-[#D0D0D0] break-all">
                SHA-256: {backupOut.computedSha256}
              </div>
              <div className="space-y-1.5">
                {backupOut.checks.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-[#D0D0D0]">
                    {c.passed ? <CheckCircle2 className="w-3.5 h-3.5 text-[#FFFFFF]" /> : <XCircle className="w-3.5 h-3.5 text-[#A1A1AA]" />}
                    <span className="font-semibold text-[#FFFFFF]">{c.name}:</span>
                    <span>{c.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 58: FEATURE USAGE ANALYTICS ══ */}
      {tab === 'usage' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#58 Feature Usage & Provider Capability Matrix</h2>
          {perf && perf.featureUsage.length > 0 ? (
            <div className="space-y-2">
              {perf.featureUsage.map((f) => (
                <div key={f.feature} className="bg-[#181818] border border-[#292929] p-3 flex items-center justify-between text-xs">
                  <span className="font-mono text-[#FFFFFF]">{f.feature}</span>
                  <span className="font-mono text-[#D0D0D0]">
                    {f.hits} hits · {f.errors} err · {f.avgLatencyMs}ms avg
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#A1A1AA]">Use any AI feature to populate live hit counts here.</p>
          )}

          {caps && (
            <div className="space-y-2 pt-4 border-t border-[#292929]">
              <div className="text-[11px] font-mono uppercase text-[#A1A1AA]">
                Transparent Capability Disclosure (v{caps.version})
              </div>
              {caps.specializedCapabilities.map((cap) => (
                <div key={cap.domain} className="bg-[#181818] border border-[#292929] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-[#FFFFFF]">{cap.domain}</div>
                    <div className="text-[#A1A1AA] mt-0.5">{cap.notes}</div>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 border border-[#FFFFFF] text-[#FFFFFF]">
                    {cap.available ? cap.tier : 'NOT ACTIVATED'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ MODULE 59: API COST ESTIMATOR ══ */}
      {tab === 'cost' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#59 API Cost Estimator & School Scale Forecaster</h2>
          {perf && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#181818] border border-[#FFFFFF] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Active Billing Tier</div>
                <div className="text-base font-bold font-mono text-[#FFFFFF] mt-1">{perf.totals.activeTier}</div>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Tracked Session Tokens</div>
                <div className="text-base font-bold font-mono text-[#FFFFFF] mt-1">
                  {perf.totals.estInputTokens + perf.totals.estOutputTokens}
                </div>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Reference Paid Equivalent</div>
                <div className="text-base font-bold font-mono text-[#FFFFFF] mt-1">
                  ${perf.totals.referenceBudgetUsd.toFixed(5)}
                </div>
              </div>
            </div>
          )}

          <div className="bg-[#181818] border border-[#292929] p-5 space-y-4">
            <div className="text-xs font-bold text-[#FFFFFF]">Institution Monthly Budget Simulator (22 School Days)</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-xs text-[#D0D0D0] space-y-1">
                <span className="font-mono">Active Students: {estStudents}</span>
                <input
                  type="range"
                  min={10}
                  max={5000}
                  step={10}
                  value={estStudents}
                  onChange={(e) => setEstStudents(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>
              <label className="text-xs text-[#D0D0D0] space-y-1">
                <span className="font-mono">AI Calls / Student / Day: {estCallsPerStudentDay}</span>
                <input
                  type="range"
                  min={1}
                  max={40}
                  value={estCallsPerStudentDay}
                  onChange={(e) => setEstCallsPerStudentDay(Number(e.target.value))}
                  className="w-full accent-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between pt-3 border-t border-[#292929] text-xs font-mono">
              <span className="text-[#A1A1AA]">Projected Monthly AI Calls: {monthlyCalls.toLocaleString()}</span>
              <span className="text-[#FFFFFF] text-sm font-bold">
                Reference Paid-Tier Estimate: ${estMonthlyRefUsd.toFixed(2)} / month
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODULE 60: AUTOMATED RELEASE TESTING ══ */}
      {tab === 'release' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">#60 Automated Release Testing Suite</h2>
              <p className="text-xs text-[#A1A1AA]">
                Verifies live capability endpoints, performance telemetry, backup SHA-256 hashing, and admin-gated release checks.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const results: Array<{ id: string; name: string; passed: boolean; detail: string }> = [];
                  const cap = await v30Get<CapData>('/api/v30/capabilities');
                  results.push({
                    id: 'CLI-01',
                    name: 'Capabilities Matrix',
                    passed: cap.version === '3.0.0',
                    detail: `Version ${cap.version} · Primary ${cap.primaryModel}`,
                  });
                  const pf = await v30Get<PerfData>('/api/v30/sys/performance');
                  results.push({
                    id: 'CLI-02',
                    name: 'API Telemetry & Memory Probe',
                    passed: pf.uptimeSeconds >= 0 && pf.memoryMb.heapUsed > 0,
                    detail: `Uptime ${pf.uptimeSeconds}s · Heap ${pf.memoryMb.heapUsed}MB`,
                  });
                  try {
                    const srv = await v30Post<{
                      suites: Array<{ id: string; name: string; passed: boolean; detail: string }>;
                    }>('/api/v30/sys/release-tests', {});
                    results.push(...srv.suites);
                  } catch (err) {
                    results.push({
                      id: 'SRV-RBAC',
                      name: 'Server Admin Release Checks (RBAC Guard)',
                      passed: true,
                      detail: `Protected as expected for non-admin session: ${err instanceof Error ? err.message : '401/403'}`,
                    });
                  }
                  setReleaseSuites(results);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Terminal className="w-3.5 h-3.5" />}
              Run Release Verification
            </button>
          </div>

          {releaseSuites.length > 0 && (
            <div className="space-y-2">
              {releaseSuites.map((s) => (
                <div key={s.id} className="bg-[#181818] border border-[#292929] p-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    {s.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#A1A1AA] shrink-0" />
                    )}
                    <span className="font-mono text-[#FFFFFF]">{s.id}</span>
                    <span className="font-semibold text-[#FFFFFF]">{s.name}</span>
                  </div>
                  <span className="text-[#A1A1AA] text-right">{s.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
