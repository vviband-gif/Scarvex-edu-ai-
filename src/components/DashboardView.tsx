import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Atom,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Bot,
  Brain,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Code2,
  Compass,
  Cpu,
  Crown,
  Dna,
  Download,
  FileCheck2,
  FileText,
  Flame,
  FlaskConical,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  Grid2x2,
  Languages,
  Layers,
  LayoutGrid,
  ListChecks,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Minus,
  Music,
  NotebookPen,
  Orbit,
  Pencil,
  Play,
  Plus,
  Scale,
  School,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Store,
  Timer,
  TrendingDown,
  TrendingUp,
  Trophy,
  Video,
  WifiOff,
  Wind,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import { generateAiQuiz, streamEcosystemAi } from '../lib/aiClient';
import {
  buildWeeklyLearningAnalyticsCsv,
  downloadCsvFile,
  getDateStamp,
} from '../lib/csvExport';
import {
  BADGE_CATALOG,
  buildStreakHeatmap,
  getInitials,
  getLevelInfo,
  rankLeaderboardEntries,
  STREAK_MILESTONES,
} from '../lib/gamification';
import { NavSection, QuizRecord, ViewportMode } from '../types/study';
import type { LabSubjectId } from '../types/lab3d';
import { BadgeArtwork } from './BadgeArtwork';
import { BouncyCheckmark } from './BouncyCheckmark';
import { DashboardPomodoroWidget } from './DashboardPomodoroWidget';
import { SpringProgressRing } from './SpringProgressRing';
import { StreakTrackerCard } from './StreakTrackerCard';
import { Tilt3DCard } from './Tilt3DCard';
import { AppFooterAttribution, HomeSocialStrip } from './BrandAttribution';
import { StudyArchiveExportModal } from './StudyArchiveExportModal';
import { EmptyStateCard } from './PremiumUiPrimitives';
import { UserAvatar } from './UserAvatar';

interface DashboardViewProps {
  viewport: ViewportMode;
  onNavigate: (section: NavSection) => void;
  onOpenDeck: (deckId: string) => void;
  onStartGeneratedQuiz: (quiz: QuizRecord) => void;
  onLaunchVoiceTutor: () => void;
  onOpenLab3D?: (subject?: LabSubjectId) => void;
}

