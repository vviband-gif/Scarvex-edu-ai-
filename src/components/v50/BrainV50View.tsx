import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  FileSearch,
  GitBranch,
  ListChecks,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Workflow,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { v50Post, type V50ApiMeta } from '../../lib/v50Client';
import {
  loadV50Store,
  makeV50Id,
  saveV50Store,
  type V50CustomAgent,
  type V50SharedMemory,
  type V50StoreState,
  type V50WorkflowRule,
} from '../../lib/v50Store';

type BrainTab =
  | 'command'
  | 'memory'
  | 'planner'
  | 'self_eval'
  | 'graph'
  | 'research'
  | 'doc_intel'
  | 'conv_search'
  | 'agent_builder'
  | 'workflows';

const BRAIN_TABS: Array<{ id: BrainTab; label: string; badge: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'command', label: 'AI Command Center', badge: '#01', icon: Brain },
  { id: 'memory', label: 'Agent Memory Sharing', badge: '#02', icon: Database },
  { id: 'planner', label: 'AI Task Planner', badge: '#03', icon: ListChecks },
  { id: 'self_eval', label: 'AI Self-Evaluation', badge: '#04', icon: ShieldCheck },
  { id: 'graph', label: 'AI Knowledge Graph', badge: '#05', icon: GitBranch },
  { id: 'research', label: 'AI Research Assistant', badge: '#06', icon: FileSearch },
  { id: 'doc_intel', label: 'AI Document Intelligence', badge: '#07', icon: Upload },
  { id: 'conv_search', label: 'Conversation Search', badge: '#08', icon: Search },
  { id: 'agent_builder', label: 'AI Agent Builder', badge: '#09', icon: Bot },
  { id: 'workflows', label: 'AI Workflow Automation', badge: '#10', icon: Workflow },
];

