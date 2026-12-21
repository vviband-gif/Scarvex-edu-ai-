import {
  BadgeCategory,
  BadgeDefinition,
  BadgeProgressItem,
  BadgeRarity,
  LeaderboardEntry,
  LeaderboardTimeframe,
  NavSection,
  StreakDayRecord,
  UserBadgeRecord,
  UserProfile,
} from '../types/study';

/**
 * 8 major SCARVEX learning modules tracked for the Explorer special badge.
 */
export const EXPLORER_MODULES: NavSection[] = [
  'dashboard',
  'assistant',
  'flashcards',
  'quizzes',
  'notes',
  'pdf',
  'focus',
  'games',
];

/**
 * Complete catalog of 19 SCARVEX EDU AI Badges across 4 categories.
 */
export const BADGE_CATALOG: BadgeDefinition[] = [
  // A. Learning Badges (5)
  {
    id: 'first_steps',
    name: 'First Steps',
    category: 'learning',
    rarity: 'Common',
    description: 'Begin your SCARVEX journey by completing your first study activity.',
    requirement: 'Complete 1 learning activity',
    target: 1,
    xpReward: 25,
    icon: 'footprints',
  },
  {
    id: 'knowledge_seeker',
    name: 'Knowledge Seeker',
    category: 'learning',
    rarity: 'Uncommon',
    description: 'Build steady momentum across flashcards, notes, quizzes, and focus sessions.',
    requirement: 'Complete 10 learning activities',
    target: 10,
    xpReward: 75,
    icon: 'compass',
  },
  {
    id: 'dedicated_learner',
    name: 'Dedicated Learner',
    category: 'learning',
    rarity: 'Rare',
    description: 'Show disciplined academic commitment with fifty verified study sessions.',
    requirement: 'Complete 50 learning activities',
    target: 50,
    xpReward: 200,
    icon: 'book_open',
  },
  {
    id: 'master_learner',
    name: 'Master Learner',
    category: 'learning',
    rarity: 'Epic',
    description: 'Reach elite mastery through one hundred completed study activities.',
    requirement: 'Complete 100 learning activities',
    target: 100,
    xpReward: 400,
    icon: 'graduation',
  },
  {
    id: 'learning_legend',
    name: 'Learning Legend',
    category: 'learning',
    rarity: 'Legendary',
    description: 'Stand among the highest scholars with five hundred completed learning activities.',
    requirement: 'Complete 500 learning activities',
    target: 500,
    xpReward: 1000,
    icon: 'crown',
  },

  // B. Quiz Badges (5)
  {
    id: 'first_victory',
    name: 'First Victory',
    category: 'quiz',
    rarity: 'Common',
    description: 'Test your recall and complete your first SCARVEX quiz.',
    requirement: 'Complete 1 quiz',
    target: 1,
    xpReward: 30,
    icon: 'flag',
  },
  {
    id: 'quiz_champion',
    name: 'Quiz Champion',
    category: 'quiz',
    rarity: 'Uncommon',
    description: 'Demonstrate sharp exam readiness across multiple quiz attempts.',
    requirement: 'Achieve 75% or higher in 5 quizzes',
    target: 5,
    xpReward: 100,
    icon: 'medal',
  },
  {
    id: 'quiz_expert',
    name: 'Quiz Expert',
    category: 'quiz',
    rarity: 'Rare',
    description: 'Consistently excel in timed recall drills and AI exam assessments.',
    requirement: 'Achieve 75% or higher in 10 quizzes',
    target: 10,
    xpReward: 220,
    icon: 'target',
  },
  {
    id: 'quiz_master',
    name: 'Quiz Master',
    category: 'quiz',
    rarity: 'Epic',
    description: 'Command every syllabus topic with thirty high-scoring quizzes.',
    requirement: 'Achieve 75% or higher in 30 quizzes',
    target: 30,
    xpReward: 450,
    icon: 'shield_star',
  },
  {
    id: 'quiz_legend',
    name: 'Quiz Legend',
    category: 'quiz',
    rarity: 'Legendary',
    description: 'Achieve legendary accuracy across forty high-scoring quizzes.',
    requirement: 'Achieve 75% or higher in 40 quizzes',
    target: 40,
    xpReward: 800,
    icon: 'trophy',
  },

  // C. Consistency Badges (4)
  {
    id: 'getting_started',
    name: 'Getting Started',
    category: 'consistency',
    rarity: 'Common',
    description: 'Show up for three consecutive days of focused study.',
    requirement: 'Reach a 3-day learning streak',
    target: 3,
    xpReward: 50,
    icon: 'flame_spark',
  },
  {
    id: 'consistency_pro',
    name: 'Consistency Pro',
    category: 'consistency',
    rarity: 'Uncommon',
    description: 'Maintain an unbroken full week of daily academic progress.',
    requirement: 'Reach a 7-day learning streak',
    target: 7,
    xpReward: 120,
    icon: 'flame',
  },
  {
    id: 'dedicated_mind',
    name: 'Dedicated Mind',
    category: 'consistency',
    rarity: 'Epic',
    description: 'Turn daily revision into an unbreakable thirty-day habit.',
    requirement: 'Reach a 30-day learning streak',
    target: 30,
    xpReward: 500,
    icon: 'calendar_flame',
  },
  {
    id: 'unstoppable',
    name: 'Unstoppable',
    category: 'consistency',
    rarity: 'Legendary',
    description: 'One hundred uninterrupted days of pure learning discipline.',
    requirement: 'Reach a 100-day learning streak',
    target: 100,
    xpReward: 1500,
    icon: 'infinity_flame',
  },

  // D. Special Badges (5)
  {
    id: 'early_adopter',
    name: 'Early Adopter',
    category: 'special',
    rarity: 'Uncommon',
    description: 'Founding scholar member of the SCARVEX EDU AI learning platform.',
    requirement: 'Join SCARVEX EDU AI',
    target: 1,
    xpReward: 50,
    icon: 'diamond_star',
  },
  {
    id: 'perfect_score',
    name: 'Perfect Score',
    category: 'special',
    rarity: 'Rare',
    description: 'Answer every single question accurately with zero mistakes.',
    requirement: 'Achieve 100% in a quiz',
    target: 1,
    xpReward: 150,
    icon: 'bullseye',
  },
  {
    id: 'explorer',
    name: 'Explorer',
    category: 'special',
    rarity: 'Rare',
    description: 'Venture through all major SCARVEX study engines and interactive labs.',
    requirement: 'Explore all 8 major learning modules',
    target: EXPLORER_MODULES.length,
    xpReward: 180,
    icon: 'orbit',
  },
  {
    id: 'bookworm',
    name: 'Bookworm',
    category: 'special',
    rarity: 'Epic',
    description: 'Extract insights and study packs across twenty PDF learning sessions.',
    requirement: 'Complete 20 PDF-based learning sessions',
    target: 20,
    xpReward: 320,
    icon: 'file_sparkles',
  },
  {
    id: 'ai_explorer',
    name: 'AI Explorer',
    category: 'special',
    rarity: 'Epic',
    description: 'Collaborate deeply with SCARVEX AI Tutor across twenty sessions.',
    requirement: 'Complete 20 AI Tutor sessions',
    target: 20,
    xpReward: 320,
    icon: 'bot_spark',
  },
];

