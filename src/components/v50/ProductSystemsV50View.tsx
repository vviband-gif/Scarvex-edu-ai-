import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Box,
  Briefcase,
  Building2,
  Code2,
  Download,
  Play,
  Terminal,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v50Get, v50Post, type V50ApiMeta } from '../../lib/v50Client';
import { loadV50Store, saveV50Store, type V50StoreState } from '../../lib/v50Store';
import { Trellis3DWorkspace } from '../trellis/Trellis3DWorkspace';

type ProductTab = 'career' | 'insights' | 'institution' | 'developers' | 'trellis_3d';

const SANDBOX_ENDPOINTS = [
  '/api/v50/capabilities',
  '/api/v1/3d/health',
  '/api/v50/cloud/telemetry',
  '/api/v50/connect/rooms',
  '/api/v50/connect/office-hours',
  '/api/v50/connect/calendar',
  '/api/v50/dev/openapi',
] as const;

export function ProductSystemsV50View() {
  const { activeUid, profile, notes, decks, quizzes, pdfs } = useStudy();
  const [tab, setTab] = useState<ProductTab>('career');
  const [store, setStore] = useState<V50StoreState>(() => loadV50Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastMeta, setLastMeta] = useState<V50ApiMeta | null>(null);

  const persistStore = (updater: (prev: V50StoreState) => V50StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV50Store(activeUid, next);
      return next;
    });
  };

  // SCARVEX CAREER
  const [interests, setInterests] = useState('Robotics firmware, applied mathematics, embedded AI systems, and control engineering');
  const [careerRes, setCareerRes] = useState<{
    paths: Array<{ role: string; outlook: string; coreSkills: string[]; starterProject: string; recommendedCourses: string[] }>;
    next30DaysAction: string;
  } | null>(null);

  const [intRole, setIntRole] = useState('Embedded Robotics Software Engineer Intern');
  const [intQuestion, setIntQuestion] = useState('');
  const [intAnswer, setIntAnswer] = useState('');
  const [intRes, setIntRes] = useState<{
    score100: number;
    strengths: string[];
    improvements: string[];
    modelAnswer: string;
    nextQuestion: string;
  } | null>(null);

  // SCARVEX INSIGHTS
  const [insightsRes, setInsightsRes] = useState<{
    executiveDiagnosis: string;
    weeklyTargets: string[];
    riskAlerts: string[];
    retentionTip: string;
  } | null>(null);

  // SCARVEX INSTITUTION
  const [instRes, setInstRes] = useState<{
    administrator: string;
    checkedAt: string;
    deploymentMode: string;
    activeClassrooms: number;
    scheduledOfficeHours: number;
    upcomingAcademicEvents: number;
    externalSisConnectors: Array<{ name: string; status: string }>;
  } | null>(null);
  const [instErr, setInstErr] = useState('');

  // SCARVEX DEVELOPERS
  const [openapiDoc, setOpenapiDoc] = useState<{
    openapi: string;
    info: { title: string; version: string; authScheme: string };
    endpoints: Array<{ method: string; path: string; auth: string; summary: string }>;
  } | null>(null);
  const [sandboxPath, setSandboxPath] = useState<(typeof SANDBOX_ENDPOINTS)[number]>('/api/v50/capabilities');
  const [sandboxOut, setSandboxOut] = useState('');

  useEffect(() => {
    if (tab === 'developers' && !openapiDoc) {
      v50Get<NonNullable<typeof openapiDoc>>('/api/v50/dev/openapi')
        .then(setOpenapiDoc)
        .catch(() => {});
    }
    if (tab === 'institution') {
      setInstErr('');
      v50Get<NonNullable<typeof instRes>>('/api/v50/products/institution-overview')
        .then(setInstRes)
        .catch((e) => {
          setInstRes(null);
          setInstErr(e instanceof Error ? e.message : 'Administrator authentication required.');
        });
    }
  }, [tab, openapiDoc]);

  const runCareer = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ career: NonNullable<typeof careerRes>; meta: V50ApiMeta }>(
        '/api/v50/products/career',
        { interests },
      );
      setCareerRes(resp.career);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Career analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const runInterview = async (submitAnswer: boolean) => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ interview: NonNullable<typeof intRes>; meta: V50ApiMeta }>(
        '/api/v50/products/interview',
        {
          role: intRole,
          question: submitAnswer ? intQuestion : '',
          studentAnswer: submitAnswer ? intAnswer : '',
        },
      );
      setIntRes(resp.interview);
      if (resp.interview.nextQuestion) setIntQuestion(resp.interview.nextQuestion);
      if (submitAnswer) setIntAnswer('');
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Interview session failed.');
    } finally {
      setBusy(false);
    }
  };

  const runInsights = async () => {
    setBusy(true);
    setError('');
    try {
      const metricsSummary = [
        `Scholar: ${profile?.displayName || 'Student'}`,
        `Total XP: ${profile?.xp ?? 0}, Streak Days: ${profile?.streakDays ?? 1}`,
        `Study Notes: ${notes.length}, Flashcard Decks: ${decks.length}, PDFs: ${pdfs.length}, Quizzes Recorded: ${quizzes.length}`,
        `Syllabus Units Tracked: ${store.syllabusItems.map((s) => `${s.subject}:${s.unit}(${s.masteryPct}%)`).join('; ')}`,
      ].join('\n');
      const resp = await v50Post<{ insights: NonNullable<typeof insightsRes>; meta: V50ApiMeta }>(
        '/api/v50/products/insights',
        { metricsSummary },
      );
      setInsightsRes(resp.insights);
      setLastMeta(resp.meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Insights generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadLearningReport = () => {
    const md = [
      `# SCARVEX INSIGHTS — Student Learning Report`,
      `- Scholar: ${profile?.displayName || 'Student'}`,
      `- XP: ${profile?.xp ?? 0} | Streak: ${profile?.streakDays ?? 1} days`,
      `- Notes: ${notes.length} | Decks: ${decks.length} | PDFs: ${pdfs.length} | Quizzes: ${quizzes.length}`,
      `\n## Syllabus Mastery`,
      ...store.syllabusItems.map((s) => `- ${s.subject} / ${s.unit}: ${s.masteryPct}% (Difficulty ${s.difficulty}/5)`),
      insightsRes ? `\n## AI Progress Diagnosis\n${insightsRes.executiveDiagnosis}` : '',
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex-insights-report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadInstitutionCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Administrator', instRes?.administrator || 'Unauthenticated'],
      ['Active Classrooms', String(instRes?.activeClassrooms ?? 0)],
      ['Scheduled Office Hours', String(instRes?.scheduledOfficeHours ?? 0)],
      ['Upcoming Academic Events', String(instRes?.upcomingAcademicEvents ?? 0)],
      ['Checked At', instRes?.checkedAt || new Date().toISOString()],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scarvex-institution-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const runSandbox = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await v50Get<unknown>(sandboxPath);
      setSandboxOut(JSON.stringify(data, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sandbox request failed.');
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ id: ProductTab; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'career', label: 'SCARVEX CAREER', subtitle: 'Paths, Skills, Portfolio & Interview', icon: Briefcase },
    { id: 'insights', label: 'SCARVEX INSIGHTS', subtitle: 'Analytics, Reports & Progress AI', icon: BarChart3 },
    { id: 'institution', label: 'SCARVEX INSTITUTION', subtitle: 'Schools, Classes & Admin RBAC', icon: Building2 },
    { id: 'developers', label: 'SCARVEX DEVELOPERS', subtitle: 'OpenAPI 3.1, Guides & Sandbox', icon: Code2 },
    { id: 'trellis_3d', label: 'TRELLIS 3D BUILD', subtitle: 'Text/Image-to-3D GPU Adapter', icon: Box },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
        <div className="text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
          SCARVEX EDU AI · CAREER & ECOSYSTEM
        </div>
        <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
          Career, Insights, Institution &amp; Developer Platform
        </h2>
        <p className="text-xs text-[#A1A1AA] mt-1">
          Dedicated product systems extending SCARVEX into career readiness, student analytics, institutional administration, and documented developer APIs.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
              }}
              className={`rounded-xl border p-3.5 text-left transition-colors flex items-start gap-2.5 ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                  : 'border-[#292929] bg-[#181818] text-[#FFFFFF] hover:border-[#52525B]'
              }`}
            >
              <Icon className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{item.label}</div>
                <div className={`text-[11px] truncate ${active ? 'text-[#000000]/75' : 'text-[#A1A1AA]'}`}>
                  {item.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">{error}</div>}
      {lastMeta && (
        <div className="text-[11px] font-mono text-[#A1A1AA] flex flex-wrap gap-3 px-1">
          <span>MODEL: {lastMeta.model}</span>
          <span>PROVIDER: {lastMeta.providerLabel}</span>
          <span>LATENCY: {lastMeta.latencyMs}ms</span>
        </div>
      )}

      {/* PRODUCT 1: SCARVEX CAREER */}
      {tab === 'career' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">Career Exploration &amp; Role Roadmaps</h3>
            <textarea
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              rows={2}
              className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runCareer}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
            >
              {busy ? 'Mapping Career Trajectories...' : 'Explore Career Pathways'}
            </button>
            {careerRes && (
              <div className="space-y-3 border-t border-[#292929] pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {careerRes.paths.map((p, idx) => (
                    <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1.5">
                      <div className="text-sm font-bold text-[#FFFFFF]">{p.role}</div>
                      <p className="text-xs text-[#A1A1AA]">{p.outlook}</p>
                      <div className="text-xs text-[#D0D0D0]"><strong>Skills:</strong> {p.coreSkills.join(', ')}</div>
                      <div className="text-xs text-[#FFFFFF]"><strong>Starter Project:</strong> {p.starterProject}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3 text-xs text-[#FFFFFF]">
                  <strong>30-Day Action Plan:</strong> {careerRes.next30DaysAction}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Skills Development Tracker</h3>
              {store.skillGoals.map((sk) => (
                <div key={sk.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FFFFFF]">{sk.skill}</span>
                    <span className="font-mono text-[#D0D0D0]">{sk.levelPct}%</span>
                  </div>
                  <div className="text-[11px] text-[#A1A1AA]">{sk.category} · Target: {sk.targetMilestone}</div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sk.levelPct}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      persistStore((prev) => ({
                        ...prev,
                        skillGoals: prev.skillGoals.map((g) => (g.id === sk.id ? { ...g, levelPct: val } : g)),
                      }));
                    }}
                    className="w-full accent-[#FFFFFF]"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Live Technical Interview Practice</h3>
              <input
                value={intRole}
                onChange={(e) => setIntRole(e.target.value)}
                className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void runInterview(false)}
                className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
              >
                {busy ? 'Preparing Prompt...' : 'Generate Interview Question'}
              </button>
              {intQuestion && (
                <div className="space-y-2.5 border-t border-[#292929] pt-3">
                  <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-3 text-xs text-[#FFFFFF]">
                    <strong>Interviewer:</strong> {intQuestion}
                  </div>
                  <textarea
                    value={intAnswer}
                    onChange={(e) => setIntAnswer(e.target.value)}
                    rows={3}
                    placeholder="Write your technical response..."
                    className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    disabled={busy || !intAnswer.trim()}
                    onClick={() => void runInterview(true)}
                    className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] disabled:opacity-50"
                  >
                    Evaluate My Answer
                  </button>
                </div>
              )}
              {intRes && intRes.score100 > 0 && (
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5 text-xs">
                  <div className="font-mono text-[#FFFFFF] font-bold">SCORE: {intRes.score100} / 100</div>
                  <p className="text-[#D0D0D0]"><strong>Strengths:</strong> {intRes.strengths.join('; ')}</p>
                  <p className="text-[#A1A1AA]"><strong>Improvements:</strong> {intRes.improvements.join('; ')}</p>
                  <p className="text-[#FFFFFF]"><strong>Model Answer:</strong> {intRes.modelAnswer}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT 2: SCARVEX INSIGHTS */}
      {tab === 'insights' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">Authentic Student Analytics &amp; Learning Reports</h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={downloadLearningReport}
                className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-1.5 text-xs text-[#FFFFFF] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Report .md
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={runInsights}
                className="rounded-lg bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] disabled:opacity-50"
              >
                {busy ? 'Analyzing Progress...' : 'Generate AI Recommendations'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'TOTAL XP', value: String(profile?.xp ?? 0) },
              { label: 'STREAK DAYS', value: String(profile?.streakDays ?? 1) },
              { label: 'STUDY NOTES', value: String(notes.length) },
              { label: 'FLASHCARD DECKS', value: String(decks.length) },
              { label: 'QUIZZES LOGGED', value: String(quizzes.length) },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                <div className="text-[10px] font-mono text-[#A1A1AA]">{k.label}</div>
                <div className="text-xl font-bold font-mono text-[#FFFFFF] mt-1">{k.value}</div>
              </div>
            ))}
          </div>

          {insightsRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <p className="text-sm text-[#FFFFFF]">{insightsRes.executiveDiagnosis}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Weekly Targets</div>
                  {insightsRes.weeklyTargets.map((t, i) => (
                    <div key={i} className="text-xs text-[#D0D0D0]">• {t}</div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Risk Alerts &amp; Retention Tip</div>
                  {insightsRes.riskAlerts.map((a, i) => (
                    <div key={i} className="text-xs text-[#D0D0D0]">• {a}</div>
                  ))}
                  <p className="text-xs text-[#FFFFFF] pt-1">{insightsRes.retentionTip}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PRODUCT 3: SCARVEX INSTITUTION */}
      {tab === 'institution' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FFFFFF]">SCARVEX INSTITUTION — School, Class &amp; Teacher Administration</h3>
              <p className="text-xs text-[#A1A1AA]">Strictly protected by server-side Firebase Administrator Bearer token verification.</p>
            </div>
            {instRes && (
              <button
                type="button"
                onClick={downloadInstitutionCsv}
                className="rounded-lg bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Institutional CSV
              </button>
            )}
          </div>

          {instErr && (
            <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4 text-xs text-[#FFFFFF]">
              RBAC Protected: {instErr} Sign in as the verified institutional administrator to view school console telemetry.
            </div>
          )}

          {instRes && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">ACTIVE CLASSROOMS</div>
                  <div className="text-2xl font-mono font-bold text-[#FFFFFF] mt-1">{instRes.activeClassrooms}</div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">FACULTY OFFICE HOURS</div>
                  <div className="text-2xl font-mono font-bold text-[#FFFFFF] mt-1">{instRes.scheduledOfficeHours}</div>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4">
                  <div className="text-[10px] font-mono text-[#A1A1AA]">SCHEDULED ACADEMIC EVENTS</div>
                  <div className="text-2xl font-mono font-bold text-[#FFFFFF] mt-1">{instRes.upcomingAcademicEvents}</div>
                </div>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">External SIS / LMS Connector Status (Transparent)</div>
                {instRes.externalSisConnectors.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs border-b border-[#292929] pb-1.5">
                    <span className="text-[#FFFFFF]">{c.name}</span>
                    <span className="font-mono text-[#A1A1AA]">{c.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PRODUCT 4: SCARVEX DEVELOPERS */}
      {tab === 'developers' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#FFFFFF]">OpenAPI {openapiDoc?.openapi || '3.1.0'} Reference &amp; Auth Guide</h3>
                <p className="text-xs text-[#A1A1AA]">
                  Auth Scheme: {openapiDoc?.info.authScheme || 'Firebase ID Token (Authorization: Bearer <token>)'}
                </p>
              </div>
              <span className="rounded border border-[#FFFFFF] px-2.5 py-1 text-[10px] font-mono text-[#FFFFFF]">
                SERVER-SIDE SECRETS ONLY
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[#292929]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#181818] font-mono text-[#A1A1AA]">
                  <tr>
                    <th className="p-2.5">Method</th>
                    <th className="p-2.5">Endpoint</th>
                    <th className="p-2.5">Auth</th>
                    <th className="p-2.5">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#292929]">
                  {(openapiDoc?.endpoints || []).map((ep) => (
                    <tr key={`${ep.method}-${ep.path}`} className="bg-[#111111]">
                      <td className="p-2.5 font-mono text-[#FFFFFF]">{ep.method}</td>
                      <td className="p-2.5 font-mono text-[#D0D0D0]">{ep.path}</td>
                      <td className="p-2.5 text-[#A1A1AA]">{ep.auth}</td>
                      <td className="p-2.5 text-[#D0D0D0]">{ep.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#FFFFFF]" />
              <h3 className="text-sm font-semibold text-[#FFFFFF]">Live Read-Only API Sandbox</h3>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={sandboxPath}
                onChange={(e) => setSandboxPath(e.target.value as typeof sandboxPath)}
                className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
              >
                {SANDBOX_ENDPOINTS.map((ep) => (
                  <option key={ep} value={ep}>GET {ep}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={runSandbox}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {busy ? 'Executing...' : 'Send GET Request'}
              </button>
            </div>
            {sandboxOut && (
              <pre className="rounded-xl border border-[#292929] bg-[#000000] p-4 text-[11px] font-mono text-[#D0D0D0] overflow-x-auto max-h-72">
                {sandboxOut}
              </pre>
            )}
          </div>
        </div>
      )}

      {tab === 'trellis_3d' && (
        <Trellis3DWorkspace contextModule="scarvex_build" heading="Microsoft TRELLIS 3D Engine — SCARVEX Build" />
      )}
    </div>
  );
}
