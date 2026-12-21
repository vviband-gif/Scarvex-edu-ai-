import React, { useCallback, useEffect, useState } from 'react';
import {
  BookMarked,
  BookmarkPlus,
  Bot,
  CheckCircle2,
  Columns2,
  Cpu,
  Database,
  Layers,
  Loader2,
  Plus,
  Quote,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v30Post, type V30ApiMeta } from '../../lib/v30Client';
import { loadV30Store, makeV30Id, saveV30Store, type V30StoreState } from '../../lib/v30Store';

type Ai30Tab =
  | 'super'
  | 'teams'
  | 'debate'
  | 'fact'
  | 'citations'
  | 'vault'
  | 'prompts'
  | 'automation'
  | 'context'
  | 'compare';

export function AiIntelligenceV30View() {
  const { activeUid } = useStudy();
  const [tab, setTab] = useState<Ai30Tab>('super');
  const [store, setStore] = useState<V30StoreState>(() => loadV30Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setStore(loadV30Store(activeUid));
  }, [activeUid]);

  const updateStore = useCallback(
    (fn: (prev: V30StoreState) => V30StoreState) => {
      setStore((prev) => {
        const next = fn(prev);
        saveV30Store(activeUid, next);
        return next;
      });
    },
    [activeUid],
  );

  const activeContext =
    store.contextProfiles.find((c) => c.id === store.activeContextId) || store.contextProfiles[0];

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await fn();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  // 1. Super Assistant
  const [superPrompt, setSuperPrompt] = useState('');
  const [superOut, setSuperOut] = useState<{
    result: { headline: string; response: string; actionPlan: string[]; relatedConcepts: string[]; confidenceLevel: string };
    meta: V30ApiMeta;
  } | null>(null);

  // 2. Agent Teams
  const [teamProblem, setTeamProblem] = useState('');
  const [teamRoles, setTeamRoles] = useState('Physics Theorist, Robotics Engineer, Exam Grader');
  const [teamOut, setTeamOut] = useState<{
    team: {
      teamTitle: string;
      contributions: Array<{ agentRole: string; analysis: string; keyRecommendation: string }>;
      consensusSynthesis: string;
      nextMilestones: string[];
    };
    meta: V30ApiMeta;
  } | null>(null);

  // 3. Debate Room
  const [debateMotion, setDebateMotion] = useState('Should AI tutoring replace standardized timed written examinations?');
  const [debateStance, setDebateStance] = useState<'for' | 'against'>('for');
  const [debateArg, setDebateArg] = useState('');
  const [debateOut, setDebateOut] = useState<{
    debate: {
      motion: string;
      proPoints: string[];
      conPoints: string[];
      aiCounterRebuttal: string;
      logicalScoreOutOf10: number;
      strengthsInUserLogic: string[];
      blindSpotsToAddress: string[];
    };
  } | null>(null);

  // 4. Fact Checker
  const [factClaim, setFactClaim] = useState('');
  const [factOut, setFactOut] = useState<{
    check: {
      overallVerdict: string;
      confidencePct: number;
      summary: string;
      claimBreakdown: Array<{ statement: string; verdict: string; rationale: string }>;
      recommendedVerificationSources: string[];
    };
  } | null>(null);

  // 5. Citations
  const [citeInput, setCiteInput] = useState('Vaswani, A., Shazeer, N., et al. (2017). Attention Is All You Need. NeurIPS.');
  const [citeOut, setCiteOut] = useState<{
    citations: { apa7: string; mla9: string; ieee: string; chicago: string; bibtex: string; inTextApa: string; missingFieldsWarning: string };
  } | null>(null);

  // 6. Vault
  const [vTitle, setVTitle] = useState('');
  const [vTag, setVTag] = useState('subject');
  const [vContent, setVContent] = useState('');

  // 7. Prompt Library
  const [pTitle, setPTitle] = useState('');
  const [pCat, setPCat] = useState('STEM');
  const [pBody, setPBody] = useState('');

  // 8. Automation
  const [autoGoal, setAutoGoal] = useState('');
  const [autoOutputs, setAutoOutputs] = useState<string[]>(['summary', 'checklist', 'flashcards']);
  const [autoOut, setAutoOut] = useState<{
    automation: { automationName: string; artifacts: Array<{ type: string; title: string; content: string }>; scheduleRecommendation: string };
  } | null>(null);

  // 9. Context Switcher
  const [ctxName, setCtxName] = useState('');
  const [ctxSubject, setCtxSubject] = useState('');
  const [ctxRigor, setCtxRigor] = useState<'Foundational' | 'Balanced' | 'University' | 'Research'>('University');

  // 10. Response Comparison
  const [cmpPrompt, setCmpPrompt] = useState('Explain the difference between synchronous and asynchronous serial communication (UART vs SPI) in 5 concise points.');
  const [cmpOut, setCmpOut] = useState<{
    comparisons: Array<{ slot: string; model: string; latencyMs: number; charCount: number; text: string }>;
  } | null>(null);

  const tabs: Array<{ id: Ai30Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'super', label: '1. Super Assistant', icon: Bot },
    { id: 'teams', label: '2. Agent Teams', icon: Users },
    { id: 'debate', label: '3. Debate Room', icon: Scale },
    { id: 'fact', label: '4. Fact Checker', icon: ShieldCheck },
    { id: 'citations', label: '5. Citations', icon: Quote },
    { id: 'vault', label: '6. Memory Vault', icon: Database },
    { id: 'prompts', label: '7. Prompt Library', icon: BookMarked },
    { id: 'automation', label: '8. Automation', icon: Workflow },
    { id: 'context', label: '9. Context Switcher', icon: Layers },
    { id: 'compare', label: '10. Compare Models', icon: Columns2 },
  ];

  return (
    <div className="space-y-6 pb-12 text-[#FFFFFF]">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
            <Sparkles className="w-3.5 h-3.5 text-[#FFFFFF]" />
            SCARVEX EDU AI · VERSION 3.0 · AI INTELLIGENCE (MODULES 1–10)
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-1">AI Intelligence Command</h1>
          <p className="text-xs text-[#D0D0D0] mt-1">
            Active Context: <strong className="text-[#FFFFFF]">{activeContext?.name}</strong> ({activeContext?.rigor}) · Memory Vault: {store.memoryVault.filter((m) => m.enabled).length} active rules.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTab('context')}
          className="px-3.5 py-2 rounded-xl border border-[#292929] bg-[#181818] hover:border-[#FFFFFF] text-xs font-medium cursor-pointer shrink-0"
        >
          Switch Context Profile
        </button>
      </div>

      <div role="tablist" aria-label="AI Agents & Debate modules" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#292929]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-xl text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#FFFFFF] bg-[#181818] text-[#FFFFFF]'
                  : 'border-transparent text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#111111]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs">
          <strong>Notice:</strong> {errorMsg}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#292929] bg-[#222222] px-4 py-2.5 text-xs">{notice}</div>
      )}

      {/* 1. AI SUPER ASSISTANT */}
      {tab === 'super' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Super Assistant</h2>
          <p className="text-xs text-[#A1A1AA]">
            Automatically injects your active Context Profile ({activeContext?.name}) and enabled Memory Vault rules.
          </p>
          <textarea
            value={superPrompt}
            onChange={(e) => setSuperPrompt(e.target.value)}
            rows={4}
            placeholder="Ask any deep academic, STEM, research, or exam strategy question..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-sm text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
          />
          <button
            type="button"
            disabled={busy || !superPrompt.trim()}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof superOut>>('/api/v30/ai/super-assistant', {
                  prompt: superPrompt,
                  contextProfile: activeContext,
                  memoryVault: store.memoryVault,
                });
                setSuperOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
            Run Super Assistant
          </button>
          {superOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-5 space-y-3">
              <div className="flex flex-wrap justify-between gap-2 border-b border-[#292929] pb-2">
                <h3 className="text-sm font-bold">{superOut.result.headline}</h3>
                <span className="text-[11px] font-mono text-[#A1A1AA]">
                  {superOut.meta.model} · {superOut.meta.latencyMs}ms · Confidence: {superOut.result.confidenceLevel}
                </span>
              </div>
              <p className="text-xs text-[#FFFFFF] whitespace-pre-wrap leading-relaxed">{superOut.result.response}</p>
              {superOut.result.actionPlan.length > 0 && (
                <div>
                  <p className="text-[11px] font-mono uppercase text-[#A1A1AA]">Action Plan</p>
                  <ul className="list-disc list-inside text-xs text-[#D0D0D0] mt-1 space-y-1">
                    {superOut.result.actionPlan.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. AI AGENT TEAMS */}
      {tab === 'teams' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Agent Teams (Multi-Specialist Collaboration)</h2>
          <input
            value={teamRoles}
            onChange={(e) => setTeamRoles(e.target.value)}
            placeholder="Comma-separated agent roles (max 5)"
            className="w-full rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
          />
          <textarea
            value={teamProblem}
            onChange={(e) => setTeamProblem(e.target.value)}
            rows={3}
            placeholder="Describe a complex research problem, engineering design, or study challenge for the specialist team..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !teamProblem.trim()}
            onClick={() =>
              run(async () => {
                const roles = teamRoles
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                const data = await v30Post<NonNullable<typeof teamOut>>('/api/v30/ai/agent-team', {
                  problem: teamProblem,
                  roles,
                });
                setTeamOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
            Convene Agent Team
          </button>
          {teamOut && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {teamOut.team.contributions.map((c, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                    <p className="text-[11px] font-mono uppercase text-[#FFFFFF] border-b border-[#292929] pb-1">
                      {c.agentRole}
                    </p>
                    <p className="text-xs text-[#D0D0D0]">{c.analysis}</p>
                    <p className="text-[11px] text-[#FFFFFF] pt-1">
                      <strong>Recommendation:</strong> {c.keyRecommendation}
                    </p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase font-mono">Consensus Synthesis</p>
                <p className="text-xs text-[#D0D0D0]">{teamOut.team.consensusSynthesis}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. AI DEBATE ROOM */}
      {tab === 'debate' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Debate Room</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              value={debateMotion}
              onChange={(e) => setDebateMotion(e.target.value)}
              placeholder="Debate motion"
              className="sm:col-span-3 rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={debateStance}
              onChange={(e) => setDebateStance(e.target.value as 'for' | 'against')}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="for">My Stance: FOR</option>
              <option value="against">My Stance: AGAINST</option>
            </select>
          </div>
          <textarea
            value={debateArg}
            onChange={(e) => setDebateArg(e.target.value)}
            rows={3}
            placeholder="Write your opening argument or rebuttal..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !debateMotion.trim()}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof debateOut>>('/api/v30/ai/debate', {
                  motion: debateMotion,
                  userStance: debateStance,
                  userArgument: debateArg,
                });
                setDebateOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
            Run Debate Round
          </button>
          {debateOut && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
                  <p className="text-xs font-mono uppercase text-[#A1A1AA] mb-2">Steelman PRO</p>
                  <ul className="list-disc list-inside text-xs text-[#D0D0D0] space-y-1">
                    {debateOut.debate.proPoints.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#111111] p-4">
                  <p className="text-xs font-mono uppercase text-[#A1A1AA] mb-2">Steelman CON</p>
                  <ul className="list-disc list-inside text-xs text-[#D0D0D0] space-y-1">
                    {debateOut.debate.conPoints.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="rounded-xl border border-[#FFFFFF] bg-[#000000] p-4 space-y-2 text-xs">
                <div className="flex justify-between font-mono">
                  <span>AI COUNTER-REBUTTAL</span>
                  <span>LOGIC SCORE: {debateOut.debate.logicalScoreOutOf10}/10</span>
                </div>
                <p className="text-[#D0D0D0] leading-relaxed">{debateOut.debate.aiCounterRebuttal}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. AI FACT CHECKER */}
      {tab === 'fact' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Academic Fact Checker</h2>
          <textarea
            value={factClaim}
            onChange={(e) => setFactClaim(e.target.value)}
            rows={3}
            placeholder="Paste a scientific, historical, or essay claim to audit for accuracy..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !factClaim.trim()}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof factOut>>('/api/v30/ai/fact-check', {
                  claim: factClaim,
                });
                setFactOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            Verify Claim
          </button>
          {factOut && (
            <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#292929] pb-2">
                <span className="font-bold text-sm">Verdict: {factOut.check.overallVerdict}</span>
                <span className="font-mono text-[#D0D0D0]">Confidence: {factOut.check.confidencePct}%</span>
              </div>
              <p className="text-[#D0D0D0]">{factOut.check.summary}</p>
              <div className="space-y-2">
                {factOut.check.claimBreakdown.map((c, idx) => (
                  <div key={idx} className="rounded-lg border border-[#292929] bg-[#181818] p-3">
                    <p className="font-semibold">
                      {c.statement} <span className="font-mono text-[#A1A1AA]">[{c.verdict}]</span>
                    </p>
                    <p className="text-[#D0D0D0] mt-1">{c.rationale}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. AI RESEARCH CITATIONS */}
      {tab === 'citations' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Research Citation Formatter (APA 7 / MLA 9 / IEEE / Chicago / BibTeX)</h2>
          <textarea
            value={citeInput}
            onChange={(e) => setCiteInput(e.target.value)}
            rows={2}
            placeholder="Paste book/paper author, title, year, journal..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !citeInput.trim()}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof citeOut>>('/api/v30/ai/citations', {
                  sourceInfo: citeInput,
                });
                setCiteOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Quote className="w-4 h-4" />}
            Format Citations
          </button>
          {citeOut && (
            <div className="space-y-2.5 text-xs">
              {(
                [
                  ['APA 7', citeOut.citations.apa7],
                  ['MLA 9', citeOut.citations.mla9],
                  ['IEEE', citeOut.citations.ieee],
                  ['Chicago', citeOut.citations.chicago],
                  ['BibTeX', citeOut.citations.bibtex],
                ] as const
              ).map(([label, text]) => (
                <div key={label} className="rounded-xl border border-[#292929] bg-[#111111] p-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono text-[#A1A1AA]">{label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(text).catch(() => {});
                        notify(`${label} citation copied.`);
                      }}
                      className="underline text-[#D0D0D0] cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-[#FFFFFF]">{text}</pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. AI MEMORY VAULT */}
      {tab === 'vault' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Memory Vault (User-Owned Knowledge Rules)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={vTitle}
              onChange={(e) => setVTitle(e.target.value)}
              placeholder="Rule title"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={vTag}
              onChange={(e) => setVTag(e.target.value)}
              placeholder="Tag (exam, robotics, math)"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!vTitle.trim() || !vContent.trim()) return;
                updateStore((p) => ({
                  ...p,
                  memoryVault: [
                    {
                      id: makeV30Id('vmem'),
                      title: vTitle.trim(),
                      tag: vTag.trim() || 'general',
                      content: vContent.trim(),
                      enabled: true,
                      createdAt: new Date().toISOString(),
                    },
                    ...p.memoryVault,
                  ],
                }));
                setVTitle('');
                setVContent('');
                notify('Saved to AI Memory Vault.');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Store in Vault
            </button>
          </div>
          <textarea
            value={vContent}
            onChange={(e) => setVContent(e.target.value)}
            rows={2}
            placeholder="Memory instruction or personal study fact..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <div className="space-y-2">
            {store.memoryVault.map((m) => (
              <div key={m.id} className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold">
                    {m.title} <span className="font-mono text-[10px] text-[#A1A1AA]">#{m.tag}</span>
                  </p>
                  <p className={`text-xs mt-0.5 ${m.enabled ? 'text-[#D0D0D0]' : 'text-[#A1A1AA] line-through'}`}>{m.content}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((p) => ({
                        ...p,
                        memoryVault: p.memoryVault.map((x) => (x.id === m.id ? { ...x, enabled: !x.enabled } : x)),
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg border border-[#292929] text-[11px] cursor-pointer"
                  >
                    {m.enabled ? 'Active' : 'Muted'}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete memory entry"
                    onClick={() => updateStore((p) => ({ ...p, memoryVault: p.memoryVault.filter((x) => x.id !== m.id) }))}
                    className="p-1.5 rounded-lg border border-[#292929] text-[#A1A1AA] hover:text-[#FFFFFF] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. AI PROMPT LIBRARY */}
      {tab === 'prompts' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Prompt Library</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Prompt title"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={pCat}
              onChange={(e) => setPCat(e.target.value)}
              placeholder="Category"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!pTitle.trim() || !pBody.trim()) return;
                updateStore((p) => ({
                  ...p,
                  promptLibrary: [
                    { id: makeV30Id('pr'), title: pTitle.trim(), category: pCat.trim() || 'General', template: pBody.trim() },
                    ...p.promptLibrary,
                  ],
                }));
                setPTitle('');
                setPBody('');
                notify('Prompt template saved.');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4" /> Save Template
            </button>
          </div>
          <textarea
            value={pBody}
            onChange={(e) => setPBody(e.target.value)}
            rows={2}
            placeholder="Reusable prompt template..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {store.promptLibrary.map((pr) => (
              <div key={pr.id} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">{pr.title}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#292929] text-[#A1A1AA]">
                    {pr.category}
                  </span>
                </div>
                <p className="text-xs text-[#D0D0D0]">{pr.template}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSuperPrompt(pr.template);
                    setTab('super');
                    notify('Loaded into Super Assistant.');
                  }}
                  className="text-[11px] underline text-[#FFFFFF] cursor-pointer"
                >
                  Use in Super Assistant
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. AI TASK AUTOMATION */}
      {tab === 'automation' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Study Task Automation</h2>
          <div className="flex flex-wrap gap-2">
            {['summary', 'checklist', 'flashcards', 'quiz_questions', 'exam_rubric'].map((o) => {
              const on = autoOutputs.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  onClick={() =>
                    setAutoOutputs((prev) => (prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o]))
                  }
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                    on ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-bold' : 'border-[#292929] text-[#D0D0D0]'
                  }`}
                >
                  {o}
                </button>
              );
            })}
          </div>
          <textarea
            value={autoGoal}
            onChange={(e) => setAutoGoal(e.target.value)}
            rows={3}
            placeholder="Paste lecture notes or enter a chapter goal to automatically generate all selected artifacts..."
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !autoGoal.trim() || autoOutputs.length === 0}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof autoOut>>('/api/v30/ai/automate', {
                  goal: autoGoal,
                  outputs: autoOutputs,
                });
                setAutoOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Workflow className="w-4 h-4" />}
            Run Automation Recipe
          </button>
          {autoOut && (
            <div className="space-y-3">
              {autoOut.automation.artifacts.map((art, i) => (
                <div key={i} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold">{art.title}</span>
                    <span className="font-mono text-[#A1A1AA] uppercase">{art.type}</span>
                  </div>
                  <p className="text-xs text-[#D0D0D0] whitespace-pre-wrap">{art.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 9. AI CONTEXT SWITCHER */}
      {tab === 'context' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">AI Context Switcher</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {store.contextProfiles.map((ctx) => {
              const active = ctx.id === store.activeContextId;
              return (
                <button
                  key={ctx.id}
                  type="button"
                  onClick={() => {
                    updateStore((p) => ({ ...p, activeContextId: ctx.id }));
                    notify(`Switched active AI context to ${ctx.name}.`);
                  }}
                  className={`text-left rounded-xl border p-4 cursor-pointer ${
                    active ? 'border-[#FFFFFF] bg-[#222222]' : 'border-[#292929] bg-[#111111] hover:border-[#52525B]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">{ctx.name}</span>
                    {active && <CheckCircle2 className="w-4 h-4 text-[#FFFFFF]" />}
                  </div>
                  <p className="text-xs text-[#D0D0D0] mt-1">
                    {ctx.subject} · Rigor: {ctx.rigor}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[#292929]">
            <input
              value={ctxName}
              onChange={(e) => setCtxName(e.target.value)}
              placeholder="New context name"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={ctxSubject}
              onChange={(e) => setCtxSubject(e.target.value)}
              placeholder="Subject scope"
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={ctxRigor}
              onChange={(e) => setCtxRigor(e.target.value as typeof ctxRigor)}
              className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="Foundational">Foundational</option>
              <option value="Balanced">Balanced</option>
              <option value="University">University</option>
              <option value="Research">Research</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!ctxName.trim()) return;
                const id = makeV30Id('ctx');
                updateStore((p) => ({
                  ...p,
                  activeContextId: id,
                  contextProfiles: [
                    ...p.contextProfiles,
                    { id, name: ctxName.trim(), subject: ctxSubject.trim() || 'General', rigor: ctxRigor },
                  ],
                }));
                setCtxName('');
                setCtxSubject('');
                notify('Custom context profile created and activated.');
              }}
              className="rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-semibold cursor-pointer"
            >
              Add Profile
            </button>
          </div>
        </div>
      )}

      {/* 10. AI RESPONSE COMPARISON */}
      {tab === 'compare' && (
        <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
          <h2 className="text-base font-semibold">Side-by-Side AI Response Comparison</h2>
          <p className="text-xs text-[#A1A1AA]">
            Queries Gemini 4 Hydrogen (Core Reasoning) and Gemini 3.5 Flash Lite (Rapid) in parallel so you can compare depth and latency directly.
          </p>
          <textarea
            value={cmpPrompt}
            onChange={(e) => setCmpPrompt(e.target.value)}
            rows={2}
            className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3 text-xs text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy || !cmpPrompt.trim()}
            onClick={() =>
              run(async () => {
                const data = await v30Post<NonNullable<typeof cmpOut>>('/api/v30/ai/compare', {
                  prompt: cmpPrompt,
                });
                setCmpOut(data);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Columns2 className="w-4 h-4" />}
            Compare Both Models Live
          </button>
          {cmpOut && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {cmpOut.comparisons.map((c) => (
                <div key={c.slot} className="rounded-xl border border-[#292929] bg-[#111111] p-4 space-y-2">
                  <div className="flex items-center justify-between border-b border-[#292929] pb-2 text-xs">
                    <span className="font-bold">{c.slot}</span>
                    <span className="font-mono text-[#A1A1AA]">
                      {c.model} · {c.latencyMs}ms · {c.charCount} chars
                    </span>
                  </div>
                  <p className="text-xs text-[#D0D0D0] whitespace-pre-wrap leading-relaxed">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