export const BADGE_BY_ID: Record<string, BadgeDefinition> = BADGE_CATALOG.reduce(
  (acc, badge) => {
    acc[badge.id] = badge;
    return acc;
  },
  {} as Record<string, BadgeDefinition>,
);

export const BADGE_CATEGORY_META: Record<
  BadgeCategory,
  { label: string; subtitle: string }
> = {
  learning: { label: 'Learning', subtitle: 'Study volume milestones' },
  quiz: { label: 'Quiz', subtitle: 'Assessment mastery & accuracy' },
  consistency: { label: 'Consistency', subtitle: 'Daily learning streak discipline' },
  special: { label: 'Special', subtitle: 'Rare honors & deep exploration' },
};

export const RARITY_ORDER: Record<BadgeRarity, number> = {
  Common: 1,
  Uncommon: 2,
  Rare: 3,
  Epic: 4,
  Legendary: 5,
};

export interface StreakMilestone {
  days: number;
  title: string;
  xpBonus: number;
  badgeId?: string;
}

export const STREAK_MILESTONES: StreakMilestone[] = [
  { days: 3, title: 'Spark Ignited', xpBonus: 40, badgeId: 'getting_started' },
  { days: 7, title: 'Weekly Rhythm', xpBonus: 100, badgeId: 'consistency_pro' },
  { days: 14, title: 'Fortnight Focus', xpBonus: 180 },
  { days: 30, title: 'Dedicated Mind', xpBonus: 350, badgeId: 'dedicated_mind' },
  { days: 60, title: 'Iron Discipline', xpBonus: 600 },
  { days: 100, title: 'Unstoppable', xpBonus: 1000, badgeId: 'unstoppable' },
];

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getTodayDateKey(prev);
}

