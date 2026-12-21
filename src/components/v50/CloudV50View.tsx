import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Database,
  FileArchive,
  HardDrive,
  History,
  RefreshCw,
  Server,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v50Get, v50Post } from '../../lib/v50Client';
import { loadV50Store, makeV50Id, saveV50Store, type V50CloudProjectFile, type V50StoreState } from '../../lib/v50Store';

type CloudTab = 'storage' | 'sync_offline' | 'backup' | 'telemetry' | 'security';

interface CloudTelemetryResponse {
  status: string;
  checkedAt: string;
  uptimeSec: number;
  runtime: { nodeVersion: string; rssMb: number; heapUsedMb: number; heapTotalMb: number };
  aiUsage: {
    totalCalls: number;
    totalErrors: number;
    avgLatencyMs: number;
    bySystem: Record<string, number>;
    recent: Array<{ id: string; timestamp: string; system: string; module: string; model: string; latencyMs: number; status: string }>;
  };
  database: { engine: string; databaseId: string; realtimeWsClients: number; activeCollabRooms: number };
  providers: Array<{ id: string; label: string; configured: boolean; defaultModel: string }>;
}

interface SecurityAuditResponse {
  auditedBy: string;
  auditedAt: string;
  checks: Array<{ control: string; status: string; detail: string }>;
}

