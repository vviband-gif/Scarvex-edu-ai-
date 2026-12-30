import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  Award,
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Cpu,
  FlaskConical,
  Layers,
  Loader2,
  Mountain,
  NotebookPen,
  Play,
  RotateCcw,
  Ruler,
  Save,
  Search,
  Sliders,
  Sparkles,
  Star,
  Wand2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import {
  LAB_EXPERIMENTS,
  LAB_EXPERIMENT_MAP,
  LAB_SUBJECTS,
  LAB_SUBJECT_MAP,
  computeExperimentMetrics,
  getDefaultParams,
} from '../../lib/lab3dCatalog';
import {
  createDefaultWorkbench,
  evaluateArduinoWorkbench,
} from '../../lib/arduinoSimulator';
import {
  createEmptyLabAnalytics,
  generateLabExperimentApi,
  listLabReports,
  listLabSessions,
  loadLabAnalytics,
  makeLabId,
  saveLabAnalytics,
  saveLabSession,
} from '../../lib/lab3dStore';
import {
  Lab3DViewport,
  LabLiveChart,
  type Lab3DViewportHandle,
} from './Lab3DViewport';
import { Lab3DElectronicsPanel } from './Lab3DElectronicsPanel';
import { Lab3DAiAssistantPanel } from './Lab3DAiAssistantPanel';
import { Lab3DPracticalNotebookView } from './Lab3DPracticalNotebookView';
import { Lab3DModelLibraryView } from './Lab3DModelLibraryView';
import { Lab3DAiModelStudio } from './Lab3DAiModelStudio';
import { EnvironmentEngineView } from './EnvironmentEngineView';
import { ScultaCadView } from './ScultaCadView';
import { Lab3DDashboardAiPanel } from './Lab3DDashboardAiPanel';
import { RealisticHeart3DView } from './RealisticHeart3DView';
import {
  generateScultaFromPrompt,
  type ScultaEvalResponse,
  type ScultaUnit,
} from '../../lib/scultaClient';
import type {
  ElectronicsWorkbenchState,
  LabDifficulty,
  LabExperimentDefinition,
  LabPracticalReport,
  LabSavedSession,
  LabSubjectId,
  LabUserAnalytics,
} from '../../types/lab3d';

type WorkspaceTab = 'dashboard' | 'lab' | 'ai_studio' | 'env_engine' | 'sculta_cad' | 'models' | 'notebook';
type InspectorTab = 'controls' | 'electronics' | 'assistant';
type StudyGuideTab = 'procedure' | 'theory' | 'viva';

interface AiMissionBanner {
  customTitle: string;
  explanation: string;
  learningObjective: string;
  guidedSteps: string[];
  safetyNotice?: string;
}

interface Lab3DWorkspaceViewProps {
  initialSubject?: LabSubjectId | null;
  onConsumeInitialSubject?: () => void;
}

const GENERATOR_EXAMPLES = [
  'Simulate projectile motion on Mars gravity at 45 degrees',
  'Show a 3D beating human heart at 110 BPM during exercise',
  'Program an ultrasonic obstacle-avoiding robotics rover',
  'Visualize a 3D acid-base titration curve near equivalence point',
];

const MODEL_GENERATOR_EXAMPLES = [
  '20-tooth steel spur gear with wide collar hub and 8mm bore',
  'Hollow aluminum sensor housing with 4 mounting ears',
  'Bolted titanium pipe flange with 6 radial holes',
  'Beveled robotics camera bracket with cable slot',
];