/**
 * ISO-8601 week key (e.g., "2026-W50") for automatic weekly leaderboard resets.
 */
export function getCurrentWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Calendar month key (e.g., "2026-12") for automatic monthly leaderboard resets.
 */
export function getCurrentMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export interface LevelInfo {
  level: number;
  title: string;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPct: number;
}

const LEVEL_TITLES = [
  'Initiate',
  'Apprentice',
  'Scholar',
  'Adept',
  'Specialist',
  'Strategist',
  'Virtuoso',
  'Master',
  'Grandmaster',
  'Luminary',
  'Legend',
];

/**
 * Transparent quadratic XP curve:
 * Level 1: 0 XP, Level 2: 200 XP, Level 3: 500 XP, Level 4: 900 XP, ...
 * Step size increases by +100 XP per level: delta(L -> L+1) = 100 * (L + 1)
 */
export function getLevelInfo(rawXp: number): LevelInfo {
  const xp = Math.max(0, Math.floor(Number.isFinite(rawXp) ? rawXp : 0));
  let level = 1;
  let floorXp = 0;
  let step = 200;

  while (xp >= floorXp + step && level < 100) {
    floorXp += step;
    level += 1;
    step = 100 * (level + 1);
  }

  const nextLevelXp = floorXp + step;
  const xpIntoLevel = xp - floorXp;
  const progressPct = Math.min(100, Math.max(0, Math.round((xpIntoLevel / step) * 100)));
  const titleIdx = Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 2));

  return {
    level,
    title: LEVEL_TITLES[titleIdx],
    currentLevelXp: floorXp,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext: Math.max(0, nextLevelXp - xp),
    progressPct,
  };
}

export interface GamificationMetrics {
  activitiesCompleted: number;
  quizzesCompleted: number;
  highScoreQuizzes: number;
  perfectQuizzes: number;
  streakDays: number;
  longestStreak: number;
  exploredModulesCount: number;
  pdfSessions: number;
  aiTutorSessions: number;
  joined: boolean;
}

