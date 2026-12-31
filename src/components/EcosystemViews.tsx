import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  Database,
  Download,
  Flame,
  GraduationCap,
  HardDrive,
  Loader2,
  LogOut,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  School,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useLegal } from '../context/LegalContext';
import { ProfilePersonalizationPanel } from './nextgen/ProfilePersonalizationPanel';
import { UserPrivacyDashboard } from './UserPrivacyDashboard';
import { YoupiBillingSection } from './payments/YoupiBillingSection';
import { auth, sendEmailVerification, sendPasswordResetEmail } from '../lib/firebase';
import { runEcosystemAi } from '../lib/aiClient';
import {
  buildWeeklyLearningAnalyticsCsv,
  computeWeeklyDailyBreakdown,
  downloadCsvFile,
  getDateStamp,
} from '../lib/csvExport';
import { BADGE_CATALOG } from '../lib/gamification';
import {
  getIndexedDbCacheStats,
  IndexedDbCacheStats,
  listCachedPdfIds,
  listOfflineSyncOps,
  OfflineSyncMutation,
} from '../lib/localCache';
import { DEFAULT_PHONE_COUNTRY_ISO, validateAndNormalizePhone } from '../lib/phoneCountries';
import {
  type ClientPhoneConfig,
  DEFAULT_COMING_SOON_CONFIG,
  fetchPhoneAuthConfig,
  requestPhoneOtp,
  submitPhoneOtpVerification,
} from '../lib/phoneAuthApi';
import { prepareQuizAttempt } from '../lib/shuffle';
import { NavSection, QuizQuestion, ViewportMode } from '../types/study';
import { SCARVEX_LOGO_URL } from './AppShell';
import { OtpCodeBoxes, PhoneInputWithCountry } from './AuthMotionPrimitives';
import { AboutBrandSection } from './BrandAttribution';
import { BouncyCheckmark } from './BouncyCheckmark';
import { ClassroomCollabHubView } from './v21/ClassroomCollabHubView';
import { ProfilePictureModal } from './ProfilePictureModal';
import { UserAvatar } from './UserAvatar';

const GALAXY_NODES: {
  id: string;
  label: string;
  domain: string;
  x: number;
  y: number;
  links: string[];
  summary: string;
  miniQuiz: QuizQuestion[];
}[] = [
  {
    id: 'calc',
    label: 'Calculus & Optimization',
    domain: 'Mathematics',
    x: 160,
    y: 110,
    links: ['ml', 'phys'],
    summary: 'Derivatives, gradients, chain rule, and multivariable optimization.',
    miniQuiz: [
      {
        prompt: 'What does the gradient vector ∇f(x) point toward?',
        options: [
          'Direction of steepest ascent',
          'Direction of zero curvature',
          'Orthogonal boundary plane',
          'Minimum eigenvalue axis',
        ],
        correctIndex: 0,
        explanation: 'The gradient always points in the direction of maximum rate of increase of f.',
      },
      {
        prompt: 'What is d/dx of e^(2x)?',
        options: ['2e^(2x)', 'e^(2x)', 'x·e^(2x)', '2e^x'],
        correctIndex: 0,
        explanation: 'By the chain rule, derivative of e^(u) is e^(u)·u′, yielding 2e^(2x).',
      },
    ],
  },
  {
    id: 'ml',
    label: 'Machine Learning',
    domain: 'Computer Science',
    x: 410,
    y: 80,
    links: ['calc', 'stat', 'sys'],
    summary: 'Neural networks, loss landscapes, regularization, and attention mechanisms.',
    miniQuiz: [
      {
        prompt: 'Why is dropout used during neural network training?',
        options: [
          'To reduce overfitting by preventing co-adaptation of neurons',
          'To increase parameter count exponentially',
          'To eliminate activation functions',
          'To replace gradient descent entirely',
        ],
        correctIndex: 0,
        explanation: 'Randomly zeroing activations forces redundant, generalizable representations.',
      },
    ],
  },
  {
    id: 'phys',
    label: 'Thermodynamics',
    domain: 'Physics',
    x: 180,
    y: 255,
    links: ['calc', 'chem'],
    summary: 'Conservation of energy, entropy, heat engines, and statistical mechanics.',
    miniQuiz: [
      {
        prompt: 'In an isolated system, total entropy over time:',
        options: [
          'Never decreases (ΔS ≥ 0)',
          'Always converges to zero',
          'Oscillates symmetrically',
          'Decreases linearly with pressure',
        ],
        correctIndex: 0,
        explanation: 'The Second Law states entropy of an isolated system is non-decreasing.',
      },
    ],
  },
  {
    id: 'stat',
    label: 'Probability & Bayes',
    domain: 'Statistics',
    x: 620,
    y: 165,
    links: ['ml', 'sys'],
    summary: 'Conditional probability, Bayes theorem, distributions, and hypothesis testing.',
    miniQuiz: [
      {
        prompt: 'Bayes theorem updates a prior belief using which quantity?',
        options: [
          'Likelihood of observed evidence',
          'Sample median',
          'Variance inflation factor',
          'Dot product norm',
        ],
        correctIndex: 0,
        explanation: 'Posterior is proportional to Likelihood × Prior.',
      },
    ],
  },
  {
    id: 'chem',
    label: 'Molecular Biology',
    domain: 'Life Sciences',
    x: 410,
    y: 265,
    links: ['phys', 'stat'],
    summary: 'DNA replication, transcription, enzyme kinetics, and CRISPR gene editing.',
    miniQuiz: [
      {
        prompt: 'Which enzyme synthesizes mRNA from a DNA template?',
        options: ['RNA Polymerase', 'DNA Ligase', 'Helicase', 'Reverse Transcriptase'],
        correctIndex: 0,
        explanation: 'RNA Polymerase transcribes DNA into messenger RNA.',
      },
    ],
  },
  {
    id: 'sys',
    label: 'Systems Architecture',
    domain: 'Engineering',
    x: 610,
    y: 295,
    links: ['ml', 'stat'],
    summary: 'Distributed consensus, caching tiers, indexing, and fault tolerance.',
    miniQuiz: [
      {
        prompt: 'Which index structure is standard for disk-backed relational databases?',
        options: ['B+ Tree', 'Circular Queue', 'Bloom Filter only', 'Adjacency List'],
        correctIndex: 0,
        explanation: 'B+ Trees minimize disk I/O with high fan-out and sorted leaf range scans.',
      },
    ],
  },
];

const MARKETPLACE_PACKS = [
  {
    id: 'mp_dsa',
    title: 'Algorithms & Complexity Cheat Deck',
    subject: 'Computer Science',
    description: 'Big-O bounds, graph traversals, dynamic programming, and amortized analysis.',
    cards: [
      {
        front: 'Worst-case time complexity of Merge Sort?',
        back: 'O(n log n) time, O(n) auxiliary space.',
        hint: 'Divide and conquer',
      },
      {
        front: 'When does Dijkstra’s algorithm fail?',
        back: 'When the graph contains negative-weight edges.',
        hint: 'Edge weights',
      },
      {
        front: 'Core difference between BFS and DFS?',
        back: 'BFS uses a queue (level-order shortest unweighted path); DFS uses a stack/recursion.',
        hint: 'Queue vs Stack',
      },
    ],
  },
  {
    id: 'mp_econ',
    title: 'Macroeconomics Policy Pack',
    subject: 'Economics',
    description: 'Monetary vs fiscal levers, inflation dynamics, GDP identity, and central banks.',
    cards: [
      {
        front: 'Expenditure formula for GDP?',
        back: 'GDP = C + I + G + (X - M).',
        hint: 'Consumption, Investment, Government, Net Exports',
      },
      {
        front: 'What happens when a central bank raises policy interest rates?',
        back: 'Borrowing slows, aggregate demand cools, and inflationary pressure eases.',
        hint: 'Contractionary monetary policy',
      },
    ],
  },
  {
    id: 'mp_bio',
    title: 'Human Physiology Rapid Recall',
    subject: 'Medicine & Biology',
    description: 'Cardiovascular dynamics, action potentials, and endocrine regulation.',
    cards: [
      {
        front: 'Which ion influx drives rapid depolarization of a neuron action potential?',
        back: 'Voltage-gated sodium (Na+) channels opening.',
        hint: 'Sodium',
      },
      {
        front: 'Where does oxygenated blood enter the heart?',
        back: 'Left atrium via the pulmonary veins.',
        hint: 'Pulmonary circulation',
      },
    ],
  },
];