export function Lab3DWorkspaceView({
  initialSubject,
  onConsumeInitialSubject,
}: Lab3DWorkspaceViewProps) {
  const { user, isGuest, studentClass, awardXp } = useStudy();
  const uid = !isGuest && user ? user.uid : null;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [selectedSubject, setSelectedSubject] = useState<LabSubjectId | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<LabDifficulty | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Active 3D Lab State
  const [activeExperimentId, setActiveExperimentId] = useState<string>('phys_projectile');
  const activeExperiment: LabExperimentDefinition = useMemo(
    () => LAB_EXPERIMENT_MAP[activeExperimentId] || LAB_EXPERIMENTS[0],
    [activeExperimentId],
  );

  const [params, setParams] = useState<Record<string, number>>(() =>
    getDefaultParams(LAB_EXPERIMENTS[0]),
  );
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [simTime, setSimTime] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('controls');
  const [guideTab, setGuideTab] = useState<StudyGuideTab>('procedure');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [latestScreenshot, setLatestScreenshot] = useState<string | null>(null);
  const [aiMission, setAiMission] = useState<AiMissionBanner | null>(null);

  // Electronics & Robotics Workbench State
  const [workbench, setWorkbench] = useState<ElectronicsWorkbenchState>(() =>
    createDefaultWorkbench(false),
  );
  const [mcuRunning, setMcuRunning] = useState(true);

  // AI Experiment / 3D Model Generator Bar State
  const [genMode, setGenMode] = useState<'sim' | 'model'>('sim');
  const [genPrompt, setGenPrompt] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [dashboardAiModel, setDashboardAiModel] = useState<{
    label: string;
    description: string;
    code: string;
    unit: ScultaUnit;
    result: ScultaEvalResponse;
  } | null>(null);
  const [scultaHandoff, setScultaHandoff] = useState<{
    code: string;
    unit: ScultaUnit;
    filename: string;
    nonce: number;
  } | null>(null);

  // Persistence State (Firestore + Local Fallback)
  const [reports, setReports] = useState<LabPracticalReport[]>([]);
  const [sessions, setSessions] = useState<LabSavedSession[]>([]);
  const [analytics, setAnalytics] = useState<LabUserAnalytics>(() =>
    createEmptyLabAnalytics(uid || 'guest'),
  );
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const viewportRef = useRef<Lab3DViewportHandle | null>(null);
  const labEnterTimeRef = useRef<number>(Date.now());

  // Load persisted reports, sessions & analytics
  useEffect(() => {
    let active = true;
    void (async () => {
      const [loadedReports, loadedSessions, loadedAnalytics] = await Promise.all([
        listLabReports(uid),
        listLabSessions(uid),
        loadLabAnalytics(uid),
      ]);
      if (!active) return;
      setReports(loadedReports);
      setSessions(loadedSessions);
      setAnalytics(loadedAnalytics);
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  // Honor deep-link subject from Homepage Dashboard 4 quick-launch cards
  useEffect(() => {
    if (!initialSubject) return;
    const firstExp = LAB_EXPERIMENTS.find((e) => e.subject === initialSubject);
    setSelectedSubject(initialSubject);
    if (firstExp) {
      launchExperiment(firstExp.id);
    }
    onConsumeInitialSubject?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubject]);

  const isCircuitLab =
    activeExperiment.subject === 'electronics' || activeExperiment.subject === 'robotics';

  // Live deterministic Arduino/Electronics runtime state
  const arduinoRuntime = useMemo(() => {
    const overrideServo =
      activeExperiment.sceneFamily === 'robotics_rover_arm'
        ? params.armAngle
        : params.servoAngle;
    const overrideRes =
      activeExperiment.sceneFamily === 'electronics_breadboard'
        ? params.resistance
        : undefined;
    return evaluateArduinoWorkbench(
      workbench,
      mcuRunning && playing,
      simTime,
      overrideServo,
      overrideRes,
    );
  }, [workbench, mcuRunning, playing, simTime, activeExperiment.sceneFamily, params]);

  // Live scientific telemetry & graph curve
  const { metrics, graph } = useMemo(
    () => computeExperimentMetrics(activeExperiment.id, params, simTime),
    [activeExperiment.id, params, simTime],
  );

  // Sync electronics sliders with workbench smoothly when user drags standard controls
  const handleParamChange = (key: string, value: number) => {
    setParams((prev) => ({ ...prev, [key]: value }));
    if (activeExperiment.sceneFamily === 'electronics_breadboard') {
      if (key === 'voltage') {
        setWorkbench((w) => ({ ...w, supplyVoltage: value }));
      } else if (key === 'resistance') {
        setWorkbench((w) => ({
          ...w,
          components: w.components.map((c) =>
            c.kind === 'resistor' ? { ...c, resistanceOhms: value, label: `${value}Ω Limiter` } : c,
          ),
        }));
      }
    } else if (activeExperiment.sceneFamily === 'robotics_rover_arm') {
      if (key === 'obstacleDist') {
        setWorkbench((w) => ({ ...w, obstacleDistanceCm: value }));
      }
    }
  };

  const launchExperiment = (
    expId: string,
    overrideParams?: Record<string, number>,
    mission?: AiMissionBanner | null,
  ) => {
    const exp = LAB_EXPERIMENT_MAP[expId];
    if (!exp) return;

    setActiveExperimentId(exp.id);
    const defaults = getDefaultParams(exp);
    const merged = overrideParams ? { ...defaults, ...overrideParams } : defaults;
    setParams(merged);
    setPlaying(true);
    setSimTime(0);
    setAiMission(mission ?? null);
    labEnterTimeRef.current = Date.now();

    if (exp.subject === 'electronics' || exp.subject === 'robotics') {
      setWorkbench(createDefaultWorkbench(exp.subject === 'robotics'));
      setMcuRunning(true);
      setInspectorTab('electronics');
    } else {
      setInspectorTab('controls');
    }

    setActiveTab('lab');

    // Update analytics (subjectsExplored + totalSimRuns)
    setAnalytics((prev) => {
      const next: LabUserAnalytics = {
        ...prev,
        subjectsExplored: Array.from(new Set([...prev.subjectsExplored, exp.subject])),
        totalSimRuns: prev.totalSimRuns + 1,
        updatedAtMs: Date.now(),
      };
      void saveLabAnalytics(uid, next);
      return next;
    });
  };

  const handleGenerateExperiment = async (promptInput?: string) => {
    const text = (promptInput ?? genPrompt).trim();
    if (!text || genLoading) return;
    setGenLoading(true);
    setGenError(null);
    try {
      if (genMode === 'model') {
        const res = await generateScultaFromPrompt({
          prompt: text,
          unit: 'mm',
          view: 'iso',
          mode: 'shaded',
          strict: false,
        });
        setGenPrompt(text);
        setDashboardAiModel({
          label: text.slice(0, 48),
          description: res.repaired
            ? 'Generated by Gemini + auto-repaired by sculta-3d'
            : 'Generated watertight CAD model via Gemini + sculta-3d',
          code: res.code,
          unit: res.unit,
          result: res,
        });
      } else {
        const res = await generateLabExperimentApi(text);
        setGenPrompt(text);
        launchExperiment(res.experimentId, res.params, {
          customTitle: res.customTitle,
          explanation: res.explanation,
          learningObjective: res.learningObjective,
          guidedSteps: res.guidedSteps || [],
          safetyNotice: res.safetyNotice,
        });
      }
    } catch (err) {
      setGenError(
        err instanceof Error
          ? err.message
          : genMode === 'model'
            ? 'Could not generate 3D CAD model.'
            : 'Could not generate experiment.',
      );
    } finally {
      setGenLoading(false);
    }
  };

  const favoriteIds = useMemo(
    () => new Set(sessions.filter((s) => s.favorite).map((s) => s.experimentId)),
    [sessions],
  );

  const isCurrentFavorite = favoriteIds.has(activeExperiment.id);
  const isCurrentCompleted = analytics.completedExperimentIds.includes(activeExperiment.id);

  const handleToggleFavorite = async (exp: LabExperimentDefinition) => {
    const existing = sessions.find((s) => s.experimentId === exp.id);
    const nextSession: LabSavedSession = {
      id: existing?.id || makeLabId('labsess'),
      ownerId: uid || 'guest',
      experimentId: exp.id,
      title: exp.title,
      subject: exp.subject,
      params: exp.id === activeExperiment.id ? params : existing?.params || getDefaultParams(exp),
      favorite: !(existing?.favorite ?? false),
      notes: existing?.notes || '',
      durationSec: existing?.durationSec || 0,
      lastOpenedAtMs: Date.now(),
    };
    const saved = await saveLabSession(uid, nextSession);
    setSessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
  };

  const handleSaveSession = async () => {
    const elapsedSec = Math.max(10, Math.round((Date.now() - labEnterTimeRef.current) / 1000));
    const existing = sessions.find((s) => s.experimentId === activeExperiment.id);
    const saved = await saveLabSession(uid, {
      id: existing?.id || makeLabId('labsess'),
      ownerId: uid || 'guest',
      experimentId: activeExperiment.id,
      title: aiMission?.customTitle || activeExperiment.title,
      subject: activeExperiment.subject,
      params,
      favorite: existing?.favorite ?? false,
      notes: existing?.notes || '',
      durationSec: (existing?.durationSec || 0) + elapsedSec,
      lastOpenedAtMs: Date.now(),
    });
    setSessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
    setSaveFeedback('Session saved to cloud');
    setTimeout(() => setSaveFeedback(null), 2200);
  };

  const handleMarkComplete = async () => {
    const alreadyDone = analytics.completedExperimentIds.includes(activeExperiment.id);
    const elapsedSec = Math.max(30, Math.round((Date.now() - labEnterTimeRef.current) / 1000));
    const next: LabUserAnalytics = {
      ...analytics,
      completedExperimentIds: Array.from(
        new Set([...analytics.completedExperimentIds, activeExperiment.id]),
      ),
      subjectsExplored: Array.from(
        new Set([...analytics.subjectsExplored, activeExperiment.subject]),
      ),
      totalTimeSec: analytics.totalTimeSec + elapsedSec,
      updatedAtMs: Date.now(),
    };
    setAnalytics(next);
    await saveLabAnalytics(uid, next);
    if (!alreadyDone) {
      void awardXp(35, {
        lessonCompleted: true,
        reason: `Completed 3D Lab: ${activeExperiment.title}`,
      });
      setSaveFeedback('Experiment Completed! +35 XP');
    } else {
      setSaveFeedback('Completion progress synced');
    }
    setTimeout(() => setSaveFeedback(null), 2600);
  };

  const handleCaptureToNotebook = () => {
    const shot = viewportRef.current?.captureScreenshot() || null;
    if (shot) setLatestScreenshot(shot);
    setActiveTab('notebook');
  };

  const filteredExperiments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LAB_EXPERIMENTS.filter((exp) => {
      if (selectedSubject !== 'all' && exp.subject !== selectedSubject) return false;
      if (difficultyFilter !== 'all' && exp.difficulty !== difficultyFilter) return false;
      if (favoritesOnly && !favoriteIds.has(exp.id)) return false;
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.tagline.toLowerCase().includes(q) ||
        exp.formula.toLowerCase().includes(q) ||
        exp.subject.toLowerCase().includes(q)
      );
    });
  }, [selectedSubject, difficultyFilter, favoritesOnly, searchQuery, favoriteIds]);

  const subjectExperiments = useMemo(
    () => LAB_EXPERIMENTS.filter((e) => e.subject === activeExperiment.subject),
    [activeExperiment.subject],
  );

  return (
    <div className="space-y-5 pb-8">
      {/* Top Workspace Header */}
      <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0">
              <Atom className="w-5 h-5 text-[var(--text)]" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--text)]">
                  SCARVEX 3D Lab
                </h1>
                <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-mono uppercase tracking-[0.06em] bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] tabular-nums">
                  10 Labs · {LAB_EXPERIMENTS.length} Sims
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Real-time Three.js simulations, Arduino &amp; Robotics workbench, and practical notebook.
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs — Sharp Blue Underline Active Indicator */}
        <div className="flex items-center gap-1 border-b border-[var(--border)] overflow-x-auto max-w-full -mb-5 pb-0">
          {[
            { id: 'dashboard' as const, label: 'Lab Dashboard', icon: Compass },
            { id: 'lab' as const, label: 'Active 3D Lab', icon: FlaskConical },
            { id: 'ai_studio' as const, label: 'AI 3D Studio', icon: Sparkles },
            { id: 'env_engine' as const, label: 'Environment Engine', icon: Mountain },
            { id: 'sculta_cad' as const, label: 'Sculta CAD', icon: Ruler },
            { id: 'models' as const, label: '3D Model Library', icon: Layers },
            { id: 'notebook' as const, label: `Practical Notebook (${reports.length})`, icon: NotebookPen },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border-b-2 -mb-px ${
                  active
                    ? 'text-[var(--text)] border-[var(--accent)]'
                    : 'text-[var(--text-muted)] border-transparent hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: LAB DASHBOARD                                               */}
      {/* ================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="space-y-5">
          {/* AI Experiment & 3D Model Generator Bar */}
          <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
                <h2 className="text-[13px] font-semibold text-[var(--text)]">
                  3D Lab AI Generator
                </h2>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-[7px] bg-[var(--surface)] border border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setGenMode('sim')}
                  className={`px-2.5 py-1 rounded-[5px] text-[11px] font-medium transition-colors ${
                    genMode === 'sim'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Configure Simulation
                </button>
                <button
                  type="button"
                  onClick={() => setGenMode('model')}
                  className={`px-2.5 py-1 rounded-[5px] text-[11px] font-medium transition-colors ${
                    genMode === 'model'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  Generate 3D Model (Sculta AI)
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleGenerateExperiment();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                placeholder={
                  genMode === 'model'
                    ? 'e.g. "Hollow aluminum sensor enclosure with 4 corner bolt holes"'
                    : 'e.g. "Projectile motion on Mars at 45 degrees"'
                }
                className="flex-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
              <button
                type="submit"
                disabled={genLoading || !genPrompt.trim()}
                className="studio-btn-primary px-4 py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
              >
                {genLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
                {genLoading
                  ? genMode === 'model'
                    ? 'Generating 3D...'
                    : 'Configuring...'
                  : genMode === 'model'
                    ? 'Generate 3D Model'
                    : 'Generate Lab'}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {(genMode === 'model' ? MODEL_GENERATOR_EXAMPLES : GENERATOR_EXAMPLES).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  disabled={genLoading}
                  onClick={() => void handleGenerateExperiment(ex)}
                  className="px-2.5 py-1 rounded-[4px] bg-[var(--surface)] border border-[var(--border)] text-[11px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)] transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>

            {genError && (
              <div className="rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text)]">
                {genError}
              </div>
            )}
          </div>

          {/* Remade Demo 3D Models Showcase + Live Dashboard AI Assistant */}
          <Lab3DDashboardAiPanel
            studentClass={studentClass}
            completedCount={analytics.completedExperimentIds.length}
            totalExperiments={LAB_EXPERIMENTS.length}
            subjectsExplored={analytics.subjectsExplored}
            reportsSaved={Math.max(reports.length, analytics.reportsSaved)}
            totalSimRuns={analytics.totalSimRuns}
            externalGenerated={dashboardAiModel}
            onOpenInScultaCad={({ code, unit, filename }) => {
              setScultaHandoff({ code, unit, filename, nonce: Date.now() });
              setActiveTab('sculta_cad');
            }}
          />

          {/* Analytics Progress Strip — Flat Hairline Dividers */}
          <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[var(--border)]">
            <div className="p-4">
              <p className="studio-eyebrow">Completed</p>
              <p className="text-xl font-semibold font-mono text-[var(--text)] mt-1 tabular-nums">
                {analytics.completedExperimentIds.length}
                <span className="text-xs font-normal text-[var(--text-dim)]">
                  {' '}
                  / {LAB_EXPERIMENTS.length}
                </span>
              </p>
            </div>
            <div className="p-4">
              <p className="studio-eyebrow">Laboratories</p>
              <p className="text-xl font-semibold font-mono text-[var(--text)] mt-1 tabular-nums">
                {analytics.subjectsExplored.length}
                <span className="text-xs font-normal text-[var(--text-dim)]"> / 10</span>
              </p>
            </div>
            <div className="p-4">
              <p className="studio-eyebrow">Saved Reports</p>
              <p className="text-xl font-semibold font-mono text-[var(--text)] mt-1 tabular-nums">
                {Math.max(reports.length, analytics.reportsSaved)}
              </p>
            </div>
            <div className="p-4">
              <p className="studio-eyebrow">Simulation Runs</p>
              <p className="text-xl font-semibold font-mono text-[var(--text)] mt-1 tabular-nums">
                {analytics.totalSimRuns}
              </p>
            </div>
          </div>

          {/* 10 Interactive Laboratories Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="studio-eyebrow">10 Interactive 3D Laboratories</h2>
              {selectedSubject !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedSubject('all')}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Show all 10
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {LAB_SUBJECTS.map((subj, idx) => {
                const count = LAB_EXPERIMENTS.filter((e) => e.subject === subj.id).length;
                const active = selectedSubject === subj.id;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() =>
                      setSelectedSubject((prev) => (prev === subj.id ? 'all' : subj.id))
                    }
                    className={`text-left rounded-[10px] border p-4 transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--card-hover)]'
                        : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[var(--text-dim)] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                        {count} {count === 1 ? 'sim' : 'sims'}
                      </span>
                    </div>
                    <h3 className="text-[13px] font-semibold text-[var(--text)] mt-2">
                      {subj.name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2">
                      {subj.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter & Search Bar for All 34 Experiments */}
          <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search experiments, formulas, Arduino, DNA, optics..."
                  className="w-full rounded-[6px] bg-[var(--surface)] border border-[var(--border)] pl-9 pr-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value as LabDifficulty | 'all')}
                  className="rounded-[6px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                >
                  <option value="all">All Difficulties</option>
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>

                <button
                  type="button"
                  onClick={() => setFavoritesOnly((f) => !f)}
                  className={`px-3 py-2 rounded-[6px] border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    favoritesOnly
                      ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Favorites
                </button>
              </div>
            </div>

            {/* Experiment Cards Grid — Numbered 01..34 */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredExperiments.map((exp, idx) => {
                const subj = LAB_SUBJECT_MAP[exp.subject];
                const fav = favoriteIds.has(exp.id);
                const done = analytics.completedExperimentIds.includes(exp.id);
                return (
                  <div
                    key={exp.id}
                    className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-medium text-[var(--text-dim)] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="px-2 py-0.5 rounded-[4px] border border-[var(--border)] bg-[var(--card)] text-[10px] font-mono uppercase tracking-[0.04em] text-[var(--text-muted)]">
                            {subj.shortName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {done && (
                            <span
                              title="Completed"
                              className="text-[var(--accent)] inline-flex items-center"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleToggleFavorite(exp)}
                            className={`p-1 rounded-[4px] transition-colors ${
                              fav ? 'text-[var(--accent)]' : 'text-[var(--text-dim)] hover:text-[var(--text)]'
                            }`}
                            title={fav ? 'Remove favorite' : 'Favorite experiment'}
                          >
                            <Star className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-[13px] font-semibold text-[var(--text)] leading-snug">
                          {exp.title}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2">
                          {exp.tagline}
                        </p>
                      </div>

                      <div className="rounded-[6px] bg-[var(--card)] border border-[var(--border)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text)] truncate tabular-nums">
                        {exp.formula}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
                      <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>{exp.difficulty}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {exp.durationMin}m
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => launchExperiment(exp.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#E4E4E7]"
                      >
                        <Play className="w-3 h-3" />
                        Launch 3D
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredExperiments.length === 0 && (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                No experiments matched your filter. Try clearing the search or selecting another laboratory.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ACTIVE 3D LAB WORKBENCH                                    */}
      {/* ================================================================= */}
      {activeTab === 'lab' && (
        <div className="space-y-3">
          {/* AI Generated Mission Banner (when launched via AI Experiment Generator) */}
          {aiMission && (
            <div className="rounded-2xl bg-[#181818] border border-[#808080] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[#FFFFFF]">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Configured Experiment
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {aiMission.customTitle}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">{aiMission.explanation}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAiMission(null)}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {aiMission.guidedSteps.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {aiMission.guidedSteps.map((st, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-primary)]"
                    >
                      {idx + 1}. {st}
                    </span>
                  ))}
                </div>
              )}
              {aiMission.safetyNotice && (
                <p className="text-[11px] text-[#FFFFFF] font-medium">{aiMission.safetyNotice}</p>
              )}
            </div>
          )}

          {/* Virtual Lab Simulation & Safety Notice */}
          <div className="rounded-xl bg-[var(--surface)] border border-[var(--border)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span>
              <strong className="text-[var(--text)]">Virtual Simulation Notice:</strong>{' '}
              Simulated 3D laboratory for educational learning — not a physical experiment.
              {activeExperiment.subject === 'chemistry' &&
                ' In a real chemistry lab, always wear safety goggles, gloves, and follow fume-hood rules.'}
              {(activeExperiment.subject === 'electronics' ||
                activeExperiment.subject === 'robotics') &&
                ' Low-voltage simulation only. Never test mains AC wiring without a qualified supervisor.'}
              {activeExperiment.subject === 'biology' &&
                ' Virtual specimen view only — observe biosafety hygiene in real laboratories.'}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              {activeExperiment.difficulty} · Safe Sandbox
            </span>
          </div>

          {/* Active Lab Top Action Strip */}
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((o) => !o)}
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                title={sidebarOpen ? 'Hide lab selector' : 'Show lab selector'}
              >
                {sidebarOpen ? (
                  <ChevronLeft className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      LAB_SUBJECT_MAP[activeExperiment.subject].badgeColor
                    }`}
                  >
                    {LAB_SUBJECT_MAP[activeExperiment.subject].shortName}
                  </span>
                  <span className="text-[11px] font-mono text-[#FFFFFF] truncate hidden sm:inline">
                    {activeExperiment.formula}
                  </span>
                </div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                  {activeExperiment.title}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {saveFeedback && (
                <span className="text-xs font-medium text-[#D0D0D0] mr-1">{saveFeedback}</span>
              )}
              <button
                type="button"
                onClick={() => void handleToggleFavorite(activeExperiment)}
                className={`p-2 rounded-lg border text-xs ${
                  isCurrentFavorite
                    ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                }`}
                title="Favorite experiment"
              >
                <Star className={`w-3.5 h-3.5 ${isCurrentFavorite ? 'fill-[#FFFFFF]' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => void handleSaveSession()}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={handleCaptureToNotebook}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] hover:border-[#FFFFFF] inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Log to Notebook
              </button>
              <button
                type="button"
                onClick={() => void handleMarkComplete()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  isCurrentCompleted
                    ? 'bg-[#222222] border border-[#292929] text-[#FFFFFF]'
                    : 'bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7]'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                {isCurrentCompleted ? 'Completed' : 'Complete (+35 XP)'}
              </button>
            </div>
          </div>

          {/* 3-Pane Responsive Interactive Lab Workbench */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT PANE: Quick Subject & Experiment Switcher */}
            {sidebarOpen && (
              <div className="xl:col-span-2 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-3">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Laboratory
                  </label>
                  <select
                    value={activeExperiment.subject}
                    onChange={(e) => {
                      const nextSubj = e.target.value as LabSubjectId;
                      const first = LAB_EXPERIMENTS.find((x) => x.subject === nextSubj);
                      if (first) launchExperiment(first.id);
                    }}
                    className="w-full rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                  >
                    {LAB_SUBJECTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
                  {subjectExperiments.map((exp) => {
                    const active = exp.id === activeExperiment.id;
                    return (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() => launchExperiment(exp.id)}
                        className={`w-full text-left rounded-xl p-2.5 border transition-colors ${
                          active
                            ? 'border-[#FFFFFF] bg-[#181818] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                        }`}
                      >
                        <p className="text-xs font-semibold leading-snug">{exp.title}</p>
                        <p className="text-[10px] font-mono text-[var(--text-muted)] mt-1">
                          {exp.difficulty} · {exp.durationMin}m
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* CENTER PANE: 3D Three.js Stage + Live Telemetry + Graph + Theory */}
            <div className={`${sidebarOpen ? 'xl:col-span-6' : 'xl:col-span-8'} space-y-3`}>
              <div className="rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[#111111]">
                {activeExperiment.sceneFamily === 'biology_anatomy_heart' ? (
                  <RealisticHeart3DView
                    initialBpm={Number(params.heartRateBpm ?? 72)}
                    onBpmChange={(nextBpm) =>
                      setParams((prev) => ({ ...prev, heartRateBpm: nextBpm }))
                    }
                    title={activeExperiment.title}
                  />
                ) : (
                  <Lab3DViewport
                    ref={viewportRef}
                    sceneFamily={activeExperiment.sceneFamily}
                    experimentTitle={activeExperiment.title}
                    params={params}
                    arduinoState={isCircuitLab ? arduinoRuntime : undefined}
                    playing={playing}
                    speed={speed}
                    metrics={metrics}
                    onTogglePlay={() => setPlaying((p) => !p)}
                    onReset={() => {
                      setSimTime(0);
                      setParams(getDefaultParams(activeExperiment));
                    }}
                    onStep={() => setSimTime((t) => t + 0.25)}
                    onSpeedChange={setSpeed}
                    onSimTimeTick={setSimTime}
                    onScreenshot={(url) => {
                      setLatestScreenshot(url);
                      setSaveFeedback('3D snapshot captured!');
                      setTimeout(() => setSaveFeedback(null), 2000);
                    }}
                  />
                )}
              </div>

              {/* Live Measured Telemetry Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {metrics.map((m) => (
                  <div
                    key={m.key}
                    className={`rounded-xl border px-3 py-2.5 ${
                      m.status === 'warning'
                        ? 'bg-[#181818] border-[#292929]'
                        : m.status === 'elevated'
                          ? 'bg-[#181818] border-[#292929]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-hairline)]'
                    }`}
                  >
                    <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] truncate">
                      {m.label}
                    </p>
                    <p className="text-sm font-bold font-mono text-[var(--text-primary)] mt-0.5 truncate">
                      {m.value}
                      {m.unit ? (
                        <span className="text-[11px] font-normal text-[var(--text-muted)] ml-1">
                          {m.unit}
                        </span>
                      ) : null}
                    </p>
                  </div>
                ))}
              </div>

              {/* Real-Time Data Graph */}
              <LabLiveChart series={graph} />

              {/* Procedure / Theory / Viva Reference Deck */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
                <div className="flex items-center gap-1 border-b border-[var(--border-hairline)] pb-2">
                  {[
                    { id: 'procedure' as const, label: 'Guided Procedure' },
                    { id: 'theory' as const, label: 'Theory & Formula' },
                    { id: 'viva' as const, label: `Viva Q&A (${activeExperiment.vivaQuestions.length})` },
                  ].map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGuideTab(g.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        guideTab === g.id
                          ? 'bg-[#222222] text-[#FFFFFF]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                {guideTab === 'procedure' && (
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">Objective:</strong>{' '}
                      {activeExperiment.objective}
                    </p>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--text-secondary)]">
                      {activeExperiment.procedure.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {guideTab === 'theory' && (
                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-[#181818] border border-[#292929] px-3 py-2 font-mono text-xs text-[#FFFFFF]">
                      {activeExperiment.formula}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {activeExperiment.theory}
                    </p>
                    {activeExperiment.safetyNote && (
                      <p className="text-xs text-[#FFFFFF] bg-[#181818] border border-[#292929] rounded-lg px-3 py-2">
                        {activeExperiment.safetyNote}
                      </p>
                    )}
                  </div>
                )}

                {guideTab === 'viva' && (
                  <div className="space-y-2">
                    {activeExperiment.vivaQuestions.map((vq, idx) => (
                      <details
                        key={idx}
                        className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 text-xs"
                      >
                        <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
                          Q{idx + 1}. {vq.question}
                        </summary>
                        <p className="mt-2 text-[var(--text-secondary)] leading-relaxed">
                          {vq.answer}
                        </p>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANE: Docked Inspector (Controls | Electronics/Arduino | AI Tutor) */}
            <div className="xl:col-span-4 space-y-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setInspectorTab('controls')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    inspectorTab === 'controls'
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Controls
                </button>

                {isCircuitLab && (
                  <button
                    type="button"
                    onClick={() => setInspectorTab('electronics')}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      inspectorTab === 'electronics'
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    Arduino Lab
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setInspectorTab('assistant')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    inspectorTab === 'assistant'
                      ? 'bg-[#FFFFFF] text-[#000000]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  AI Tutor
                </button>
              </div>

              {/* INSPECTOR 1: EXPERIMENT VARIABLES & SLIDERS */}
              {inspectorTab === 'controls' && (
                <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#FFFFFF]" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                        Experiment Parameters
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setParams(getDefaultParams(activeExperiment))}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Defaults
                    </button>
                  </div>

                  <div className="space-y-3.5">
                    {activeExperiment.parameters.map((p) => {
                      const val = params[p.key] ?? p.defaultValue;
                      return (
                        <div key={p.key} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-[var(--text-primary)]">
                              {p.label}
                            </span>
                            <span className="font-mono text-[#FFFFFF]">
                              {p.options
                                ? p.options.find((o) => o.value === val)?.label || val
                                : `${val}${p.unit ? ` ${p.unit}` : ''}`}
                            </span>
                          </div>

                          {p.options ? (
                            <div className="grid grid-cols-2 gap-1.5">
                              {p.options.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => handleParamChange(p.key, opt.value)}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                                    val === opt.value
                                      ? 'border-[#FFFFFF] bg-[#222222] text-[var(--text-primary)]'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <input
                              type="range"
                              min={p.min}
                              max={p.max}
                              step={p.step}
                              value={val}
                              onChange={(e) => handleParamChange(p.key, Number(e.target.value))}
                              className="w-full accent-[#D0D0D0]"
                            />
                          )}

                          {p.description && (
                            <p className="text-[10px] text-[var(--text-muted)]">{p.description}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Inspectable 3D Parts Legend */}
                  {activeExperiment.inspectableParts.length > 0 && (
                    <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                      <p className="text-[10px] uppercase tracking-wider font-mono text-[var(--text-muted)]">
                        Clickable 3D Apparatus Parts
                      </p>
                      <div className="space-y-1.5">
                        {activeExperiment.inspectableParts.map((part) => (
                          <div
                            key={part.id}
                            className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--text-primary)]">
                                {part.name}
                              </span>
                              <span className="text-[10px] font-mono text-[#FFFFFF]">
                                {part.role}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {part.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* INSPECTOR 2: ELECTRONICS & ROBOTICS ARDUINO WORKBENCH */}
              {inspectorTab === 'electronics' && isCircuitLab && (
                <Lab3DElectronicsPanel
                  workbench={workbench}
                  runtime={arduinoRuntime}
                  isRobotics={activeExperiment.subject === 'robotics'}
                  onChangeWorkbench={setWorkbench}
                  onToggleRun={() => setMcuRunning((r) => !r)}
                  onCircuitBuilt={() => {
                    setAnalytics((prev) => {
                      const next = {
                        ...prev,
                        circuitsBuilt: prev.circuitsBuilt + 1,
                        updatedAtMs: Date.now(),
                      };
                      void saveLabAnalytics(uid, next);
                      return next;
                    });
                  }}
                />
              )}

              {/* INSPECTOR 3: SCARVEX AI LAB ASSISTANT */}
              {inspectorTab === 'assistant' && (
                <Lab3DAiAssistantPanel
                  experiment={activeExperiment}
                  params={params}
                  metrics={metrics}
                  circuitCode={isCircuitLab ? workbench.code : undefined}
                  studentClass={studentClass}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2B: AI 3D MODEL STUDIO (TEXT / TOPIC / PDF / IMAGE TO 3D + EXPORT) */}
      {activeTab === 'ai_studio' && <Lab3DAiModelStudio />}

      {/* TAB 2C: PROCEDURAL 3D ENVIRONMENT ENGINE */}
      {activeTab === 'env_engine' && <EnvironmentEngineView />}

      {/* TAB 2D: SCULTA-3D PARAMETRIC CAD ENGINE */}
      {activeTab === 'sculta_cad' && (
        <ScultaCadView
          key={scultaHandoff?.nonce || 'default'}
          initialCode={scultaHandoff?.code}
          initialUnit={scultaHandoff?.unit}
          initialFilename={scultaHandoff?.filename}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 3: 3D SCIENTIFIC MODEL LIBRARY                                */}
      {/* ================================================================= */}
      {activeTab === 'models' && (
        <Lab3DModelLibraryView
          onLaunchExperiment={(id) => launchExperiment(id)}
          onOpenAiStudio={() => setActiveTab('ai_studio')}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 4: VIRTUAL PRACTICAL NOTEBOOK                                 */}
      {/* ================================================================= */}
      {activeTab === 'notebook' && (
        <Lab3DPracticalNotebookView
          uid={uid}
          reports={reports}
          activeExperiment={activeExperiment}
          activeParams={params}
          activeMetrics={metrics}
          latestScreenshot={latestScreenshot}
          onReportsChange={(next) => {
            setReports(next);
            setAnalytics((prev) => {
              const updated = {
                ...prev,
                reportsSaved: next.length,
                updatedAtMs: Date.now(),
              };
              void saveLabAnalytics(uid, updated);
              return updated;
            });
          }}
          onCaptureNewScreenshot={() => viewportRef.current?.captureScreenshot() || latestScreenshot}
        />
      )}
    </div>
  );
}

export default Lab3DWorkspaceView;