export function extractMetricsFromState(
  profile: UserProfile | null,
  counts?: {
    completedQuizzes?: number;
    highScoreQuizzes?: number;
    perfectQuizzes?: number;
    pdfCount?: number;
    chatCount?: number;
    noteCount?: number;
  },
): GamificationMetrics {
  const p = profile;
  const quizzesCompleted = Math.max(
    p?.quizzesCompleted ?? 0,
    counts?.completedQuizzes ?? 0,
  );
  const highScoreQuizzes = Math.max(
    p?.highScoreQuizzes ?? 0,
    counts?.highScoreQuizzes ?? 0,
  );
  const perfectQuizzes = Math.max(
    p?.perfectQuizzes ?? 0,
    counts?.perfectQuizzes ?? 0,
    (p?.bestQuizScore ?? 0) >= 100 ? 1 : 0,
  );
  const pdfSessions = Math.max(p?.pdfSessions ?? 0, counts?.pdfCount ?? 0);
  const aiTutorSessions = Math.max(p?.aiTutorSessions ?? 0, counts?.chatCount ?? 0);
  const activitiesCompleted = Math.max(
    p?.activitiesCompleted ?? 0,
    quizzesCompleted + pdfSessions + aiTutorSessions + (counts?.noteCount ?? 0),
  );
  const streakDays = Math.max(0, p?.streakDays ?? 0);
  const longestStreak = Math.max(streakDays, p?.longestStreak ?? 0);
  const explored = Array.isArray(p?.exploredModules)
    ? p.exploredModules.filter((m) => (EXPLORER_MODULES as string[]).includes(m))
    : [];
  const exploredModulesCount = new Set(explored).size;

  return {
    activitiesCompleted,
    quizzesCompleted,
    highScoreQuizzes,
    perfectQuizzes,
    streakDays,
    longestStreak,
    exploredModulesCount,
    pdfSessions,
    aiTutorSessions,
    joined: Boolean(p),
  };
}

export function getBadgeCurrentValue(badgeId: string, m: GamificationMetrics): number {
  switch (badgeId) {
    case 'first_steps':
    case 'knowledge_seeker':
    case 'dedicated_learner':
    case 'master_learner':
    case 'learning_legend':
      return m.activitiesCompleted;
    case 'first_victory':
      return m.quizzesCompleted;
    case 'quiz_champion':
    case 'quiz_expert':
    case 'quiz_master':
    case 'quiz_legend':
      return m.highScoreQuizzes;
    case 'getting_started':
    case 'consistency_pro':
    case 'dedicated_mind':
    case 'unstoppable':
      return m.longestStreak;
    case 'early_adopter':
      return m.joined ? 1 : 0;
    case 'perfect_score':
      return m.perfectQuizzes;
    case 'explorer':
      return m.exploredModulesCount;
    case 'bookworm':
      return m.pdfSessions;
    case 'ai_explorer':
      return m.aiTutorSessions;
    default:
      return 0;
  }
}

export function evaluateBadgeProgress(
  metrics: GamificationMetrics,
  unlockedRecords: Record<string, UserBadgeRecord>,
): BadgeProgressItem[] {
  return BADGE_CATALOG.map((badge) => {
    const rec = unlockedRecords[badge.id];
    const rawCurrent = getBadgeCurrentValue(badge.id, metrics);
    const unlocked = Boolean(rec);
    const current = unlocked ? Math.max(badge.target, rawCurrent) : Math.min(rawCurrent, badge.target);
    const percent = Math.min(100, Math.round((current / Math.max(1, badge.target)) * 100));
    return {
      badge,
      unlocked,
      unlockedAtMs: rec?.unlockedAtMs,
      current,
      target: badge.target,
      percent,
    };
  });
}

export function findNewlyQualifiedBadges(
  metrics: GamificationMetrics,
  unlockedRecords: Record<string, UserBadgeRecord>,
): BadgeDefinition[] {
  return BADGE_CATALOG.filter((badge) => {
    if (unlockedRecords[badge.id]) return false;
    const current = getBadgeCurrentValue(badge.id, metrics);
    return current >= badge.target;
  });
}

export function getEntryXpForTimeframe(
  entry: LeaderboardEntry,
  timeframe: LeaderboardTimeframe,
  currentWeekKey = getCurrentWeekKey(),
  currentMonthKey = getCurrentMonthKey(),
): number {
  if (timeframe === 'weekly') {
    if (entry.weekKey && entry.weekKey !== currentWeekKey) return 0;
    return Math.max(0, entry.weeklyXp ?? 0);
  }
  if (timeframe === 'monthly') {
    if (entry.monthKey && entry.monthKey !== currentMonthKey) return 0;
    return Math.max(0, entry.monthlyXp ?? 0);
  }
  return Math.max(0, entry.xp ?? 0);
}

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
  displayXp: number;
  computedLevel: number;
  computedBadgeCount: number;
}

