import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Brain,
  CalendarPlus,
  Check,
  Compass,
  Cpu,
  Download,
  History,
  Layers,
  Loader2,
  Music,
  Network,
  NotebookPen,
  Search,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  buildSharedStudentContext,
  downloadVerifiedWorkspaceBackup,
  loadBrainPermissions,
  saveBrainPermissions,
} from '../../lib/studentBrainContext';
import {
  deleteV21AgentRun,
  listV21AgentRuns,
  saveV21AgentRun,
} from '../../lib/v21Store';
import type { MusicStudioLaunchSeed } from '../../types/music';
import type { NavSection } from '../../types/study';
import type {
  AdaptiveProfileResponse,
  AgentRunResponse,
  AiProviderPreference,
  BrainContextPermissions,
  BrainExecutableAction,
  BrainOrchestrationResult,
  KnowledgeGraphNode,
  KnowledgeGraphResponse,
  MultiAiProviderInfo,
  SpecializedAgentMeta,
  V21AgentRunRecord,
} from '../../types/v21';

interface AiBrainHubViewProps {
  onNavigate: (sec: NavSection) => void;
  onQuickAskAi: (prompt: string) => void;
  onOpenMusicStudio: (seed?: MusicStudioLaunchSeed) => void;
  onOpenDeck: (deckId: string) => void;
}

const SPECIALIZED_AGENTS: SpecializedAgentMeta[] = [
  {
    id: 'math_architect',
    name: 'Mathematics Proof & Problem Agent',
    domain: 'Mathematics',
    tagline: 'Step-by-step derivations, algebra, calculus, linear algebra & proofs.',
    bestFor: 'Deriving theorems, verifying multi-step equations & exam drills',
    samplePrompt: 'Derive the quadratic formula by completing the square and give 2 tricky exam applications.',
    audience: 'both',
  },
  {
    id: 'science_lab',
    name: 'STEM Physics, Chemistry & Biology Agent',
    domain: 'Science',
    tagline: 'Mechanisms, SI units, reaction pathways, and experimental intuition.',
    bestFor: 'Linking lab theory to equations and biological processes',
    samplePrompt: 'Compare light-dependent and Calvin cycle stages of photosynthesis with ATP/NADPH accounting.',
    audience: 'both',
  },
  {
    id: 'coding_mentor',
    name: 'Algorithms, Systems & Coding Agent',
    domain: 'Computer Science',
    tagline: 'Clean code, Big-O analysis, debugging & architecture patterns.',
    bestFor: 'DSA interview prep, code reviews & systems concepts',
    samplePrompt: 'Explain Dijkstra vs Bellman-Ford shortest paths with complexity trade-offs and TypeScript pseudocode.',
    audience: 'both',
  },
  {
    id: 'research_scholar',
    name: 'Academic Research & Synthesis Agent',
    domain: 'Research',
    tagline: 'Synthesizes uploaded notes, identifies gaps & structures papers.',
    bestFor: 'Literature reviews, thesis outlines & comparative arguments',
    samplePrompt: 'Synthesize my uploaded study notes into a structured research brief with open questions.',
    audience: 'both',
  },
  {
    id: 'exam_strategist',
    name: 'Exam & Weak-Topic Strategist',
    domain: 'Exam Prep',
    tagline: 'Reads quiz history to target weak topics and maximize exam score.',
    bestFor: '7-day exam sprints & targeted mistake elimination',
    samplePrompt: 'Analyze my recent quiz weaknesses and design a high-yield 5-day score recovery strategy.',
    audience: 'student',
  },
  {
    id: 'formula_specialist',
    name: 'Formula & Units Specialist',
    domain: 'STEM Reference',
    tagline: 'Dimensional analysis, variable intuition & common exam traps.',
    bestFor: 'Rapid formula sheets and unit conversion mastery',
    samplePrompt: 'Break down the ideal gas law PV = nRT, its limiting assumptions, and van der Waals corrections.',
    audience: 'both',
  },
  {
    id: 'language_master',
    name: 'Language, Essay & Vocabulary Agent',
    domain: 'Languages',
    tagline: 'Academic writing polish, grammar clarity & multilingual mastery.',
    bestFor: 'Essay structure, rhetoric & multilingual topic explanations',
    samplePrompt: 'Outline a persuasive academic essay on renewable energy grids with strong transition phrases.',
    audience: 'both',
  },
  {
    id: 'teacher_curriculum',
    name: 'Teacher Lesson & Rubric Architect',
    domain: 'Educators',
    tagline: 'Differentiated lesson plans, grading rubrics & group project briefs.',
    bestFor: 'Classroom preparation, assessment design & student scaffolding',
    samplePrompt: 'Design a 45-minute inquiry lesson plan and 20-point rubric on Newton’s Laws for Grade 10.',
    audience: 'teacher',
  },
];

type HubTab = 'orchestrator' | 'marketplace' | 'knowledge_graph' | 'adaptive' | 'history';