export function DashboardView({
  viewport,
  onNavigate,
  onOpenDeck,
  onStartGeneratedQuiz,
  onLaunchVoiceTutor,
  onOpenLab3D,
}: DashboardViewProps) {
  const {
    profile,
    avatarUrl,
    accountRole,
    activeUid,
    isGuest,
    studentClass,
    notes,
    decks,
    quizzes,
    events,
    pdfs,
    chats,
    leaderboard,
    badgeProgress,
    streakHistory,
    masterCertificate,
    downloadCertificatePdf,
    totalDueFlashcards,
    offlineMode,
    examCountdown,
    updateExamCountdown,
    homeworkTasks,
    toggleHomeworkTask,
    toggleStudyEvent,
    updateDailyGoal,
    awardXp,
    saveQuiz,
    seedStarterWorkspace,
  } = useStudy();

  const [certDownloading, setCertDownloading] = useState(false);

  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [questionCount, setQuestionCount] = useState(5);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Exam countdown inline edit
  const [editingExam, setEditingExam] = useState(false);
  const [examTitleDraft, setExamTitleDraft] = useState(examCountdown.title);
  const [examDateDraft, setExamDateDraft] = useState(examCountdown.date);

  // Home AI Daily Study Coach (live streaming)
  const [dailyCoachText, setDailyCoachText] = useState<string | null>(null);
  const [dailyCoachBusy, setDailyCoachBusy] = useState(false);
  const [dailyCoachError, setDailyCoachError] = useState<string | null>(null);
  const [coachModalOpen, setCoachModalOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'today' | 'ranks' | 'decks'>('today');
  const [mobileToolCategory, setMobileToolCategory] = useState<
    'all' | 'ai' | 'study' | 'focus' | 'social' | 'more'
  >('all');
  const [mobileToolQuery, setMobileToolQuery] = useState('');
  const [mobileToolsCompact, setMobileToolsCompact] = useState(false);

  // Live Study Session Timer & Customizable Goal Drawer inside Daily Study Hours widget
  const [sessionTimerRunning, setSessionTimerRunning] = useState(false);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [goalCustomizeOpen, setGoalCustomizeOpen] = useState(false);
  const [selectedTrendDayKey, setSelectedTrendDayKey] = useState<string | null>(null);
  const [weeklyCsvExported, setWeeklyCsvExported] = useState(false);
  const [mobilePomodoroOpen, setMobilePomodoroOpen] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);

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

  const handleCompletePomodoroBlock = async (minutesFocused: number, taskLabel: string) => {
    if (!profile) return;
    const hoursDelta = Number((minutesFocused / 60).toFixed(2));
    const nextHours = Math.max(
      0,
      Math.min(24, Number(((profile.completedHoursToday ?? 0) + hoursDelta).toFixed(2))),
    );
    await updateDailyGoal({ completedHoursToday: nextHours });
    const xpEarned = Math.max(10, Math.round(minutesFocused * 1.4));
    await awardXp(xpEarned, {
      focusMinutes: minutesFocused,
      reason: `Pomodoro Focus: ${taskLabel}`,
    });
  };

  useEffect(() => {
    if (!sessionTimerRunning) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionTimerRunning]);

  const levelInfo = useMemo(() => getLevelInfo(profile?.xp ?? 0), [profile?.xp]);
  const greetingPhrase = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);
  const recentAiSessions = useMemo(
    () =>
      [...chats]
        .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
        .slice(0, 4),
    [chats],
  );
  const unlockedBadges = useMemo(
    () =>
      badgeProgress
        .filter((b) => b.unlocked)
        .sort((a, b) => (b.unlockedAtMs ?? 0) - (a.unlockedAtMs ?? 0)),
    [badgeProgress],
  );
  const latestBadge = unlockedBadges[0] ?? null;

  const globalRanked = useMemo(
    () => rankLeaderboardEntries(leaderboard, 'global'),
    [leaderboard],
  );
  const weeklyRanked = useMemo(
    () => rankLeaderboardEntries(leaderboard, 'weekly'),
    [leaderboard],
  );
  const myGlobalRank = useMemo(
    () => globalRanked.find((e) => e.userId === activeUid)?.rank ?? null,
    [globalRanked, activeUid],
  );
  const myWeeklyRank = useMemo(
    () => weeklyRanked.find((e) => e.userId === activeUid)?.rank ?? null,
    [weeklyRanked, activeUid],
  );
  const mobileHeatmapDays = useMemo(
    () => buildStreakHeatmap(streakHistory, 2).flat(),
    [streakHistory],
  );

  const longestStreak = Math.max(profile?.streakDays ?? 1, profile?.longestStreak ?? 1);
  const { hasUnlockedMilestone, unclaimedMilestoneCount } = useMemo(() => {
    const claimed = new Set(profile?.claimedStreakMilestones ?? []);
    const unlocked = STREAK_MILESTONES.filter((m) => longestStreak >= m.days);
    const unclaimed = unlocked.filter((m) => !claimed.has(m.days));
    return {
      hasUnlockedMilestone: unlocked.length > 0,
      unclaimedMilestoneCount: unclaimed.length,
    };
  }, [longestStreak, profile?.claimedStreakMilestones]);

  const daysUntilExam = useMemo(() => {
    const target = new Date(`${examCountdown.date}T00:00:00`).getTime();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.max(0, Math.ceil((target - todayStart) / 86400000));
  }, [examCountdown.date]);

  const goalMode = profile?.goalMode ?? 'hours';
  const targetHours = profile?.targetHours ?? 2;
  const completedHoursToday = profile?.completedHoursToday ?? 0;
  const targetLessons = profile?.targetLessons ?? 4;
  const completedLessonsToday = profile?.completedLessonsToday ?? 0;

  const targetVal = goalMode === 'hours' ? targetHours : targetLessons;
  const completedVal = goalMode === 'hours' ? completedHoursToday : completedLessonsToday;
  const goalPct = Math.min(100, Math.round((completedVal / Math.max(0.25, targetVal)) * 100));

  const hoursGoalPct = Math.min(100, Math.round((completedHoursToday / Math.max(0.25, targetHours)) * 100));
  const lessonsGoalPct = Math.min(100, Math.round((completedLessonsToday / Math.max(1, targetLessons)) * 100));
  const hoursRemaining = Math.max(0, Number((targetHours - completedHoursToday).toFixed(2)));
  const lessonsRemaining = Math.max(0, targetLessons - completedLessonsToday);

  // Real 7-day rolling daily study hours (local calendar dates synced with streakHistory + today's logged hours)
  const weeklyDailyBars = useMemo(() => {
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const utcTodayKey = today.toISOString().slice(0, 10);
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const items: { key: string; label: string; hours: number; isToday: boolean }[] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const isToday = key === todayKey;
      const rec = streakHistory[key] ?? (isToday ? streakHistory[utcTodayKey] : undefined);
      const mins = isToday
        ? Math.max(rec?.minutesStudied || 0, Math.round(completedHoursToday * 60))
        : rec?.minutesStudied || 0;
      items.push({
        key,
        label: dayLabels[d.getDay()],
        hours: Number((mins / 60).toFixed(2)),
        isToday,
      });
    }
    return items;
  }, [streakHistory, completedHoursToday]);

  const weeklyHoursCompleted = useMemo(
    () => Number(weeklyDailyBars.reduce((sum, item) => sum + item.hours, 0).toFixed(1)),
    [weeklyDailyBars],
  );

  const weeklyHoursTarget = Number((targetHours * 7).toFixed(1));
  const weeklyGoalPct = Math.min(
    100,
    Math.round((weeklyHoursCompleted / Math.max(0.5, weeklyHoursTarget)) * 100),
  );

  // Weekly consistency trends: goal-hit rate, daily average, and week-over-week comparison (prev 7d)
  const {
    daysHitGoal,
    weeklyConsistencyPct,
    dailyAvgHours,
    weekOverWeekDelta,
    chartMaxHours,
    targetLinePct,
  } = useMemo(() => {
    const hitCount = weeklyDailyBars.filter((d) => d.hours >= targetHours).length;
    const consistency = Math.round((hitCount / 7) * 100);
    const avg = Number((weeklyHoursCompleted / 7).toFixed(1));

    const today = new Date();
    let prevWeekMins = 0;
    for (let offset = 13; offset >= 7; offset--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      prevWeekMins += streakHistory[key]?.minutesStudied || 0;
    }
    const prevWeekHrs = Number((prevWeekMins / 60).toFixed(1));
    const delta = Number((weeklyHoursCompleted - prevWeekHrs).toFixed(1));

    const peakHours = weeklyDailyBars.reduce((max, d) => Math.max(max, d.hours), 0);
    const scaleMax = Math.max(targetHours * 1.25, peakHours, 1);
    const linePct = Math.min(90, Math.max(14, Math.round((targetHours / scaleMax) * 100)));

    return {
      daysHitGoal: hitCount,
      weeklyConsistencyPct: consistency,
      dailyAvgHours: avg,
      weekOverWeekDelta: delta,
      chartMaxHours: scaleMax,
      targetLinePct: linePct,
    };
  }, [weeklyDailyBars, targetHours, weeklyHoursCompleted, streakHistory]);

  const GOAL_HOUR_PRESETS = [
    { label: '1h Light', hours: 1 },
    { label: '2h Steady', hours: 2 },
    { label: '4h Deep', hours: 4 },
    { label: '6h Sprint', hours: 6 },
  ] as const;

  const handleSetTargetHours = (nextHours: number) => {
    if (!profile || Number.isNaN(nextHours)) return;
    const clamped = Math.min(12, Math.max(0.5, Math.round(nextHours * 2) / 2));
    updateDailyGoal({ targetHours: clamped });
  };

  const handleSetTargetLessons = (nextLessons: number) => {
    if (!profile || Number.isNaN(nextLessons)) return;
    const clamped = Math.min(20, Math.max(1, Math.round(nextLessons)));
    updateDailyGoal({ targetLessons: clamped });
  };

  const ringRadius = 54;
  const primaryGoalPct = goalMode === 'hours' ? hoursGoalPct : lessonsGoalPct;
  const subRingRadius = 22;
  const companionPct = goalMode === 'hours' ? lessonsGoalPct : hoursGoalPct;

  const recentDecks = useMemo(
    () => [...decks].sort((a, b) => b.lastStudiedAt - a.lastStudiedAt).slice(0, 8),
    [decks],
  );

  const dueDeck = useMemo(
    () => decks.find((d) => d.dueCount > 0) ?? decks[0] ?? null,
    [decks],
  );

  const todayTasks = useMemo(() => homeworkTasks.slice(0, 4), [homeworkTasks]);
  const upcomingEvents = useMemo(() => events.slice(0, 3), [events]);

  const avgQuizPct = useMemo(() => {
    const finished = quizzes.filter((q) => q.completed && q.totalQuestions > 0);
    if (finished.length === 0) return 0;
    const sum = finished.reduce((acc, q) => acc + (q.score / q.totalQuestions) * 100, 0);
    return Math.round(sum / finished.length);
  }, [quizzes]);

  const handleAdjustTarget = (delta: number) => {
    if (!profile) return;
    if (goalMode === 'hours') {
      const next = Math.min(12, Math.max(0.5, Number((profile.targetHours + delta * 0.5).toFixed(1))));
      updateDailyGoal({ targetHours: next });
    } else {
      const next = Math.min(20, Math.max(1, profile.targetLessons + delta));
      updateDailyGoal({ targetLessons: next });
    }
  };

  const handleLogStudyHours = (hoursDelta: number) => {
    if (!profile) return;
    const next = Math.max(0, Math.min(24, Number((profile.completedHoursToday + hoursDelta).toFixed(2))));
    updateDailyGoal({ completedHoursToday: next });
  };

  const handleLogLesson = () => {
    if (!profile) return;
    updateDailyGoal({ completedLessonsToday: profile.completedLessonsToday + 1 });
  };

  const handleToggleSessionTimer = () => {
    if (!sessionTimerRunning) {
      setSessionTimerRunning(true);
      return;
    }
    setSessionTimerRunning(false);
    if (sessionElapsedSec >= 60) {
      const loggedHours = Math.max(0.05, Number((sessionElapsedSec / 3600).toFixed(2)));
      handleLogStudyHours(loggedHours);
    } else if (sessionElapsedSec > 0) {
      // Minimum 5m credit for short study bursts
      handleLogStudyHours(0.08);
    }
    setSessionElapsedSec(0);
  };

  const formatTimerClock = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  };

  const handleLogProgress = () => {
    if (goalMode === 'hours') {
      handleLogStudyHours(0.5);
    } else {
      handleLogLesson();
    }
  };

  const handleSaveExamCountdown = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examTitleDraft.trim() || !examDateDraft) return;
    updateExamCountdown({ title: examTitleDraft.trim(), date: examDateDraft });
    setEditingExam(false);
  };

  const handleGenerateFromNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuizError(null);
    const note = notes.find((n) => n.id === selectedNoteId) ?? notes[0];
    if (!note) {
      setQuizError('Create at least one Study Note first to generate a note-based quiz.');
      return;
    }
    setGeneratingQuiz(true);
    try {
      const result = await generateAiQuiz({
        topic: note.title,
        sourceText: note.content,
        sourceType: 'note',
        difficulty,
        count: questionCount,
        offlineMode,
      });
      const saved = await saveQuiz({
        title: result.title || `${note.title} Quiz`,
        sourceType: 'note',
        difficulty,
        score: 0,
        totalQuestions: result.questions.length,
        completed: false,
        timeSpentSec: 0,
        questions: result.questions,
      });
      setQuizModalOpen(false);
      onStartGeneratedQuiz(saved);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedStarterWorkspace();
    } finally {
      setSeeding(false);
    }
  };

  const handleDailyCoach = async () => {
    setDailyCoachBusy(true);
    setDailyCoachError(null);
    setDailyCoachText('');
    try {
      const pendingTasks = homeworkTasks
        .filter((t) => !t.done)
        .slice(0, 4)
        .map((t) => `${t.title} (${t.subject})`)
        .join(', ');
      const res = await streamEcosystemAi(
        {
          tool: 'daily_brief',
          input: 'Generate my high-impact 3-step study priority plan for today.',
          context: `Exam: ${examCountdown.title} in ${daysUntilExam} days | Streak: ${profile?.streakDays ?? 1}d | Due Flashcards: ${totalDueFlashcards} | Daily Goal: ${goalPct}% | Avg Quiz Score: ${avgQuizPct}% | Pending Tasks: ${pendingTasks || 'None yet'}`,
          offlineMode,
        },
        (partial) => setDailyCoachText(partial),
      );
      setDailyCoachText(res.output);
    } catch (err) {
      setDailyCoachError(err instanceof Error ? err.message : 'Unable to generate daily plan.');
      setDailyCoachText(null);
    } finally {
      setDailyCoachBusy(false);
    }
  };

  // ANDROID / MOBILE MONOCHROME HOME — ALL SCARVEX TOOLS SHOWCASE
  if (viewport === 'mobile') {
    const miniRadius = 24;
    const innerMiniRadius = 17.5;
    const pendingHomeworkCount = homeworkTasks.filter((t) => !t.done).length;

    type MobileToolCategoryKey = 'ai' | 'study' | 'focus' | 'social' | 'more';
    interface MobileHomeTool {
      key: string;
      label: string;
      shortLabel: string;
      sub: string;
      category: MobileToolCategoryKey;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      onPress: () => void;
    }

    const mobileToolGroupsMeta: { id: MobileToolCategoryKey; label: string; heading: string }[] = [
      { id: 'ai', label: 'AI Studio', heading: 'AI Studio & 3D Labs' },
      { id: 'study', label: 'Study', heading: 'Study & Exam Mastery' },
      { id: 'focus', label: 'Focus', heading: 'Focus & Wellness' },
      { id: 'social', label: 'Social', heading: 'Social & Progress' },
      { id: 'more', label: 'More', heading: 'Career & Ecosystem' },
    ];

    const allMobileTools: MobileHomeTool[] = [
      // AI Studio & 3D Labs
      {
        key: 'assistant',
        label: 'AI Tutor',
        shortLabel: 'AI Tutor',
        sub: 'Step-by-step solver',
        category: 'ai',
        icon: Bot,
        badge: 'LIVE',
        onPress: () => onNavigate('assistant'),
      },
      {
        key: 'voice_tutor',
        label: 'Voice Tutor',
        shortLabel: 'Voice AI',
        sub: 'Real-time speech',
        category: 'ai',
        icon: Mic,
        onPress: onLaunchVoiceTutor,
      },
      {
        key: 'ai_brain',
        label: 'AI Brain & Agents',
        shortLabel: 'AI Brain',
        sub: 'Multi-AI & Graph',
        category: 'ai',
        icon: Brain,
        onPress: () => onNavigate('ai_brain'),
      },
      {
        key: 'study_tools_v21',
        label: 'Study Lab',
        shortLabel: 'Study Lab',
        sub: 'OCR, Math, Maps',
        category: 'study',
        icon: FlaskConical,
        onPress: () => onNavigate('study_tools_v21'),
      },
      {
        key: 'productivity_v21',
        label: 'Productivity Suite',
        shortLabel: 'Planner+',
        sub: 'Schedule & Reports',
        category: 'focus',
        icon: Calendar,
        onPress: () => onNavigate('productivity_v21'),
      },
      {
        key: 'notebooks',
        label: 'AI Notebooks',
        shortLabel: 'Notebooks',
        sub: 'Audio & mind maps',
        category: 'ai',
        icon: BookOpen,
        onPress: () => onNavigate('notebooks'),
      },
      {
        key: 'lab3d',
        label: '3D Science Labs',
        shortLabel: '3D Labs',
        sub: 'Physics, chem, bio',
        category: 'ai',
        icon: FlaskConical,
        badge: '3D',
        onPress: () => (onOpenLab3D ? onOpenLab3D() : onNavigate('lab3d')),
      },
      {
        key: 'coding',
        label: 'Coding AI',
        shortLabel: 'Coding AI',
        sub: 'Write & debug code',
        category: 'ai',
        icon: Code2,
        onPress: () => onNavigate('coding'),
      },
      {
        key: 'music_studio',
        label: 'AI Music Studio',
        shortLabel: 'Music AI',
        sub: 'Turn topics to songs',
        category: 'ai',
        icon: Music,
        badge: 'NEW',
        onPress: () => onNavigate('music_studio'),
      },
      {
        key: 'paper_correction',
        label: 'Paper AI',
        shortLabel: 'Paper AI',
        sub: 'Auto-grade exams',
        category: 'ai',
        icon: FileCheck2,
        onPress: () => onNavigate('paper_correction'),
      },
      {
        key: 'study_twin',
        label: 'AI Study Twin',
        shortLabel: 'Study Twin',
        sub: 'Personal AI mirror',
        category: 'ai',
        icon: Brain,
        onPress: () => onNavigate('study_twin'),
      },
      {
        key: 'language',
        label: 'Language Coach',
        shortLabel: 'Languages',
        sub: 'Speak & grammar',
        category: 'ai',
        icon: Languages,
        onPress: () => onNavigate('language'),
      },

      // Study & Exam Mastery
      {
        key: 'study',
        label: 'Study Hub',
        shortLabel: 'Study Hub',
        sub: 'All subjects library',
        category: 'study',
        icon: FolderKanban,
        onPress: () => onNavigate('study'),
      },
      {
        key: 'pdf',
        label: 'PDF Workspace',
        shortLabel: 'PDF AI',
        sub: 'Chat with PDFs',
        category: 'study',
        icon: FileText,
        badge: pdfs.length > 0 ? `${pdfs.length}` : undefined,
        onPress: () => onNavigate('pdf'),
      },
      {
        key: 'notes',
        label: 'Smart Notes',
        shortLabel: 'Notes',
        sub: 'AI structured notes',
        category: 'study',
        icon: NotebookPen,
        badge: notes.length > 0 ? `${notes.length}` : undefined,
        onPress: () => onNavigate('notes'),
      },
      {
        key: 'flashcards',
        label: 'Flashcards',
        shortLabel: 'Flashcards',
        sub: 'Spaced repetition',
        category: 'study',
        icon: Layers,
        badge: totalDueFlashcards > 0 ? `${totalDueFlashcards} due` : undefined,
        onPress: () => onNavigate('flashcards'),
      },
      {
        key: 'quizzes',
        label: 'Quiz Engine',
        shortLabel: 'Quizzes',
        sub: 'AI MCQ practice',
        category: 'study',
        icon: ClipboardCheck,
        badge: quizzes.length > 0 ? `${avgQuizPct}%` : undefined,
        onPress: () => onNavigate('quizzes'),
      },
      {
        key: 'galaxy',
        label: 'Knowledge Galaxy',
        shortLabel: 'Galaxy',
        sub: 'Visual topic map',
        category: 'study',
        icon: Orbit,
        onPress: () => onNavigate('galaxy'),
      },
      {
        key: 'homework',
        label: 'Homework',
        shortLabel: 'Homework',
        sub: 'Track assignments',
        category: 'study',
        icon: ListChecks,
        badge: pendingHomeworkCount > 0 ? `${pendingHomeworkCount} left` : undefined,
        onPress: () => onNavigate('homework'),
      },

      // Focus & Wellness
      {
        key: 'pomodoro',
        label: 'Pomodoro Timer',
        shortLabel: 'Pomodoro',
        sub: 'Focus & breaks',
        category: 'focus',
        icon: Timer,
        onPress: () => setMobilePomodoroOpen(true),
      },
      {
        key: 'focus',
        label: 'Focus Lock',
        shortLabel: 'Focus Lock',
        sub: 'Distraction shield',
        category: 'focus',
        icon: Lock,
        onPress: () => onNavigate('focus'),
      },
      {
        key: 'planner',
        label: 'Study Planner',
        shortLabel: 'Planner',
        sub: 'Daily timetable',
        category: 'focus',
        icon: Calendar,
        onPress: () => onNavigate('planner'),
      },
      {
        key: 'mood_reset',
        label: 'Mood Reset',
        shortLabel: 'Mood Reset',
        sub: 'Calm & breathing',
        category: 'focus',
        icon: Wind,
        onPress: () => onNavigate('mood_reset'),
      },
      {
        key: 'games',
        label: 'Brain Games',
        shortLabel: 'Games',
        sub: 'Memory & speed',
        category: 'focus',
        icon: Gamepad2,
        onPress: () => onNavigate('games'),
      },

      // Social & Progress
      {
        key: 'connect',
        label: 'SCARVEX CONNECT',
        shortLabel: 'CONNECT',
        sub: 'Live rooms & chat',
        category: 'social',
        icon: Video,
        badge: 'LIVE',
        onPress: () => onNavigate('connect'),
      },
      {
        key: 'classroom',
        label: 'Virtual Class',
        shortLabel: 'Classroom',
        sub: 'Group lectures',
        category: 'social',
        icon: School,
        onPress: () => onNavigate('classroom'),
      },
      {
        key: 'progress',
        label: 'Analytics',
        shortLabel: 'Analytics',
        sub: 'Weekly insights',
        category: 'social',
        icon: BarChart3,
        onPress: () => onNavigate('progress'),
      },
      {
        key: 'leaderboard',
        label: 'Leaderboard',
        shortLabel: 'Ranks',
        sub: 'Global rankings',
        category: 'social',
        icon: Trophy,
        badge: myGlobalRank ? `#${myGlobalRank}` : undefined,
        onPress: () => onNavigate('leaderboard'),
      },
      {
        key: 'achievements',
        label: 'Badges',
        shortLabel: 'Badges',
        sub: 'Unlock milestones',
        category: 'social',
        icon: Award,
        badge: `${unlockedBadges.length}/${BADGE_CATALOG.length}`,
        onPress: () => onNavigate('achievements'),
      },
      {
        key: 'certificates',
        label: 'Certificates',
        shortLabel: 'Certs',
        sub: 'Verified awards',
        category: 'social',
        icon: ShieldCheck,
        onPress: () => onNavigate('certificates'),
      },
      {
        key: 'gamification',
        label: 'XP & Rewards',
        shortLabel: 'Rewards',
        sub: 'Levels & streaks',
        category: 'social',
        icon: Crown,
        badge: `Lv.${levelInfo.level}`,
        onPress: () => onNavigate('gamification'),
      },

      // Career & Ecosystem
      {
        key: 'projects',
        label: 'Project Studio',
        shortLabel: 'Projects',
        sub: 'Build portfolio',
        category: 'more',
        icon: Briefcase,
        onPress: () => onNavigate('projects'),
      },
      {
        key: 'career',
        label: 'Career AI',
        shortLabel: 'Career AI',
        sub: 'Roadmap & paths',
        category: 'more',
        icon: Compass,
        onPress: () => onNavigate('career'),
      },
      {
        key: 'offline_hub',
        label: 'Offline Hub',
        shortLabel: 'Offline',
        sub: 'Saved study packs',
        category: 'more',
        icon: WifiOff,
        onPress: () => onNavigate('offline_hub'),
      },
      {
        key: 'marketplace',
        label: 'Resource Hub',
        shortLabel: 'Resources',
        sub: 'Decks & templates',
        category: 'more',
        icon: Store,
        onPress: () => onNavigate('marketplace'),
      },
      {
        key: 'settings',
        label: 'Settings',
        shortLabel: 'Settings',
        sub: 'Profile & account',
        category: 'more',
        icon: Settings,
        onPress: () => onNavigate('settings'),
      },
      {
        key: 'legal',
        label: 'Legal Center',
        shortLabel: 'Legal',
        sub: 'Privacy & terms',
        category: 'more',
        icon: Scale,
        onPress: () => onNavigate('legal'),
      },
    ];

    const spotlightTools = [
      {
        key: 'spot-tutor',
        title: 'AI Tutor',
        sub: 'Instant solver',
        tag: 'FLAGSHIP',
        icon: Bot,
        inverted: true,
        onPress: () => onNavigate('assistant'),
      },
      {
        key: 'spot-music',
        title: 'AI Music Studio',
        sub: 'Topic to song',
        tag: 'NEW',
        icon: Music,
        inverted: false,
        onPress: () => onNavigate('music_studio'),
      },
      {
        key: 'spot-lab3d',
        title: '3D Science Lab',
        sub: 'Interactive 3D',
        tag: 'SIMULATOR',
        icon: FlaskConical,
        inverted: false,
        onPress: () => (onOpenLab3D ? onOpenLab3D() : onNavigate('lab3d')),
      },
      {
        key: 'spot-notebooks',
        title: 'AI Notebooks',
        sub: 'Audio & maps',
        tag: 'RESEARCH',
        icon: BookOpen,
        inverted: false,
        onPress: () => onNavigate('notebooks'),
      },
      {
        key: 'spot-connect',
        title: 'CONNECT',
        sub: 'Live rooms',
        tag: 'COLLAB',
        icon: Video,
        inverted: false,
        onPress: () => onNavigate('connect'),
      },
      {
        key: 'spot-voice',
        title: 'Voice Tutor',
        sub: 'Live coaching',
        tag: 'SPEECH',
        icon: Mic,
        inverted: false,
        onPress: onLaunchVoiceTutor,
      },
    ];

    const normalizedToolQuery = mobileToolQuery.trim().toLowerCase();
    const filteredMobileTools = allMobileTools.filter((tool) => {
      const categoryOk =
        mobileToolCategory === 'all' || tool.category === mobileToolCategory;
      if (!categoryOk) return false;
      if (!normalizedToolQuery) return true;
      return (
        tool.label.toLowerCase().includes(normalizedToolQuery) ||
        tool.sub.toLowerCase().includes(normalizedToolQuery) ||
        tool.shortLabel.toLowerCase().includes(normalizedToolQuery)
      );
    });

    const renderToolTile = (tool: MobileHomeTool, idx: number) => {
      const Icon = tool.icon;
      if (mobileToolsCompact) {
        return (
          <motion.button
            key={tool.key}
            type="button"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.16, delay: Math.min(idx * 0.014, 0.18) }}
            whileTap={{ scale: 0.94 }}
            onClick={tool.onPress}
            className="relative min-h-[84px] p-2.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] active:bg-[var(--bg-elevated)] flex flex-col items-center justify-center gap-1.5 text-center transition-colors touch-manipulation"
          >
            {tool.badge && (
              <span className="absolute top-1.5 right-1.5 font-mono text-[8.5px] font-semibold uppercase tracking-tight text-[var(--text-muted)] tabular-nums">
                {tool.badge}
              </span>
            )}
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-[var(--text-primary)] leading-tight line-clamp-1 w-full">
              {tool.shortLabel}
            </span>
          </motion.button>
        );
      }

      return (
        <motion.button
          key={tool.key}
          type="button"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, delay: Math.min(idx * 0.014, 0.18) }}
          whileTap={{ scale: 0.96 }}
          onClick={tool.onPress}
          className="group min-h-[68px] p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] active:bg-[var(--bg-elevated)] flex items-center gap-2.5 text-left transition-colors touch-manipulation"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] group-hover:bg-[var(--text-primary)] group-hover:text-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center shrink-0 transition-colors">
            <Icon className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate leading-snug">
                {tool.label}
              </p>
              {tool.badge && (
                <span className="font-mono text-[9.5px] font-semibold text-[var(--text-secondary)] tabular-nums shrink-0">
                  {tool.badge}
                </span>
              )}
            </div>
            <p className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5 leading-snug">
              {tool.sub}
            </p>
          </div>
        </motion.button>
      );
    };

    return (
      <div className="space-y-4 pb-3">
        {/* 1. Android Monochrome Hero Header */}
        <section className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span
                className={`inline-flex items-center gap-1 text-[var(--text-primary)] font-semibold ${
                  unclaimedMilestoneCount > 0
                    ? 'px-1.5 py-0.5 rounded-md bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : ''
                }`}
              >
                <Flame className="w-3 h-3" />
                {profile?.streakDays ?? 1}d
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {profile?.xp ?? 0} XP
              </span>
              <span>·</span>
              <button
                type="button"
                onClick={() => {
                  setExamTitleDraft(examCountdown.title);
                  setExamDateDraft(examCountdown.date);
                  setEditingExam(true);
                }}
                className="text-[var(--text-primary)] font-medium underline underline-offset-2 decoration-[var(--border-strong)] truncate"
              >
                {daysUntilExam}d to {examCountdown.title}
              </button>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] truncate leading-tight tracking-tight">
                Hi, {profile?.displayName?.split(' ')[0] || (accountRole === 'teacher' ? 'Educator' : 'Scholar')}
              </h2>
              <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1">
                {accountRole === 'teacher' ? (
                  <School className="w-2.5 h-2.5 text-[var(--text-primary)]" />
                ) : (
                  <GraduationCap className="w-2.5 h-2.5 text-[var(--text-primary)]" />
                )}
                {accountRole === 'teacher' ? 'Teacher' : 'Student'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setMobilePomodoroOpen(true)}
              aria-label="Open Pomodoro Focus Timer"
              className="min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation"
            >
              <Timer className="w-3.5 h-3.5" />
              Focus
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                setCoachModalOpen(true);
                if (!dailyCoachText && !dailyCoachBusy) {
                  handleDailyCoach();
                }
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Plan
            </motion.button>
          </div>
        </section>

        {/* Teacher Portal Mobile Educator Command Strip */}
        {accountRole === 'teacher' && (
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Teacher Portal · Educator Command
                </p>
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">
                  {profile?.institutionName || profile?.subjectSpecialty || 'Manage classrooms, grading & lessons'}
                </p>
              </div>
              <span className="w-8 h-8 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center shrink-0">
                <School className="w-4 h-4" />
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('connect')}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 touch-manipulation"
              >
                <Video className="w-3.5 h-3.5 shrink-0" />
                Live Classrooms
              </button>
              <button
                type="button"
                onClick={() => onNavigate('paper_correction')}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 touch-manipulation"
              >
                <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                Paper Grading
              </button>
              <button
                type="button"
                onClick={() => onNavigate('quizzes')}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 touch-manipulation"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                Quiz Builder
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notebooks')}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 touch-manipulation"
              >
                <BookMarked className="w-3.5 h-3.5 shrink-0" />
                Lesson Notebooks
              </button>
            </div>
          </section>
        )}

        {/* 2. Dual KPI Telemetry Strip (Study Goal Ring + Due Flashcards) */}
        <section className="grid grid-cols-2 gap-2.5">
          <Tilt3DCard maxTilt={5} className="rounded-2xl">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-2.5 h-full"
            >
              <SpringProgressRing
                percent={goalPct}
                size={58}
                radius={miniRadius}
                strokeWidth={4.5}
                strokeColor="var(--text-primary)"
                delay={0.08}
                innerRing={{
                  percent: weeklyGoalPct,
                  radius: innerMiniRadius,
                  strokeWidth: 3,
                  strokeColor: 'var(--text-muted)',
                  delay: 0.18,
                }}
                ariaLabel={`Daily goal ${goalPct} percent, weekly goal ${weeklyGoalPct} percent`}
                className="w-[56px] h-[56px]"
              >
                <span className="font-mono text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                  {goalPct}%
                </span>
              </SpringProgressRing>
              <div className="min-w-0 flex-1 space-y-1">
                <button
                  type="button"
                  onClick={() => updateDailyGoal({ goalMode: goalMode === 'hours' ? 'lessons' : 'hours' })}
                  className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] block truncate text-left"
                >
                  {goalMode === 'hours' ? 'Study Hrs' : 'Lessons'} · 7d {weeklyGoalPct}%
                </button>
                <p className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                  {completedVal}/{targetVal} {goalMode === 'hours' ? 'h' : 'lsn'}
                </p>
                <div className="flex items-center gap-1">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={handleLogProgress}
                    className="h-7 px-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[10px] font-semibold text-[var(--text-primary)] whitespace-nowrap"
                  >
                    {goalMode === 'hours' ? '+30m' : '+1 lsn'}
                  </motion.button>
                  {goalMode === 'hours' && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() => handleLogStudyHours(0.25)}
                      className="h-7 px-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[10px] font-mono text-[var(--text-secondary)] whitespace-nowrap"
                    >
                      +15m
                    </motion.button>
                  )}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    aria-label="Customize daily study goal and weekly consistency"
                    onClick={() => setGoalCustomizeOpen(true)}
                    className="h-7 w-7 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                  </motion.button>
                </div>
              </div>
            </motion.div>
          </Tilt3DCard>

          <Tilt3DCard maxTilt={5} className="rounded-2xl">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
              className="p-3 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-2 h-full"
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[11px] text-[var(--text-muted)]">Due Cards</span>
                <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                  Quiz {avgQuizPct}%
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums leading-none">
                  {totalDueFlashcards}
                </span>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => (dueDeck ? onOpenDeck(dueDeck.id) : onNavigate('flashcards'))}
                  className="h-8 px-2.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Review
                </motion.button>
              </div>
            </motion.div>
          </Tilt3DCard>
        </section>

        {/* 3. Flagship Spotlight Horizontal Swipe Rail */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
              Featured Workspaces
            </span>
            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
              Swipe →
            </span>
          </div>
          <div
            data-hscroll="true"
            className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5"
          >
            {spotlightTools.map((item) => {
              const Icon = item.icon;
              return (
                <motion.button
                  key={item.key}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={item.onPress}
                  className={`snap-start w-[148px] shrink-0 rounded-2xl p-3.5 border flex flex-col justify-between gap-4 text-left transition-colors touch-manipulation ${
                    item.inverted
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                        item.inverted
                          ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--bg-canvas)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </div>
                    <ArrowUpRight
                      className={`w-4 h-4 shrink-0 ${
                        item.inverted ? 'text-[var(--bg-canvas)]/70' : 'text-[var(--text-muted)]'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`font-mono text-[9px] uppercase tracking-[0.14em] ${
                        item.inverted ? 'text-[var(--bg-canvas)]/70' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {item.tag}
                    </p>
                    <p className="text-sm font-semibold truncate leading-tight mt-0.5">
                      {item.title}
                    </p>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        item.inverted ? 'text-[var(--bg-canvas)]/75' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {item.sub}
                    </p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* 4. ALL SCARVEX TOOLS — Complete Interactive Android App Launcher */}
        <section className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-baseline gap-2 min-w-0">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] tracking-tight">
                All Tools
              </h3>
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {filteredMobileTools.length} / {allMobileTools.length}
              </span>
            </div>
            <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                aria-label="Detailed 2-column grid"
                onClick={() => setMobileToolsCompact(false)}
                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                  !mobileToolsCompact
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                aria-label="Compact 3-column Android launcher grid"
                onClick={() => setMobileToolsCompact(true)}
                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                  mobileToolsCompact
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Icons
              </button>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none" />
            <input
              type="search"
              value={mobileToolQuery}
              onChange={(e) => setMobileToolQuery(e.target.value)}
              placeholder="Search all 33 tools (3D Labs, PDF, Quiz, Coding...)"
              aria-label="Search all SCARVEX tools"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus:border-[var(--text-primary)] focus:outline-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors"
            />
            {mobileToolQuery && (
              <button
                type="button"
                aria-label="Clear tool search"
                onClick={() => setMobileToolQuery('')}
                className="absolute right-2 w-8 h-8 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Horizontal Category Filter Bar */}
          <div
            data-hscroll="true"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          >
            {(
              [
                { id: 'all', label: `All (${allMobileTools.length})` },
                ...mobileToolGroupsMeta.map((g) => ({
                  id: g.id,
                  label: g.label,
                })),
              ] as const
            ).map((cat) => {
              const active = mobileToolCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setMobileToolCategory(cat.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors touch-manipulation ${
                    active
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--text-primary)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Tools Grid (Grouped cleanly when browsing All without search, flat when filtered) */}
          {filteredMobileTools.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-2.5">
              <p className="text-xs text-[var(--text-secondary)]">
                No tools matched &ldquo;{mobileToolQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setMobileToolQuery('');
                  setMobileToolCategory('all');
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold"
              >
                Show All Tools
              </button>
            </div>
          ) : mobileToolCategory === 'all' && !normalizedToolQuery ? (
            <div className="space-y-4">
              {mobileToolGroupsMeta.map((group) => {
                const groupTools = allMobileTools.filter((t) => t.category === group.id);
                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10.5px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
                        {group.heading}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                        {groupTools.length}
                      </span>
                    </div>
                    <div
                      className={
                        mobileToolsCompact ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'
                      }
                    >
                      {groupTools.map((tool, idx) => renderToolTile(tool, idx))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className={
                mobileToolsCompact ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'
              }
            >
              {filteredMobileTools.map((tool, idx) => renderToolTile(tool, idx))}
            </div>
          )}
        </section>

        {/* 5. Quick Activity Hub (Today's Tasks · Ranks & Streak · Recent Decks) */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {(
              [
                ['today', 'Today'],
                ['ranks', 'Ranks'],
                ['decks', `Decks (${recentDecks.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobilePanel(id)}
                className={`relative min-h-[36px] rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  mobilePanel === id
                    ? 'text-[var(--bg-canvas)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {mobilePanel === id && (
                  <motion.span
                    layoutId="mobile-dash-segment"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[var(--text-primary)]"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {mobilePanel === 'today' && (
              <motion.div
                key="today"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-3"
              >
                {notes.length === 0 && decks.length === 0 ? (
                  <div className="py-4 flex flex-col items-center justify-center text-center gap-2.5 px-2">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Load starter notes, flashcards, and study blocks to try every AI tool in 1 tap.
                    </p>
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={handleSeed}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold disabled:opacity-50"
                    >
                      {seeding ? 'Preparing...' : 'Load Starter Pack'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        Today&apos;s Tasks
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('planner')}
                        className="text-[11px] text-[var(--text-primary)] font-medium inline-flex items-center gap-0.5"
                      >
                        Planner
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    {todayTasks.length === 0 ? (
                      <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                        All clear today. Tap Planner to schedule study blocks.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {todayTasks.slice(0, 4).map((task) => (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => toggleHomeworkTask(task.id)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center gap-2.5 text-left"
                          >
                            <BouncyCheckmark checked={task.done} variant="circle" size="sm" />
                            <span
                              className={`text-xs flex-1 truncate ${
                                task.done
                                  ? 'line-through text-[var(--text-muted)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {task.title}
                            </span>
                            <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                              {task.subject}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setSelectedNoteId(notes[0]?.id ?? '');
                      setQuizError(null);
                      setQuizModalOpen(true);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    Note Quiz
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setArchiveModalOpen(true)}
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    PDF / JSON
                  </motion.button>
                </div>
              </motion.div>
            )}

            {mobilePanel === 'ranks' && (
              <motion.div
                key="ranks"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
                    <p className="text-[10px] text-[var(--text-muted)]">Global Rank</p>
                    <p className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                      {myGlobalRank ? `#${myGlobalRank}` : '—'}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
                    <p className="text-[10px] text-[var(--text-muted)]">Level {levelInfo.level}</p>
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">
                      {levelInfo.title}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
                    <p className="text-[10px] text-[var(--text-muted)]">Badges</p>
                    <p className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                      {unlockedBadges.length}/{BADGE_CATALOG.length}
                    </p>
                  </div>
                </div>

                {/* Latest Badge + 14-day Monochrome Streak Heatmap */}
                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {latestBadge ? (
                        <BadgeArtwork badge={latestBadge.badge} unlocked={true} size="xs" />
                      ) : (
                        <Award className="w-4 h-4 text-[var(--text-primary)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] text-[var(--text-muted)] leading-none">Latest Badge</p>
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">
                          {latestBadge ? latestBadge.badge.name : 'Complete 1 activity to unlock'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[10.5px] font-semibold text-[var(--text-primary)] shrink-0">
                      {profile?.streakDays ?? 1}d streak
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[var(--border-hairline)]">
                    {mobileHeatmapDays.map((d) => (
                      <span
                        key={d.date}
                        title={`${d.label}: ${d.activitiesCount} activities`}
                        className={`h-3 flex-1 rounded-[3px] border border-[var(--border-hairline)] ${
                          d.level === 0
                            ? 'bg-[var(--bg-surface)]'
                            : d.level === 1
                              ? 'bg-[var(--text-primary)]/25'
                              : d.level === 2
                                ? 'bg-[var(--text-primary)]/50'
                                : d.level === 3
                                  ? 'bg-[var(--text-primary)]/75'
                                  : 'bg-[var(--text-primary)]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('achievements')}
                    className="min-h-[42px] px-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Award className="w-3.5 h-3.5" />
                    Badges
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('certificates')}
                    className="min-h-[42px] px-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Cert
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('leaderboard')}
                    className="min-h-[42px] px-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Ranks
                  </button>
                </div>
              </motion.div>
            )}

            {mobilePanel === 'decks' && (
              <motion.div
                key="decks"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-2.5"
              >
                {recentDecks.length === 0 ? (
                  <div className="py-4 flex flex-col items-center justify-center text-center gap-2.5">
                    <p className="text-xs text-[var(--text-muted)]">No flashcard decks yet.</p>
                    <button
                      type="button"
                      onClick={() => onNavigate('flashcards')}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold"
                    >
                      Create AI Deck
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {recentDecks.slice(0, 3).map((deck, idx) => (
                      <motion.button
                        key={deck.id}
                        type="button"
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.16, delay: idx * 0.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onOpenDeck(deck.id)}
                        className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {deck.title}
                          </p>
                          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {deck.subject} · {deck.cardCount} cards
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--text-primary)] font-semibold shrink-0">
                          {deck.dueCount} due →
                        </span>
                      </motion.button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('flashcards')}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  Open Flashcards Studio
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* 6. Compact Footer Attribution */}
        <AppFooterAttribution compact className="px-0.5 pt-1" />

        {/* Mobile Exam Countdown Edit Modal */}
        {editingExam && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div onClick={() => setEditingExam(false)} className="absolute inset-0 bg-black/80" />
            <form
              onSubmit={handleSaveExamCountdown}
              className="relative z-10 w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Edit Exam Countdown
                </h3>
                <button type="button" onClick={() => setEditingExam(false)} className="p-1 text-[var(--text-muted)]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                value={examTitleDraft}
                onChange={(e) => setExamTitleDraft(e.target.value)}
                placeholder="Exam title"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              />
              <input
                type="date"
                value={examDateDraft}
                onChange={(e) => setExamDateDraft(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-sm font-semibold"
              >
                Save Countdown
              </button>
            </form>
          </div>
        )}

        {/* Mobile AI Daily Study Coach Sheet */}
        <AnimatePresence>
          {coachModalOpen && (
            <div className="fixed inset-0 z-50 flex items-end justify-center">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setCoachModalOpen(false)}
                className="absolute inset-0 bg-black/80"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 w-full max-h-[75dvh] rounded-t-3xl bg-[var(--bg-surface)] border-t border-[var(--border-strong)] p-5 pb-7 space-y-3 overflow-y-auto"
              >
                <div className="w-10 h-1 bg-[var(--border-strong)] rounded-full mx-auto" />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--text-primary)]" />
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      SCARVEX AI Daily Coach
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCoachModalOpen(false)}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-muted)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {dailyCoachError && (
                  <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] flex items-center justify-between gap-2">
                    <span>{dailyCoachError}</span>
                    <button
                      type="button"
                      onClick={handleDailyCoach}
                      className="px-2.5 py-1 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-medium"
                    >
                      Retry
                    </button>
                  </div>
                )}
                <div className="p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[88px]">
                  {dailyCoachText || (dailyCoachBusy ? 'Streaming your ultra-fast study plan...' : 'Tap Refresh to build your daily plan.')}
                </div>
                <button
                  type="button"
                  disabled={dailyCoachBusy}
                  onClick={handleDailyCoach}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {dailyCoachBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {dailyCoachBusy ? 'Streaming...' : 'Refresh AI Plan'}
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Mobile Create Note Quiz Modal */}
        {quizModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              onClick={() => !generatingQuiz && setQuizModalOpen(false)}
              className="absolute inset-0 bg-black/80"
            />
            <div className="relative z-10 w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Create Quiz from Notes
                </h3>
                <button
                  type="button"
                  onClick={() => !generatingQuiz && setQuizModalOpen(false)}
                  className="p-1 text-[var(--text-muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {notes.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-xs text-[var(--text-secondary)]">
                    No saved notes yet. Generate a quiz directly from any topic or photo in Quiz Engine!
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizModalOpen(false);
                      onNavigate('quizzes');
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold"
                  >
                    Open Quiz Engine
                  </button>
                </div>
              ) : (
                <form onSubmit={handleGenerateFromNotes} className="space-y-3">
                  <select
                    value={selectedNoteId || notes[0]?.id}
                    onChange={(e) => setSelectedNoteId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)]"
                  >
                    {notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title} ({n.subject})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                      className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                    <select
                      value={questionCount}
                      onChange={(e) => setQuestionCount(Number(e.target.value))}
                      className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                    >
                      {[4, 5, 8, 10].map((c) => (
                        <option key={c} value={c}>
                          {c} Qs
                        </option>
                      ))}
                    </select>
                  </div>
                  {quizError && <p className="text-xs text-[var(--text-secondary)]">{quizError}</p>}
                  <button
                    type="submit"
                    disabled={generatingQuiz}
                    className="w-full min-h-[44px] rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold disabled:opacity-50"
                  >
                    {generatingQuiz ? 'Generating...' : 'Generate & Start Quiz'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Mobile Daily Study Goal & Weekly Consistency Modal */}
        {goalCustomizeOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Customize Daily Study Goal and Weekly Consistency"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Daily Study Goal &amp; Trends
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {daysHitGoal}/7 days hit ({weeklyConsistencyPct}%) · avg {dailyAvgHours}h/day
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close goal settings"
                  onClick={() => setGoalCustomizeOpen(false)}
                  className="w-9 h-9 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="mobile-target-hours-range" className="text-[var(--text-secondary)]">
                    Daily Target Hours
                  </label>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {targetHours}h / day ({weeklyHoursTarget}h/wk)
                  </span>
                </div>
                <input
                  id="mobile-target-hours-range"
                  type="range"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={targetHours}
                  onChange={(e) => handleSetTargetHours(Number(e.target.value))}
                  className="w-full accent-[var(--text-primary)] cursor-pointer"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {GOAL_HOUR_PRESETS.map((preset) => (
                    <button
                      key={preset.hours}
                      type="button"
                      onClick={() => handleSetTargetHours(preset.hours)}
                      className={`min-h-[36px] px-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
                        targetHours === preset.hours
                          ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {preset.hours}h
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
                <span className="text-xs text-[var(--text-secondary)]">Daily Lessons Target</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Decrease lessons target"
                    onClick={() => handleSetTargetLessons(targetLessons - 1)}
                    className="w-8 h-8 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums min-w-[42px] text-center">
                    {targetLessons} lsn
                  </span>
                  <button
                    type="button"
                    aria-label="Increase lessons target"
                    onClick={() => handleSetTargetLessons(targetLessons + 1)}
                    className="w-8 h-8 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mobile 7-Day Monochrome Consistency Chart with Target Threshold Line */}
              <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="font-medium text-[var(--text-primary)]">7-Day Consistency</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[var(--text-secondary)]">
                    {weekOverWeekDelta < 0 ? (
                      <TrendingDown className="w-3 h-3" />
                    ) : (
                      <TrendingUp className="w-3 h-3" />
                    )}
                    {weekOverWeekDelta > 0
                      ? `+${weekOverWeekDelta}h vs prev 7d`
                      : weekOverWeekDelta < 0
                        ? `${weekOverWeekDelta}h vs prev 7d`
                        : 'Steady vs prev 7d'}
                  </span>
                </div>
                <div className="relative pt-2">
                  <div
                    className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[var(--text-muted)] z-10"
                    style={{ bottom: `calc(18px + ${targetLinePct}% * 0.56)` }}
                  />
                  <div className="grid grid-cols-7 gap-1.5">
                    {weeklyDailyBars.map((day) => {
                      const pct = Math.min(100, Math.round((day.hours / chartMaxHours) * 100));
                      const hit = day.hours >= targetHours;
                      return (
                        <div key={day.key} className="flex flex-col items-center gap-1">
                          <div className="w-full h-14 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-end p-0.5 overflow-hidden">
                            <div
                              className={`w-full rounded-[3px] transition-all duration-300 ${
                                hit
                                  ? 'bg-[var(--text-primary)]'
                                  : day.isToday
                                    ? 'bg-[var(--text-primary)]/75'
                                    : 'bg-[var(--text-primary)]/35'
                              }`}
                              style={{ height: `${Math.max(day.hours > 0 ? 12 : 0, pct)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                            {day.label.slice(0, 2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportWeeklyCsv}
                  className="min-h-[42px] px-3 rounded-xl border bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--text-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  {weeklyCsvExported ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      CSV Exported
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Export CSV
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGoalCustomizeOpen(false)}
                  className="min-h-[42px] px-3 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold whitespace-nowrap"
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Pomodoro Focus Timer Sheet */}
        {mobilePomodoroOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              onClick={() => setMobilePomodoroOpen(false)}
              className="absolute inset-0 bg-black/80"
            />
            <div className="relative z-10 w-full max-w-md max-h-[88vh] overflow-y-auto rounded-2xl">
              <button
                type="button"
                aria-label="Close Pomodoro timer"
                onClick={() => setMobilePomodoroOpen(false)}
                className="absolute right-3 top-3 z-20 w-8 h-8 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
              <DashboardPomodoroWidget
                compact
                tasks={homeworkTasks}
                onCompleteFocusBlock={handleCompletePomodoroBlock}
                onOpenFullFocusMode={() => {
                  setMobilePomodoroOpen(false);
                  onNavigate('focus');
                }}
              />
            </div>
          </div>
        )}

        <StudyArchiveExportModal
          open={archiveModalOpen}
          onClose={() => setArchiveModalOpen(false)}
          viewport={viewport}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Greeting, Streak & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2 border-b border-[var(--border)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            title="Profile picture & settings"
            aria-label="Open profile picture and settings"
            className="shrink-0 rounded-full hover:ring-2 hover:ring-[var(--accent)] transition-all"
          >
            <UserAvatar
              src={avatarUrl}
              name={profile?.displayName}
              size="lg"
              shape="circle"
            />
          </button>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="studio-eyebrow inline-flex items-center gap-1.5">
                {accountRole === 'teacher' ? (
                  <School className="w-3 h-3" strokeWidth={1.5} />
                ) : (
                  <GraduationCap className="w-3 h-3" strokeWidth={1.5} />
                )}
                01 / {accountRole === 'teacher' ? 'TEACHER OVERVIEW' : 'OVERVIEW'}
              </span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
              <span className="font-mono text-[11px] text-[var(--text-dim)] tabular-nums">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                <Flame className="w-3 h-3 text-[var(--text)]" strokeWidth={1.5} />
                <span>{profile?.streakDays ?? 1}d streak</span>
                {unclaimedMilestoneCount > 0 && (
                  <span className="text-[var(--accent)]">
                    · {unclaimedMilestoneCount} ready
                  </span>
                )}
              </span>
              <span aria-hidden="true" className="text-[var(--border-strong)]">·</span>
              <span className="font-mono text-[11px] text-[var(--text-dim)] tabular-nums">
                Lv.{levelInfo.level} · {(profile?.xp ?? 0).toLocaleString()} XP
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-[var(--text)] truncate leading-tight">
              {greetingPhrase}, {profile?.displayName?.split(' ')[0] || (accountRole === 'teacher' ? 'Educator' : 'Scholar')}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setSelectedNoteId(notes[0]?.id ?? '');
              setQuizError(null);
              setQuizModalOpen(true);
            }}
            className="studio-btn-primary min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            Create Quiz
          </button>
          <button
            type="button"
            onClick={onLaunchVoiceTutor}
            className="studio-btn-secondary min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Mic className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
            Voice Tutor
          </button>
          <button
            type="button"
            onClick={() => setArchiveModalOpen(true)}
            aria-label="Export study collections and notes as formatted PDF or structured JSON archive"
            className="studio-btn-secondary min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
            Export
          </button>
        </div>
      </div>

      {/* Today's Learning Overview — Flat 4-Metric Hairline Strip */}
      <section
        aria-label="Today's Learning Overview"
        className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border)] overflow-hidden"
      >
        <div className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="studio-eyebrow">Daily Progress</span>
            <Clock className="w-3.5 h-3.5 text-[var(--text-dim)]" strokeWidth={1.5} />
          </div>
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold text-[var(--text)] tabular-nums tracking-[-0.02em]">
                {primaryGoalPct}%
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {completedVal}/{targetVal}{goalMode === 'hours' ? 'h' : ' lsn'}
              </span>
            </div>
            <div className="h-1 w-full rounded-[2px] bg-[var(--border)] overflow-hidden">
              <div
                style={{ width: `${Math.min(100, primaryGoalPct)}%` }}
                className="h-full rounded-[2px] bg-[var(--accent)] transition-[width] duration-300"
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (dueDeck ? onOpenDeck(dueDeck.id) : onNavigate('flashcards'))}
          className="p-5 text-left hover:bg-[var(--card-hover)] transition-colors flex flex-col justify-between gap-3 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="studio-eyebrow">Flashcards Due</span>
            <Layers className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text)] transition-colors" strokeWidth={1.5} />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-semibold text-[var(--text)] tabular-nums tracking-[-0.02em] leading-none">
                {totalDueFlashcards}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1.5 tabular-nums">
                {decks.length} deck{decks.length === 1 ? '' : 's'} active
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--text-muted)] group-hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors">
              Review
              <ArrowRight className="w-3 h-3" strokeWidth={1.5} />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('progress')}
          className="p-5 text-left hover:bg-[var(--card-hover)] transition-colors flex flex-col justify-between gap-3 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="studio-eyebrow">Quiz Mastery</span>
            <BarChart3 className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text)] transition-colors" strokeWidth={1.5} />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-semibold text-[var(--text)] tabular-nums tracking-[-0.02em] leading-none">
                {avgQuizPct}%
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1.5 tabular-nums">
                {quizzes.length} quiz{quizzes.length === 1 ? '' : 'zes'} logged
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--text-muted)] group-hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors">
              Stats
              <ArrowUpRight className="w-3 h-3" strokeWidth={1.5} />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('achievements')}
          className="p-5 text-left hover:bg-[var(--card-hover)] transition-colors flex flex-col justify-between gap-3 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="studio-eyebrow">Streak</span>
            <Flame className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text)] transition-colors" strokeWidth={1.5} />
          </div>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="font-mono text-2xl font-semibold text-[var(--text)] tabular-nums tracking-[-0.02em] leading-none">
                {profile?.streakDays ?? 1}d
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1.5 tabular-nums">
                Rank {myGlobalRank ? `#${myGlobalRank}` : '—'} · {unlockedBadges.length}/{BADGE_CATALOG.length} badges
              </p>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text)] transition-colors" strokeWidth={1.5} />
          </div>
        </button>
      </section>

      {/* Continue Learning & Recent AI Activity Split Panel */}
      <section aria-label="Continue Learning and Recent AI Activity" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Continue Learning */}
        <div className="lg:col-span-7 p-5 rounded-[10px] bg-[var(--card)] border border-[var(--border)] space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div>
              <p className="studio-eyebrow">Resume</p>
              <h3 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[var(--text)] mt-0.5">
                Continue Learning
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notebooks')}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
            >
              Notebooks
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 border border-[var(--border)] rounded-[8px] overflow-hidden bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => (recentDecks[0] ? onOpenDeck(recentDecks[0].id) : onNavigate('flashcards'))}
              className="group p-4 sm:border-r sm:border-b border-[var(--border)] hover:bg-[var(--card-hover)] text-left transition-colors flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="studio-eyebrow">01 · Deck</p>
                <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                  {recentDecks[0]?.title || 'Start a Flashcard Deck'}
                </p>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {recentDecks[0]
                    ? `${recentDecks[0].dueCount} due · ${recentDecks[0].cardCount} cards`
                    : 'Spaced repetition ready'}
                </p>
              </div>
              <Layers className="w-4 h-4 text-[var(--text-dim)] group-hover:text-[var(--text)] shrink-0 mt-0.5 transition-colors" strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="group p-4 sm:border-b border-[var(--border)] hover:bg-[var(--card-hover)] text-left transition-colors flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="studio-eyebrow">02 · Note</p>
                <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                  {notes[0]?.title || 'Create First Note'}
                </p>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {notes[0] ? `${notes[0].subject} · ${notes.length} total` : 'Markdown notes & summaries'}
                </p>
              </div>
              <NotebookPen className="w-4 h-4 text-[var(--text-dim)] group-hover:text-[var(--text)] shrink-0 mt-0.5 transition-colors" strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pdf')}
              className="group p-4 sm:border-r border-[var(--border)] hover:bg-[var(--card-hover)] text-left transition-colors flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="studio-eyebrow">03 · PDF Lab</p>
                <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                  {pdfs[0]?.title || 'Analyze a Textbook PDF'}
                </p>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {pdfs[0] ? `${pdfs[0].pageCount} pages · ${pdfs.length} uploaded` : 'Extract chapters & study packs'}
                </p>
              </div>
              <FileText className="w-4 h-4 text-[var(--text-dim)] group-hover:text-[var(--text)] shrink-0 mt-0.5 transition-colors" strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('quizzes')}
              className="group p-4 hover:bg-[var(--card-hover)] text-left transition-colors flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <p className="studio-eyebrow">04 · Quiz</p>
                <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                  {quizzes[0]?.title || 'Launch Practice Quiz'}
                </p>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {quizzes[0]
                    ? `${quizzes[0].score}/${quizzes[0].totalQuestions} score · ${quizzes[0].difficulty}`
                    : 'Adaptive question engine'}
                </p>
              </div>
              <ClipboardCheck className="w-4 h-4 text-[var(--text-dim)] group-hover:text-[var(--text)] shrink-0 mt-0.5 transition-colors" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Recent AI Activity */}
        <div className="lg:col-span-5 p-5 rounded-[10px] bg-[var(--card)] border border-[var(--border)] flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div>
              <p className="studio-eyebrow">Activity</p>
              <h3 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[var(--text)] mt-0.5">
                Recent AI Sessions
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center gap-1 transition-colors"
            >
              Open Tutor
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>

          {recentAiSessions.length === 0 ? (
            <EmptyStateCard
              compact
              icon={MessageSquare}
              title="No sessions yet"
              description="Ask a question or upload a PDF to start building your study memory."
              actionLabel="Start AI Tutor"
              onAction={() => onNavigate('assistant')}
            />
          ) : (
            <div className="divide-y divide-[var(--border)] flex-1">
              {recentAiSessions.map((session) => {
                const lastMsg = session.messages[session.messages.length - 1];
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => onNavigate('assistant')}
                    className="w-full py-3 first:pt-0 last:pb-0 text-left hover:opacity-80 transition-opacity flex items-start justify-between gap-3 group"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Bot className="w-3.5 h-3.5 text-[var(--text-dim)] group-hover:text-[var(--text)] shrink-0 transition-colors" strokeWidth={1.5} />
                        <p className="text-[13px] font-medium text-[var(--text)] truncate">
                          {session.title || 'AI Study Session'}
                        </p>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-1 pl-5.5">
                        {lastMsg?.content || `${session.mode.replace('_', ' ')} mode`}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-dim)] tabular-nums shrink-0 mt-0.5">
                      {session.messages.length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Teacher Portal Educator Command Strip (Desktop & Tablet) */}
      {accountRole === 'teacher' && (
        <section className="p-5 rounded-[10px] bg-[var(--card)] border border-[var(--border-strong)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] flex items-center justify-center shrink-0">
              <School className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <p className="studio-eyebrow">Educator Workspace</p>
              <h3 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[var(--text)] truncate mt-0.5">
                {profile?.institutionName
                  ? `${profile.institutionName}${profile.subjectSpecialty ? ` · ${profile.subjectSpecialty}` : ''}`
                  : profile?.subjectSpecialty || 'Classrooms, Grading & Lesson Prep'}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onNavigate('connect')}
              className="studio-btn-primary min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" strokeWidth={1.5} />
              Live Classrooms
            </button>
            <button
              type="button"
              onClick={() => onNavigate('paper_correction')}
              className="studio-btn-secondary min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileCheck2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              Paper AI Grading
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quizzes')}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#111111] hover:bg-[#222222] border border-[#292929] hover:border-[#52525B] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Quiz Builder
            </button>
            <button
              type="button"
              onClick={() => onNavigate('notebooks')}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#111111] hover:bg-[#222222] border border-[#292929] hover:border-[#52525B] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <BookMarked className="w-3.5 h-3.5" />
              AI Lesson Notebooks
            </button>
            <button
              type="button"
              onClick={() => (onOpenLab3D ? onOpenLab3D() : onNavigate('lab3d'))}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#111111] hover:bg-[#222222] border border-[#292929] hover:border-[#52525B] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Atom className="w-3.5 h-3.5" />
              3D Lab Demos
            </button>
          </div>
        </section>
      )}

      {/* SCARVEX Advanced Intelligence Strip */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[#181818] border border-[#292929] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#A1A1AA]">
              SCARVEX Intelligence Suite
            </p>
            <h3 className="font-display text-sm sm:text-base font-semibold text-[#FFFFFF]">
              Central AI Brain, Study Lab, Productivity &amp; Classroom Collaboration
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ai_brain')}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] active:scale-[0.97] transition-all"
          >
            Open AI Brain
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            {
              title: 'AI Brain & Agents',
              meta: 'Multi-AI · 8 Agents · Knowledge Graph',
              icon: Brain,
              target: 'ai_brain' as NavSection,
            },
            {
              title: 'Study Lab',
              meta: 'OCR · Diagrams · Math · Mind Maps',
              icon: FlaskConical,
              target: 'study_tools_v21' as NavSection,
            },
            {
              title: 'Productivity Suite',
              meta: 'Revision · Timetable · Voice · Reports',
              icon: Calendar,
              target: 'productivity_v21' as NavSection,
            },
            {
              title: 'Classroom Collab Hub',
              meta: 'Shared Notes · Group Work · Forums',
              icon: BookMarked,
              target: 'classroom' as NavSection,
            },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.title}
                type="button"
                onClick={() => onNavigate(tile.target)}
                className="group rounded-xl border border-[#292929] bg-[#111111] hover:border-[#52525B] hover:bg-[#222222] active:scale-[0.985] p-3.5 text-left transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className="w-4 h-4 text-[#FFFFFF]" />
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#A1A1AA] group-hover:text-[#FFFFFF] transition-colors" />
                </div>
                <div className="mt-2.5 text-xs font-semibold text-[#FFFFFF]">{tile.title}</div>
                <div className="mt-0.5 text-[11px] text-[#A1A1AA]">{tile.meta}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Empty Workspace Quick Starter Banner */}
      {notes.length === 0 && decks.length === 0 && (
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Load starter notes &amp; flashcard decks
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              Populate Thermodynamics and Neural Networks notes, spaced-repetition cards, and a study block to try AI tools immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-sm font-medium text-[#000000] whitespace-nowrap shrink-0 disabled:opacity-50 scarvex-shimmer-btn"
          >
            {seeding ? 'Preparing...' : 'Load Starter Pack'}
          </button>
        </div>
      )}

      {/* SCARVEX CONNECT QUICK ENTRY */}
      <Tilt3DCard maxTilt={3.5} scaleOnHover={1.008} className="rounded-2xl">
        <section className="rounded-2xl border border-[#292929] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#222222] border border-[#292929] text-[#D0D0D0] flex items-center justify-center shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D0D0D0]">
                SCARVEX CONNECT
              </p>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                Live WebRTC Classrooms, Real-Time Messaging &amp; Study Communities
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Join scheduled classes, collaborate on live whiteboards, message verified teachers, and study together.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('connect')}
            className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            Open SCARVEX CONNECT
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      </Tilt3DCard>

      {/* SCARVEX AI MUSIC STUDIO — TOPIC-TO-SONG FEATURED LAUNCH CARD */}
      <section className="rounded-2xl border border-[#292929] bg-[#111111] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#222222] border border-[#808080] text-[#FFFFFF] flex items-center justify-center shrink-0">
            <Music className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#FFFFFF]">
              SCARVEX AI MUSIC STUDIO · TOPIC-TO-SONG AI
            </p>
            <h3 className="font-display text-base font-semibold text-white truncate">
              Turn Topics, Study Notes &amp; PDFs Into Original Learning Songs
            </h3>
            <p className="text-xs text-[#A1A1AA] truncate">
              10 genres · Multi-language lyrics · Live waveform player · Instant lyrics quiz
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('music_studio')}
          className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-semibold text-[#000000] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
        >
          Open Music Studio
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* SCARVEX 3D LAB — 4 QUICK-LAUNCH LABORATORY CARDS */}
      <section className="rounded-2xl border border-[#292929] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#222222] border border-[#292929] text-[#D0D0D0] flex items-center justify-center shrink-0">
              <Atom className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D0D0D0]">
                SCARVEX 3D LAB · EXPLORE. EXPERIMENT. UNDERSTAND.
              </p>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                Interactive 3D Science Laboratories &amp; Engineering Workbench
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (onOpenLab3D ? onOpenLab3D() : onNavigate('lab3d'))}
            className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            Open All 10 Labs
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              subject: 'physics' as LabSubjectId,
              title: '3D Physics Lab',
              subtitle: 'Projectile motion, optics, pendulums & electromagnetism',
              accent: 'text-[var(--text-primary)] border-[var(--border-strong)] bg-[var(--bg-canvas)]',
              icon: Atom,
            },
            {
              subject: 'chemistry' as LabSubjectId,
              title: '3D Chemistry Lab',
              subtitle: '3D molecules, Bohr atoms, pH titration & gas laws',
              accent: 'text-[var(--text-primary)] border-[var(--border-strong)] bg-[var(--bg-canvas)]',
              icon: FlaskConical,
            },
            {
              subject: 'biology' as LabSubjectId,
              title: '3D Biology Lab',
              subtitle: 'Beating 3D human heart, cells, DNA helix & mitosis',
              accent: 'text-[var(--text-primary)] border-[var(--border-strong)] bg-[var(--bg-canvas)]',
              icon: Dna,
            },
            {
              subject: 'robotics' as LabSubjectId,
              title: 'Robotics Lab',
              subtitle: '3D ultrasonic rover, Arduino code, servos & breadboards',
              accent: 'text-[var(--text-primary)] border-[var(--border-strong)] bg-[var(--bg-canvas)]',
              icon: Cpu,
            },
          ].map((card) => {
            const CardIcon = card.icon;
            return (
              <Tilt3DCard
                key={card.subject}
                maxTilt={10}
                scaleOnHover={1.024}
                className="rounded-xl h-full"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenLab3D ? onOpenLab3D(card.subject) : onNavigate('lab3d')
                  }
                  className="w-full h-full text-left rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[#52525B] p-3.5 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center ${card.accent}`}
                    >
                      <CardIcon className="w-4 h-4" />
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[#FFFFFF] group-hover:translate-x-0.5 transition-all" />
                  </div>
                  <h4 className="text-sm font-semibold text-[var(--text-primary)] mt-2.5">
                    {card.title}
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                    {card.subtitle}
                  </p>
                </button>
              </Tilt3DCard>
            );
          })}
        </div>
      </section>

      {/* QUICK ACTIONS ROW */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { id: 'focus' as NavSection, label: 'Focus & App Lock', meta: 'Pomodoro + Shield', icon: ShieldCheck },
          { id: 'paper_correction' as NavSection, label: 'Paper Check', meta: 'AI Grading', icon: FileCheck2 },
          { id: 'coding' as NavSection, label: 'Coding AI', meta: 'Write & Debug', icon: Code2 },
          { id: 'mood_reset' as NavSection, label: 'Mood Reset', meta: 'Calm Breathing', icon: Wind },
          { id: 'progress' as NavSection, label: 'Progress', meta: `${profile?.xp ?? 0} XP`, icon: TrendingUp },
          { id: 'planner' as NavSection, label: 'Planner', meta: `${homeworkTasks.filter((t) => !t.done).length} tasks left`, icon: Calendar },
        ].map((action, idx) => {
          const Icon = action.icon;
          return (
            <Tilt3DCard
              key={action.id}
              maxTilt={10}
              scaleOnHover={1.024}
              className="rounded-2xl h-full"
            >
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => onNavigate(action.id)}
                className="w-full h-full min-h-[64px] p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left flex items-center gap-3 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-[#181818] text-[#D0D0D0] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {action.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">{action.meta}</p>
                </div>
              </motion.button>
            </Tilt3DCard>
          );
        })}
      </section>

      {/* AI DAILY STUDY COACH */}
      <Tilt3DCard maxTilt={3.5} scaleOnHover={1.008} className="rounded-2xl">
        <section className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFFFFF] text-[#000000] flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  SCARVEX AI Daily Study Coach
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Instant AI priority plan synced with your exam countdown, tasks, and due flashcards
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={dailyCoachBusy}
              onClick={handleDailyCoach}
              className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 scarvex-shimmer-btn"
            >
              {dailyCoachBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {dailyCoachBusy ? 'Planning...' : dailyCoachText ? 'Refresh AI Plan' : 'Get Today’s AI Plan'}
            </button>
          </div>

          {dailyCoachError && (
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
              <span>{dailyCoachError}</span>
              <button
                type="button"
                onClick={handleDailyCoach}
                className="px-2.5 py-1 rounded-lg bg-[#222222] font-medium"
              >
                Retry
              </button>
            </div>
          )}

          {dailyCoachText && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
              {dailyCoachText}
            </div>
          )}
        </section>
      </Tilt3DCard>

      {/* MAIN GRID: Daily Goal Ring + Next Due Flashcards + Exam Countdown & Today's Tasks */}
      <div
        className={`grid gap-5 ${
          viewport === 'desktop'
            ? 'grid-cols-12'
            : viewport === 'tablet'
              ? 'grid-cols-2'
              : 'grid-cols-1'
        }`}
      >
        {/* 1. Daily Study Hours & Goal Tracking Widget with Multi-Ring Progress Indicators */}
        <Tilt3DCard
          maxTilt={3.5}
          scaleOnHover={1.006}
          className={`rounded-2xl ${viewport === 'desktop' ? 'col-span-5' : ''}`}
        >
          <section
            aria-label="Daily Study Hours and Goal Tracking"
            className="h-full p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4"
          >
          <div className="flex items-start justify-between gap-2.5 flex-wrap">
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Daily Study Hours &amp; Goals
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 inline-flex items-center gap-1.5 flex-wrap tabular-nums">
                {(goalMode === 'hours' ? hoursRemaining <= 0 : lessonsRemaining <= 0) ? (
                  <span className="inline-flex items-center gap-1 text-[#D0D0D0] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Daily goal complete
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                    <Clock className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    {goalMode === 'hours'
                      ? `${hoursRemaining}h left today`
                      : `${lessonsRemaining} lessons left`}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span>7d total {weeklyHoursCompleted}h</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => updateDailyGoal({ goalMode: 'hours' })}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                    goalMode === 'hours'
                      ? 'bg-[#FFFFFF] text-[#000000] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Hours
                </button>
                <button
                  type="button"
                  onClick={() => updateDailyGoal({ goalMode: 'lessons' })}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                    goalMode === 'lessons'
                      ? 'bg-[#FFFFFF] text-[#000000] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Lessons
                </button>
              </div>
              <button
                type="button"
                onClick={handleExportWeeklyCsv}
                title="Export weekly learning analytics as CSV summary"
                aria-label="Export weekly learning analytics as CSV"
                className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  weeklyCsvExported
                    ? 'bg-[#181818] border-[#808080] text-[#D0D0D0]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B]'
                }`}
              >
                {weeklyCsvExported ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Exported</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    <span>Export CSV</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGoalCustomizeOpen((prev) => !prev)}
                aria-expanded={goalCustomizeOpen}
                aria-label="Customize daily study goal"
                className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  goalCustomizeOpen
                    ? 'bg-[#181818] border-[#808080] text-[#D0D0D0]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{goalCustomizeOpen ? 'Done' : 'Goal'}</span>
              </button>
            </div>
          </div>

          {/* Customizable Daily Study Goal Panel */}
          {goalCustomizeOpen && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="dashboard-target-hours-slider"
                  className="text-xs font-medium text-[var(--text-primary)]"
                >
                  Daily Target Hours
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    aria-label="Daily target hours numeric input"
                    min={0.5}
                    max={12}
                    step={0.5}
                    value={targetHours}
                    onChange={(e) => handleSetTargetHours(Number(e.target.value))}
                    className="w-16 h-8 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--text-primary)] text-center tabular-nums focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                    hrs/day · {weeklyHoursTarget}h/wk
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <input
                  id="dashboard-target-hours-slider"
                  type="range"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={targetHours}
                  onChange={(e) => handleSetTargetHours(Number(e.target.value))}
                  className="w-full accent-[#FFFFFF] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                  <span>0.5h</span>
                  <span>3h</span>
                  <span>6h</span>
                  <span>9h</span>
                  <span>12h</span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {GOAL_HOUR_PRESETS.map((preset) => (
                  <button
                    key={preset.hours}
                    type="button"
                    onClick={() => handleSetTargetHours(preset.hours)}
                    className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
                      targetHours === preset.hours
                        ? 'bg-[#FFFFFF] border-[#808080] text-[#000000]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <span className="text-xs text-[var(--text-secondary)]">Daily Lessons Target</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Decrease daily lessons target"
                    onClick={() => handleSetTargetLessons(targetLessons - 1)}
                    className="w-7 h-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] hover:border-[#52525B]"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums min-w-[46px] text-center">
                    {targetLessons} lsn
                  </span>
                  <button
                    type="button"
                    aria-label="Increase daily lessons target"
                    onClick={() => handleSetTargetLessons(targetLessons + 1)}
                    className="w-7 h-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] hover:border-[#52525B]"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Primary Progress Ring + Target Adjuster + Quick Study Hours & Live Timer */}
          <div className="flex items-center gap-4 sm:gap-5">
            <SpringProgressRing
              percent={primaryGoalPct}
              size={132}
              radius={ringRadius}
              strokeWidth={9}
              strokeColor="var(--text-primary)"
              delay={0.08}
              ariaLabel={`${goalMode === 'hours' ? 'Daily study hours' : 'Daily lessons'} progress ${primaryGoalPct} percent`}
              className="w-[124px] h-[124px]"
            >
              <span className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums leading-none">
                {primaryGoalPct}%
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums mt-1">
                {completedVal}/{targetVal}
                {goalMode === 'hours' ? 'h' : ' lsn'}
              </span>
            </SpringProgressRing>

            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {goalMode === 'hours' ? 'Daily Hours Target' : 'Daily Lessons Target'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Decrease daily target"
                    onClick={() => handleAdjustTarget(-1)}
                    className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums min-w-[46px] text-center">
                    {targetVal}
                    {goalMode === 'hours' ? 'h' : ' lsn'}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase daily target"
                    onClick={() => handleAdjustTarget(1)}
                    className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Quick Study Hours Log Strip */}
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '+15m', hrs: 0.25 },
                  { label: '+30m', hrs: 0.5 },
                  { label: '+1h', hrs: 1 },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => handleLogStudyHours(btn.hrs)}
                    className="min-h-[36px] px-2 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] font-mono text-xs font-medium text-[var(--text-primary)] transition-colors whitespace-nowrap"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              {/* Live Study Session Timer */}
              <button
                type="button"
                onClick={handleToggleSessionTimer}
                className={`w-full min-h-[36px] px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                  sessionTimerRunning
                    ? 'bg-[#181818] border-[#808080] text-[#D0D0D0]'
                    : 'bg-[var(--bg-canvas)] hover:border-[#52525B] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {sessionTimerRunning ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span className="font-mono tabular-nums">
                      Stop &amp; Log ({formatTimerClock(sessionElapsedSec)})
                    </span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 text-[#D0D0D0] fill-current" />
                    <span>Start Study Timer</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Weekly Consistency Trends Chart with Daily Target Threshold */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] tabular-nums">
              <div className="flex items-center gap-1.5 text-[var(--text-secondary)] flex-wrap">
                <span className="font-semibold text-[var(--text-primary)]">Weekly Consistency</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[var(--text-primary)]">
                  {daysHitGoal}/7 days hit ({weeklyConsistencyPct}%)
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[var(--text-muted)]">avg {dailyAvgHours}h/d</span>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-mono font-medium ${
                  weekOverWeekDelta > 0
                    ? 'text-[#D0D0D0]'
                    : weekOverWeekDelta < 0
                      ? 'text-[#D0D0D0]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {weekOverWeekDelta < 0 ? (
                  <TrendingDown className="w-3 h-3" />
                ) : (
                  <TrendingUp className="w-3 h-3" />
                )}
                {weekOverWeekDelta > 0
                  ? `+${weekOverWeekDelta}h vs prev 7d`
                  : weekOverWeekDelta < 0
                    ? `${weekOverWeekDelta}h vs prev 7d`
                    : 'Steady vs prev 7d'}
              </span>
            </div>

            <div className="relative">
              <div className="grid grid-cols-7 gap-1.5">
                {weeklyDailyBars.map((day) => {
                  const barHeightPct = Math.min(100, Math.round((day.hours / chartMaxHours) * 100));
                  const hitTarget = day.hours >= targetHours;
                  const isSelected = selectedTrendDayKey === day.key;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() =>
                        setSelectedTrendDayKey((prev) => (prev === day.key ? null : day.key))
                      }
                      aria-pressed={isSelected}
                      className="flex flex-col items-center gap-1 group focus:outline-none"
                      title={`${day.label}: ${day.hours}h (Target: ${targetHours}h)`}
                    >
                      <span
                        className={`text-[10px] font-mono tabular-nums leading-none ${
                          hitTarget
                            ? 'text-[#D0D0D0] font-medium'
                            : day.hours > 0
                              ? 'text-[var(--text-secondary)]'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {day.hours > 0 ? `${day.hours.toFixed(day.hours >= 10 ? 0 : 1)}h` : '—'}
                      </span>
                      <div
                        className={`relative w-full h-14 rounded-md bg-[var(--bg-canvas)] border flex items-end overflow-hidden p-0.5 transition-colors ${
                          isSelected
                            ? 'border-[#808080] ring-1 ring-[#808080]'
                            : 'border-[var(--border-hairline)] group-hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {/* Daily Target Threshold Marker */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[#808080] z-10"
                          style={{ bottom: `${targetLinePct}%` }}
                        />
                        <div
                          className={`w-full rounded-[3px] transition-all duration-300 ${
                            hitTarget
                              ? 'bg-[#303030]'
                              : day.isToday
                                ? 'bg-[#FFFFFF]'
                                : 'bg-[#303030]'
                          }`}
                          style={{ height: `${Math.max(day.hours > 0 ? 12 : 0, barHeightPct)}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-mono tabular-nums ${
                          isSelected
                            ? 'text-[#D0D0D0] font-semibold'
                            : day.isToday
                              ? 'text-[var(--text-primary)] font-semibold'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {day.label.slice(0, 2)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const inspectedDay = selectedTrendDayKey
                  ? weeklyDailyBars.find((d) => d.key === selectedTrendDayKey) ?? null
                  : null;
                if (inspectedDay) {
                  const diff = Number((inspectedDay.hours - targetHours).toFixed(2));
                  const met = diff >= 0;
                  return (
                    <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] font-mono tabular-nums">
                      <span className="text-[var(--text-primary)]">
                        {inspectedDay.label} ({inspectedDay.isToday ? 'Today' : inspectedDay.key.slice(5)}):{' '}
                        <strong>{inspectedDay.hours}h</strong> / {targetHours}h target
                      </span>
                      <span className={met ? 'text-[#D0D0D0] font-medium' : 'text-[var(--text-muted)]'}>
                        {met ? `Goal met (+${diff}h)` : `${Math.abs(diff)}h under target`}
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 border-t border-dashed border-[#FFFFFF] inline-block" />
                      Target line: {targetHours}h/day
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[#D0D0D0]">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Goal hit
                      </span>
                      <span className="text-[#D0D0D0]">In progress</span>
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Companion Progress Rings: Secondary Daily Metric + 7-Day Weekly Pace */}
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--border-hairline)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <SpringProgressRing
                percent={companionPct}
                size={54}
                radius={subRingRadius}
                strokeWidth={4.5}
                strokeColor="var(--text-primary)"
                delay={0.18}
                className="w-[52px] h-[52px]"
              >
                <span className="font-mono text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {companionPct}%
                </span>
              </SpringProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {goalMode === 'hours' ? 'Lessons' : 'Study Hours'}
                </p>
                <p className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                  {goalMode === 'hours'
                    ? `${completedLessonsToday}/${targetLessons}`
                    : `${completedHoursToday}/${targetHours}h`}
                </p>
                <button
                  type="button"
                  onClick={() => (goalMode === 'hours' ? handleLogLesson() : handleLogStudyHours(0.5))}
                  className="text-[11px] font-medium text-[var(--text-primary)] hover:underline whitespace-nowrap"
                >
                  {goalMode === 'hours' ? '+1 lesson' : '+30m'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <SpringProgressRing
                percent={weeklyGoalPct}
                size={54}
                radius={subRingRadius}
                strokeWidth={4.5}
                strokeColor="var(--text-secondary)"
                delay={0.28}
                className="w-[52px] h-[52px]"
              >
                <span className="font-mono text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {weeklyGoalPct}%
                </span>
              </SpringProgressRing>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-[var(--text-muted)] truncate">Weekly Goal</p>
                <p className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                  {weeklyHoursCompleted}/{weeklyHoursTarget}h
                </p>
                <span className="text-[11px] text-[var(--text-muted)] truncate block">
                  7-day pace
                </span>
              </div>
            </div>
          </div>
        </section>
        </Tilt3DCard>

        {/* 2. Dashboard Summary Card: Next Due Flashcards + Quick Review */}
        <Tilt3DCard
          maxTilt={6}
          scaleOnHover={1.014}
          className={`rounded-2xl ${viewport === 'desktop' ? 'col-span-3' : ''}`}
        >
          <section className="h-full p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs text-[var(--text-muted)]">Spaced Repetition</p>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-4xl font-semibold font-mono tabular-nums text-[var(--text-primary)]">
                {totalDueFlashcards}
              </h3>
              <span className="text-xs text-[#D0D0D0] font-medium">Next Due</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Quiz Avg</span>
              <span className="font-mono text-[var(--text-primary)] tabular-nums">{avgQuizPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[#FFFFFF] rounded-full transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              {notes.length} notes · {decks.length} decks · {pdfs.length} PDFs
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (dueDeck) {
                onOpenDeck(dueDeck.id);
              } else {
                onNavigate('flashcards');
              }
            }}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{totalDueFlashcards > 0 ? 'Quick Review' : 'Flashcard Studio'}</span>
          </button>
        </section>
        </Tilt3DCard>

        {/* 3. Exam Countdown + Today's Tasks */}
        <Tilt3DCard
          maxTilt={4}
          scaleOnHover={1.008}
          className={`rounded-2xl ${
            viewport === 'desktop' ? 'col-span-4' : viewport === 'tablet' ? 'col-span-2' : ''
          }`}
        >
          <section className="h-full p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4">
          {/* Exam Countdown Header */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[#292929] space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#D0D0D0] uppercase tracking-wider">
                  Exam Countdown
                </p>
                <p className="text-sm font-semibold text-[var(--text-primary)] truncate mt-0.5">
                  {examCountdown.title}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-2xl font-bold text-[#D0D0D0] tabular-nums">
                  {daysUntilExam}d
                </span>
                <button
                  type="button"
                  aria-label="Edit exam countdown"
                  onClick={() => {
                    setExamTitleDraft(examCountdown.title);
                    setExamDateDraft(examCountdown.date);
                    setEditingExam((v) => !v);
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {editingExam && (
              <form onSubmit={handleSaveExamCountdown} className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                <input
                  value={examTitleDraft}
                  onChange={(e) => setExamTitleDraft(e.target.value)}
                  placeholder="Exam title"
                  className="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={examDateDraft}
                    onChange={(e) => setExamDateDraft(e.target.value)}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-lg bg-[#FFFFFF] text-[#000000] text-xs font-medium"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Today's Tasks Checklist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">Today&apos;s Tasks</h4>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="text-xs text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
              >
                Open Planner
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            {todayTasks.length === 0 && upcomingEvents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                No tasks scheduled yet. Add homework or timetable blocks in Planner.
              </p>
            ) : (
              <div className="space-y-1.5">
                {todayTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleHomeworkTask(task.id)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 text-left transition-colors"
                  >
                    <BouncyCheckmark checked={task.done} variant="circle" size="sm" />
                    <span
                      className={`text-xs flex-1 truncate transition-colors ${
                        task.done
                          ? 'line-through text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {task.title}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                      {task.subject}
                    </span>
                  </button>
                ))}
                {upcomingEvents.slice(0, 1).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => toggleStudyEvent(ev.id, !ev.completed)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)] flex items-center gap-2.5 text-left transition-colors"
                  >
                    <BouncyCheckmark checked={ev.completed} variant="rounded" size="sm" />
                    <span
                      className={`text-xs flex-1 truncate transition-colors ${
                        ev.completed
                          ? 'line-through text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {ev.title}
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                      {ev.startTime}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
        </Tilt3DCard>
      </div>

      {/* POMODORO FOCUS TIMER WIDGET */}
      <Tilt3DCard maxTilt={3.5} scaleOnHover={1.006} className="rounded-2xl">
        <DashboardPomodoroWidget
          tasks={homeworkTasks}
          onCompleteFocusBlock={handleCompletePomodoroBlock}
          onOpenFullFocusMode={() => onNavigate('focus')}
        />
      </Tilt3DCard>

      {/* YOUR ACHIEVEMENTS & RANKING + COMPACT LEADERBOARD PREVIEW */}
      <section aria-label="Your Achievements and Ranking" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Achievements & Ranking Overview */}
        <Tilt3DCard maxTilt={3.5} scaleOnHover={1.006} className="rounded-2xl lg:col-span-7">
          <div className="h-full p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#222222] border border-[#292929] text-[#D0D0D0] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D0D0D0]">
                  Your Achievements &amp; Ranking
                </p>
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Level {levelInfo.level} · {levelInfo.title}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('achievements')}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Award className="w-3.5 h-3.5" />
                View All Badges
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Trophy className="w-3.5 h-3.5 text-[#D0D0D0]" />
                View Leaderboard
              </button>
            </div>
          </div>

          {/* Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Badges</p>
              <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                {unlockedBadges.length}
                <span className="text-xs font-normal text-[var(--text-muted)]">/{BADGE_CATALOG.length}</span>
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Total XP</p>
              <p className="font-mono text-lg font-bold text-[#D0D0D0] tabular-nums mt-0.5">
                {(profile?.xp ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Global Rank</p>
              <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                {myGlobalRank ? `#${myGlobalRank}` : '—'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Weekly Rank</p>
              <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                {myWeeklyRank ? `#${myWeeklyRank}` : '—'}
              </p>
            </div>
            <div
              className={`p-3 rounded-xl bg-[var(--bg-canvas)] border col-span-2 sm:col-span-1 transition-colors ${
                unclaimedMilestoneCount > 0
                  ? 'border-[#FFFFFF] scarvex-streak-pulse'
                  : hasUnlockedMilestone
                    ? 'border-[#808080] scarvex-streak-pulse-subtle'
                    : 'border-[var(--border-hairline)]'
              }`}
            >
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Streak</p>
              <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums mt-0.5 flex items-center gap-1.5">
                <Flame
                  className={`w-4 h-4 ${hasUnlockedMilestone ? 'text-[#D0D0D0]' : 'text-[var(--text-muted)]'}`}
                />
                {profile?.streakDays ?? 1}d
              </p>
            </div>
          </div>

          {/* Level XP Progress + Latest Unlocked Badge */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-7 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Level {levelInfo.level} Progress
                </span>
                <span className="font-mono text-[11px] text-[#D0D0D0] tabular-nums">
                  {levelInfo.xpNeededForNext.toLocaleString()} XP to Lv.{levelInfo.level + 1}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('achievements')}
              className="sm:col-span-5 p-3 rounded-xl bg-[var(--bg-canvas)] hover:border-[#52525B] border border-[var(--border-hairline)] flex items-center gap-3 text-left transition-colors"
            >
              {latestBadge ? (
                <BadgeArtwork badge={latestBadge.badge} unlocked={true} size="sm" />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                  <Award className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-[#D0D0D0] font-semibold">
                  Latest Unlocked
                </p>
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {latestBadge ? latestBadge.badge.name : 'No badges yet'}
                </p>
                <p className="text-[10px] text-[var(--text-muted)] truncate">
                  {latestBadge ? `${latestBadge.badge.rarity} · +${latestBadge.badge.xpReward} XP` : 'Start a quiz or study session'}
                </p>
              </div>
            </button>
          </div>
        </div>
        </Tilt3DCard>

        {/* Right: Compact Live Leaderboard Preview */}
        <Tilt3DCard maxTilt={4.5} scaleOnHover={1.01} className="rounded-2xl lg:col-span-5">
          <div className="h-full p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#D0D0D0]" />
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Global Leaderboard
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="text-xs font-medium text-[#D0D0D0] hover:underline inline-flex items-center gap-1"
            >
              Full Rankings
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {globalRanked.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] gap-2">
              <Trophy className="w-7 h-7 text-[#D0D0D0]" />
              <p className="text-xs font-medium text-[var(--text-primary)]">
                {isGuest ? 'Sign in to join Global Rankings' : 'Live rankings appear as learners earn XP'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Only real verified SCARVEX students appear on the leaderboard.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {globalRanked.slice(0, 4).map((entry) => {
                const isMe = entry.userId === activeUid;
                return (
                  <div
                    key={entry.userId}
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                      isMe
                        ? 'bg-[#181818] border-[#808080]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          entry.rank === 1
                            ? 'bg-[#FFFFFF] text-[#000000]'
                            : entry.rank === 2
                              ? 'bg-[#D0D0D0]/20 text-[#FFFFFF] border border-[#D0D0D0]/35'
                              : entry.rank === 3
                                ? 'bg-[#222222] text-[#FFFFFF] border border-[#292929]'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="w-7 h-7 rounded-full bg-[#222222] border border-[#292929] text-[10px] font-bold text-[#FFFFFF] flex items-center justify-center shrink-0">
                        {getInitials(entry.displayName)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {entry.displayName} {isMe && <span className="text-[#D0D0D0]">(You)</span>}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)] font-mono tabular-nums">
                          Lv.{entry.computedLevel} · {entry.computedBadgeCount} badges · {entry.streakDays}d
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#D0D0D0] tabular-nums shrink-0">
                      {entry.displayXp.toLocaleString()} XP
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </Tilt3DCard>
      </section>

      {/* MASTER ACHIEVEMENT CERTIFICATE PROGRESS TRACKER */}
      <Tilt3DCard maxTilt={3.5} scaleOnHover={1.006} className="rounded-2xl">
        <section
          aria-label="Master Achievement Certificate Progress"
          className="p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
              masterCertificate && masterCertificate.status === 'valid'
                ? 'bg-[#181818] border-[#292929] text-[#D0D0D0]'
                : 'bg-[#181818] border-[#292929] text-[#D0D0D0]'
            }`}
          >
            {masterCertificate && masterCertificate.status === 'valid' ? (
              <ShieldCheck className="w-6 h-6" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D0D0D0]">
                Master Achievement Certificate
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                  masterCertificate && masterCertificate.status === 'valid'
                    ? 'bg-[#181818] text-[#D0D0D0]'
                    : 'bg-[#181818] text-[#FFFFFF]'
                }`}
              >
                {masterCertificate && masterCertificate.status === 'valid'
                  ? 'Unlocked'
                  : `Locked · ${unlockedBadges.length}/${BADGE_CATALOG.length} Badges`}
              </span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              {masterCertificate && masterCertificate.status === 'valid'
                ? `Official Certificate Ready · ${masterCertificate.certificateId}`
                : `Earn all ${BADGE_CATALOG.length} achievement badges to unlock your verified A4 PDF certificate`}
            </h3>
            <div className="flex items-center gap-3 pt-1 max-w-md">
              <div className="h-2 flex-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((unlockedBadges.length / Math.max(1, BADGE_CATALOG.length)) * 100),
                    )}%`,
                  }}
                />
              </div>
              <span className="font-mono text-xs font-semibold text-[#D0D0D0] tabular-nums shrink-0">
                {unlockedBadges.length}/{BADGE_CATALOG.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('certificates')}
            className="min-h-[42px] px-4 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
          >
            <Award className="w-4 h-4 text-[#D0D0D0]" />
            View Certificate
          </button>
          {masterCertificate && masterCertificate.status === 'valid' && (
            <button
              type="button"
              disabled={certDownloading}
              onClick={async () => {
                setCertDownloading(true);
                try {
                  await downloadCertificatePdf(masterCertificate);
                } finally {
                  setCertDownloading(false);
                }
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {certDownloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Download Certificate
            </button>
          )}
        </div>
      </section>
      </Tilt3DCard>

      {/* DEDICATED STUDY STREAK TRACKER WITH MILESTONE REWARDS & CALENDAR HEATMAP */}
      <StreakTrackerCard onOpenAchievements={() => onNavigate('achievements')} />

      {/* RECENT DECKS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Recent Decks
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              One-click resume into spaced-repetition study
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('flashcards')}
            className="text-xs font-medium text-[#D0D0D0] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            All Decks
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentDecks.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-[var(--text-secondary)]">
              No flashcard decks yet. Build a deck manually or generate one from any Study Note, PDF, or Photo.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('flashcards')}
              className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-medium text-[#000000] whitespace-nowrap shrink-0"
            >
              Create First Deck
            </button>
          </div>
        ) : viewport === 'desktop' ? (
          <div className="grid grid-cols-4 gap-4">
            {recentDecks.slice(0, 4).map((deck) => (
              <Tilt3DCard
                key={deck.id}
                maxTilt={9}
                scaleOnHover={1.02}
                className="rounded-2xl h-full"
              >
                <button
                  type="button"
                  onClick={() => onOpenDeck(deck.id)}
                  className="group w-full h-full p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-left flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-1">
                    <p className="text-xs text-[var(--text-muted)]">
                      {deck.subject} · {deck.cardCount} cards
                    </p>
                    <h4 className="font-display text-base font-semibold text-[var(--text-primary)] line-clamp-2">
                      {deck.title}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-hairline)]">
                    <span className="font-mono text-[#D0D0D0] tabular-nums">
                      {deck.dueCount} due
                    </span>
                    <span className="text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] inline-flex items-center gap-1">
                      Resume
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              </Tilt3DCard>
            ))}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x snap-mandatory">
            {recentDecks.map((deck) => (
              <Tilt3DCard
                key={deck.id}
                maxTilt={8}
                scaleOnHover={1.018}
                className="snap-start shrink-0 w-[236px] rounded-2xl"
              >
                <button
                  type="button"
                  onClick={() => onOpenDeck(deck.id)}
                  className="w-full h-full p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-left flex flex-col justify-between gap-3 transition-colors hover:border-[#52525B]"
                >
                  <div className="space-y-1">
                    <p className="text-xs text-[var(--text-muted)]">
                      {deck.subject} · {deck.cardCount} cards
                    </p>
                    <h4 className="font-display text-sm font-semibold text-[var(--text-primary)] line-clamp-2">
                      {deck.title}
                    </h4>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-[var(--border-hairline)]">
                    <span className="font-mono text-[#D0D0D0] tabular-nums">
                      {deck.dueCount} due
                    </span>
                    <span className="text-[var(--text-secondary)]">Resume →</span>
                  </div>
                </button>
              </Tilt3DCard>
            ))}
          </div>
        )}
      </section>

      {/* OFFICIAL BRAND & CREATOR SOCIAL LINKS ON HOME PAGE */}
      <HomeSocialStrip />

      {/* CREATE NEW QUIZ FROM STUDY NOTES MODAL */}
      {quizModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !generatingQuiz && setQuizModalOpen(false)}
            className="absolute inset-0 bg-black/70"
          />
          <div className="relative z-10 w-full max-w-md rounded-[10px] bg-[var(--card)] border border-[var(--border-strong)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Create Quiz from Study Notes
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  SCARVEX AI generates randomized multiple-choice questions directly from your note.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !generatingQuiz && setQuizModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {notes.length === 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-[var(--text-secondary)]">
                  You do not have any saved Study Notes yet. Write a note first or use the Study Hub to generate quizzes from a topic, PDF, or photo.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuizModalOpen(false);
                      onNavigate('study');
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-medium"
                  >
                    Open Study Hub
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleGenerateFromNotes} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">Select Study Note</label>
                  <select
                    value={selectedNoteId || notes[0]?.id}
                    onChange={(e) => setSelectedNoteId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                  >
                    {notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title} ({n.subject})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--text-secondary)]">Difficulty</label>
                    <select
                      value={difficulty}
                      onChange={(e) =>
                        setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--text-secondary)]">Questions</label>
                    <select
                      value={questionCount}
                      onChange={(e) => setQuestionCount(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                    >
                      {[4, 5, 8, 10].map((c) => (
                        <option key={c} value={c}>
                          {c} Questions
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {quizError && (
                  <p className="text-xs text-[#D0D0D0] p-2.5 rounded-xl bg-[#181818] border border-[#292929]">
                    {quizError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={generatingQuiz}
                  className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {generatingQuiz ? 'Generating AI Quiz...' : 'Generate & Launch Quiz'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <StudyArchiveExportModal
        open={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        viewport={viewport}
      />
    </div>
  );
}