/**
 * Deterministic leaderboard ranking & tie-breaking:
 * 1. Timeframe XP (desc)
 * 2. Best Quiz Score (desc)
 * 3. Learning Streak Days (desc)
 * 4. Quizzes Completed (desc)
 * 5. Total XP (desc)
 * 6. User ID (asc — deterministic final tie-breaker)
 */
export function rankLeaderboardEntries(
  entries: LeaderboardEntry[],
  timeframe: LeaderboardTimeframe,
): RankedLeaderboardEntry[] {
  const weekKey = getCurrentWeekKey();
  const monthKey = getCurrentMonthKey();

  const deduped = new Map<string, LeaderboardEntry>();
  for (const entry of entries) {
    if (!entry?.userId) continue;
    deduped.set(entry.userId, entry);
  }

  const enriched = Array.from(deduped.values()).map((entry) => {
    const displayXp = getEntryXpForTimeframe(entry, timeframe, weekKey, monthKey);
    const computedLevel = entry.level ?? getLevelInfo(entry.xp).level;
    const computedBadgeCount = Math.max(0, entry.badgeCount ?? 0);
    return {
      ...entry,
      displayXp,
      computedLevel,
      computedBadgeCount,
    };
  });

  enriched.sort((a, b) => {
    if (b.displayXp !== a.displayXp) return b.displayXp - a.displayXp;
    if ((b.bestQuizScore ?? 0) !== (a.bestQuizScore ?? 0)) {
      return (b.bestQuizScore ?? 0) - (a.bestQuizScore ?? 0);
    }
    if ((b.streakDays ?? 0) !== (a.streakDays ?? 0)) {
      return (b.streakDays ?? 0) - (a.streakDays ?? 0);
    }
    if ((b.quizzesCompleted ?? 0) !== (a.quizzesCompleted ?? 0)) {
      return (b.quizzesCompleted ?? 0) - (a.quizzesCompleted ?? 0);
    }
    if (b.xp !== a.xp) return b.xp - a.xp;
    return a.userId.localeCompare(b.userId);
  });

  return enriched.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export interface HeatmapCell {
  date: string;
  label: string;
  activitiesCount: number;
  minutesStudied: number;
  xpEarned: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
}

/**
 * Builds an 84-day (12-week) study consistency heatmap ending today.
 */
export function buildStreakHeatmap(
  streakRecords: Record<string, StreakDayRecord>,
  weeks = 12,
): HeatmapCell[][] {
  const totalDays = weeks * 7;
  const today = new Date();
  const todayKey = getTodayDateKey(today);

  // Align grid so the final column ends on Saturday (or today in the last column)
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - (totalDays - 1));

  const flat: HeatmapCell[] = [];
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = getTodayDateKey(d);
    const rec = streakRecords[key];
    const acts = rec?.activitiesCount ?? 0;
    const mins = rec?.minutesStudied ?? 0;
    const xp = rec?.xpEarned ?? 0;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (acts >= 6 || xp >= 120) level = 4;
    else if (acts >= 4 || xp >= 70) level = 3;
    else if (acts >= 2 || xp >= 30) level = 2;
    else if (acts >= 1 || xp > 0) level = 1;

    flat.push({
      date: key,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
      activitiesCount: acts,
      minutesStudied: mins,
      xpEarned: xp,
      level,
      isToday: key === todayKey,
    });
  }

  const columns: HeatmapCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    columns.push(flat.slice(w * 7, w * 7 + 7));
  }
  return columns;
}

export function getInitials(displayName: string): string {
  const parts = (displayName || 'Scholar').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