export const AiBrainHubView: React.FC<AiBrainHubViewProps> = ({
  onNavigate,
  onQuickAskAi,
  onOpenMusicStudio,
  onOpenDeck,
}) => {
  const {
    activeUid,
    isGuest,
    accountRole,
    profile,
    notes,
    pdfs,
    quizzes,
    decks,
    totalDueFlashcards,
    events,
    homeworkTasks,
    saveNote,
    saveStudyEvent,
    createDeck,
    awardXp,
  } = useStudy();

  const [tab, setTab] = useState<HubTab>('orchestrator');
  const [providers, setProviders] = useState<MultiAiProviderInfo[]>([]);
  const [preferredProvider, setPreferredProvider] = useState<AiProviderPreference>('auto');
  const [permissions, setPermissions] = useState<BrainContextPermissions>(loadBrainPermissions);
  const [showPermissions, setShowPermissions] = useState(false);

  // Orchestrator state
  const [goal, setGoal] = useState('');
  const [orchestrating, setOrchestrating] = useState(false);
  const [orchestration, setOrchestration] = useState<BrainOrchestrationResult | null>(null);
  const [executedActionIds, setExecutedActionIds] = useState<Record<string, boolean>>({});
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Agent Marketplace state
  const [agentSearch, setAgentSearch] = useState('');
  const [agentDomain, setAgentDomain] = useState('All');
  const [selectedAgent, setSelectedAgent] = useState<SpecializedAgentMeta>(SPECIALIZED_AGENTS[0]);
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentDifficulty, setAgentDifficulty] = useState('Intermediate');
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentResult, setAgentResult] = useState<AgentRunResponse | null>(null);

  // Knowledge Graph state
  const [graphTopic, setGraphTopic] = useState('');
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphData, setGraphData] = useState<KnowledgeGraphResponse | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Adaptive Engine state
  const [adaptiveSubject, setAdaptiveSubject] = useState('All Subjects');
  const [adaptiveLoading, setAdaptiveLoading] = useState(false);
  const [adaptiveData, setAdaptiveData] = useState<AdaptiveProfileResponse | null>(null);
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});

  // History state
  const [runs, setRuns] = useState<V21AgentRunRecord[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  useEffect(() => {
    fetch('/api/v21/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.providers && Array.isArray(data.providers)) {
          setProviders(data.providers);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeUid) return;
    setRunsLoading(true);
    listV21AgentRuns(activeUid, isGuest)
      .then((list) => setRuns(list))
      .catch(() => {})
      .finally(() => setRunsLoading(false));
  }, [activeUid, isGuest]);

  const sharedContext = useMemo(
    () =>
      buildSharedStudentContext({
        role: accountRole,
        profile,
        notes,
        pdfs,
        quizzes,
        decks,
        totalDueFlashcards,
        events,
        homeworkTasks,
        permissions,
      }),
    [
      accountRole,
      profile,
      notes,
      pdfs,
      quizzes,
      decks,
      totalDueFlashcards,
      events,
      homeworkTasks,
      permissions,
    ],
  );

  const togglePermission = (key: keyof BrainContextPermissions) => {
    setPermissions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveBrainPermissions(next);
      return next;
    });
  };

  const flashNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => setActionNotice(null), 3600);
  };

  const handleOrchestrate = async (customGoal?: string) => {
    const cleanGoal = (customGoal ?? goal).trim();
    if (!cleanGoal) return;
    setError(null);
    setOrchestrating(true);
    setExecutedActionIds({});
    try {
      const resp = await fetch('/api/v21/brain/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: cleanGoal,
          role: accountRole,
          language: profile?.preferredLanguage || 'English',
          preferredProvider,
          studentContext: sharedContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Brain orchestration failed.');
      setOrchestration(data as BrainOrchestrationResult);
      if (activeUid) {
        const saved = await saveV21AgentRun({
          uid: activeUid,
          isGuest,
          kind: 'brain_orchestration',
          agentId: 'central_brain',
          title: data.headline || cleanGoal.slice(0, 80),
          subject: 'Multi-Module Plan',
          summary: data.executiveSummary || '',
          payload: data,
          providerUsed: data.meta?.providerLabel || 'SCARVEX Core',
        });
        setRuns((prev) => [saved, ...prev]);
      }
      await awardXp(25, { reason: 'SCARVEX AI Brain multi-agent orchestration' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to coordinate AI Brain.');
    } finally {
      setOrchestrating(false);
    }
  };

  const executeBrainAction = async (act: BrainExecutableAction) => {
    setError(null);
    try {
      if (act.type === 'create_note') {
        await saveNote({
          title: act.topic || act.label,
          subject: act.subject || 'General',
          folder: 'AI Brain Plans',
          content: act.noteContent || `# ${act.topic}\n\n${act.description}`,
          tags: ['ai-brain', (act.subject || 'study').toLowerCase().slice(0, 20)],
        });
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        flashNotice(`Saved "${act.topic || act.label}" to Study Notes.`);
      } else if (act.type === 'schedule_revision') {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        await saveStudyEvent({
          title: act.label || `Revise ${act.topic}`,
          subject: act.subject || 'General',
          date: tomorrow.toISOString().slice(0, 10),
          startTime: '18:00',
          durationMin: Math.min(180, Math.max(15, Number(act.durationMin) || 35)),
          completed: false,
        });
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        flashNotice(`Scheduled "${act.label}" in Study Planner for tomorrow at 18:00.`);
      } else if (act.type === 'create_flashcards') {
        const cards =
          Array.isArray(act.flashcards) && act.flashcards.length > 0
            ? act.flashcards
            : [
                {
                  front: `Core concept of ${act.topic}?`,
                  back: act.description,
                  hint: act.subject,
                },
              ];
        const deck = await createDeck({
          title: `${act.topic || act.label} — Brain Deck`,
          subject: act.subject || 'General',
          description: act.description,
          difficulty: 'Intermediate',
          tags: ['ai-brain'],
          initialCards: cards,
        });
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        flashNotice(`Created flashcard deck "${deck.title}" (${cards.length} cards).`);
        onOpenDeck(deck.id);
      } else if (act.type === 'create_song') {
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        onOpenMusicStudio({
          topic: act.topic || act.label,
          subject: act.subject || 'General',
          sourceType: 'topic',
          sourceTitle: act.label,
          sourceText: act.description,
        });
      } else if (act.type === 'ask_tutor') {
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        onQuickAskAi(`Teach me ${act.topic} (${act.subject}) interactively: ${act.description}`);
      } else if (act.type === 'open_quiz') {
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        onNavigate('quizzes');
      } else if (act.type === 'open_3d_lab') {
        setExecutedActionIds((p) => ({ ...p, [act.id]: true }));
        onNavigate('lab3d');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action execution failed.');
    }
  };

  const handleRunAgent = async () => {
    const cleanPrompt = agentPrompt.trim() || selectedAgent.samplePrompt;
    setError(null);
    setAgentRunning(true);
    try {
      const resp = await fetch('/api/v21/agents/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: selectedAgent.id,
          prompt: cleanPrompt,
          subject: selectedAgent.domain,
          difficulty: agentDifficulty,
          language: profile?.preferredLanguage || 'English',
          preferredProvider,
          studentContext: sharedContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Agent execution failed.');
      setAgentResult(data as AgentRunResponse);
      if (activeUid) {
        const saved = await saveV21AgentRun({
          uid: activeUid,
          isGuest,
          kind: 'agent_run',
          agentId: selectedAgent.id,
          title: data.title || selectedAgent.name,
          subject: selectedAgent.domain,
          summary: (data.keyTakeaways || []).join(' · ').slice(0, 400),
          payload: data,
          providerUsed: data.meta?.providerLabel || 'SCARVEX Core',
        });
        setRuns((prev) => [saved, ...prev]);
      }
      await awardXp(20, { reason: `Ran ${selectedAgent.name}` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to execute agent.');
    } finally {
      setAgentRunning(false);
    }
  };

  const handleGenerateKnowledgeGraph = async () => {
    setError(null);
    setGraphLoading(true);
    setSelectedNodeId(null);
    try {
      const resp = await fetch('/api/v21/knowledge-graph', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          focusTopic: graphTopic.trim(),
          preferredProvider,
          studentContext: sharedContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Knowledge graph failed.');
      setGraphData(data as KnowledgeGraphResponse);
      if (data.nodes?.[0]?.id) setSelectedNodeId(data.nodes[0].id);
      if (activeUid) {
        const saved = await saveV21AgentRun({
          uid: activeUid,
          isGuest,
          kind: 'knowledge_graph',
          agentId: 'knowledge_graph_ai',
          title: data.graphTitle || 'Knowledge Graph',
          subject: graphTopic.trim() || 'Cross-Subject',
          summary: `${data.nodes?.length || 0} concepts · ${data.edges?.length || 0} connections`,
          payload: data,
          providerUsed: data.meta?.providerLabel || 'SCARVEX Core',
        });
        setRuns((prev) => [saved, ...prev]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to build knowledge graph.');
    } finally {
      setGraphLoading(false);
    }
  };

  const handleCalibrateAdaptive = async () => {
    setError(null);
    setAdaptiveLoading(true);
    setRevealedHints({});
    setRevealedAnswers({});
    try {
      const resp = await fetch('/api/v21/adaptive-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: adaptiveSubject,
          preferredProvider,
          studentContext: sharedContext,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Adaptive analysis failed.');
      setAdaptiveData(data as AdaptiveProfileResponse);
      if (activeUid) {
        const saved = await saveV21AgentRun({
          uid: activeUid,
          isGuest,
          kind: 'adaptive_profile',
          agentId: 'adaptive_engine',
          title: `Adaptive Profile (${data.recommendedTier || 'Standard'})`,
          subject: adaptiveSubject,
          summary: data.explanationStyle || '',
          payload: data,
          providerUsed: data.meta?.providerLabel || 'SCARVEX Core',
        });
        setRuns((prev) => [saved, ...prev]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to calibrate adaptive learning.');
    } finally {
      setAdaptiveLoading(false);
    }
  };

  const domains = useMemo(
    () => ['All', ...Array.from(new Set(SPECIALIZED_AGENTS.map((a) => a.domain)))],
    [],
  );

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    return SPECIALIZED_AGENTS.filter((a) => {
      if (agentDomain !== 'All' && a.domain !== agentDomain) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.domain.toLowerCase().includes(q) ||
        a.tagline.toLowerCase().includes(q)
      );
    });
  }, [agentSearch, agentDomain]);

  // Deterministic circular/force-balanced layout for Knowledge Graph SVG (900x460)
  const graphLayout = useMemo(() => {
    const nodes = graphData?.nodes || [];
    const positions: Record<string, { x: number; y: number; node: KnowledgeGraphNode }> = {};
    const cx = 450;
    const cy = 230;
    nodes.forEach((n, idx) => {
      const ring = idx === 0 ? 0 : idx <= 5 ? 1 : 2;
      const ringRadiusX = ring === 0 ? 0 : ring === 1 ? 210 : 355;
      const ringRadiusY = ring === 0 ? 0 : ring === 1 ? 125 : 185;
      const countInRing = ring === 0 ? 1 : ring === 1 ? Math.min(5, nodes.length - 1) : Math.max(1, nodes.length - 6);
      const indexInRing = ring === 0 ? 0 : ring === 1 ? idx - 1 : idx - 6;
      const angle = (indexInRing / countInRing) * Math.PI * 2 - Math.PI / 2 + (ring === 2 ? 0.35 : 0);
      positions[n.id] = {
        x: Math.round(cx + Math.cos(angle) * ringRadiusX),
        y: Math.round(cy + Math.sin(angle) * ringRadiusY),
        node: n,
      };
    });
    return positions;
  }, [graphData]);

  const selectedGraphNode = selectedNodeId ? graphLayout[selectedNodeId]?.node || null : null;

  const filteredRuns = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return runs;
    return runs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.agentId.toLowerCase().includes(q),
    );
  }, [runs, historySearch]);

  const activePermissionCount = Object.values(permissions).filter(Boolean).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-mono tracking-wider text-[#A1A1AA]">
              SCARVEX AI AGENT SYSTEM · MULTI-ENGINE INTELLIGENCE
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF] tracking-tight">
              Central AI Brain &amp; Agent Hub
            </h1>
            <p className="text-sm text-[#D0D0D0] max-w-2xl">
              Coordinates your Notes, PDFs, Quizzes, Planner, 3D Lab, and AI Music Studio using permission-controlled context.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Preferred AI Engine"
              value={preferredProvider}
              onChange={(e) => setPreferredProvider(e.target.value as AiProviderPreference)}
              className="min-h-[40px] rounded-xl border border-[#292929] bg-[#181818] px-3 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
            >
              <option value="auto">Auto-Route Multi-AI</option>
              {providers
                .filter((p) => p.configured)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>

            <button
              type="button"
              onClick={() => setShowPermissions((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#292929] bg-[#000000] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5" />
              Context Scope ({activePermissionCount}/7)
            </button>

            <button
              type="button"
              onClick={() => {
                downloadVerifiedWorkspaceBackup({
                  exportedAtIso: new Date().toISOString(),
                  version: '2.1.0',
                  profile,
                  notes,
                  decks,
                  quizzes,
                  events,
                  homeworkTasks,
                });
                flashNotice('Verified JSON workspace backup downloaded.');
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#292929] bg-[#000000] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Backup Data
            </button>
          </div>
        </div>

        {/* Permission-Controlled Shared Student Context Drawer */}
        {showPermissions && (
          <div className="mt-5 pt-4 border-t border-[#292929] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-medium text-[#FFFFFF]">
                Shared Student Context Permissions (applies to all agents)
              </p>
              <span className="text-xs text-[#A1A1AA] font-mono tabular-nums">
                {notes.length} notes · {pdfs.length} PDFs · {quizzes.length} quizzes · {totalDueFlashcards} cards due
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {(
                [
                  ['includeNotes', 'Study Notes'],
                  ['includePdfs', 'Uploaded PDFs'],
                  ['includeQuizzes', 'Quiz Scores'],
                  ['includeFlashcards', 'Flashcards'],
                  ['includePlanner', 'Study Planner'],
                  ['includeHomework', 'Homework'],
                  ['includeAnalytics', 'XP & Streaks'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => togglePermission(key)}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                    permissions[key]
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                      : 'bg-[#181818] text-[#A1A1AA] border-[#292929] hover:text-[#FFFFFF]'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {permissions[key] && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'orchestrator', label: 'Central AI Brain', icon: Brain },
              { id: 'marketplace', label: 'Agent Marketplace', icon: Bot },
              { id: 'knowledge_graph', label: 'Knowledge Graph AI', icon: Network },
              { id: 'adaptive', label: 'Adaptive Engine', icon: Sliders },
              { id: 'history', label: `Saved Runs (${runs.length})`, icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                    : 'bg-[#181818] text-[#D0D0D0] border-[#292929] hover:bg-[#222222] hover:text-[#FFFFFF]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {actionNotice && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF] flex items-center justify-between gap-3">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="text-[#A1A1AA] hover:text-[#FFFFFF]">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">
          {error}
        </div>
      )}

      {/* TAB 1: CENTRAL AI BRAIN ORCHESTRATOR */}
      {tab === 'orchestrator' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#FFFFFF]">
                Coordinate All SCARVEX Modules
              </h2>
              <span className="text-xs text-[#A1A1AA]">
                Role: {accountRole === 'teacher' ? 'Teacher' : 'Student'} · Context active: {activePermissionCount}/7 sources
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !orchestrating) void handleOrchestrate();
                }}
                placeholder="Describe a study goal, weak exam topic, or teaching plan..."
                className="flex-1 min-h-[44px] rounded-xl border border-[#292929] bg-[#111111] px-4 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <button
                type="button"
                disabled={orchestrating || !goal.trim()}
                onClick={() => void handleOrchestrate()}
                className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {orchestrating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
                {orchestrating ? 'Coordinating Agents...' : 'Run AI Brain'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                'Diagnose my weakest quiz topics and create a 5-day mastery plan with songs and flashcards',
                'Turn my latest study notes into an exam revision schedule and practice drills',
                'Help me master Photosynthesis and Newton’s Laws across Tutor, 3D Lab, and Music Studio',
                'Create a balanced weekly study plan around my pending homework and due flashcards',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setGoal(preset);
                    void handleOrchestrate(preset);
                  }}
                  className="text-left text-xs px-3 py-2 rounded-lg border border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-[#FFFFFF] transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {orchestration ? (
            <div className="space-y-5">
              {/* Executive Synthesis */}
              <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#FFFFFF]">{orchestration.headline}</h3>
                  {orchestration.meta && (
                    <span className="text-xs font-mono text-[#A1A1AA] tabular-nums">
                      {orchestration.meta.providerLabel} · {orchestration.meta.latencyMs}ms
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#D0D0D0] leading-relaxed">{orchestration.executiveSummary}</p>
                {orchestration.detectedWeakTopics && orchestration.detectedWeakTopics.length > 0 && (
                  <p className="text-xs text-[#A1A1AA]">
                    Priority focus topics: <span className="text-[#FFFFFF]">{orchestration.detectedWeakTopics.join(' · ')}</span>
                  </p>
                )}
              </div>

              {/* 6-Agent Insights */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {(orchestration.agentContributions || []).map((item, idx) => (
                  <div
                    key={`${item.agent}-${idx}`}
                    className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#FFFFFF]">{item.agent}</span>
                      <span className="font-mono uppercase text-[#A1A1AA]">{item.priority}</span>
                    </div>
                    <p className="text-xs text-[#D0D0D0] leading-relaxed">{item.insight}</p>
                  </div>
                ))}
              </div>

              {/* Executable Cross-Module Actions */}
              <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#FFFFFF]">
                    One-Click Cross-Module Actions
                  </h3>
                  <span className="text-xs text-[#A1A1AA]">
                    Executes directly inside Notes, Planner, Flashcards, Tutor &amp; Music Studio
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(orchestration.recommendedActions || []).map((act) => {
                    const done = Boolean(executedActionIds[act.id]);
                    return (
                      <div
                        key={act.id}
                        className="rounded-xl border border-[#292929] bg-[#111111] p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                            <span>{act.subject}</span>
                            <span className="font-mono">{act.type.replace(/_/g, ' ')}</span>
                          </div>
                          <p className="text-sm font-semibold text-[#FFFFFF]">{act.label}</p>
                          <p className="text-xs text-[#D0D0D0]">{act.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void executeBrainAction(act)}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                            done
                              ? 'bg-[#222222] text-[#D0D0D0] border border-[#292929]'
                              : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
                          }`}
                        >
                          {done ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                          {done ? 'Executed' : act.label}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#292929] bg-[#111111] p-8 text-center space-y-2">
              <Brain className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <p className="text-sm font-medium text-[#FFFFFF]">
                Your SCARVEX AI Brain is ready to coordinate all modules
              </p>
              <p className="text-xs text-[#A1A1AA] max-w-lg mx-auto">
                Enter any goal above or click a preset. The brain reads your permitted study data and dispatches Notebook AI, AI Tutor, Exam AI, Planner AI, Music AI, and Analytics AI together.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AI AGENT MARKETPLACE */}
      {tab === 'marketplace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Catalog */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={agentSearch}
                  onChange={(e) => setAgentSearch(e.target.value)}
                  placeholder="Search specialized agents..."
                  className="w-full min-h-[40px] rounded-xl border border-[#292929] bg-[#181818] pl-9 pr-3 text-xs text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter agent domain"
                value={agentDomain}
                onChange={(e) => setAgentDomain(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#292929] bg-[#181818] px-3 text-xs text-[#FFFFFF]"
              >
                {domains.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
              {filteredAgents.map((ag) => {
                const active = selectedAgent.id === ag.id;
                return (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => {
                      setSelectedAgent(ag);
                      setAgentResult(null);
                    }}
                    className={`w-full text-left rounded-xl border p-4 transition-colors space-y-1 ${
                      active
                        ? 'bg-[#222222] border-[#FFFFFF]'
                        : 'bg-[#181818] border-[#292929] hover:border-[#52525B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                      <span>{ag.domain}</span>
                      <span>{ag.audience === 'teacher' ? 'Educators' : 'Students & Teachers'}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#FFFFFF]">{ag.name}</p>
                    <p className="text-xs text-[#D0D0D0]">{ag.tagline}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Active Agent Console */}
          <div className="lg:col-span-7 rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#292929] pb-4">
              <div className="space-y-1">
                <p className="text-xs font-mono text-[#A1A1AA]">{selectedAgent.domain}</p>
                <h2 className="text-lg font-semibold text-[#FFFFFF]">{selectedAgent.name}</h2>
                <p className="text-xs text-[#D0D0D0]">{selectedAgent.bestFor}</p>
              </div>
              <select
                aria-label="Difficulty level"
                value={agentDifficulty}
                onChange={(e) => setAgentDifficulty(e.target.value)}
                className="min-h-[36px] rounded-lg border border-[#292929] bg-[#111111] px-3 text-xs text-[#FFFFFF]"
              >
                <option value="Beginner">Foundational</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced / Olympiad</option>
              </select>
            </div>

            <div className="space-y-2.5">
              <textarea
                rows={4}
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                placeholder={selectedAgent.samplePrompt}
                className="w-full rounded-xl border border-[#292929] bg-[#111111] p-3.5 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAgentPrompt(selectedAgent.samplePrompt)}
                  className="text-xs text-[#D0D0D0] hover:text-[#FFFFFF] underline underline-offset-4"
                >
                  Load sample prompt
                </button>
                <button
                  type="button"
                  disabled={agentRunning}
                  onClick={() => void handleRunAgent()}
                  className="min-h-[40px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-2"
                >
                  {agentRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                  {agentRunning ? 'Running Agent...' : 'Run Specialized Agent'}
                </button>
              </div>
            </div>

            {agentResult && (
              <div className="pt-4 border-t border-[#292929] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#FFFFFF]">{agentResult.title}</h3>
                  {agentResult.meta && (
                    <span className="text-[11px] font-mono text-[#A1A1AA] tabular-nums">
                      {agentResult.meta.providerLabel} · {agentResult.meta.latencyMs}ms
                    </span>
                  )}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#111111] p-4 text-xs text-[#D0D0D0] whitespace-pre-wrap leading-relaxed max-h-[320px] overflow-y-auto">
                  {agentResult.answerMarkdown}
                </div>
                {agentResult.keyTakeaways?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#FFFFFF]">Key Takeaways</p>
                    <ul className="space-y-1 text-xs text-[#D0D0D0] list-disc pl-5">
                      {agentResult.keyTakeaways.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {agentResult.followUpDrill && (
                  <div className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 space-y-1">
                    <p className="text-xs font-semibold text-[#FFFFFF]">Active Recall Check</p>
                    <p className="text-xs text-[#D0D0D0]">{agentResult.followUpDrill}</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveNote({
                        title: agentResult.title,
                        subject: agentResult.domain,
                        folder: 'Specialized Agents',
                        content: agentResult.answerMarkdown,
                        tags: ['agent', agentResult.agentId],
                      });
                      flashNotice(`Saved "${agentResult.title}" to Study Notes.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <NotebookPen className="w-3.5 h-3.5" />
                    Save to Notes
                  </button>
                  {agentResult.suggestedFlashcards?.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const d = await createDeck({
                          title: `${agentResult.title} Cards`,
                          subject: agentResult.domain,
                          description: `Generated by ${agentResult.agentName}`,
                          difficulty: 'Intermediate',
                          tags: ['agent'],
                          initialCards: agentResult.suggestedFlashcards,
                        });
                        flashNotice(`Created "${d.title}" flashcard deck.`);
                        onOpenDeck(d.id);
                      }}
                      className="min-h-[38px] px-3.5 rounded-lg border border-[#292929] bg-[#000000] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Save {agentResult.suggestedFlashcards.length} Flashcards
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CROSS-SUBJECT KNOWLEDGE GRAPH AI */}
      {tab === 'knowledge_graph' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={graphTopic}
              onChange={(e) => setGraphTopic(e.target.value)}
              placeholder="Optional focus topic (leave blank to map across ALL your Notes, PDFs & Quizzes)..."
              className="flex-1 min-h-[42px] rounded-xl border border-[#292929] bg-[#111111] px-4 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
            />
            <button
              type="button"
              disabled={graphLoading}
              onClick={() => void handleGenerateKnowledgeGraph()}
              className="min-h-[42px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {graphLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Network className="w-4 h-4" />}
              {graphLoading ? 'Mapping Concepts...' : 'Generate Knowledge Graph'}
            </button>
          </div>

          {graphData && graphData.nodes?.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 rounded-2xl border border-[#292929] bg-[#111111] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#FFFFFF]">{graphData.graphTitle}</span>
                  <span className="text-[#A1A1AA] font-mono tabular-nums">
                    {graphData.nodes.length} nodes · {graphData.edges?.length || 0} edges · Click any node
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-[#292929] bg-[#000000]">
                  <svg viewBox="0 0 900 460" className="w-full h-auto min-w-[560px]">
                    {(graphData.edges || []).map((edge, idx) => {
                      const a = graphLayout[edge.from];
                      const b = graphLayout[edge.to];
                      if (!a || !b) return null;
                      const active = selectedNodeId === edge.from || selectedNodeId === edge.to;
                      const mx = (a.x + b.x) / 2;
                      const my = (a.y + b.y) / 2;
                      return (
                        <g key={`e-${idx}`}>
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={b.x}
                            y2={b.y}
                            stroke={active ? '#FFFFFF' : '#303030'}
                            strokeWidth={active ? 2 : 1.2}
                            strokeDasharray={edge.relation === 'contrasts_with' ? '4 4' : undefined}
                          />
                          {active && edge.relation && (
                            <text
                              x={mx}
                              y={my - 4}
                              textAnchor="middle"
                              fill="#D0D0D0"
                              fontSize="10"
                              fontFamily="monospace"
                            >
                              {edge.relation}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {Object.values(graphLayout).map(({ x, y, node }) => {
                      const isSel = selectedNodeId === node.id;
                      const fill = isSel
                        ? '#FFFFFF'
                        : node.mastery === 'mastered'
                          ? '#1C1C1C'
                          : '#0A0A0A';
                      const stroke = isSel
                        ? '#FFFFFF'
                        : node.mastery === 'needs_focus'
                          ? '#FFFFFF'
                          : '#808080';
                      const textFill = isSel ? '#000000' : '#FFFFFF';
                      return (
                        <g
                          key={node.id}
                          onClick={() => setSelectedNodeId(node.id)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={x - 74}
                            y={y - 24}
                            width={148}
                            height={48}
                            rx={10}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isSel ? 2.2 : 1.3}
                          />
                          <text
                            x={x}
                            y={y - 3}
                            textAnchor="middle"
                            fill={textFill}
                            fontSize="11.5"
                            fontWeight="600"
                          >
                            {node.label.slice(0, 20)}
                          </text>
                          <text
                            x={x}
                            y={y + 13}
                            textAnchor="middle"
                            fill={isSel ? '#303030' : '#808080'}
                            fontSize="9.5"
                            fontFamily="monospace"
                          >
                            {node.subject.slice(0, 18)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-4">
                {selectedGraphNode ? (
                  <div className="rounded-2xl border border-[#292929] bg-[#181818] p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                      <span>{selectedGraphNode.subject}</span>
                      <span className="font-mono uppercase">{selectedGraphNode.mastery.replace('_', ' ')}</span>
                    </div>
                    <h3 className="text-base font-semibold text-[#FFFFFF]">{selectedGraphNode.label}</h3>
                    <p className="text-xs text-[#D0D0D0] leading-relaxed">{selectedGraphNode.summary}</p>
                    {selectedGraphNode.prerequisites?.length > 0 && (
                      <p className="text-xs text-[#A1A1AA]">
                        Prerequisites: <span className="text-[#D0D0D0]">{selectedGraphNode.prerequisites.join(', ')}</span>
                      </p>
                    )}
                    <div className="flex flex-col gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          onQuickAskAi(`Explain "${selectedGraphNode.label}" (${selectedGraphNode.subject}) clearly and test me with 2 questions.`)
                        }
                        className="min-h-[38px] rounded-lg bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold"
                      >
                        Study with AI Tutor
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenMusicStudio({
                            topic: selectedGraphNode.label,
                            subject: selectedGraphNode.subject,
                            sourceType: 'topic',
                            sourceTitle: selectedGraphNode.label,
                            sourceText: selectedGraphNode.summary,
                          })
                        }
                        className="min-h-[38px] rounded-lg border border-[#292929] bg-[#000000] hover:border-[#FFFFFF] text-xs font-medium text-[#FFFFFF] inline-flex items-center justify-center gap-1.5"
                      >
                        <Music className="w-3.5 h-3.5" />
                        Turn Node into Song
                      </button>
                    </div>
                  </div>
                ) : null}

                {graphData.crossSubjectBridges?.length > 0 && (
                  <div className="rounded-2xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-[#FFFFFF]">Cross-Subject Bridges</p>
                    {graphData.crossSubjectBridges.map((b, i) => (
                      <div key={i} className="border-t border-[#292929] pt-2 first:border-t-0 first:pt-0 space-y-0.5">
                        <p className="text-xs font-medium text-[#FFFFFF]">
                          {b.fromSubject} → {b.toSubject}
                        </p>
                        <p className="text-xs text-[#A1A1AA]">{b.connection}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#292929] bg-[#111111] p-8 text-center space-y-2">
              <Compass className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <p className="text-sm font-medium text-[#FFFFFF]">Cross-Subject Knowledge Graph</p>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Visualize how concepts across your uploaded PDFs, notes, and quizzes connect and reinforce each other.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ADAPTIVE LEARNING ENGINE */}
      {tab === 'adaptive' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={adaptiveSubject}
                onChange={(e) => setAdaptiveSubject(e.target.value)}
                placeholder="Subject focus (e.g., Physics, Calculus, All Subjects)"
                className="flex-1 min-h-[42px] rounded-xl border border-[#292929] bg-[#111111] px-4 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
              <button
                type="button"
                disabled={adaptiveLoading}
                onClick={() => void handleCalibrateAdaptive()}
                className="min-h-[42px] px-5 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {adaptiveLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sliders className="w-4 h-4" />}
                {adaptiveLoading ? 'Calibrating...' : 'Calibrate Adaptive Difficulty'}
              </button>
            </div>
          </div>

          {adaptiveData ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Calibrated Difficulty Tier</p>
                  <p className="text-xl font-bold text-[#FFFFFF]">{adaptiveData.recommendedTier}</p>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Readiness Index</p>
                  <p className="text-xl font-bold text-[#FFFFFF] font-mono tabular-nums">
                    {adaptiveData.readinessScore}%
                  </p>
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Explanation Calibration</p>
                  <p className="text-xs text-[#D0D0D0]">{adaptiveData.explanationStyle}</p>
                </div>
              </div>

              {adaptiveData.subjectMastery?.length > 0 && (
                <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#FFFFFF]">Subject Mastery Matrix</h3>
                  <div className="space-y-3">
                    {adaptiveData.subjectMastery.map((m, i) => (
                      <div key={i} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-[#FFFFFF]">{m.subject}</span>
                          <span className="font-mono text-[#D0D0D0] tabular-nums">
                            {m.masteryPct}% · {m.recommendedDifficulty}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#222222] overflow-hidden">
                          <div
                            className="h-full bg-[#FFFFFF] rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(4, m.masteryPct))}%` }}
                          />
                        </div>
                        <p className="text-xs text-[#A1A1AA]">Next milestone: {m.nextMilestone}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {adaptiveData.adaptiveDrills?.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#FFFFFF]">Calibrated Practice Micro-Drills</h3>
                  {adaptiveData.adaptiveDrills.map((d) => (
                    <div key={d.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
                        <span>{d.subject}</span>
                        <span className="font-mono">{d.difficulty}</span>
                      </div>
                      <p className="text-sm text-[#FFFFFF]">{d.question}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setRevealedHints((p) => ({ ...p, [d.id]: !p[d.id] }))}
                          className="min-h-[34px] px-3 rounded-lg border border-[#292929] bg-[#111111] hover:border-[#FFFFFF] text-xs text-[#D0D0D0]"
                        >
                          {revealedHints[d.id] ? 'Hide Hint' : 'Show Guided Hint'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRevealedAnswers((p) => ({ ...p, [d.id]: !p[d.id] }))}
                          className="min-h-[34px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold"
                        >
                          {revealedAnswers[d.id] ? 'Hide Solution' : 'Reveal Step-by-Step Solution'}
                        </button>
                      </div>
                      {revealedHints[d.id] && (
                        <p className="text-xs text-[#D0D0D0] rounded-lg border border-[#292929] bg-[#111111] p-3">
                          Hint: {d.hint}
                        </p>
                      )}
                      {revealedAnswers[d.id] && (
                        <p className="text-xs text-[#FFFFFF] rounded-lg border border-[#808080] bg-[#111111] p-3 whitespace-pre-wrap">
                          {d.answer}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#292929] bg-[#111111] p-8 text-center space-y-2">
              <Sliders className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <p className="text-sm font-medium text-[#FFFFFF]">Adaptive Difficulty Calibration</p>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Click Calibrate to analyze your real quiz accuracy, flashcard retention, and study momentum, then generate difficulty-matched drills.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SAVED RUNS & MULTI-AI ENGINE STATUS */}
      {tab === 'history' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#FFFFFF]" />
              <h2 className="text-sm font-semibold text-[#FFFFFF]">Multi-AI Brain Routing Engines</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {providers.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[#292929] bg-[#111111] p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[#FFFFFF]">{p.name}</p>
                    <p className="text-[11px] text-[#A1A1AA]">{p.role}</p>
                    <p className="text-[11px] font-mono text-[#D0D0D0]">
                      {p.model} · {p.supportsVision ? 'Text + Vision' : 'Text Failover'}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#D0D0D0] shrink-0">
                    {p.configured ? 'Active' : 'Optional'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#181818] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#FFFFFF]">Saved AI Brain &amp; Agent Runs</h2>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search saved runs..."
                className="min-h-[36px] rounded-lg border border-[#292929] bg-[#111111] px-3 text-xs text-[#FFFFFF] placeholder:text-[#A1A1AA] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>

            {runsLoading ? (
              <div className="py-8 text-center text-xs text-[#A1A1AA]">Loading saved history...</div>
            ) : filteredRuns.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#A1A1AA]">
                No saved AI Brain runs yet. Execute an orchestration or specialized agent to archive it here.
              </div>
            ) : (
              <div className="divide-y divide-[#292929]">
                {filteredRuns.map((run) => (
                  <div key={run.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-medium text-[#FFFFFF] truncate">{run.title}</p>
                      <p className="text-xs text-[#A1A1AA]">
                        {run.subject} · {run.providerUsed} · {new Date(run.createdAtMs).toLocaleDateString()}
                      </p>
                      {run.summary && <p className="text-xs text-[#D0D0D0] line-clamp-2">{run.summary}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label="Delete run"
                      onClick={async () => {
                        await deleteV21AgentRun(run.id, isGuest);
                        setRuns((prev) => prev.filter((r) => r.id !== run.id));
                      }}
                      className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
