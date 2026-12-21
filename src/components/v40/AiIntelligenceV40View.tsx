import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Columns2,
  Cpu,
  Database,
  FileSearch,
  History,
  Loader2,
  Network,
  Play,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v30Post } from '../../lib/v30Client';
import { v40Get, v40Post, type V40ApiMeta } from '../../lib/v40Client';
import { loadV40Store, makeV40Id, saveV40Store, type V40StoreState } from '../../lib/v40Store';

type Ai40Tab =
  | 'chief'
  | 'agent'
  | 'debate'
  | 'extract'
  | 'paper'
  | 'verify'
  | 'arena'
  | 'memory'
  | 'scheduler'
  | 'history';

interface HistoryEntry {
  id: string;
  timestamp: string;
  module: string;
  endpoint: string;
  model: string;
  latencyMs: number;
  status: string;
  summary: string;
}

export function AiIntelligenceV40View() {
  const { activeUid, saveNote } = useStudy();
  const [tab, setTab] = useState<Ai40Tab>('chief');
  const [store, setStore] = useState<V40StoreState>(() => loadV40Store(activeUid));
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setStore(loadV40Store(activeUid));
  }, [activeUid]);

  const updateStore = useCallback(
    (fn: (prev: V40StoreState) => V40StoreState) => {
      setStore((prev) => {
        const next = fn(prev);
        saveV40Store(activeUid, next);
        return next;
      });
    },
    [activeUid],
  );

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3200);
  };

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

  // #1 AI Chief Assistant
  const [chiefObj, setChiefObj] = useState('');
  const [chiefOut, setChiefOut] = useState<{
    chief: {
      executiveSummary: string;
      strategicAnswer: string;
      delegatedWorkstreams: Array<{ domain: string; action: string; priority: string }>;
      verificationChecklist: string[];
      recommendedNextModule: string;
    };
    meta: V40ApiMeta;
  } | null>(null);

  // #2 Autonomous Study Agent
  const [agentGoal, setAgentGoal] = useState('Master Rotational Dynamics & Moment of Inertia proofs before midterm');
  const [agentHours, setAgentHours] = useState(4);
  const [agentOut, setAgentOut] = useState<{
    mission: {
      missionTitle: string;
      strategy: string;
      steps: Array<{
        stepNumber: number;
        phase: string;
        task: string;
        deliverable: string;
        minutes: number;
        selfCheckQuestion: string;
        selfCheckAnswer: string;
      }>;
      masteryMilestone: string;
    };
    meta: V40ApiMeta;
  } | null>(null);
  const [stepDone, setStepDone] = useState<Record<number, boolean>>({});

  // #3 Multi-Agent Debate
  const [debateTopic, setDebateTopic] = useState('Should university engineering exams allow AI-assisted symbolic math tools?');
  const [debateAgents, setDebateAgents] = useState('Empirical Scientist, Systems Engineer, Ethics Philosopher');
  const [debateOut, setDebateOut] = useState<{
    debate: {
      topic: string;
      rounds: Array<{ agent: string; position: string; argument: string; rebuttalTo: string }>;
      moderatorSynthesis: string;
      unresolvedQuestions: string[];
    };
    meta: V40ApiMeta;
  } | null>(null);

  // #4 Knowledge Extractor
  const [extractInput, setExtractInput] = useState(
    'Faraday Law states that the induced electromotive force in any closed circuit equals the negative rate of change of magnetic flux through the circuit. Lenz Law determines the polarity so that the induced current opposes the flux change.',
  );
  const [extractOut, setExtractOut] = useState<{
    extracted: {
      title: string;
      keyEntities: Array<{ term: string; category: string; definition: string }>;
      relations: Array<{ from: string; relation: string; to: string }>;
      keyTakeaways: string[];
    };
  } | null>(null);

  // #5 Research Paper Analyzer
  const [paperText, setPaperText] = useState('');
  const [paperOut, setPaperOut] = useState<{
    analysis: {
      paperTitleGuess: string;
      coreThesis: string;
      methodology: string;
      keyFindings: string[];
      limitationsAndRisks: string[];
      replicationQuestions: string[];
      plainLanguageSummary: string;
    };
  } | null>(null);

  // #6 Answer Verification
  const [verQuestion, setVerQuestion] = useState('Find the derivative of f(x) = x^3 * sin(x).');
  const [verAnswer, setVerAnswer] = useState("f'(x) = 3x^2 * sin(x) + x^3 * cos(x)");
  const [verOut, setVerOut] = useState<{
    verification: {
      verdict: string;
      accuracyScorePct: number;
      stepAudit: Array<{ step: string; status: string; note: string }>;
      correctedSolution: string;
      unitAndBoundaryCheck: string;
    };
  } | null>(null);

  // #7 Model Comparison Arena
  const [arenaPrompt, setArenaPrompt] = useState('Compare PID control vs Bang-Bang control for an autonomous line-following robot.');
  const [arenaOut, setArenaOut] = useState<
    Array<{ slot: string; model: string; latencyMs: number; charCount: number; text: string }>
  >([]);

  // #8 Context Memory Manager
  const [memLabel, setMemLabel] = useState('');
  const [memCat, setMemCat] = useState('Preference');
  const [memVal, setMemVal] = useState('');

  // #9 Workflow Scheduler
  const [wfName, setWfName] = useState('');
  const [wfCadence, setWfCadence] = useState<'Daily' | 'Weekdays' | 'Weekly'>('Daily');
  const [wfTime, setWfTime] = useState('08:00');
  const [wfPrompt, setWfPrompt] = useState('');

  // #10 Task Execution History
  const [historyRows, setHistoryRows] = useState<HistoryEntry[]>([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await v40Get<{ entries: HistoryEntry[] }>('/api/v40/history');
      setHistoryRows(res.entries || []);
    } catch {
      // ignore initial fetch error
    }
  }, []);

  useEffect(() => {
    if (tab === 'history') {
      void loadHistory();
    }
  }, [tab, loadHistory]);

  const TABS: Array<{ id: Ai40Tab; label: string; badge: string; icon: React.ReactNode }> = [
    { id: 'chief', label: 'AI Chief', badge: '01', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'agent', label: 'Autonomous Agent', badge: '02', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'debate', label: 'Multi-Agent Debate', badge: '03', icon: <Scale className="w-3.5 h-3.5" /> },
    { id: 'extract', label: 'Knowledge Extractor', badge: '04', icon: <Network className="w-3.5 h-3.5" /> },
    { id: 'paper', label: 'Paper Analyzer', badge: '05', icon: <FileSearch className="w-3.5 h-3.5" /> },
    { id: 'verify', label: 'Answer Verify', badge: '06', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'arena', label: 'Model Arena', badge: '07', icon: <Columns2 className="w-3.5 h-3.5" /> },
    { id: 'memory', label: 'Context Memory', badge: '08', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'scheduler', label: 'Workflow Scheduler', badge: '09', icon: <CalendarClock className="w-3.5 h-3.5" /> },
    { id: 'history', label: 'Execution History', badge: '10', icon: <History className="w-3.5 h-3.5" /> },
  ];

  const activeMemCount = store.contextMemory.filter((m) => m.active).length;

  return (
    <div className="space-y-6">
      <div className="bg-[#111111] border border-[#292929] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
              SCARVEX EDU AI · AI COMMAND
            </p>
            <h1 className="text-2xl font-bold text-[#FFFFFF] mt-1 tracking-tight">
              AI Intelligence Command
            </h1>
            <p className="text-sm text-[#D0D0D0] mt-1 max-w-3xl">
              Executive AI orchestration, autonomous study execution, multi-agent academic debate, structured knowledge extraction, paper critique, first-principles answer verification, model arena, memory governance, workflow scheduling, and live execution history.
            </p>
          </div>
          <div className="bg-[#181818] border border-[#292929] px-3 py-2 text-right">
            <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Active Context Rules</div>
            <div className="text-xs font-mono text-[#FFFFFF]">{activeMemCount} armed</div>
          </div>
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
                <span className={`text-[10px] font-mono px-1 ${active ? 'bg-[#000000] text-[#FFFFFF]' : 'bg-[#222222] text-[#A1A1AA]'}`}>
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && <div className="bg-[#181818] border border-[#FFFFFF] px-4 py-3 text-xs text-[#FFFFFF]">{errorMsg}</div>}
      {notice && <div className="bg-[#222222] border border-[#808080] px-4 py-2.5 text-xs text-[#FFFFFF]">{notice}</div>}

      {/* ══ #01 AI CHIEF ASSISTANT ══ */}
      {tab === 'chief' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#01 AI Chief Assistant</h2>
          <textarea
            value={chiefObj}
            onChange={(e) => setChiefObj(e.target.value)}
            rows={4}
            placeholder="Describe a complex academic, engineering, or research objective. Active context memory rules are injected automatically..."
            className="w-full bg-[#181818] border border-[#292929] focus:border-[#FFFFFF] focus:outline-none p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof chiefOut>>('/api/v40/ai/chief', {
                  objective: chiefObj,
                  contextMemory: store.contextMemory,
                });
                setChiefOut(res);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000] disabled:opacity-40"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Execute Chief Directive
          </button>

          {chiefOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
                <span>RECOMMENDED NEXT MODULE: {chiefOut.chief.recommendedNextModule}</span>
                <span>
                  {chiefOut.meta.model} · {chiefOut.meta.latencyMs}ms
                </span>
              </div>
              <div className="bg-[#181818] border-l-2 border-[#FFFFFF] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Executive Summary</div>
                <p className="text-sm font-semibold text-[#FFFFFF] mt-1">{chiefOut.chief.executiveSummary}</p>
              </div>
              <div className="bg-[#181818] border border-[#292929] p-4 text-sm text-[#D0D0D0] whitespace-pre-wrap leading-relaxed">
                {chiefOut.chief.strategicAnswer}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Delegated Workstreams</div>
                  {chiefOut.chief.delegatedWorkstreams.map((w, i) => (
                    <div key={i} className="border-b border-[#292929] pb-2 last:border-0 text-xs">
                      <div className="flex justify-between font-semibold text-[#FFFFFF]">
                        <span>{w.domain}</span>
                        <span className="font-mono text-[#A1A1AA]">{w.priority}</span>
                      </div>
                      <p className="text-[#D0D0D0] mt-0.5">{w.action}</p>
                    </div>
                  ))}
                </div>
                <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Verification Checklist</div>
                  <ul className="list-disc pl-5 text-xs text-[#D0D0D0] space-y-1">
                    {chiefOut.chief.verificationChecklist.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #02 AUTONOMOUS STUDY AGENT ══ */}
      {tab === 'agent' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#02 Autonomous Study Agent</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={agentGoal}
              onChange={(e) => setAgentGoal(e.target.value)}
              className="md:col-span-3 bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <input
              type="number"
              min={1}
              max={60}
              value={agentHours}
              onChange={(e) => setAgentHours(Number(e.target.value) || 4)}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-sm font-mono text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof agentOut>>('/api/v40/ai/autonomous-agent', {
                  goal: agentGoal,
                  hoursAvailable: agentHours,
                  contextMemory: store.contextMemory,
                });
                setAgentOut(res);
                setStepDone({});
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
            Launch Autonomous Plan ({agentHours}h)
          </button>

          {agentOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#FFFFFF]">{agentOut.mission.missionTitle}</h3>
                  <p className="text-xs text-[#D0D0D0] mt-1">{agentOut.mission.strategy}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    saveNote({
                      title: `Autonomous Mission — ${agentOut.mission.missionTitle}`,
                      subject: 'Autonomous Agent',
                      folder: 'Study Missions',
                      content: agentOut.mission.steps
                        .map((s) => `## Step ${s.stepNumber}: ${s.phase} (${s.minutes}m)\n${s.task}\nDeliverable: ${s.deliverable}\nCheck: ${s.selfCheckQuestion}\nAnswer: ${s.selfCheckAnswer}`)
                        .join('\n\n'),
                      tags: ['v40', 'autonomous-agent'],
                    });
                    notify('Autonomous study mission archived to Study Notes.');
                  }}
                  className="px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
                >
                  Save to Notes
                </button>
              </div>
              <div className="space-y-3">
                {agentOut.mission.steps.map((s) => (
                  <div key={s.stepNumber} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setStepDone((p) => ({ ...p, [s.stepNumber]: !p[s.stepNumber] }))}
                        className="inline-flex items-center gap-2 text-left text-sm font-semibold text-[#FFFFFF]"
                      >
                        <CheckCircle2 className={`w-4 h-4 ${stepDone[s.stepNumber] ? 'opacity-100' : 'opacity-30'}`} />
                        <span className={stepDone[s.stepNumber] ? 'line-through text-[#A1A1AA]' : ''}>
                          Step {s.stepNumber}: {s.phase}
                        </span>
                      </button>
                      <span className="text-xs font-mono text-[#A1A1AA]">{s.minutes} min</span>
                    </div>
                    <p className="text-xs text-[#D0D0D0]">{s.task}</p>
                    <div className="text-[11px] font-mono text-[#A1A1AA]">Deliverable: {s.deliverable}</div>
                    <div className="bg-[#111111] border border-[#292929] p-2.5 text-xs">
                      <div className="text-[#FFFFFF] font-medium">Check: {s.selfCheckQuestion}</div>
                      <div className="text-[#A1A1AA] mt-1">Key: {s.selfCheckAnswer}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #03 MULTI-AGENT DEBATE ══ */}
      {tab === 'debate' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#03 Multi-Agent Academic Debate</h2>
          <input
            type="text"
            value={debateTopic}
            onChange={(e) => setDebateTopic(e.target.value)}
            className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
          />
          <input
            type="text"
            value={debateAgents}
            onChange={(e) => setDebateAgents(e.target.value)}
            placeholder="Comma-separated agent personas..."
            className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#D0D0D0]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof debateOut>>('/api/v40/ai/multi-debate', {
                  topic: debateTopic,
                  agents: debateAgents.split(',').map((s) => s.trim()).filter(Boolean),
                });
                setDebateOut(res);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scale className="w-3.5 h-3.5" />}
            Convene Multi-Agent Debate
          </button>

          {debateOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {debateOut.debate.rounds.map((r, i) => (
                  <div key={i} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                    <div className="text-xs font-bold font-mono text-[#FFFFFF] uppercase">{r.agent}</div>
                    <div className="text-[11px] text-[#A1A1AA]">Stance: {r.position}</div>
                    <p className="text-xs text-[#D0D0D0] leading-relaxed">{r.argument}</p>
                    {r.rebuttalTo && <div className="text-[11px] text-[#A1A1AA] border-t border-[#292929] pt-2">Rebuttal: {r.rebuttalTo}</div>}
                  </div>
                ))}
              </div>
              <div className="bg-[#181818] border border-[#FFFFFF] p-4 space-y-2">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Moderator Synthesis</div>
                <p className="text-sm text-[#FFFFFF]">{debateOut.debate.moderatorSynthesis}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #04 KNOWLEDGE EXTRACTOR ══ */}
      {tab === 'extract' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#FFFFFF]">#04 Structured Knowledge Extractor</h2>
            {extractOut && (
              <button
                type="button"
                onClick={() => {
                  updateStore((s) => ({
                    ...s,
                    knowledgeDb: [
                      {
                        id: makeV40Id('kb'),
                        title: extractOut.extracted.title,
                        tag: 'Extracted',
                        summary: extractOut.extracted.keyTakeaways.join(' · ') || extractOut.extracted.keyEntities.map((e) => e.term).join(', '),
                        createdAt: new Date().toISOString().slice(0, 10),
                      },
                      ...s.knowledgeDb,
                    ],
                  }));
                  notify('Saved extracted knowledge to Personal Knowledge Database (#46).');
                }}
                className="px-3 py-1.5 text-xs bg-[#000000] text-[#FFFFFF] border border-[#FFFFFF]"
              >
                Push to Knowledge DB (#46)
              </button>
            )}
          </div>
          <textarea
            value={extractInput}
            onChange={(e) => setExtractInput(e.target.value)}
            rows={5}
            className="w-full bg-[#181818] border border-[#292929] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof extractOut>>('/api/v40/ai/extract-knowledge', {
                  sourceText: extractInput,
                });
                setExtractOut(res);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Network className="w-3.5 h-3.5" />}
            Extract Entities & Relations
          </button>

          {extractOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <h3 className="text-sm font-bold text-[#FFFFFF]">{extractOut.extracted.title}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {extractOut.extracted.keyEntities.map((e, i) => (
                  <div key={i} className="bg-[#181818] border border-[#292929] p-3">
                    <div className="flex justify-between text-xs font-bold text-[#FFFFFF]">
                      <span>{e.term}</span>
                      <span className="font-mono text-[#A1A1AA]">{e.category}</span>
                    </div>
                    <p className="text-xs text-[#D0D0D0] mt-1">{e.definition}</p>
                  </div>
                ))}
              </div>
              {extractOut.extracted.relations.length > 0 && (
                <div className="bg-[#181818] border border-[#292929] p-4 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Knowledge Graph Triplets</div>
                  {extractOut.extracted.relations.map((r, i) => (
                    <div key={i} className="text-xs font-mono text-[#D0D0D0]">
                      {r.from} <span className="text-[#A1A1AA]">—[{r.relation}]→</span> <span className="text-[#FFFFFF]">{r.to}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ #05 RESEARCH PAPER ANALYZER ══ */}
      {tab === 'paper' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#05 Research Paper Analyzer</h2>
          <textarea
            value={paperText}
            onChange={(e) => setPaperText(e.target.value)}
            rows={6}
            placeholder="Paste an academic paper abstract, methodology section, or empirical results..."
            className="w-full bg-[#181818] border border-[#292929] p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof paperOut>>('/api/v40/ai/research-paper', {
                  paperText,
                });
                setPaperOut(res);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSearch className="w-3.5 h-3.5" />}
            Analyze Paper Rigorously
          </button>

          {paperOut && (
            <div className="space-y-4 pt-4 border-t border-[#292929]">
              <h3 className="text-base font-bold text-[#FFFFFF]">{paperOut.analysis.paperTitleGuess}</h3>
              <div className="bg-[#181818] border-l-2 border-[#FFFFFF] p-4 text-sm text-[#FFFFFF]">
                {paperOut.analysis.coreThesis}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="font-mono uppercase text-[10px] text-[#A1A1AA]">Methodology & Key Findings</div>
                  <p className="text-[#D0D0D0]">{paperOut.analysis.methodology}</p>
                  <ul className="list-disc pl-5 text-[#FFFFFF] space-y-1">
                    {paperOut.analysis.keyFindings.map((k, i) => (
                      <li key={i}>{k}</li>
                    ))}
                  </ul>
                </div>
                <div className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="font-mono uppercase text-[10px] text-[#A1A1AA]">Limitations & Replication Questions</div>
                  <ul className="list-disc pl-5 text-[#D0D0D0] space-y-1">
                    {paperOut.analysis.limitationsAndRisks.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                  <div className="pt-2 border-t border-[#292929] text-[#A1A1AA]">
                    {paperOut.analysis.plainLanguageSummary}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #06 ANSWER VERIFICATION ══ */}
      {tab === 'verify' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#06 First-Principles Answer Verification</h2>
          <input
            type="text"
            value={verQuestion}
            onChange={(e) => setVerQuestion(e.target.value)}
            placeholder="Problem / Question..."
            className="w-full bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
          />
          <textarea
            value={verAnswer}
            onChange={(e) => setVerAnswer(e.target.value)}
            rows={4}
            placeholder="Paste student or AI candidate answer to verify..."
            className="w-full bg-[#181818] border border-[#292929] p-3 text-sm text-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const res = await v40Post<NonNullable<typeof verOut>>('/api/v40/ai/verify-answer', {
                  question: verQuestion,
                  candidateAnswer: verAnswer,
                });
                setVerOut(res);
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Verify Step-by-Step
          </button>

          {verOut && (
            <div className="space-y-3 pt-4 border-t border-[#292929]">
              <div className="flex items-center justify-between bg-[#181818] border border-[#FFFFFF] p-4">
                <span className="text-sm font-bold text-[#FFFFFF]">Verdict: {verOut.verification.verdict}</span>
                <span className="text-lg font-mono font-bold text-[#FFFFFF]">{verOut.verification.accuracyScorePct}%</span>
              </div>
              {verOut.verification.stepAudit.map((s, i) => (
                <div key={i} className="bg-[#181818] border border-[#292929] p-3 flex justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-[#FFFFFF]">{s.step}</div>
                    <div className="text-[#D0D0D0] mt-0.5">{s.note}</div>
                  </div>
                  <span className="font-mono uppercase px-2 py-0.5 h-fit border border-[#808080] text-[#FFFFFF]">{s.status}</span>
                </div>
              ))}
              <div className="bg-[#181818] border border-[#292929] p-4 text-xs text-[#D0D0D0] whitespace-pre-wrap">
                <div className="font-mono uppercase text-[10px] text-[#A1A1AA] mb-1">Verified Solution</div>
                {verOut.verification.correctedSolution}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ #07 MODEL COMPARISON ARENA ══ */}
      {tab === 'arena' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <h2 className="text-base font-bold text-[#FFFFFF]">#07 Model Comparison Arena</h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={arenaPrompt}
              onChange={(e) => setArenaPrompt(e.target.value)}
              className="flex-1 min-w-[240px] bg-[#181818] border border-[#292929] px-3 py-2 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const res = await v30Post<{ comparisons: typeof arenaOut }>('/api/v30/ai/compare', {
                    prompt: arenaPrompt,
                  });
                  setArenaOut(res.comparisons || []);
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Columns2 className="w-3.5 h-3.5" />}
              Benchmark Models
            </button>
          </div>
          {arenaOut.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {arenaOut.map((c, idx) => (
                <div key={idx} className="bg-[#181818] border border-[#292929] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono border-b border-[#292929] pb-2">
                    <span className="font-bold text-[#FFFFFF]">{c.slot}</span>
                    <span className="text-[#A1A1AA]">
                      {c.model} · {c.latencyMs}ms
                    </span>
                  </div>
                  <p className="text-xs text-[#D0D0D0] whitespace-pre-wrap leading-relaxed">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══ #08 CONTEXT MEMORY MANAGER ══ */}
      {tab === 'memory' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#08 Context Memory Manager</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              value={memLabel}
              onChange={(e) => setMemLabel(e.target.value)}
              placeholder="Rule label..."
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="text"
              value={memCat}
              onChange={(e) => setMemCat(e.target.value)}
              placeholder="Category"
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              type="text"
              value={memVal}
              onChange={(e) => setMemVal(e.target.value)}
              placeholder="Memory instruction for AI..."
              className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!memLabel.trim() || !memVal.trim()) return;
              updateStore((s) => ({
                ...s,
                contextMemory: [
                  { id: makeV40Id('mem'), label: memLabel.trim(), category: memCat.trim() || 'Rule', value: memVal.trim(), active: true },
                  ...s.contextMemory,
                ],
              }));
              setMemLabel('');
              setMemVal('');
              notify('Added context memory entry.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
          >
            <Plus className="w-3.5 h-3.5" /> Add Memory Rule
          </button>

          <div className="space-y-2">
            {store.contextMemory.map((m) => (
              <div key={m.id} className="bg-[#181818] border border-[#292929] p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[#FFFFFF]">
                    {m.label} <span className="font-mono text-[10px] text-[#A1A1AA]">[{m.category}]</span>
                  </div>
                  <div className="text-xs text-[#D0D0D0] mt-0.5">{m.value}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((s) => ({
                        ...s,
                        contextMemory: s.contextMemory.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x)),
                      }))
                    }
                    className={`px-2.5 py-1 text-[11px] font-mono border ${
                      m.active ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]' : 'bg-[#111111] text-[#A1A1AA] border-[#292929]'
                    }`}
                  >
                    {m.active ? 'ACTIVE' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((s) => ({
                        ...s,
                        contextMemory: s.contextMemory.filter((x) => x.id !== m.id),
                      }))
                    }
                    className="p-1 text-[#A1A1AA] hover:text-[#FFFFFF]"
                    aria-label="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══ #09 WORKFLOW SCHEDULER ══ */}
      {tab === 'scheduler' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-5">
          <h2 className="text-base font-bold text-[#FFFFFF]">#09 AI Workflow Scheduler</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name..."
              className="md:col-span-2 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={wfCadence}
              onChange={(e) => setWfCadence(e.target.value as 'Daily' | 'Weekdays' | 'Weekly')}
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="Daily">Daily</option>
              <option value="Weekdays">Weekdays</option>
              <option value="Weekly">Weekly</option>
            </select>
            <input
              type="text"
              value={wfTime}
              onChange={(e) => setWfTime(e.target.value)}
              placeholder="08:00"
              className="bg-[#181818] border border-[#292929] px-3 py-2 text-xs font-mono text-[#FFFFFF]"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={wfPrompt}
              onChange={(e) => setWfPrompt(e.target.value)}
              placeholder="Automated study prompt to execute..."
              className="flex-1 bg-[#181818] border border-[#292929] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!wfName.trim() || !wfPrompt.trim()) return;
                updateStore((s) => ({
                  ...s,
                  workflows: [
                    {
                      id: makeV40Id('wf'),
                      name: wfName.trim(),
                      cadence: wfCadence,
                      timeLabel: wfTime.trim() || '08:00',
                      goalPrompt: wfPrompt.trim(),
                      enabled: true,
                    },
                    ...s.workflows,
                  ],
                }));
                setWfName('');
                setWfPrompt('');
                notify('Scheduled AI workflow created.');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
            >
              <Workflow className="w-3.5 h-3.5" /> Schedule
            </button>
          </div>

          <div className="space-y-3">
            {store.workflows.map((wf) => (
              <div key={wf.id} className="bg-[#181818] border border-[#292929] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-[#FFFFFF]">
                    {wf.name}{' '}
                    <span className="text-[11px] font-mono text-[#A1A1AA]">
                      ({wf.cadence} @ {wf.timeLabel})
                    </span>
                  </div>
                  <p className="text-xs text-[#D0D0D0] mt-0.5">{wf.goalPrompt}</p>
                  {wf.lastRunAt && <div className="text-[10px] font-mono text-[#A1A1AA] mt-1">Last executed: {wf.lastRunAt}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const res = await v40Post<NonNullable<typeof agentOut>>('/api/v40/ai/autonomous-agent', {
                          goal: wf.goalPrompt,
                          hoursAvailable: 1,
                          contextMemory: store.contextMemory,
                        });
                        setAgentOut(res);
                        updateStore((s) => ({
                          ...s,
                          workflows: s.workflows.map((x) =>
                            x.id === wf.id ? { ...x, lastRunAt: new Date().toLocaleTimeString() } : x,
                          ),
                        }));
                        setTab('agent');
                        notify(`Executed workflow "${wf.name}" live.`);
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#000000]"
                  >
                    <Play className="w-3 h-3" /> Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateStore((s) => ({
                        ...s,
                        workflows: s.workflows.filter((x) => x.id !== wf.id),
                      }))
                    }
                    className="p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                    aria-label="Delete workflow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ══ #10 TASK EXECUTION HISTORY ══ */}
      {tab === 'history' && (
        <div className="bg-[#111111] border border-[#292929] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#FFFFFF]">#10 Live Task Execution History</h2>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#181818] text-[#FFFFFF] border border-[#292929] hover:border-[#FFFFFF]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse border border-[#292929] text-xs">
              <thead>
                <tr className="bg-[#222222] font-mono text-[#FFFFFF]">
                  <th className="p-2.5 border border-[#292929]">Time</th>
                  <th className="p-2.5 border border-[#292929]">Module</th>
                  <th className="p-2.5 border border-[#292929]">Model</th>
                  <th className="p-2.5 border border-[#292929]">Latency</th>
                  <th className="p-2.5 border border-[#292929]">Summary</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-[#A1A1AA]">
                      Execute any AI task to populate server-verified execution history.
                    </td>
                  </tr>
                ) : (
                  historyRows.map((h) => (
                    <tr key={h.id} className="bg-[#181818] text-[#D0D0D0]">
                      <td className="p-2.5 border border-[#292929] font-mono text-[11px]">{h.timestamp.slice(11, 19)}</td>
                      <td className="p-2.5 border border-[#292929] font-mono text-[#FFFFFF]">{h.module}</td>
                      <td className="p-2.5 border border-[#292929] font-mono">{h.model}</td>
                      <td className="p-2.5 border border-[#292929] font-mono">{h.latencyMs}ms</td>
                      <td className="p-2.5 border border-[#292929] truncate max-w-xs">{h.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