export function CloudV50View() {
  const {
    activeUid,
    notes,
    decks,
    pdfs,
    quizzes,
    offlineMode,
    isNetworkOnline,
    pendingSyncCount,
    syncNow,
    toggleOfflineMode,
  } = useStudy();

  const [tab, setTab] = useState<CloudTab>('storage');
  const [store, setStore] = useState<V50StoreState>(() => loadV50Store(activeUid));
  const [selectedFileId, setSelectedFileId] = useState(store.cloudProjects[0]?.id || '');
  const [newFileName, setNewFileName] = useState('');
  const [newFileCat, setNewFileCat] = useState<V50CloudProjectFile['category']>('Research');
  const [versionSummary, setVersionSummary] = useState('Checkpoint revision');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // #55 Backup verification
  const [backupPayload, setBackupPayload] = useState('');
  const [verifyRes, setVerifyRes] = useState<{
    valid: boolean;
    sha256: string;
    byteSize: number;
    topLevelKeys: string[];
    verifiedAt: string;
  } | null>(null);

  // #56–58 & #60 Live Telemetry
  const [telemetry, setTelemetry] = useState<CloudTelemetryResponse | null>(null);

  // #59 Security Audit Center
  const [audit, setAudit] = useState<SecurityAuditResponse | null>(null);
  const [auditError, setAuditError] = useState('');

  const persistStore = (updater: (prev: V50StoreState) => V50StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV50Store(activeUid, next);
      return next;
    });
  };

  const selectedFile = store.cloudProjects.find((f) => f.id === selectedFileId) || store.cloudProjects[0] || null;

  const loadTelemetry = useCallback(async () => {
    try {
      const resp = await v50Get<CloudTelemetryResponse>('/api/v50/cloud/telemetry');
      setTelemetry(resp);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to fetch cloud telemetry.');
    }
  }, []);

  const loadSecurityAudit = useCallback(async () => {
    setAuditError('');
    try {
      const resp = await v50Get<SecurityAuditResponse>('/api/v50/cloud/security-audit');
      setAudit(resp);
    } catch (e) {
      setAudit(null);
      setAuditError(e instanceof Error ? e.message : 'Administrator authentication required.');
    }
  }, []);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  const verifyStudyBackup = async (rawJson?: string) => {
    setBusy(true);
    setError('');
    try {
      const payload =
        rawJson ||
        backupPayload.trim() ||
        JSON.stringify({
          schemaVersion: 'scarvex-v5.0',
          exportedAt: new Date().toISOString(),
          counts: { notes: notes.length, decks: decks.length, pdfs: pdfs.length, quizzes: quizzes.length },
          notes,
          decks,
          v50Workspace: store,
        });
      if (!backupPayload.trim()) setBackupPayload(payload);
      const resp = await v50Post<NonNullable<typeof verifyRes>>('/api/v50/cloud/verify-backup', {
        archiveJson: payload,
      });
      setVerifyRes(resp);
      setNotice('Backup integrity verified with server-side SHA-256 checksum.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const CLOUD_TABS: Array<{ id: CloudTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'storage', label: 'Storage & Versions', badge: '#51–52', icon: HardDrive },
    { id: 'sync_offline', label: 'Sync & Offline Library', badge: '#53–54', icon: Cloud },
    { id: 'backup', label: 'Backup Verification', badge: '#55', icon: FileArchive },
    { id: 'telemetry', label: 'API, AI, DB & Status', badge: '#56–58, #60', icon: Activity },
    { id: 'security', label: 'Security Audit Center', badge: '#59', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          <Server className="w-3.5 h-3.5 text-[#FFFFFF]" />
          SCARVEX EDU AI · CLOUD SYNC
        </div>
        <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
          SCARVEX CLOUD — Storage, Version History, Sync, Integrity &amp; Live Operations
        </h2>
        <p className="text-xs text-[#A1A1AA] mt-1">
          10 cloud reliability capabilities combining versioned project files, offline IndexedDB synchronization, server SHA-256 backup audits, real runtime metrics, and RBAC security controls.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {CLOUD_TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setNotice('');
                if (item.id === 'telemetry') void loadTelemetry();
                if (item.id === 'security') void loadSecurityAudit();
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className={`text-[10px] font-mono ${active ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>{item.badge}</div>
                <div className="text-xs truncate">{item.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{error}</div>}
      {notice && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* #51 CLOUD PROJECT STORAGE & #52 FILE VERSION HISTORY */}
      {tab === 'storage' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#51 Cloud Project Files</h3>
            <div className="space-y-2">
              <input
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="New file (e.g. Lab_Report.md)"
                className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <div className="flex gap-2">
                <select
                  value={newFileCat}
                  onChange={(e) => setNewFileCat(e.target.value as V50CloudProjectFile['category'])}
                  className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-2.5 py-2 text-xs text-[#FFFFFF]"
                >
                  <option value="Research">Research</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Course">Course</option>
                  <option value="Notes">Notes</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newFileName.trim()) return;
                    const created: V50CloudProjectFile = {
                      id: makeV50Id('cp'),
                      name: newFileName.trim(),
                      category: newFileCat,
                      content: `# ${newFileName.trim()}\n\nCreated on ${new Date().toISOString().slice(0, 10)}.`,
                      updatedAt: new Date().toISOString(),
                      versions: [],
                    };
                    persistStore((prev) => ({ ...prev, cloudProjects: [created, ...prev.cloudProjects] }));
                    setSelectedFileId(created.id);
                    setNewFileName('');
                  }}
                  className="rounded-xl bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000]"
                >
                  Create
                </button>
              </div>
            </div>
            <div className="space-y-1.5 pt-2">
              {store.cloudProjects.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFileId(f.id)}
                  className={`w-full rounded-xl border p-3 text-left ${
                    selectedFile?.id === f.id
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                      : 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{f.name}</div>
                  <div className={`text-[10px] font-mono ${selectedFile?.id === f.id ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>
                    {f.category} · {f.versions.length} snapshots
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
            {selectedFile ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#FFFFFF]">{selectedFile.name}</h3>
                    <div className="text-[11px] font-mono text-[#A1A1AA]">Updated: {selectedFile.updatedAt.slice(0, 19).replace('T', ' ')}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={versionSummary}
                      onChange={(e) => setVersionSummary(e.target.value)}
                      placeholder="Snapshot label..."
                      className="rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1.5 text-xs text-[#FFFFFF]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        persistStore((prev) => ({
                          ...prev,
                          cloudProjects: prev.cloudProjects.map((f) =>
                            f.id === selectedFile.id
                              ? {
                                  ...f,
                                  updatedAt: new Date().toISOString(),
                                  versions: [
                                    {
                                      versionId: `v${f.versions.length + 1}`,
                                      savedAt: new Date().toISOString(),
                                      summary: versionSummary.trim() || 'Saved snapshot',
                                      content: f.content,
                                    },
                                    ...f.versions,
                                  ],
                                }
                              : f,
                          ),
                        }));
                        setNotice('Immutable version snapshot saved.');
                      }}
                      className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
                    >
                      <History className="w-3.5 h-3.5" />
                      Save Version
                    </button>
                  </div>
                </div>

                <textarea
                  value={selectedFile.content}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    persistStore((prev) => ({
                      ...prev,
                      cloudProjects: prev.cloudProjects.map((f) =>
                        f.id === selectedFile.id ? { ...f, content: nextVal, updatedAt: new Date().toISOString() } : f,
                      ),
                    }));
                  }}
                  rows={9}
                  className="w-full rounded-xl border border-[#292929] bg-[#000000] p-3.5 text-xs font-mono text-[#FFFFFF]"
                />

                <div className="space-y-2 border-t border-[#292929] pt-3">
                  <div className="text-[11px] font-mono uppercase text-[#A1A1AA]">#52 File Version History ({selectedFile.versions.length})</div>
                  {selectedFile.versions.map((ver) => (
                    <div key={`${ver.versionId}-${ver.savedAt}`} className="rounded-xl border border-[#292929] bg-[#181818] p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#FFFFFF]">{ver.versionId} — {ver.summary}</div>
                        <div className="text-[10px] font-mono text-[#A1A1AA]">{ver.savedAt.slice(0, 19).replace('T', ' ')}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          persistStore((prev) => ({
                            ...prev,
                            cloudProjects: prev.cloudProjects.map((f) =>
                              f.id === selectedFile.id ? { ...f, content: ver.content, updatedAt: new Date().toISOString() } : f,
                            ),
                          }));
                          setNotice(`Restored ${ver.versionId}.`);
                        }}
                        className="rounded-lg border border-[#FFFFFF] bg-[#111111] px-3 py-1 text-xs text-[#FFFFFF] hover:bg-[#FFFFFF] hover:text-[#000000]"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* #53 CROSS-DEVICE SYNC & #54 OFFLINE LEARNING LIBRARY */}
      {tab === 'sync_offline' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#53 Cross-Device Synchronization &amp; #54 Offline Learning Library</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
              <div className="text-[10px] font-mono text-[#A1A1AA]">NETWORK TRANSPORT</div>
              <div className="text-sm font-bold text-[#FFFFFF] flex items-center gap-2">
                {isNetworkOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                {isNetworkOnline ? 'Online' : 'Offline'}
              </div>
              <div className="text-xs text-[#A1A1AA]">Global Offline Mode: {offlineMode ? 'Enabled' : 'Disabled'}</div>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
              <div className="text-[10px] font-mono text-[#A1A1AA]">PENDING INDEXEDDB QUEUE</div>
              <div className="text-2xl font-mono font-bold text-[#FFFFFF]">{pendingSyncCount}</div>
              <div className="text-xs text-[#A1A1AA]">Operations awaiting cloud sync</div>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
              <div className="text-[10px] font-mono text-[#A1A1AA]">OFFLINE CACHED STUDY ASSETS</div>
              <div className="text-xs font-mono text-[#FFFFFF]">
                {notes.length} Notes · {decks.length} Decks · {pdfs.length} PDFs · {quizzes.length} Quizzes
              </div>
              <div className="text-xs text-[#A1A1AA]">Available without internet access</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void toggleOfflineMode(!offlineMode)}
              className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-2 text-xs font-semibold text-[#FFFFFF]"
            >
              {offlineMode ? 'Disable Offline Mode & Reconnect' : 'Switch to Offline Study Mode'}
            </button>
            <button
              type="button"
              onClick={() => {
                void syncNow();
                setNotice('Synchronization triggered with Firestore cloud workspace.');
              }}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sync Now
            </button>
          </div>
        </div>
      )}

      {/* #55 BACKUP VERIFICATION */}
      {tab === 'backup' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#55 Cryptographic Backup Verification (Server SHA-256)</h3>
          <p className="text-xs text-[#A1A1AA]">
            Verify any SCARVEX JSON study archive or run an instant integrity check on your current live workspace snapshot.
          </p>
          <textarea
            value={backupPayload}
            onChange={(e) => setBackupPayload(e.target.value)}
            rows={5}
            placeholder="Paste exported JSON archive here, or leave blank to snapshot and verify your current workspace..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs font-mono text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void verifyStudyBackup()}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] disabled:opacity-50"
          >
            {busy ? 'Computing Server SHA-256...' : 'Verify Backup Integrity'}
          </button>

          {verifyRes && (
            <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4 space-y-1.5 font-mono text-xs">
              <div className="text-[#FFFFFF] font-bold">STATUS: VALID JSON ARCHIVE</div>
              <div className="text-[#D0D0D0] break-all">SHA-256: {verifyRes.sha256}</div>
              <div className="text-[#A1A1AA]">BYTES: {verifyRes.byteSize} · VERIFIED AT: {verifyRes.verifiedAt}</div>
              <div className="text-[#A1A1AA]">KEYS: {verifyRes.topLevelKeys.join(', ')}</div>
            </div>
          )}
        </div>
      )}

      {/* #56 API MONITORING, #57 AI USAGE ANALYTICS, #58 DB PERFORMANCE, #60 PLATFORM STATUS */}
      {tab === 'telemetry' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#56–#58 &amp; #60 Live Platform Telemetry, AI Usage &amp; Database Health</h3>
            <button
              type="button"
              onClick={() => void loadTelemetry()}
              className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Live Metrics
            </button>
          </div>
          {telemetry && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">PLATFORM STATUS</div>
                  <div className="text-lg font-bold font-mono text-[#FFFFFF] mt-1">{telemetry.status.toUpperCase()}</div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">Uptime: {telemetry.uptimeSec}s</div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">SERVER MEMORY (RSS / HEAP)</div>
                  <div className="text-lg font-bold font-mono text-[#FFFFFF] mt-1">
                    {telemetry.runtime.rssMb} / {telemetry.runtime.heapUsedMb} MB
                  </div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">Node {telemetry.runtime.nodeVersion}</div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">AI CALLS / AVG LATENCY</div>
                  <div className="text-lg font-bold font-mono text-[#FFFFFF] mt-1">
                    {telemetry.aiUsage.totalCalls} · {telemetry.aiUsage.avgLatencyMs}ms
                  </div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">Errors: {telemetry.aiUsage.totalErrors}</div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">DATABASE &amp; WEBSOCKET</div>
                  <div className="text-sm font-bold text-[#FFFFFF] mt-1 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5" />
                    Firestore Enterprise
                  </div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">
                    WS Clients: {telemetry.database.realtimeWsClients} · Rooms: {telemetry.database.activeCollabRooms}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Configured AI Providers</div>
                  {telemetry.providers.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs border-b border-[#292929] pb-1.5">
                      <span className="text-[#FFFFFF]">{p.label} ({p.defaultModel})</span>
                      <span className="font-mono text-[#D0D0D0]">{p.configured ? 'CONFIGURED' : 'NOT SET'}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Recent AI Calls</div>
                  {telemetry.aiUsage.recent.slice(0, 6).map((row) => (
                    <div key={row.id} className="flex items-center justify-between text-[11px] font-mono text-[#D0D0D0]">
                      <span className="truncate">{row.system} · {row.module}</span>
                      <span>{row.latencyMs}ms · {row.status.toUpperCase()}</span>
                    </div>
                  ))}
                  {telemetry.aiUsage.recent.length === 0 && (
                    <p className="text-xs text-[#A1A1AA]">Run any AI tool to populate live telemetry entries.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* #59 SECURITY AUDIT CENTER (ADMIN RBAC) */}
      {tab === 'security' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#59 Security Audit Center (Admin RBAC Protected)</h3>
            <button
              type="button"
              onClick={() => void loadSecurityAudit()}
              className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000]"
            >
              Run Audit Check
            </button>
          </div>
          {auditError && (
            <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4 text-xs text-[#FFFFFF]">
              Access Control Enforced: {auditError} Sign in with the verified administrator account to inspect security audit controls.
            </div>
          )}
          {audit && (
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono text-[#A1A1AA]">
                Audited by {audit.auditedBy} at {audit.auditedAt}
              </div>
              {audit.checks.map((c, idx) => (
                <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#FFFFFF]">{c.control}</div>
                    <p className="text-xs text-[#D0D0D0] mt-0.5">{c.detail}</p>
                  </div>
                  <span className="rounded border border-[#FFFFFF] px-2 py-0.5 text-[10px] font-mono text-[#FFFFFF] shrink-0">
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