interface EcosystemViewsProps {
  section: NavSection;
  viewport: ViewportMode;
  onNavigate: (section: NavSection) => void;
  onOpenOnboarding?: () => void;
}

export function EcosystemViews({
  section,
  viewport,
  onNavigate,
  onOpenOnboarding,
}: EcosystemViewsProps) {
  const {
    user,
    activeUid,
    profile,
    avatarUrl,
    accountRole,
    setAccountRole,
    isGuest,
    flashcardFlipDurationMs,
    setFlashcardFlipDurationMs,
    flashcardAutoFlipSec,
    setFlashcardAutoFlipSec,
    studentClass,
    setStudentClass,
    notificationsEnabled,
    setNotificationsEnabled,
    notes,
    decks,
    cardsByDeck,
    quizzes,
    pdfs,
    events,
    records,
    streakHistory,
    totalDueFlashcards,
    offlineMode,
    isNetworkOnline,
    pendingSyncCount,
    isSyncingCloud,
    lastSyncedAtMs,
    syncNow,
    clearLocalCache,
    homeworkTasks,
    addHomeworkTask,
    toggleHomeworkTask,
    deleteHomeworkTask,
    reminders,
    addReminder,
    toggleReminder,
    deleteReminder,
    updateDailyGoal,
    toggleOfflineMode,
    saveStudyEvent,
    toggleStudyEvent,
    deleteStudyEvent,
    saveEcosystemRecord,
    deleteEcosystemRecord,
    createDeck,
    awardXp,
    userBadges,
    certificates,
    masterCertificate,
    downloadCertificatePdf,
    refreshCloudData,
    phoneStatus,
    refreshPhoneStatus,
    exitSession,
  } = useStudy();

  const [idbStats, setIdbStats] = useState<IndexedDbCacheStats | null>(null);
  const [queuedSyncOps, setQueuedSyncOps] = useState<OfflineSyncMutation[]>([]);
  const [confirmResetCache, setConfirmResetCache] = useState(false);

  // Shared AI tool state
  const [aiInput, setAiInput] = useState('');
  const [aiOutput, setAiOutput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  // Planner AI & Progress AI state
  const [plannerAiGoal, setPlannerAiGoal] = useState('');
  const [plannerAiOutput, setPlannerAiOutput] = useState<string | null>(null);
  const [plannerAiBusy, setPlannerAiBusy] = useState(false);
  const [progressAiOutput, setProgressAiOutput] = useState<string | null>(null);
  const [progressAiBusy, setProgressAiBusy] = useState(false);
  const [weeklyCsvExported, setWeeklyCsvExported] = useState(false);

  // Planner tabs & forms
  const [plannerTab, setPlannerTab] = useState<'timetable' | 'homework' | 'reminders'>('timetable');
  const [evTitle, setEvTitle] = useState('');
  const [evSubject, setEvSubject] = useState('Mathematics');
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState('16:00');
  const [evDur, setEvDur] = useState(45);

  const [hwTitle, setHwTitle] = useState('');
  const [hwSubject, setHwSubject] = useState('Physics');
  const [hwDue, setHwDue] = useState(new Date().toISOString().slice(0, 10));

  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState('19:00');
  const [remNotice, setRemNotice] = useState<string | null>(null);

  // Galaxy state
  const [selectedNodeId, setSelectedNodeId] = useState('ml');
  const [galaxyQuiz, setGalaxyQuiz] = useState<QuizQuestion[]>([]);
  const [galaxyAnswers, setGalaxyAnswers] = useState<Record<number, number>>({});
  const [galaxyChecked, setGalaxyChecked] = useState(false);

  // Classroom form
  const [classTitle, setClassTitle] = useState('');
  const [classSummary, setClassSummary] = useState('');

  // Offline Hub
  const [cachedPdfCount, setCachedPdfCount] = useState(0);

  // Settings
  const [displayNameDraft, setDisplayNameDraft] = useState(profile?.displayName ?? '');
  const [langDraft, setLangDraft] = useState(profile?.preferredLanguage ?? 'English');
  const [institutionDraft, setInstitutionDraft] = useState(profile?.institutionName ?? '');
  const [subjectSpecialtyDraft, setSubjectSpecialtyDraft] = useState(profile?.subjectSpecialty ?? '');
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [passwordResetStatus, setPasswordResetStatus] = useState<string | null>(null);
  const [avatarStudioOpen, setAvatarStudioOpen] = useState(false);

  useEffect(() => {
    setAiOutput('');
    setAiInput('');
  }, [section]);

  useEffect(() => {
    if (profile) {
      setDisplayNameDraft(profile.displayName);
      setLangDraft(profile.preferredLanguage);
      setInstitutionDraft(profile.institutionName ?? '');
      setSubjectSpecialtyDraft(profile.subjectSpecialty ?? '');
    }
  }, [profile]);

  useEffect(() => {
    if (section === 'offline_hub' && activeUid) {
      void listCachedPdfIds().then((ids) => setCachedPdfCount(ids.length));
      void getIndexedDbCacheStats(activeUid).then((stats) => setIdbStats(stats));
      void listOfflineSyncOps(activeUid).then((ops) => setQueuedSyncOps(ops));
    }
  }, [section, activeUid, pendingSyncCount, lastSyncedAtMs, notes.length, decks.length, quizzes.length]);

  const activeNode = useMemo(
    () => GALAXY_NODES.find((n) => n.id === selectedNodeId) ?? GALAXY_NODES[0],
    [selectedNodeId],
  );

  useEffect(() => {
    if (section === 'galaxy') {
      setGalaxyQuiz(prepareQuizAttempt(activeNode.miniQuiz, true));
      setGalaxyAnswers({});
      setGalaxyChecked(false);
    }
  }, [section, activeNode]);

  const runTool = async (
    tool: 'homework' | 'study_twin' | 'projects' | 'career',
    category: 'homework' | 'study_twin' | 'project' | 'career',
    promptOverride?: string,
  ) => {
    const queryText = (promptOverride ?? aiInput).trim();
    if (!queryText) return;
    setAiBusy(true);
    try {
      const ctx = `Scholar: ${profile?.displayName ?? 'Student'}, Level: ${studentClass}, XP: ${profile?.xp ?? 0}, Decks: ${decks.length}, Notes: ${notes.length}, Quizzes: ${quizzes.length}`;
      const res = await runEcosystemAi({ tool, input: queryText, context: ctx, offlineMode });
      setAiOutput(res.output);
      await saveEcosystemRecord({
        category,
        title: queryText.slice(0, 120),
        summary: res.output.slice(0, 4000),
        status: 'saved',
      });
      await awardXp(20);
    } catch (err) {
      setAiOutput(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setAiBusy(false);
    }
  };

  // ==========================================
  // 1. PLANNER: TIMETABLE + HOMEWORK CHECKLIST + REMINDERS
  // ==========================================
  if (section === 'planner') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Study Planner
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Organize your daily timetable, homework checklist, and study reminders
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'timetable' as const, label: 'Timetable', icon: Calendar },
              { id: 'homework' as const, label: 'Homework', icon: ClipboardList },
              { id: 'reminders' as const, label: 'Reminders', icon: Bell },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPlannerTab(t.id)}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    plannerTab === t.id
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* AI SMART TIMETABLE PLANNER */}
        <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPlannerAiBusy(true);
              try {
                const pendingHw = homeworkTasks
                  .filter((h) => !h.done)
                  .map((h) => `${h.title} (${h.subject}, due ${h.dueDate})`)
                  .join('; ');
                const res = await runEcosystemAi({
                  tool: 'planner_schedule',
                  input:
                    plannerAiGoal.trim() ||
                    'Create an optimal balanced study timetable for today with Pomodoro breaks.',
                  context: `Student level: ${studentClass} | Pending homework: ${pendingHw || 'None'} | Scheduled blocks: ${events.length}`,
                  offlineMode,
                });
                setPlannerAiOutput(res.output);
                await awardXp(15);
              } catch (err) {
                setPlannerAiOutput(
                  err instanceof Error ? err.message : 'Unable to build AI schedule.',
                );
              } finally {
                setPlannerAiBusy(false);
              }
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              value={plannerAiGoal}
              onChange={(e) => setPlannerAiGoal(e.target.value)}
              placeholder="Ask AI Planner (e.g. Plan 3 hours tonight for Physics + Math exam prep)..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={plannerAiBusy}
              className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {plannerAiBusy ? 'Planning...' : 'AI Smart Schedule'}
            </button>
          </form>
          {plannerAiOutput && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {plannerAiOutput}
            </div>
          )}
        </section>

        {/* TIMETABLE TAB */}
        {plannerTab === 'timetable' && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!evTitle.trim()) return;
                await saveStudyEvent({
                  title: evTitle,
                  subject: evSubject,
                  date: evDate,
                  startTime: evTime,
                  durationMin: evDur,
                  completed: false,
                });
                setEvTitle('');
              }}
              className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  required
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Study block title..."
                  className="lg:col-span-2 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
                <input
                  value={evSubject}
                  onChange={(e) => setEvSubject(e.target.value)}
                  placeholder="Subject"
                  className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
                <input
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
                <div className="flex gap-2">
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="flex-1 min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] flex-wrap">
                <span>Duration:</span>
                {[25, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEvDur(m)}
                    className={`px-3 py-1.5 rounded-lg border font-mono tabular-nums ${
                      evDur === m
                        ? 'bg-[#FFFFFF] border-[#808080] text-[#000000]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </form>

            <div className="space-y-2">
              {events.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-secondary)]">
                  No timetable blocks yet. Schedule your next study session above.
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => toggleStudyEvent(ev.id, !ev.completed)}
                      className="flex items-center gap-3 min-w-0 text-left flex-1"
                    >
                      <BouncyCheckmark checked={ev.completed} variant="rounded" size="md" />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            ev.completed
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {ev.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                          {ev.date} · {ev.startTime} · {ev.durationMin}m · {ev.subject}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteStudyEvent(ev.id)}
                      className="p-2 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* HOMEWORK CHECKLIST TAB */}
        {plannerTab === 'homework' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!hwTitle.trim()) return;
                addHomeworkTask({
                  title: hwTitle.trim(),
                  subject: hwSubject.trim() || 'General',
                  dueDate: hwDue,
                  done: false,
                });
                setHwTitle('');
              }}
              className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                required
                value={hwTitle}
                onChange={(e) => setHwTitle(e.target.value)}
                placeholder="Homework assignment..."
                className="sm:col-span-2 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <input
                value={hwSubject}
                onChange={(e) => setHwSubject(e.target.value)}
                placeholder="Subject"
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={hwDue}
                  onChange={(e) => setHwDue(e.target.value)}
                  className="flex-1 min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {homeworkTasks.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-secondary)]">
                  All caught up! Add a homework item above.
                </div>
              ) : (
                homeworkTasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => toggleHomeworkTask(task.id)}
                      className="flex items-center gap-3 min-w-0 text-left flex-1"
                    >
                      <BouncyCheckmark checked={task.done} variant="rounded" size="md" />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            task.done
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] font-mono">
                          {task.subject} · Due {task.dueDate}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHomeworkTask(task.id)}
                      className="p-2 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* REMINDERS TAB */}
        {plannerTab === 'reminders' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!remTitle.trim()) return;
                addReminder({ title: remTitle.trim(), time: remTime, enabled: true });
                setRemTitle('');
                setRemNotice('Reminder saved! Enable browser notifications in Profile & Settings for alerts.');
              }}
              className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row gap-2.5"
            >
              <input
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Reminder label (e.g. Daily Flashcard Sprint)..."
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="time"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
              >
                Add Reminder
              </button>
            </form>

            {remNotice && <p className="text-xs text-[#D0D0D0]">{remNotice}</p>}

            <div className="space-y-2">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Bell
                      className={`w-4 h-4 shrink-0 ${
                        rem.enabled ? 'text-[#D0D0D0]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {rem.title}
                      </p>
                      <p className="text-xs font-mono text-[var(--text-muted)]">{rem.time} daily</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rem.enabled}
                      onClick={() => toggleReminder(rem.id)}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                        rem.enabled ? 'bg-[#FFFFFF]' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                          rem.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteReminder(rem.id)}
                      className="p-2 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // 2. PROGRESS: CHARTS, STREAKS, XP, BADGES
  // ==========================================
  if (section === 'progress' || section === 'gamification') {
    const xp = profile?.xp ?? 0;
    const level = Math.floor(xp / 250) + 1;
    const levelProgress = Math.round(((xp % 250) / 250) * 100);
    const allBadges = [
      'SCARVEX Initiate',
      'Precision Scorer',
      'Deep Focus Scholar',
      'Distraction-Free Shield',
      'Calm Mind Scholar',
      '2048 Master',
      'Sudoku Strategist',
      'Tangram Architect',
      'Honor Roll Paper',
    ];

    const completedQuizzes = quizzes.filter((q) => q.completed && q.totalQuestions > 0);
    const quizTrend = completedQuizzes
      .slice(0, 7)
      .reverse()
      .map((q, i) => ({
        label: `Q${i + 1}`,
        pct: Math.round((q.score / Math.max(1, q.totalQuestions)) * 100),
      }));

    const weeklySummary = computeWeeklyDailyBreakdown(streakHistory, profile, quizzes);
    const weeklyBars = weeklySummary.days.map((d) => ({
      key: d.dateKey,
      day: d.isToday ? 'Today' : d.dayLabel,
      hrs: d.hoursStudied,
      goalMet: d.goalMet,
      isToday: d.isToday,
    }));
    const maxHr = Math.max(profile?.targetHours ?? 2, 1, ...weeklyBars.map((b) => b.hrs));

    const handleExportWeeklyCsv = () => {
      const csv = buildWeeklyLearningAnalyticsCsv({
        profile,
        studentClass,
        streakHistory,
        quizzes,
        decks,
        notes,
        pdfs,
        events,
        homeworkTasks,
        totalDueFlashcards,
      });
      downloadCsvFile(`scarvex-weekly-learning-analytics-${getDateStamp()}.csv`, csv);
      setWeeklyCsvExported(true);
      window.setTimeout(() => setWeeklyCsvExported(false), 2500);
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Progress &amp; Mastery Analytics
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Study consistency charts, quiz accuracy trend, XP level, and earned badges
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportWeeklyCsv}
              className={`min-h-[42px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                weeklyCsvExported
                  ? 'bg-[#181818] border-[#808080] text-[#D0D0D0]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[#52525B] text-[var(--text-primary)]'
              }`}
            >
              {weeklyCsvExported ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Weekly CSV Exported
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  Export Weekly CSV
                </>
              )}
            </button>
            <button
              type="button"
              disabled={progressAiBusy}
              onClick={async () => {
                setProgressAiBusy(true);
                try {
                  const avgScore =
                    completedQuizzes.length > 0
                      ? Math.round(
                          completedQuizzes.reduce(
                            (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions)) * 100,
                            0,
                          ) / completedQuizzes.length,
                        )
                      : 0;
                  const res = await runEcosystemAi({
                    tool: 'progress_insights',
                    input: 'Analyze my study progress and give me a personalized next-week improvement plan.',
                    context: `Level ${level} (${xp} XP) | Streak: ${profile?.streakDays ?? 1}d | Weekly Hours: ${weeklySummary.totalHours}h (${weeklySummary.daysMetTarget}/7 days hit target) | Completed Quizzes: ${completedQuizzes.length} (Avg ${avgScore}%, Best ${profile?.bestQuizScore ?? 0}%) | Today Hours: ${profile?.completedHoursToday ?? 0}h / Target ${profile?.targetHours ?? 2}h | Decks: ${decks.length} | Notes: ${notes.length}`,
                    offlineMode,
                  });
                  setProgressAiOutput(res.output);
                  await awardXp(15);
                } catch (err) {
                  setProgressAiOutput(
                    err instanceof Error ? err.message : 'Unable to generate AI insights.',
                  );
                } finally {
                  setProgressAiBusy(false);
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {progressAiBusy ? 'Analyzing...' : 'AI Progress Insights'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trophy className="w-3.5 h-3.5 text-[#D0D0D0]" />
              View Leaderboard
            </button>
          </div>
        </div>

        {progressAiOutput && (
          <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-2">
            <p className="text-xs font-semibold text-[#D0D0D0] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              SCARVEX AI Performance Coach
            </p>
            <p className="text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {progressAiOutput}
            </p>
          </section>
        )}

        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <p className="text-xs text-[var(--text-muted)]">Scholar Level</p>
            <p className="font-display text-3xl font-bold font-mono text-[var(--text-primary)] tabular-nums mt-1">
              Lv. {level}
            </p>
            <div className="h-2 bg-[var(--bg-elevated)] rounded-full mt-3 overflow-hidden">
              <div className="h-full bg-[#FFFFFF] rounded-full" style={{ width: `${levelProgress}%` }} />
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-1.5 font-mono">
              {250 - (xp % 250)} XP to Lv. {level + 1}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <p className="text-xs text-[var(--text-muted)]">Total Experience</p>
            <p className="font-display text-3xl font-bold font-mono text-[#D0D0D0] tabular-nums mt-1">
              {xp} XP
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-2">
              Best Quiz: {profile?.bestQuizScore ?? 0}% · {profile?.gamesWon ?? 0} games won
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
            <p className="text-xs text-[var(--text-muted)]">Active Streak</p>
            <p className="font-display text-3xl font-bold font-mono text-[var(--text-primary)] tabular-nums mt-1 flex items-center gap-2">
              <Flame className="w-7 h-7 text-[#D0D0D0]" />
              {profile?.streakDays ?? 1}d
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-2">
              {profile?.completedHoursToday ?? 0}h studied today
            </p>
          </div>
        </div>

        {/* Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Weekly Study Hours Bar Chart */}
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#D0D0D0]" />
                Weekly Study Hours
              </h3>
              <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                {weeklySummary.totalHours}h total · {weeklySummary.daysMetTarget}/7 hit · Target {profile?.targetHours ?? 2}h/day
              </span>
            </div>
            <div className="flex items-end justify-between gap-2 h-40 pt-4">
              {weeklyBars.map((bar) => {
                const hPct = bar.hrs > 0 ? Math.max(12, Math.round((bar.hrs / maxHr) * 100)) : 4;
                return (
                  <div key={bar.key} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                      {bar.hrs > 0 ? `${bar.hrs.toFixed(bar.hrs >= 10 ? 0 : 1)}h` : '—'}
                    </span>
                    <div
                      className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                        bar.goalMet
                          ? 'bg-[#303030]'
                          : bar.isToday
                            ? 'bg-[#FFFFFF]'
                            : 'bg-[#222222]'
                      }`}
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="text-[11px] text-[var(--text-secondary)]">{bar.day}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quiz Accuracy Trend */}
          <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Recent Quiz Accuracy
              </h3>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                {completedQuizzes.length} completed
              </span>
            </div>
            {quizTrend.length === 0 ? (
              <div className="h-40 flex flex-col items-center justify-center text-center gap-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  Complete your first quiz in Study Hub to visualize your score trend.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('quizzes')}
                  className="min-h-[38px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium"
                >
                  Take a Quiz
                </button>
              </div>
            ) : (
              <div className="flex items-end justify-between gap-2 h-40 pt-4">
                {quizTrend.map((pt) => (
                  <div key={pt.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono text-[#D0D0D0] font-semibold tabular-nums">
                      {pt.pct}%
                    </span>
                    <div
                      className="w-full max-w-[34px] rounded-t-lg bg-[#FFFFFF]"
                      style={{ height: `${Math.max(12, pt.pct)}%` }}
                    />
                    <span className="text-[11px] text-[var(--text-secondary)]">{pt.label}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Mastery Badges */}
        <section className="space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Mastery Badges ({profile?.badges?.length ?? 1} / {allBadges.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {allBadges.map((b) => {
              const unlocked = profile?.badges?.includes(b);
              return (
                <div
                  key={b}
                  className={`p-4 rounded-2xl border flex items-center justify-between ${
                    unlocked
                      ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                  }`}
                >
                  <span className="text-sm font-medium">{b}</span>
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                  ) : (
                    <span className="text-xs">Locked</span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // ==========================================
  // 3. HOMEWORK HELPER
  // ==========================================
  if (section === 'homework') {
    const hwRecords = records.filter(
      (r) => r.category === 'homework' && !r.status.startsWith('paper_grade:'),
    );
    return (
      <div className="space-y-5">
        <div className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Homework Helper
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Paste any STEM, humanities, or coding problem for a verified step-by-step derivation.
            </p>
          </div>
          <textarea
            rows={4}
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            placeholder="Example: Solve dy/dx + 2y = 6e^x with y(0) = 1..."
            className="w-full p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
          />
          <button
            type="button"
            disabled={aiBusy || !aiInput.trim()}
            onClick={() => runTool('homework', 'homework')}
            className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {aiBusy ? 'Solving Step by Step...' : 'Solve Step by Step'}
          </button>
          {aiOutput && (
            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {aiOutput}
            </div>
          )}
        </div>

        {hwRecords.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Solved History
            </h3>
            {hwRecords.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[var(--text-primary)]">{r.title}</p>
                  <button
                    type="button"
                    onClick={() => deleteEcosystemRecord(r.id)}
                    className="text-[var(--text-muted)] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)] line-clamp-3 whitespace-pre-wrap">
                  {r.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // 4. KNOWLEDGE GALAXY
  // ==========================================
  if (section === 'galaxy') {
    return (
      <div className={`grid gap-5 ${viewport === 'desktop' ? 'grid-cols-12' : 'grid-cols-1'}`}>
        <section
          className={`p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3 ${
            viewport === 'desktop' ? 'col-span-7' : ''
          }`}
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Knowledge Galaxy
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Select any concept node to explore links and launch a randomized mastery mini-quiz.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] overflow-hidden">
            <svg viewBox="0 0 760 360" className="w-full h-auto">
              {GALAXY_NODES.map((node) =>
                node.links.map((targetId) => {
                  const target = GALAXY_NODES.find((n) => n.id === targetId);
                  if (!target || node.id > target.id) return null;
                  const active = node.id === selectedNodeId || target.id === selectedNodeId;
                  return (
                    <line
                      key={`${node.id}-${target.id}`}
                      x1={node.x}
                      y1={node.y}
                      x2={target.x}
                      y2={target.y}
                      stroke={active ? '#808080' : 'var(--border-strong)'}
                      strokeWidth={active ? 2 : 1}
                    />
                  );
                }),
              )}
              {GALAXY_NODES.map((node) => {
                const selected = node.id === selectedNodeId;
                return (
                  <g
                    key={node.id}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={selected ? 22 : 16}
                      fill={selected ? '#808080' : 'var(--bg-elevated)'}
                      stroke={selected ? '#D0D0D0' : 'var(--border-strong)'}
                      strokeWidth="2"
                    />
                    <text
                      x={node.x}
                      y={node.y + 38}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontSize="11"
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        <section
          className={`p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4 ${
            viewport === 'desktop' ? 'col-span-5' : ''
          }`}
        >
          <div>
            <p className="text-xs text-[#D0D0D0] font-medium">{activeNode.domain}</p>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {activeNode.label}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{activeNode.summary}</p>
          </div>

          <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[var(--text-primary)]">Concept Mini-Quiz</p>
              <button
                type="button"
                onClick={() => {
                  setGalaxyQuiz(prepareQuizAttempt(activeNode.miniQuiz, true));
                  setGalaxyAnswers({});
                  setGalaxyChecked(false);
                }}
                className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Reshuffle
              </button>
            </div>

            {galaxyQuiz.map((q, qIdx) => (
              <div key={qIdx} className="space-y-2">
                <p className="text-xs font-medium text-[var(--text-primary)]">{q.prompt}</p>
                {q.options.map((opt, oIdx) => {
                  const picked = galaxyAnswers[qIdx] === oIdx;
                  const right = oIdx === q.correctIndex;
                  let cls =
                    'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]';
                  if (galaxyChecked) {
                    if (right)
                      cls =
                        'bg-[#222222] border-[#808080] text-[var(--text-primary)] font-medium';
                    else if (picked)
                      cls = 'bg-[#181818] border-[#292929] text-[#D0D0D0] line-through';
                  } else if (picked) {
                    cls = 'bg-[#181818] border-[#808080] text-[var(--text-primary)]';
                  }
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={galaxyChecked}
                      onClick={() => setGalaxyAnswers((p) => ({ ...p, [qIdx]: oIdx }))}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
                {galaxyChecked && (
                  <p className="text-[11px] text-[var(--text-secondary)]">{q.explanation}</p>
                )}
              </div>
            ))}

            {!galaxyChecked && (
              <button
                type="button"
                onClick={() => {
                  setGalaxyChecked(true);
                  const right = galaxyQuiz.filter(
                    (q, i) => galaxyAnswers[i] === q.correctIndex,
                  ).length;
                  awardXp(right * 15);
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
              >
                Verify Concept Mastery
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // ==========================================
  // 5. AI STUDY TWIN & 6. PROJECTS STUDIO
  // ==========================================
  if (section === 'study_twin' || section === 'projects') {
    const isTwin = section === 'study_twin';
    const saved = records.filter(
      (r) => r.category === (isTwin ? 'study_twin' : 'project') && !r.status.startsWith('code:'),
    );
    return (
      <div className="space-y-5">
        <div className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {isTwin ? 'AI Study Twin' : 'AI Projects Studio'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isTwin
                ? 'Cognitive mirror analyzing your decks, quizzes, and pace for a 7-day calibration plan.'
                : 'Architect portfolio-ready engineering, research, or science projects with milestones.'}
            </p>
          </div>
          <input
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            placeholder={
              isTwin
                ? 'e.g. Preparing for Midterm Exams in Physics & Calculus in 10 days...'
                : 'e.g. Build a distributed telemetry dashboard or biology research paper...'
            }
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
          />
          <button
            type="button"
            disabled={aiBusy || !aiInput.trim()}
            onClick={() =>
              runTool(isTwin ? 'study_twin' : 'projects', isTwin ? 'study_twin' : 'project')
            }
            className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {aiBusy
              ? 'Generating...'
              : isTwin
                ? 'Calibrate My Study Twin'
                : 'Generate Project Blueprint'}
          </button>
          {aiOutput && (
            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {aiOutput}
            </div>
          )}
        </div>

        {saved.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {saved.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">{r.title}</h3>
                  <button
                    type="button"
                    onClick={() => deleteEcosystemRecord(r.id)}
                    className="text-[var(--text-muted)] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)] line-clamp-5 whitespace-pre-wrap">
                  {r.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // 7. CAREER & SKILL PASSPORT
  // ==========================================
  if (section === 'career') {
    const certId = `SCX-${(profile?.userId ?? 'USER').slice(0, 6).toUpperCase()}-${String(
      profile?.xp ?? 100,
    ).padStart(4, '0')}`;
    return (
      <div className="space-y-6">
        <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] flex flex-col md:flex-row items-center gap-6">
          <div className="w-24 h-24 rounded-2xl overflow-hidden border border-[#292929] shrink-0 bg-black flex items-center justify-center">
            <img
              src={SCARVEX_LOGO_URL}
              alt="SCARVEX Verified Seal"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 space-y-1.5 text-center md:text-left">
            <div className="flex items-center justify-center md:justify-start gap-2 text-xs text-[#D0D0D0] font-medium">
              <ShieldCheck className="w-4 h-4" />
              <span>Verifiable Skill Passport</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              {profile?.displayName || 'Scholar'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {profile?.xp ?? 0} XP · {quizzes.filter((q) => q.completed).length} Quizzes Completed ·{' '}
              {decks.length} Active Decks
            </p>
            <p className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              Credential ID: {certId}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              navigator.clipboard?.writeText(
                `SCARVEX EDU AI Verified Credential ${certId} — ${profile?.displayName}`,
              )
            }
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium whitespace-nowrap"
          >
            Copy Credential ID
          </button>
        </section>

        <section className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Career Roadmap Strategist
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Generate a 4-phase progression plan with target roles, capstones, and interview checkpoints.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="Target career (e.g. AI Engineer, Doctor, Quantitative Analyst)..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            />
            <button
              type="button"
              disabled={aiBusy || !aiInput.trim()}
              onClick={() => runTool('career', 'career')}
              className="min-h-[44px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {aiBusy ? 'Building Roadmap...' : 'Build Roadmap'}
            </button>
          </div>
          {aiOutput && (
            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {aiOutput}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==========================================
  // 8. CLASSROOM PORTAL
  // ==========================================
  if (section === 'classroom') {
    const classItems = records.filter((r) => r.category === 'classroom');
    return (
      <div className="space-y-5">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!classTitle.trim()) return;
            await saveEcosystemRecord({
              category: 'classroom',
              title: classTitle,
              summary: classSummary || 'Active course module & seminar assignments.',
              status: 'enrolled',
            });
            setClassTitle('');
            setClassSummary('');
          }}
          className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3"
        >
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Classroom Portal
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Track enrolled courses, syllabus milestones, and peer assignment submissions.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              required
              value={classTitle}
              onChange={(e) => setClassTitle(e.target.value)}
              placeholder="Course name (e.g. CS 229 Machine Learning)"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <input
              value={classSummary}
              onChange={(e) => setClassSummary(e.target.value)}
              placeholder="Instructor / next assignment deadline"
              className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium"
            >
              Add Course
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {classItems.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-sm text-[var(--text-secondary)]">
              No courses added yet. Register your active classes above.
            </div>
          ) : (
            classItems.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{c.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{c.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteEcosystemRecord(c.id)}
                  className="text-[var(--text-muted)] hover:text-[#FFFFFF]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        <ClassroomCollabHubView
          onOpenConnectSection={() => onNavigate('connect')}
        />
      </div>
    );
  }

  // ==========================================
  // 9. OFFLINE STUDY HUB & INDEXEDDB SYNC ENGINE
  // ==========================================
  if (section === 'offline_hub') {
    const totalCachedCards = Object.values(cardsByDeck).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0,
    );
    const lastSyncLabel = lastSyncedAtMs
      ? new Date(lastSyncedAtMs).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Not synced yet';

    return (
      <div className="space-y-5">
        <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Offline Study Hub &amp; IndexedDB Sync
              </h2>
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  isNetworkOnline
                    ? 'border-[#292929] text-[#D0D0D0] bg-[#181818]'
                    : 'border-[#292929] text-[#D0D0D0] bg-[#181818]'
                }`}
              >
                {isNetworkOnline ? 'Network Connected' : 'Network Offline'}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] max-w-2xl">
              Your notes, flashcard decks, spaced-repetition schedules, quizzes, planner events, and PDF binaries are mirrored automatically in IndexedDB. Study offline anytime and edits will synchronize automatically when reconnected.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => void toggleOfflineMode(!offlineMode)}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap border transition-colors ${
                offlineMode
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] hover:bg-[#E4E4E7]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[#52525B]'
              }`}
            >
              {offlineMode ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              {offlineMode ? 'Offline Mode Active' : 'Enable Offline Mode'}
            </button>

            <button
              type="button"
              disabled={isSyncingCloud || !isNetworkOnline || isGuest}
              onClick={() => void syncNow()}
              className="min-h-[42px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[#52525B] disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 text-[#D0D0D0] ${isSyncingCloud ? 'animate-spin' : ''}`} />
              {isSyncingCloud ? 'Syncing...' : 'Sync Now'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Cached Notes', value: String(notes.length), dest: 'notes' as NavSection },
            {
              label: 'Decks / Cards',
              value: `${decks.length} / ${totalCachedCards}`,
              dest: 'flashcards' as NavSection,
            },
            { label: 'Cached Quizzes', value: String(quizzes.length), dest: 'quizzes' as NavSection },
            { label: 'IndexedDB PDFs', value: String(cachedPdfCount), dest: 'pdf' as NavSection },
            {
              label: 'IndexedDB Stores',
              value: String(idbStats?.studyEntries ?? 0),
              dest: null,
            },
            {
              label: 'Local Size',
              value: `${idbStats?.estimatedKb ?? 0} KB`,
              dest: null,
            },
          ].map((stat) =>
            stat.dest ? (
              <button
                key={stat.label}
                type="button"
                onClick={() => onNavigate(stat.dest!)}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left space-y-1 transition-colors"
              >
                <p className="text-xs text-[var(--text-muted)]">{stat.label}</p>
                <p className="font-mono text-xl font-semibold text-[#D0D0D0] tabular-nums">
                  {stat.value}
                </p>
              </button>
            ) : (
              <div
                key={stat.label}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-left space-y-1"
              >
                <p className="text-xs text-[var(--text-muted)]">{stat.label}</p>
                <p className="font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {stat.value}
                </p>
              </div>
            ),
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#D0D0D0]" />
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Cloud Sync Queue
                </h3>
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {pendingSyncCount} pending
              </span>
            </div>

            <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between py-2 border-y border-[var(--border-hairline)]">
              <span>Last cloud sync</span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">{lastSyncLabel}</span>
            </div>

            {queuedSyncOps.length === 0 ? (
              <div className="py-4 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                <span>
                  {isGuest
                    ? 'Guest sessions remain stored locally in IndexedDB on this browser.'
                    : 'All local changes are up to date with the shared cloud backend.'}
                </span>
              </div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {queuedSyncOps.map((op) => (
                  <div
                    key={op.id}
                    className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)] capitalize">
                        {op.op} {op.entityType}
                      </span>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {op.pathSegments.slice(-2).join('/')}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[#D0D0D0] shrink-0">
                      {new Date(op.queuedAtMs).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#D0D0D0]" />
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                IndexedDB Local Storage Controls
              </h3>
            </div>

            <div className="space-y-2 text-xs text-[var(--text-secondary)]">
              <div className="flex items-start gap-2">
                <HardDrive className="w-3.5 h-3.5 text-[#D0D0D0] mt-0.5 shrink-0" />
                <span>
                  Persistent object stores: <strong className="text-[var(--text-primary)]">study_cache</strong>,{' '}
                  <strong className="text-[var(--text-primary)]">pdf_files</strong>, and{' '}
                  <strong className="text-[var(--text-primary)]">sync_queue</strong>.
                </span>
              </div>
              <p className="text-[var(--text-muted)]">
                Rebuilding the local cache clears stored snapshots on this device and downloads a fresh copy when connected.
              </p>
            </div>

            {!confirmResetCache ? (
              <button
                type="button"
                onClick={() => setConfirmResetCache(true)}
                className="min-h-[40px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Rebuild Local IndexedDB Cache
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-primary)]">
                  Clear local cache and re-sync from cloud?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetCache(false)}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmResetCache(false);
                      void clearLocalCache();
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium"
                  >
                    Confirm Rebuild
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 10. STUDY MARKETPLACE
  // ==========================================
  if (section === 'marketplace') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Study Marketplace
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Import curated active-recall flashcard decks directly into your Flashcard Studio.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MARKETPLACE_PACKS.map((pack) => (
            <div
              key={pack.id}
              className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <p className="text-xs text-[#D0D0D0] font-medium">
                  {pack.subject} · {pack.cards.length} cards
                </p>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {pack.title}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {pack.description}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await createDeck({
                    title: pack.title,
                    subject: pack.subject,
                    description: pack.description,
                    initialCards: pack.cards,
                  });
                  await awardXp(15);
                  onNavigate('flashcards');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Import Deck
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ==========================================
  // 11. PROFILE & SETTINGS (Theme, Class Level, Language, Notifications, Offline, Logout, Delete Account)
  // ==========================================
  return (
    <div className="max-w-2xl space-y-5">
      {/* Guest Upgrade Banner */}
      {isGuest && (
        <div className="p-5 rounded-2xl bg-[#181818] border border-[#292929] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              You are in Guest Mode (Local Storage)
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Sign up with Google, Apple, Phone OTP, or Email to sync decks, notes, and chat history across all devices.
            </p>
          </div>
          <button
            type="button"
            onClick={() => exitSession()}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Sign Up / Sign In
          </button>
        </div>
      )}

      {/* Appearance, Notifications & Offline Toggles */}
      <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setAvatarStudioOpen(true)}
              aria-label="Change profile picture"
              title="Change profile picture"
              className="relative group shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
            >
              <UserAvatar
                src={avatarUrl}
                name={profile?.displayName}
                size="lg"
                shape="circle"
                className="border-[#52525B] group-hover:border-[#FFFFFF] transition-colors"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#FFFFFF] text-[#000000] border-2 border-[#111111] flex items-center justify-center transition-transform group-hover:scale-105">
                <Camera className="w-3 h-3" />
              </span>
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] truncate">
                Profile &amp; Settings
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {profile?.displayName || 'Scholar'} · {profile?.xp ?? 0} XP · {profile?.streakDays ?? 1}d streak
              </p>
              <p className="text-[10px] font-mono text-[#D0D0D0]">
                ID: SCX-{(activeUid || 'GUEST').slice(0, 8).toUpperCase()}
                {user?.email ? ` · ${user.email}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAvatarStudioOpen(true)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{avatarUrl ? 'Change Picture' : 'Add Profile Picture'}</span>
          </button>
        </div>

        <ProfilePictureModal
          open={avatarStudioOpen}
          onClose={() => setAvatarStudioOpen(false)}
        />

        <ProfilePersonalizationPanel />

        {/* Account Email & Mobile Verification Status */}
        <AccountVerificationStatusCard
          isGuest={isGuest}
          email={user?.email ?? null}
          emailVerified={Boolean(user?.emailVerified || phoneStatus.emailVerified)}
          phoneStatus={phoneStatus}
          onRefreshPhoneStatus={refreshPhoneStatus}
        />

        {/* Flashcard Flip Time Settings */}
        <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-[#D0D0D0]" />
                Flashcard Flip Timing
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Set an automatic card flip timer for active recall and customize the 3D flip animation speed.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewFlipped((v) => !v)}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3 h-3 text-[#D0D0D0]" />
              Test Flip
            </button>
          </div>

          {/* Live Mini Preview Strip */}
          <div
            onClick={() => setPreviewFlipped((v) => !v)}
            className="perspective-1200 cursor-pointer select-none"
          >
            <div
              style={{ transitionDuration: `${flashcardFlipDurationMs}ms` }}
              className={`relative w-full h-14 preserve-3d transition-transform ${
                previewFlipped ? 'rotate-y-180' : ''
              }`}
            >
              <div className="absolute inset-0 backface-hidden rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Front Preview — Tap to test flip
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  {flashcardFlipDurationMs}ms ·{' '}
                  {flashcardAutoFlipSec === 0 ? 'Manual flip' : `Auto ${flashcardAutoFlipSec}s`}
                </span>
              </div>
              <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-xl bg-[var(--bg-elevated)] border border-[#808080] px-4 flex items-center justify-between text-xs">
                <span className="font-medium text-[#D0D0D0]">
                  Answer Revealed!
                </span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                  Flipped in {flashcardFlipDurationMs}ms
                </span>
              </div>
            </div>
          </div>

          {/* Auto-Flip Timer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-primary)]">Auto-Flip Timer</span>
              <span className="font-mono text-[#D0D0D0] tabular-nums">
                {flashcardAutoFlipSec === 0 ? 'Off (Manual)' : `${flashcardAutoFlipSec}s`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[0, 3, 5, 8, 10, 15, 30].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setFlashcardAutoFlipSec(sec)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono border tabular-nums transition-colors ${
                    flashcardAutoFlipSec === sec
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={1}
              aria-label="Auto-flip timer seconds"
              value={flashcardAutoFlipSec}
              onChange={(e) => setFlashcardAutoFlipSec(Number(e.target.value))}
              className="w-full accent-[#FFFFFF] cursor-pointer"
            />
          </div>

          {/* Flip Animation Speed */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-primary)]">Flip Animation Speed</span>
              <span className="font-mono text-[#D0D0D0] tabular-nums">
                {flashcardFlipDurationMs}ms
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { ms: 150, label: 'Fast (150ms)' },
                { ms: 300, label: 'Standard (300ms)' },
                { ms: 500, label: 'Smooth (500ms)' },
                { ms: 750, label: 'Slow (750ms)' },
              ].map((preset) => (
                <button
                  key={preset.ms}
                  type="button"
                  onClick={() => setFlashcardFlipDurationMs(preset.ms)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs border transition-colors ${
                    flashcardFlipDurationMs === preset.ms
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080] font-medium'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={100}
              max={1000}
              step={50}
              aria-label="Flashcard flip animation duration in milliseconds"
              value={flashcardFlipDurationMs}
              onChange={(e) => setFlashcardFlipDurationMs(Number(e.target.value))}
              className="w-full accent-[#FFFFFF] cursor-pointer"
            />
          </div>
        </div>

        {/* Notifications Toggle */}
        <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[var(--text-primary)]">Study Notifications</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Receive study reminder and focus timer completion notifications.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={notificationsEnabled}
            onClick={() => setNotificationsEnabled(!notificationsEnabled)}
            className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
              notificationsEnabled ? 'bg-[#FFFFFF]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Global Offline Mode Toggle */}
        <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-[var(--text-primary)]">Global Offline Mode</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Prioritize locally cached decks, notes, quizzes, and PDFs without network requests.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={offlineMode}
            onClick={() => toggleOfflineMode(!offlineMode)}
            className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
              offlineMode ? 'bg-[#FFFFFF]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                offlineMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Interactive Onboarding Tour Revisit */}
        {onOpenOnboarding && (
          <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Onboarding Experience
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Revisit the interactive SCARVEX EDU AI welcome tour anytime.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
              <span>View Tour</span>
            </button>
          </div>
        )}

        {/* Profile Form */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await updateDailyGoal({
              displayName: displayNameDraft.trim() || (accountRole === 'teacher' ? 'Educator' : 'Scholar'),
              preferredLanguage: langDraft,
            });
            await setAccountRole(accountRole, {
              institutionName: institutionDraft.trim().slice(0, 120),
              subjectSpecialty: subjectSpecialtyDraft.trim().slice(0, 120),
            });
            setSettingsSaved(true);
            setTimeout(() => setSettingsSaved(false), 2500);
          }}
          className="space-y-4 pt-2"
        >
          {/* Account Portal Role Switcher (Student vs Teacher) */}
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--text-secondary)]">Account Login Portal</label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() =>
                  void setAccountRole('student', {
                    institutionName: institutionDraft.trim().slice(0, 120),
                    subjectSpecialty: subjectSpecialtyDraft.trim().slice(0, 120),
                  })
                }
                className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  accountRole === 'student'
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                Student Portal
              </button>
              <button
                type="button"
                onClick={() =>
                  void setAccountRole('teacher', {
                    institutionName: institutionDraft.trim().slice(0, 120),
                    subjectSpecialty: subjectSpecialtyDraft.trim().slice(0, 120),
                  })
                }
                className={`min-h-[42px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  accountRole === 'teacher'
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <School className="w-4 h-4 shrink-0" />
                Teacher Portal
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {accountRole === 'teacher'
                ? 'Educator workspace enabled with live classrooms, AI paper grading, and lesson notebooks.'
                : 'Learner workspace enabled with AI tutor, flashcards, streaks, and exam mastery.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--text-secondary)]">Display Name</label>
            <input
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--text-secondary)]">School / College / Institution</label>
              <input
                value={institutionDraft}
                onChange={(e) => setInstitutionDraft(e.target.value)}
                maxLength={120}
                placeholder="e.g. National Public School"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--text-secondary)]">
                {accountRole === 'teacher' ? 'Primary Teaching Subject' : 'Focus Subject / Track'}
              </label>
              <input
                value={subjectSpecialtyDraft}
                onChange={(e) => setSubjectSpecialtyDraft(e.target.value)}
                maxLength={120}
                placeholder={accountRole === 'teacher' ? 'e.g. Physics & Calculus' : 'e.g. Science & Mathematics'}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-[var(--text-secondary)]">
                {accountRole === 'teacher' ? 'Teaching Level' : 'Student Class Level'}
              </label>
              <select
                value={studentClass}
                onChange={(e) => setStudentClass(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              >
                {[
                  'Middle School (Grade 6-8)',
                  'High School (Grade 9-10)',
                  'High School (Grade 11-12)',
                  'Undergraduate / College',
                  'Postgraduate / Competitive Exam',
                ].map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[var(--text-secondary)]">Preferred Language</label>
              <select
                value={langDraft}
                onChange={(e) => setLangDraft(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              >
                {[
                  'English',
                  'Spanish',
                  'French',
                  'German',
                  'Japanese',
                  'Mandarin',
                  'Italian',
                  'Korean',
                  'Hindi',
                ].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap pt-1">
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 text-xs font-semibold transition-opacity"
            >
              Save Profile
            </button>
            {!isGuest && (
              <button
                type="button"
                onClick={() => refreshCloudData()}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Cloud
              </button>
            )}
            {!isGuest && user?.email && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendPasswordResetEmail(auth, user.email!);
                    setPasswordResetStatus(`Password reset link sent to ${user.email}.`);
                  } catch {
                    setPasswordResetStatus('Unable to send password reset email (Google/SSO accounts manage passwords via their provider).');
                  }
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Reset Password
              </button>
            )}
            <button
              type="button"
              onClick={() => exitSession()}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 ml-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isGuest ? 'Exit Guest' : 'Logout'}
            </button>
          </div>
          {settingsSaved && (
            <p className="text-xs text-[var(--text-primary)] font-medium">Profile settings saved.</p>
          )}
          {passwordResetStatus && (
            <p className="text-xs text-[#D0D0D0]">{passwordResetStatus}</p>
          )}
        </form>
      </section>

      {/* Official SCARVEX Achievement Certificates Section */}
      <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#222222] border border-[#292929] text-[#D0D0D0] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Achievement Certificates
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {masterCertificate && masterCertificate.status === 'valid'
                  ? `Verified Master Achievement Credential · ${masterCertificate.certificateId}`
                  : `${Object.keys(userBadges).length}/${BADGE_CATALOG.length} badges earned toward your Master Certificate`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#D0D0D0]" />
              {masterCertificate ? 'View Certificate' : 'Certificate Progress'}
            </button>
            {masterCertificate && masterCertificate.status === 'valid' && (
              <button
                type="button"
                onClick={() => {
                  downloadCertificatePdf(masterCertificate).catch(() => {});
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            )}
          </div>
        </div>

        {certificates.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            {certificates.map((cert) => (
              <div
                key={cert.certificateId}
                className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)] truncate">{cert.title}</p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    {cert.certificateId} · {cert.issuedDateFormatted}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                    cert.status === 'valid'
                      ? 'bg-[#181818] text-[#D0D0D0]'
                      : 'bg-[#181818] text-[#D0D0D0]'
                  }`}
                >
                  {cert.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Legal, Privacy & Student Safety Center */}
      <SettingsLegalCard onNavigate={onNavigate} />

      {/* About SCARVEX EDU AI, Founder Information & Official Social Profiles */}
      <AboutBrandSection />
    </div>
  );
}

function SettingsLegalCard({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const {
    legalDocuments,
    isChildAccountRestricted,
    exportPersonalData,
    openLegalModal,
  } = useLegal();
  const [exporting, setExporting] = useState(false);

  return (
    <section className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#181818] border border-[#292929] text-[#D0D0D0] flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Legal, Privacy & Student Safety
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Terms {legalDocuments.terms.version} · Privacy {legalDocuments.privacy.version} ·
              India DPDP Act Rights
              {isChildAccountRestricted ? ' · Guardian Consent Pending' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('legal')}
            className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Open Legal Center
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await exportPersonalData();
              } finally {
                setExporting(false);
              }
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
            {exporting ? 'Exporting...' : 'Export Data (JSON)'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
        {(
          [
            { id: 'terms', label: 'Terms & Conditions' },
            { id: 'privacy', label: 'Privacy Policy' },
            { id: 'child_safety', label: 'Child Safety' },
            { id: 'parental_consent', label: 'Parental Consent' },
            { id: 'cookies', label: 'Cookie Policy' },
            { id: 'ai_disclaimer', label: 'AI Transparency' },
            { id: 'data_retention', label: 'Data Retention' },
            { id: 'data_deletion', label: 'Data Deletion' },
            { id: 'third_party_services', label: 'Third-Party Services' },
            { id: 'refund_policy', label: 'Refund & Cancellation' },
            { id: 'contact_grievance', label: 'Grievance Redressal' },
          ] as const
        ).map((doc) => (
          <button
            key={doc.id}
            type="button"
            onClick={() => openLegalModal(doc.id)}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B] transition-colors"
          >
            {doc.label}
          </button>
        ))}
      </div>

      <YoupiBillingSection />
      <UserPrivacyDashboard onNavigate={onNavigate} />
    </section>
  );
}

interface AccountVerificationStatusCardProps {
  isGuest: boolean;
  email: string | null;
  emailVerified: boolean;
  phoneStatus: ReturnType<typeof useStudy>['phoneStatus'];
  onRefreshPhoneStatus: () => Promise<void>;
}

function AccountVerificationStatusCard({
  isGuest,
  email,
  emailVerified,
  phoneStatus,
  onRefreshPhoneStatus,
}: AccountVerificationStatusCardProps) {
  const [phoneConfig, setPhoneConfig] = useState<ClientPhoneConfig>(DEFAULT_COMING_SOON_CONFIG);
  const [emailSentMsg, setEmailSentMsg] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const [showPhoneVerify, setShowPhoneVerify] = useState(false);
  const [countryIso, setCountryIso] = useState<string>(DEFAULT_PHONE_COUNTRY_ISO);
  const [phoneInput, setPhoneInput] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchPhoneAuthConfig().then((cfg) => {
      if (active) setPhoneConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleSendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setSendingEmail(true);
    setEmailSentMsg(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setEmailSentMsg(`Verification link sent to ${auth.currentUser.email || 'your inbox'}.`);
    } catch {
      setEmailSentMsg('Unable to resend verification email right now. Please wait a minute and retry.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendPhoneLinkOtp = async () => {
    setStatusError(null);
    setStatusInfo(null);
    const validated = validateAndNormalizePhone(phoneInput, countryIso);
    if (!validated.valid) {
      setStatusError(validated.error);
      return;
    }
    if (!auth.currentUser) {
      setStatusError('Sign in with a SCARVEX account before verifying a mobile number.');
      return;
    }
    if (phoneConfig.comingSoon || !phoneConfig.configured) {
      setStatusError('Mobile Verification Coming Soon — SMS gateway is not active yet.');
      return;
    }
    setBusy(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const { data } = await requestPhoneOtp({
        phone: phoneInput,
        countryIso,
        purpose: 'link',
        idToken,
      });
      if (!data.ok) {
        if (typeof data.retryAfterSec === 'number') setCooldownSec(data.retryAfterSec);
        setStatusError(data.error || 'Could not dispatch OTP.');
        return;
      }
      setChallengeId(data.challengeId || '');
      setMaskedTarget(data.maskedPhone || validated.masked);
      setOtpSent(true);
      setCooldownSec(data.cooldownSec || phoneConfig.resendCooldownSec || 45);
      setStatusInfo(`6-digit OTP sent to ${data.maskedPhone || validated.masked}.`);
    } catch {
      setStatusError('Network error sending OTP code.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPhoneLinkOtp = async () => {
    setStatusError(null);
    setStatusInfo(null);
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setStatusError('Enter the complete 6-digit verification code.');
      return;
    }
    if (!auth.currentUser) return;
    setBusy(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const { data } = await submitPhoneOtpVerification({
        challengeId,
        phone: phoneInput,
        countryIso,
        code: cleanCode,
        idToken,
      });
      if (!data.ok) {
        setStatusError(data.error || 'Incorrect or expired verification code.');
        return;
      }
      await onRefreshPhoneStatus();
      setOtpSent(false);
      setShowPhoneVerify(false);
      setOtpCode('');
      setStatusInfo(`Mobile number ${data.maskedPhone || maskedTarget} verified and linked.`);
    } catch {
      setStatusError('Could not verify OTP due to a network error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#D0D0D0]" />
            <span>Account Verification Status</span>
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {isGuest
              ? 'Guest accounts are stored locally on this device and are not verified.'
              : 'Live server-backed verification badges for your email and mobile identity.'}
          </p>
        </div>
        {!isGuest && (
          <button
            type="button"
            onClick={() => void onRefreshPhoneStatus()}
            className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[#FFFFFF] inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        )}
      </div>

      {!isGuest && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Email Verification Status */}
          <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <Mail className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Email
              </span>
              {emailVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFFFFF] text-[#000000] text-[10px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#181818] border border-[#52525B] text-[#D0D0D0] text-[10px] font-medium">
                  <AlertCircle className="w-3 h-3" />
                  Unverified
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] truncate font-mono">
              {email || 'No email linked'}
            </p>
            {!emailVerified && email && (
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => void handleSendVerificationEmail()}
                className="min-h-[32px] w-full rounded-lg bg-[#181818] hover:border-[#FFFFFF] border border-[#292929] text-[11px] font-medium text-[#FFFFFF] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {sendingEmail && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Resend Verification Email</span>
              </button>
            )}
            {emailSentMsg && (
              <p className="text-[10px] text-[#D0D0D0] leading-snug">{emailSentMsg}</p>
            )}
          </div>

          {/* Mobile Verification Status */}
          <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <Phone className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Mobile Number
              </span>
              {phoneStatus.phoneVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFFFFF] text-[#000000] text-[10px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              ) : phoneConfig.comingSoon || !phoneConfig.configured ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#181818] border border-[#292929] text-[#A1A1AA] text-[10px] font-medium">
                  <Clock className="w-3 h-3" />
                  Coming Soon
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#181818] border border-[#52525B] text-[#D0D0D0] text-[10px] font-medium">
                  <AlertCircle className="w-3 h-3" />
                  Unverified
                </span>
              )}
            </div>

            <p className="text-[11px] text-[var(--text-muted)] truncate font-mono">
              {phoneStatus.phoneVerified
                ? phoneStatus.maskedPhone || 'Verified phone attached'
                : phoneConfig.comingSoon || !phoneConfig.configured
                  ? 'SMS gateway not configured yet'
                  : 'No mobile number verified'}
            </p>

            {!phoneStatus.phoneVerified &&
              phoneConfig.configured &&
              !phoneConfig.comingSoon &&
              phoneConfig.activeProvider !== 'firebase_phone' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPhoneVerify((v) => !v);
                    setStatusError(null);
                    setStatusInfo(null);
                  }}
                  className="min-h-[32px] w-full rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3 h-3" />
                  <span>{showPhoneVerify ? 'Cancel Verification' : 'Verify Mobile Number'}</span>
                </button>
              )}
          </div>
        </div>
      )}

      {showPhoneVerify &&
        !isGuest &&
        phoneConfig.configured &&
        !phoneConfig.comingSoon &&
        phoneConfig.activeProvider !== 'firebase_phone' && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[#292929] space-y-2.5">
            <PhoneInputWithCountry
              countryIso={countryIso}
              onCountryChange={(iso) => {
                setCountryIso(iso);
                setOtpSent(false);
                setOtpCode('');
              }}
              phoneInput={phoneInput}
              onPhoneInputChange={setPhoneInput}
              disabled={busy}
              ariaLabel="Link mobile number"
            />

            {!otpSent ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendPhoneLinkOtp()}
                className="min-h-[36px] px-4 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Send 6-Digit OTP</span>
              </button>
            ) : (
              <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>
                    Code sent to <strong className="text-[#FFFFFF] font-mono">{maskedTarget}</strong>
                  </span>
                  <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                    {cooldownSec > 0 ? `Resend ${cooldownSec}s` : 'Ready'}
                  </span>
                </div>
                <OtpCodeBoxes value={otpCode} onChange={setOtpCode} disabled={busy} autoFocus />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || otpCode.replace(/\D/g, '').length !== 6}
                    onClick={() => void handleConfirmPhoneLinkOtp()}
                    className="min-h-[36px] px-4 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Verify &amp; Link</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || cooldownSec > 0}
                    onClick={() => void handleSendPhoneLinkOtp()}
                    className="min-h-[36px] px-3 rounded-lg bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] disabled:opacity-45"
                  >
                    Resend
                  </button>
                </div>
              </div>
            )}

            {statusError && (
              <p className="text-[11px] text-[#FFFFFF] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{statusError}</span>
              </p>
            )}
            {statusInfo && (
              <p className="text-[11px] text-[#D0D0D0] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{statusInfo}</span>
              </p>
            )}
          </div>
        )}
    </div>
  );
}