export function BrainV50View() {
  const { activeUid, notes, saveNote } = useStudy();
  const [tab, setTab] = useState<BrainTab>('command');
  const [store, setStore] = useState<V50StoreState>(() => loadV50Store(activeUid));
  const [provider, setProvider] = useState<'auto' | 'gemini_primary' | 'gemini_fast' | 'openai' | 'openrouter'>('auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastMeta, setLastMeta] = useState<V50ApiMeta | null>(null);

  const persistStore = (updater: (prev: V50StoreState) => V50StoreState) => {
    setStore((prev) => {
      const next = updater(prev);
      saveV50Store(activeUid, next);
      return next;
    });
  };

  const logConversation = (module: string, prompt: string, responsePreview: string) => {
    persistStore((prev) => ({
      ...prev,
      conversations: [
        {
          id: makeV50Id('cv'),
          module,
          prompt: prompt.slice(0, 320),
          responsePreview: responsePreview.slice(0, 360),
          createdAt: new Date().toISOString(),
        },
        ...prev.conversations.slice(0, 49),
      ],
    }));
  };

  // #1 AI Command Center
  const [commandInput, setCommandInput] = useState(
    'Design a 7-day study and robotics lab preparation strategy combining Calculus III and ESP32 sensor fusion.',
  );
  const [commandRes, setCommandRes] = useState<{
    headline: string;
    directResponse: string;
    routedSystems: string[];
    actionSteps: Array<{ step: string; targetSystem: string }>;
    confidenceNote: string;
  } | null>(null);

  // #2 Shared Memory form
  const [memKey, setMemKey] = useState('');
  const [memScope, setMemScope] = useState<V50SharedMemory['scope']>('Global');
  const [memContent, setMemContent] = useState('');

  // #3 Task Planner
  const [planObjective, setPlanObjective] = useState('Build and document a PID line-following rover with formal stability analysis');
  const [planDays, setPlanDays] = useState(10);
  const [planRes, setPlanRes] = useState<{
    planTitle: string;
    criticalPathSummary: string;
    tasks: Array<{ id: string; day: string; title: string; priority: string; estMinutes: number; deliverable: string }>;
  } | null>(null);

  // #4 Self-Evaluation
  const [evalPrompt, setEvalPrompt] = useState('Explain why adding a capacitor in parallel with a DC motor reduces voltage spikes.');
  const [evalDraft, setEvalDraft] = useState(
    'A capacitor stores electricity so when the motor turns off the voltage stays constant and never changes.',
  );
  const [evalRes, setEvalRes] = useState<{
    overallScore100: number;
    rubric: Array<{ criterion: string; score10: number; note: string }>;
    detectedIssues: string[];
    improvedAnswer: string;
  } | null>(null);

  // #5 Knowledge Graph
  const [graphDomain, setGraphDomain] = useState('Control Theory & Autonomous Robotics');
  const [graphRes, setGraphRes] = useState<{
    title: string;
    nodes: Array<{ id: string; label: string; cluster: string; detail: string }>;
    edges: Array<{ from: string; to: string; relation: string }>;
  } | null>(null);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState('');

  // #6 Research Assistant
  const [researchTopic, setResearchTopic] = useState(
    'Trade-offs between edge quantized transformers and classical PID controllers in low-power educational robots',
  );
  const [researchRes, setResearchRes] = useState<{
    executiveBrief: string;
    establishedPrinciples: string[];
    testableHypotheses: string[];
    recommendedMethodology: string;
    openQuestions: string[];
    searchQueriesForLiterature: string[];
  } | null>(null);

  // #7 Document Intelligence
  const [docText, setDocText] = useState(
    'Experiment 4: RC Low-Pass Filter. R = 10 kOhm, C = 100 nF. Cutoff frequency fc = 1/(2*pi*R*C) = 159.15 Hz. Observed -3dB attenuation at 161 Hz.',
  );
  const [docImageB64, setDocImageB64] = useState('');
  const [docImageMime, setDocImageMime] = useState('image/png');
  const [docImageName, setDocImageName] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [docRes, setDocRes] = useState<{
    docType: string;
    summary: string;
    keyEntities: Array<{ name: string; type: string; context: string }>;
    extractedFormulasOrMetrics: string[];
    actionItems: string[];
  } | null>(null);

  // #8 Conversation Search
  const [searchQuery, setSearchQuery] = useState('');

  // #9 Agent Builder
  const [agentName, setAgentName] = useState('');
  const [agentRole, setAgentRole] = useState('');
  const [agentSystem, setAgentSystem] = useState('');
  const [agentTask, setAgentTask] = useState<V50CustomAgent['preferredTask']>('stem');
  const [selectedAgentId, setSelectedAgentId] = useState(store.customAgents[0]?.id || '');
  const [agentRunInput, setAgentRunInput] = useState('Audit my derivation of the natural frequency omega_n = sqrt(k/m) for damped oscillation.');
  const [agentRunOut, setAgentRunOut] = useState<{
    agentName: string;
    output: string;
    structuredSteps: string[];
    followUpPrompt: string;
  } | null>(null);

  // #10 Workflow Automation
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('');
  const [wfStepsRaw, setWfStepsRaw] = useState('');
  const [wfTopicInput, setWfTopicInput] = useState('Maxwell Equations & Electromagnetic Waves');
  const [wfRunOut, setWfRunOut] = useState<{
    agentName: string;
    output: string;
    structuredSteps: string[];
    followUpPrompt: string;
  } | null>(null);

  const enabledMemories = useMemo(
    () => store.sharedMemories.filter((m) => m.enabled),
    [store.sharedMemories],
  );

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const convMatches = store.conversations.filter(
      (c) =>
        !q ||
        c.module.toLowerCase().includes(q) ||
        c.prompt.toLowerCase().includes(q) ||
        c.responsePreview.toLowerCase().includes(q),
    );
    const noteMatches = notes.filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.subject.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q),
    );
    return { convMatches, noteMatches };
  }, [searchQuery, store.conversations, notes]);

  const runCommand = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const resp = await v50Post<{ result: NonNullable<typeof commandRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/command',
        { command: commandInput, provider, sharedMemories: enabledMemories },
      );
      setCommandRes(resp.result);
      setLastMeta(resp.meta);
      logConversation('AI Command Center', commandInput, resp.result.directResponse || resp.result.headline);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Command execution failed.');
    } finally {
      setBusy(false);
    }
  };

  const runPlanner = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ plan: NonNullable<typeof planRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/task-planner',
        { objective: planObjective, deadlineDays: planDays, provider },
      );
      setPlanRes(resp.plan);
      setLastMeta(resp.meta);
      logConversation('AI Task Planner', planObjective, resp.plan.criticalPathSummary || resp.plan.planTitle);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Task planning failed.');
    } finally {
      setBusy(false);
    }
  };

  const runSelfEval = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ evaluation: NonNullable<typeof evalRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/self-evaluate',
        { prompt: evalPrompt, draftAnswer: evalDraft },
      );
      setEvalRes(resp.evaluation);
      setLastMeta(resp.meta);
      logConversation('AI Self-Evaluation', evalPrompt, resp.evaluation.improvedAnswer);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Self-evaluation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runKnowledgeGraph = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ graph: NonNullable<typeof graphRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/knowledge-graph',
        { domain: graphDomain },
      );
      setGraphRes(resp.graph);
      setSelectedGraphNodeId(resp.graph.nodes[0]?.id || '');
      setLastMeta(resp.meta);
      logConversation('AI Knowledge Graph', graphDomain, `${resp.graph.nodes.length} nodes mapped`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Knowledge graph generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const runResearch = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ research: NonNullable<typeof researchRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/research',
        { topic: researchTopic },
      );
      setResearchRes(resp.research);
      setLastMeta(resp.meta);
      logConversation('AI Research Assistant', researchTopic, resp.research.executiveBrief);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Research synthesis failed.');
    } finally {
      setBusy(false);
    }
  };

  const saveResearchToNotes = async () => {
    if (!researchRes) return;
    const body = [
      `## Executive Brief\n${researchRes.executiveBrief}`,
      `## Established Principles\n${researchRes.establishedPrinciples.map((x) => `- ${x}`).join('\n')}`,
      `## Testable Hypotheses\n${researchRes.testableHypotheses.map((x) => `- ${x}`).join('\n')}`,
      `## Recommended Methodology\n${researchRes.recommendedMethodology}`,
      `## Open Questions\n${researchRes.openQuestions.map((x) => `- ${x}`).join('\n')}`,
    ].join('\n\n');
    await saveNote({
      title: `Research: ${researchTopic.slice(0, 64)}`,
      subject: 'Research',
      folder: 'AI Research',
      content: body,
      tags: ['v50', 'research'],
    });
    setNotice('Research synthesis saved to your Study Notes.');
  };

  const handleDocFile = (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, or WebP document images are accepted.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Image exceeds 6 MB maximum size.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      setDocImageB64(typeof reader.result === 'string' ? reader.result : '');
      setDocImageMime(file.type);
      setDocImageName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const runDocIntel = async () => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ intel: NonNullable<typeof docRes>; meta: V50ApiMeta }>(
        '/api/v50/brain/doc-intel',
        {
          text: docText,
          imageBase64: docImageB64 || undefined,
          mimeType: docImageB64 ? docImageMime : undefined,
          provider,
        },
      );
      setDocRes(resp.intel);
      setLastMeta(resp.meta);
      logConversation('AI Document Intelligence', docImageName || docText.slice(0, 80), resp.intel.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Document intelligence extraction failed.');
    } finally {
      setBusy(false);
    }
  };

  const runCustomAgent = async () => {
    const ag = store.customAgents.find((a) => a.id === selectedAgentId);
    if (!ag) return;
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ run: NonNullable<typeof agentRunOut>; meta: V50ApiMeta }>(
        '/api/v50/brain/run-agent',
        {
          agentName: ag.name,
          systemPrompt: `${ag.role}. ${ag.systemPrompt}`,
          input: agentRunInput,
          taskProfile: ag.preferredTask,
          provider,
          sharedMemories: enabledMemories,
        },
      );
      setAgentRunOut(resp.run);
      setLastMeta(resp.meta);
      logConversation(`Agent: ${ag.name}`, agentRunInput, resp.run.output);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Agent execution failed.');
    } finally {
      setBusy(false);
    }
  };

  const executeWorkflow = async (wf: V50WorkflowRule) => {
    setBusy(true);
    setError('');
    try {
      const resp = await v50Post<{ run: NonNullable<typeof wfRunOut>; meta: V50ApiMeta }>(
        '/api/v50/brain/run-agent',
        {
          agentName: `Workflow: ${wf.name}`,
          systemPrompt: `Execute this sequential academic workflow accurately: ${wf.steps.join(' -> ')}. Trigger: ${wf.trigger}.`,
          input: `Run workflow "${wf.name}" for subject/topic: ${wfTopicInput}`,
          taskProfile: 'reasoning',
          provider,
          sharedMemories: enabledMemories,
        },
      );
      setWfRunOut(resp.run);
      setLastMeta(resp.meta);
      persistStore((prev) => ({
        ...prev,
        workflows: prev.workflows.map((item) =>
          item.id === wf.id ? { ...item, lastExecutedAt: new Date().toISOString() } : item,
        ),
      }));
      logConversation(`Workflow: ${wf.name}`, wfTopicInput, resp.run.output);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Workflow automation failed.');
    } finally {
      setBusy(false);
    }
  };

  // Compute circular coordinates for Knowledge Graph SVG
  const graphLayout = useMemo(() => {
    if (!graphRes || graphRes.nodes.length === 0) return [];
    const cx = 300;
    const cy = 165;
    const rx = 215;
    const ry = 115;
    return graphRes.nodes.map((node, i) => {
      const angle = (i / graphRes.nodes.length) * Math.PI * 2 - Math.PI / 2;
      return {
        ...node,
        x: Math.round(cx + Math.cos(angle) * rx),
        y: Math.round(cy + Math.sin(angle) * ry),
      };
    });
  }, [graphRes]);

  const selectedGraphNode = graphLayout.find((n) => n.id === selectedGraphNodeId) || graphLayout[0] || null;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-[#A1A1AA]">
            <Cpu className="w-3.5 h-3.5 text-[#FFFFFF]" />
            SCARVEX EDU AI · SCARVEX BRAIN
          </div>
          <h2 className="text-xl font-bold text-[#FFFFFF] tracking-tight mt-1">
            SCARVEX BRAIN — Intelligence &amp; Automation Suite
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-1">
            10 interconnected AI modules with user-controlled shared memory, self-evaluation, semantic knowledge graphs, and custom agent workflows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-mono text-[#A1A1AA]" htmlFor="v50-brain-provider">
            PROVIDER
          </label>
          <select
            id="v50-brain-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as typeof provider)}
            className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
          >
            <option value="auto">Auto (Optimal)</option>
            <option value="gemini_primary">Gemini Primary</option>
            <option value="gemini_fast">Gemini Fast</option>
            <option value="openai">OpenAI (If Configured)</option>
            <option value="openrouter">OpenRouter (If Configured)</option>
          </select>
          <span className="rounded-lg border border-[#292929] bg-[#181818] px-3 py-2 text-[11px] font-mono text-[#D0D0D0]">
            {enabledMemories.length} Active Memories
          </span>
        </div>
      </div>

      {/* 10-Module Navigation Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {BRAIN_TABS.map((item) => {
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
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'border-[#292929] bg-[#181818] text-[#D0D0D0] hover:border-[#52525B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className={`text-[10px] font-mono ${active ? 'text-[#000000]/70' : 'text-[#A1A1AA]'}`}>
                  {item.badge}
                </div>
                <div className="text-xs truncate">{item.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}
      {lastMeta && (
        <div className="text-[11px] font-mono text-[#A1A1AA] flex flex-wrap items-center gap-3 px-1">
          <span>MODEL: {lastMeta.model}</span>
          <span>PROVIDER: {lastMeta.providerLabel}</span>
          <span>LATENCY: {lastMeta.latencyMs}ms</span>
        </div>
      )}

      {/* #01 AI COMMAND CENTER */}
      {tab === 'command' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#01 AI Command Center</h3>
            <span className="text-[11px] font-mono text-[#A1A1AA]">
              Injects {enabledMemories.length} shared memories automatically
            </span>
          </div>
          <textarea
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            rows={3}
            placeholder="Issue an executive study, research, or robotics command..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF] placeholder:text-[#A1A1AA]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={runCommand}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50 inline-flex items-center gap-2"
          >
            <Play className="w-3.5 h-3.5" />
            {busy ? 'Orchestrating...' : 'Execute Command'}
          </button>

          {commandRes && (
            <div className="space-y-4 border-t border-[#292929] pt-4">
              <div>
                <h4 className="text-base font-bold text-[#FFFFFF]">{commandRes.headline}</h4>
                <p className="text-sm text-[#D0D0D0] whitespace-pre-wrap mt-2 leading-relaxed">
                  {commandRes.directResponse}
                </p>
              </div>
              {commandRes.routedSystems.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {commandRes.routedSystems.map((sys, idx) => (
                    <span
                      key={`${sys}-${idx}`}
                      className="rounded-lg border border-[#292929] bg-[#181818] px-2.5 py-1 text-[11px] font-mono text-[#D0D0D0]"
                    >
                      {sys}
                    </span>
                  ))}
                </div>
              )}
              {commandRes.actionSteps.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {commandRes.actionSteps.map((a, idx) => (
                    <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-3">
                      <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">{a.targetSystem}</span>
                      <p className="text-xs text-[#FFFFFF] mt-1">{a.step}</p>
                    </div>
                  ))}
                </div>
              )}
              {commandRes.confidenceNote && (
                <p className="text-xs text-[#A1A1AA] border-t border-[#292929] pt-2">
                  Confidence Note: {commandRes.confidenceNote}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* #02 AGENT MEMORY SHARING */}
      {tab === 'memory' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#02 Agent Memory Sharing</h3>
          <p className="text-xs text-[#A1A1AA]">
            Curate persistent rules and context shared across Command Center, Custom Agents, and Workflows. Toggle any memory on or off at any time.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              value={memKey}
              onChange={(e) => setMemKey(e.target.value)}
              placeholder="Memory label (e.g. Exam Format)"
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={memScope}
              onChange={(e) => setMemScope(e.target.value as V50SharedMemory['scope'])}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="Global">Global</option>
              <option value="STEM">STEM</option>
              <option value="Robotics">Robotics</option>
              <option value="Research">Research</option>
              <option value="Career">Career</option>
            </select>
            <input
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              placeholder="Instruction or preference shared with agents..."
              className="md:col-span-2 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!memKey.trim() || !memContent.trim()) return;
              persistStore((prev) => ({
                ...prev,
                sharedMemories: [
                  {
                    id: makeV50Id('sm'),
                    key: memKey.trim(),
                    scope: memScope,
                    content: memContent.trim(),
                    enabled: true,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  },
                  ...prev.sharedMemories,
                ],
              }));
              setMemKey('');
              setMemContent('');
              setNotice('Shared agent memory saved.');
            }}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Shared Memory
          </button>

          <div className="space-y-2.5 pt-2">
            {store.sharedMemories.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#FFFFFF]">{m.key}</span>
                    <span className="rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] font-mono text-[#D0D0D0]">
                      {m.scope}
                    </span>
                    <span className="text-[10px] font-mono text-[#A1A1AA]">{m.updatedAt}</span>
                  </div>
                  <p className="text-xs text-[#D0D0D0]">{m.content}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      persistStore((prev) => ({
                        ...prev,
                        sharedMemories: prev.sharedMemories.map((x) =>
                          x.id === m.id ? { ...x, enabled: !x.enabled } : x,
                        ),
                      }))
                    }
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-mono ${
                      m.enabled
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                        : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
                    }`}
                  >
                    {m.enabled ? 'ENABLED' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete memory"
                    onClick={() =>
                      persistStore((prev) => ({
                        ...prev,
                        sharedMemories: prev.sharedMemories.filter((x) => x.id !== m.id),
                      }))
                    }
                    className="rounded-lg border border-[#292929] p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #03 AI TASK PLANNER */}
      {tab === 'planner' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#03 AI Task Planner</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              value={planObjective}
              onChange={(e) => setPlanObjective(e.target.value)}
              placeholder="Project or exam objective..."
              className="md:col-span-3 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <div className="flex items-center gap-2">
              <label className="text-xs text-[#A1A1AA] whitespace-nowrap" htmlFor="v50-plan-days">
                Days:
              </label>
              <input
                id="v50-plan-days"
                type="number"
                min={1}
                max={180}
                value={planDays}
                onChange={(e) => setPlanDays(Number(e.target.value) || 7)}
                className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runPlanner}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Generating Critical Path...' : 'Build Dependency Task Plan'}
          </button>

          {planRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <h4 className="text-base font-bold text-[#FFFFFF]">{planRes.planTitle}</h4>
              <p className="text-xs text-[#D0D0D0]">{planRes.criticalPathSummary}</p>
              <div className="space-y-2">
                {planRes.tasks.map((t) => (
                  <div key={t.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-[#A1A1AA]">
                        <span>{t.id}</span>
                        <span>·</span>
                        <span>{t.day}</span>
                        <span>·</span>
                        <span className="text-[#FFFFFF]">{t.priority}</span>
                      </div>
                      <p className="text-sm font-medium text-[#FFFFFF] mt-0.5">{t.title}</p>
                      <p className="text-xs text-[#D0D0D0] mt-0.5">Deliverable: {t.deliverable}</p>
                    </div>
                    <span className="rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-1 text-xs font-mono text-[#D0D0D0] shrink-0">
                      {t.estMinutes} min
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #04 AI SELF-EVALUATION */}
      {tab === 'self_eval' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#04 AI Self-Evaluation &amp; Hallucination Audit</h3>
          <div className="space-y-3">
            <input
              value={evalPrompt}
              onChange={(e) => setEvalPrompt(e.target.value)}
              placeholder="Original question or prompt..."
              className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <textarea
              value={evalDraft}
              onChange={(e) => setEvalDraft(e.target.value)}
              rows={4}
              placeholder="Paste draft AI or student answer to rigorously audit..."
              className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={runSelfEval}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {busy ? 'Auditing Reasoning...' : 'Run Rubric Self-Evaluation'}
          </button>

          {evalRes && (
            <div className="space-y-4 border-t border-[#292929] pt-4">
              <div className="flex items-center justify-between rounded-xl border border-[#292929] bg-[#181818] p-4">
                <div>
                  <div className="text-[11px] font-mono text-[#A1A1AA]">OVERALL RIGOR SCORE</div>
                  <div className="text-2xl font-bold font-mono text-[#FFFFFF]">{evalRes.overallScore100} / 100</div>
                </div>
                <div className="text-xs text-[#D0D0D0] max-w-md">
                  {evalRes.detectedIssues.length} detected accuracy/clarity issues corrected below.
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {evalRes.rubric.map((r, idx) => (
                  <div key={idx} className="rounded-xl border border-[#292929] bg-[#181818] p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#FFFFFF]">{r.criterion}</span>
                      <span className="font-mono text-xs text-[#D0D0D0]">{r.score10}/10</span>
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1">{r.note}</p>
                  </div>
                ))}
              </div>
              {evalRes.detectedIssues.length > 0 && (
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[11px] font-mono uppercase text-[#A1A1AA]">Detected Issues</div>
                  {evalRes.detectedIssues.map((iss, idx) => (
                    <p key={idx} className="text-xs text-[#D0D0D0]">• {iss}</p>
                  ))}
                </div>
              )}
              <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4 space-y-1.5">
                <div className="text-[11px] font-mono uppercase text-[#FFFFFF]">Verified Improved Answer</div>
                <p className="text-sm text-[#FFFFFF] whitespace-pre-wrap leading-relaxed">{evalRes.improvedAnswer}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #05 AI KNOWLEDGE GRAPH */}
      {tab === 'graph' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#05 AI Semantic Knowledge Graph</h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={graphDomain}
              onChange={(e) => setGraphDomain(e.target.value)}
              placeholder="Enter domain (e.g. Quantum Mechanics, PID Control, Cellular Biology)..."
              className="flex-1 rounded-xl border border-[#292929] bg-[#181818] px-3 py-2.5 text-sm text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={runKnowledgeGraph}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Mapping Graph...' : 'Generate Graph'}
            </button>
          </div>

          {graphRes && graphLayout.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 border-t border-[#292929] pt-4">
              <div className="lg:col-span-2 rounded-xl border border-[#292929] bg-[#000000] p-3">
                <svg viewBox="0 0 600 330" className="w-full h-auto" role="img" aria-label={graphRes.title}>
                  {graphRes.edges.map((e, idx) => {
                    const a = graphLayout.find((n) => n.id === e.from);
                    const b = graphLayout.find((n) => n.id === e.to);
                    if (!a || !b) return null;
                    return (
                      <g key={idx}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#404040" strokeWidth={1.25} />
                        <text
                          x={Math.round((a.x + b.x) / 2)}
                          y={Math.round((a.y + b.y) / 2) - 4}
                          fill="#808080"
                          fontSize="8"
                          textAnchor="middle"
                        >
                          {e.relation.slice(0, 18)}
                        </text>
                      </g>
                    );
                  })}
                  {graphLayout.map((n) => {
                    const active = selectedGraphNode?.id === n.id;
                    return (
                      <g
                        key={n.id}
                        onClick={() => setSelectedGraphNodeId(n.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={n.x - 54}
                          y={n.y - 18}
                          width={108}
                          height={36}
                          rx={6}
                          fill={active ? '#FFFFFF' : '#141414'}
                          stroke={active ? '#FFFFFF' : '#808080'}
                          strokeWidth={1.5}
                        />
                        <text
                          x={n.x}
                          y={n.y + 3}
                          fill={active ? '#000000' : '#FFFFFF'}
                          fontSize="9.5"
                          fontWeight="600"
                          textAnchor="middle"
                        >
                          {n.label.slice(0, 17)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 space-y-2.5">
                <div className="text-[11px] font-mono text-[#A1A1AA] uppercase">Selected Node Inspector</div>
                {selectedGraphNode ? (
                  <>
                    <div className="text-sm font-bold text-[#FFFFFF]">{selectedGraphNode.label}</div>
                    <div className="inline-block rounded border border-[#292929] bg-[#111111] px-2 py-0.5 text-[10px] font-mono text-[#D0D0D0]">
                      {selectedGraphNode.cluster}
                    </div>
                    <p className="text-xs text-[#D0D0D0] leading-relaxed">{selectedGraphNode.detail}</p>
                    <div className="border-t border-[#292929] pt-2 space-y-1">
                      <div className="text-[10px] font-mono text-[#A1A1AA]">CONNECTIONS</div>
                      {graphRes.edges
                        .filter((e) => e.from === selectedGraphNode.id || e.to === selectedGraphNode.id)
                        .map((e, idx) => (
                          <div key={idx} className="text-[11px] text-[#D0D0D0]">
                            {e.from} → {e.to} ({e.relation})
                          </div>
                        ))}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #06 AI RESEARCH ASSISTANT */}
      {tab === 'research' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#06 AI Academic Research Assistant</h3>
          <textarea
            value={researchTopic}
            onChange={(e) => setResearchTopic(e.target.value)}
            rows={2}
            placeholder="Enter a scholarly research question..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={runResearch}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Synthesizing Research Brief...' : 'Generate Research Synthesis'}
            </button>
            {researchRes && (
              <button
                type="button"
                onClick={saveResearchToNotes}
                className="rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#222222]"
              >
                Save Brief to Study Notes
              </button>
            )}
          </div>

          {researchRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-4">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Executive Brief</div>
                <p className="text-sm text-[#FFFFFF] mt-1 leading-relaxed">{researchRes.executiveBrief}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Established Principles</div>
                  {researchRes.establishedPrinciples.map((p, i) => (
                    <p key={i} className="text-xs text-[#D0D0D0]">• {p}</p>
                  ))}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Testable Hypotheses</div>
                  {researchRes.testableHypotheses.map((h, i) => (
                    <p key={i} className="text-xs text-[#D0D0D0]">• {h}</p>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Recommended Methodology</div>
                <p className="text-xs text-[#D0D0D0] mt-1">{researchRes.recommendedMethodology}</p>
              </div>
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1">
                <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Literature Search Queries</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {researchRes.searchQueriesForLiterature.map((q, i) => (
                    <span key={i} className="rounded border border-[#292929] bg-[#111111] px-2 py-1 text-[11px] font-mono text-[#D0D0D0]">
                      {q}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #07 AI DOCUMENT INTELLIGENCE */}
      {tab === 'doc_intel' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#07 AI Document Intelligence (Text or Multimodal Page Image)</h3>
          <textarea
            value={docText}
            onChange={(e) => setDocText(e.target.value)}
            rows={4}
            placeholder="Paste lab sheet, textbook excerpt, or lecture transcript..."
            className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-sm text-[#FFFFFF]"
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleDocFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-xl border border-[#292929] bg-[#181818] px-3.5 py-2 text-xs text-[#FFFFFF] hover:border-[#FFFFFF] inline-flex items-center gap-2"
            >
              <Upload className="w-3.5 h-3.5" />
              Attach Page Image (≤ 6 MB)
            </button>
            {docImageName && (
              <span className="text-xs font-mono text-[#D0D0D0]">
                Attached: {docImageName}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setDocImageB64('');
                    setDocImageName('');
                  }}
                  className="underline ml-2 text-[#A1A1AA] hover:text-[#FFFFFF]"
                >
                  Remove
                </button>
              </span>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={runDocIntel}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50 ml-auto"
            >
              {busy ? 'Extracting Intelligence...' : 'Extract Structured Intel'}
            </button>
          </div>

          {docRes && (
            <div className="space-y-3 border-t border-[#292929] pt-4">
              <div className="flex items-center gap-2">
                <span className="rounded border border-[#FFFFFF] px-2 py-0.5 text-[10px] font-mono text-[#FFFFFF]">
                  {docRes.docType}
                </span>
              </div>
              <p className="text-sm text-[#D0D0D0]">{docRes.summary}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Key Entities</div>
                  {docRes.keyEntities.map((ent, idx) => (
                    <div key={idx} className="text-xs text-[#D0D0D0]">
                      <strong className="text-[#FFFFFF]">{ent.name}</strong> ({ent.type}) — {ent.context}
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA]">Formulas &amp; Metrics</div>
                  {docRes.extractedFormulasOrMetrics.map((f, idx) => (
                    <div key={idx} className="text-xs font-mono text-[#FFFFFF]">• {f}</div>
                  ))}
                  <div className="text-[10px] font-mono uppercase text-[#A1A1AA] pt-2">Action Items</div>
                  {docRes.actionItems.map((a, idx) => (
                    <div key={idx} className="text-xs text-[#D0D0D0]">• {a}</div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* #08 AI CONVERSATION SEARCH */}
      {tab === 'conv_search' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#08 AI Conversation &amp; Workspace Search</h3>
          <div className="relative">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-3" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search past AI commands, agent runs, and study notes..."
              className="w-full rounded-xl border border-[#292929] bg-[#181818] pl-9 pr-3 py-2.5 text-sm text-[#FFFFFF]"
            />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-[#A1A1AA]">
                AI SESSIONS ({searchHits.convMatches.length})
              </div>
              {searchHits.convMatches.map((c) => (
                <div key={c.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#A1A1AA]">
                    <span className="text-[#FFFFFF]">{c.module}</span>
                    <span>{c.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="text-xs font-medium text-[#FFFFFF]">{c.prompt}</p>
                  <p className="text-xs text-[#A1A1AA]">{c.responsePreview}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-[#A1A1AA]">
                LINKED STUDY NOTES ({searchHits.noteMatches.length})
              </div>
              {searchHits.noteMatches.slice(0, 12).map((n) => (
                <div key={n.id} className="rounded-xl border border-[#292929] bg-[#181818] p-3 space-y-1">
                  <div className="text-xs font-semibold text-[#FFFFFF]">{n.title}</div>
                  <div className="text-[10px] font-mono text-[#A1A1AA]">{n.subject} · {n.folder}</div>
                  <p className="text-xs text-[#D0D0D0] line-clamp-2">{n.content}</p>
                </div>
              ))}
              {searchHits.noteMatches.length === 0 && (
                <p className="text-xs text-[#A1A1AA]">No matching study notes found.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* #09 AI AGENT BUILDER */}
      {tab === 'agent_builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">#09 Create Custom Specialist Agent</h3>
            <input
              value={agentName}
              onChange={(e) => setAgentName(e.target.value)}
              placeholder="Agent Name (e.g. Organic Chemistry Tutor)"
              className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={agentRole}
              onChange={(e) => setAgentRole(e.target.value)}
              placeholder="Role Specialty (e.g. Reaction Mechanism Analyst)"
              className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <select
              value={agentTask}
              onChange={(e) => setAgentTask(e.target.value as V50CustomAgent['preferredTask'])}
              className="w-full rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            >
              <option value="stem">STEM &amp; Formal Reasoning</option>
              <option value="reasoning">Deep Analytical Reasoning</option>
              <option value="orchestrator">General Orchestrator</option>
              <option value="fast">Rapid Synthesis</option>
              <option value="creative">Creative &amp; Pedagogical</option>
            </select>
            <textarea
              value={agentSystem}
              onChange={(e) => setAgentSystem(e.target.value)}
              rows={3}
              placeholder="System instructions and behavioral rules..."
              className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              onClick={() => {
                if (!agentName.trim() || !agentSystem.trim()) return;
                const created: V50CustomAgent = {
                  id: makeV50Id('ag'),
                  name: agentName.trim(),
                  role: agentRole.trim() || 'Specialist Agent',
                  systemPrompt: agentSystem.trim(),
                  preferredTask: agentTask,
                };
                persistStore((prev) => ({ ...prev, customAgents: [created, ...prev.customAgents] }));
                setSelectedAgentId(created.id);
                setAgentName('');
                setAgentRole('');
                setAgentSystem('');
                setNotice(`Custom agent "${created.name}" created.`);
              }}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
            >
              Save Custom Agent
            </button>
          </div>

          <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#FFFFFF]">Execute Custom Agent</h3>
            <div className="flex flex-wrap gap-2">
              {store.customAgents.map((ag) => (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => setSelectedAgentId(ag.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs ${
                    selectedAgentId === ag.id
                      ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] font-semibold'
                      : 'border-[#292929] bg-[#181818] text-[#D0D0D0]'
                  }`}
                >
                  {ag.name}
                </button>
              ))}
            </div>
            <textarea
              value={agentRunInput}
              onChange={(e) => setAgentRunInput(e.target.value)}
              rows={3}
              className="w-full rounded-xl border border-[#292929] bg-[#181818] p-3 text-xs text-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={busy || !selectedAgentId}
              onClick={runCustomAgent}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
            >
              {busy ? 'Running Agent...' : 'Run Selected Agent'}
            </button>

            {agentRunOut && (
              <div className="rounded-xl border border-[#292929] bg-[#181818] p-3.5 space-y-2">
                <div className="text-[11px] font-mono text-[#FFFFFF]">{agentRunOut.agentName}</div>
                <p className="text-xs text-[#D0D0D0] whitespace-pre-wrap">{agentRunOut.output}</p>
                {agentRunOut.structuredSteps.map((s, idx) => (
                  <div key={idx} className="text-xs text-[#FFFFFF]">
                    {idx + 1}. {s}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* #10 AI WORKFLOW AUTOMATION */}
      {tab === 'workflows' && (
        <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FFFFFF]">#10 AI Workflow Automation Engine</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={wfTrigger}
              onChange={(e) => setWfTrigger(e.target.value)}
              placeholder="Trigger condition..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
            <input
              value={wfStepsRaw}
              onChange={(e) => setWfStepsRaw(e.target.value)}
              placeholder="Comma-separated steps..."
              className="rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              onClick={() => {
                if (!wfName.trim() || !wfStepsRaw.trim()) return;
                const steps = wfStepsRaw.split(',').map((s) => s.trim()).filter(Boolean);
                persistStore((prev) => ({
                  ...prev,
                  workflows: [
                    {
                      id: makeV50Id('wf'),
                      name: wfName.trim(),
                      trigger: wfTrigger.trim() || 'On Demand',
                      steps,
                      active: true,
                    },
                    ...prev.workflows,
                  ],
                }));
                setWfName('');
                setWfTrigger('');
                setWfStepsRaw('');
                setNotice('Workflow rule added.');
              }}
              className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
            >
              Add Workflow
            </button>
            <input
              value={wfTopicInput}
              onChange={(e) => setWfTopicInput(e.target.value)}
              placeholder="Execution target topic..."
              className="flex-1 min-w-[220px] rounded-xl border border-[#292929] bg-[#181818] px-3 py-2 text-xs text-[#FFFFFF]"
            />
          </div>

          <div className="space-y-2.5">
            {store.workflows.map((wf) => (
              <div key={wf.id} className="rounded-xl border border-[#292929] bg-[#181818] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#FFFFFF]">{wf.name}</span>
                    <span className="text-[10px] font-mono text-[#A1A1AA]">TRIGGER: {wf.trigger}</span>
                  </div>
                  <div className="text-xs text-[#D0D0D0]">{wf.steps.join(' → ')}</div>
                  {wf.lastExecutedAt && (
                    <div className="text-[10px] font-mono text-[#A1A1AA]">
                      Last run: {wf.lastExecutedAt.slice(0, 19).replace('T', ' ')}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => executeWorkflow(wf)}
                  className="rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50 shrink-0"
                >
                  {busy ? 'Executing...' : 'Run Pipeline'}
                </button>
              </div>
            ))}
          </div>

          {wfRunOut && (
            <div className="rounded-xl border border-[#FFFFFF] bg-[#181818] p-4 space-y-2">
              <div className="text-xs font-mono text-[#FFFFFF]">{wfRunOut.agentName}</div>
              <p className="text-xs text-[#D0D0D0] whitespace-pre-wrap">{wfRunOut.output}</p>
              {wfRunOut.structuredSteps.map((s, idx) => (
                <div key={idx} className="text-xs text-[#FFFFFF]">
                  Step {idx + 1}: {s}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
