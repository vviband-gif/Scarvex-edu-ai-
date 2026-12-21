import {
  ChatSession,
  FlashcardDeck,
  HomeworkTask,
  PdfDocument,
  QuizRecord,
  StreakDayRecord,
  StudyEvent,
  StudyNote,
  UserProfile,
} from '../types/study';

export interface StudyExportPayload {
  profile: UserProfile | null;
  studentClass: string;
  quizzes: QuizRecord[];
  decks: FlashcardDeck[];
  notes: StudyNote[];
  pdfs: PdfDocument[];
  chats: ChatSession[];
  events: StudyEvent[];
  homeworkTasks: HomeworkTask[];
  totalDueFlashcards: number;
}

/**
 * Escapes a value per RFC 4180 and mitigates spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Guard against spreadsheet formula injection in Excel / Sheets
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(cells: (string | number | boolean | null | undefined)[]): string {
  return cells.map(escapeCsvCell).join(',');
}

function formatDateIso(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toISOString().replace('T', ' ').slice(0, 16);
  } catch {
    return '';
  }
}

export function computeAnalyticsRows(data: StudyExportPayload): [string, string | number, string][] {
  const {
    profile,
    studentClass,
    quizzes,
    decks,
    notes,
    pdfs,
    chats,
    events,
    homeworkTasks,
    totalDueFlashcards,
  } = data;

  const completedQuizzes = quizzes.filter((q) => q.completed);
  const avgQuizPct =
    completedQuizzes.length > 0
      ? Math.round(
          completedQuizzes.reduce(
            (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions)) * 100,
            0,
          ) / completedQuizzes.length,
        )
      : 0;
  const totalQuizTimeMin = Math.round(
    quizzes.reduce((acc, q) => acc + Math.max(0, q.timeSpentSec || 0), 0) / 60,
  );
  const totalFlashcards = decks.reduce((acc, d) => acc + Math.max(0, d.cardCount || 0), 0);
  const masteredFlashcards = Math.max(0, totalFlashcards - totalDueFlashcards);
  const completedEvents = events.filter((e) => e.completed).length;
  const completedHomework = homeworkTasks.filter((t) => t.done).length;

  const goalMode = profile?.goalMode ?? 'hours';
  const goalProgressText =
    goalMode === 'hours'
      ? `${(profile?.completedHoursToday ?? 0).toFixed(1)} / ${profile?.targetHours ?? 2} hrs`
      : `${profile?.completedLessonsToday ?? 0} / ${profile?.targetLessons ?? 5} lessons`;

  return [
    ['Scholar Name', profile?.displayName || 'Scholar', 'Profile'],
    ['Student Level', studentClass || 'High School', 'Profile'],
    ['Exported At (UTC)', new Date().toISOString().replace('T', ' ').slice(0, 16), 'Profile'],
    ['Total XP', profile?.xp ?? 0, 'Engagement'],
    ['Current Streak (Days)', profile?.streakDays ?? 1, 'Engagement'],
    ['Daily Goal Mode', goalMode, 'Daily Goal'],
    ['Daily Goal Progress Today', goalProgressText, 'Daily Goal'],
    ['Total Quizzes Created', quizzes.length, 'Quizzes'],
    ['Completed Quizzes', completedQuizzes.length, 'Quizzes'],
    ['Average Quiz Accuracy (%)', avgQuizPct, 'Quizzes'],
    ['Best Quiz Score (%)', profile?.bestQuizScore ?? 0, 'Quizzes'],
    ['Total Quiz Study Time (min)', totalQuizTimeMin, 'Quizzes'],
    ['Flashcard Decks', decks.length, 'Flashcards'],
    ['Total Flashcards', totalFlashcards, 'Flashcards'],
    ['Mastered / Up-to-Date Cards', masteredFlashcards, 'Flashcards'],
    ['Due Flashcards', totalDueFlashcards, 'Flashcards'],
    ['Saved Study Notes', notes.length, 'Study Library'],
    ['Uploaded PDFs', pdfs.length, 'Study Library'],
    ['AI Tutor Chat Sessions', chats.length, 'AI Tutor'],
    ['Completed Study Blocks', `${completedEvents} / ${events.length}`, 'Planner'],
    ['Completed Homework Tasks', `${completedHomework} / ${homeworkTasks.length}`, 'Planner'],
    ['Badges Earned', (profile?.badges ?? []).join('; ') || 'None yet', 'Achievements'],
  ];
}

export function buildLearningAnalyticsCsv(data: StudyExportPayload): string {
  const rows: string[] = [
    toCsvRow(['Category', 'Metric', 'Value']),
    ...computeAnalyticsRows(data).map(([metric, value, category]) =>
      toCsvRow([category, metric, value]),
    ),
  ];
  return `\uFEFF${rows.join('\r\n')}`;
}

export function buildQuizHistoryCsv(quizzes: QuizRecord[]): string {
  const header = toCsvRow([
    'Quiz ID',
    'Date (UTC)',
    'Title',
    'Source Type',
    'Difficulty',
    'Status',
    'Score',
    'Total Questions',
    'Accuracy (%)',
    'Time Spent (sec)',
  ]);

  const sorted = [...quizzes].sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  const body = sorted.map((q) => {
    const total = Math.max(1, q.totalQuestions || q.questions?.length || 1);
    const pct = q.completed ? Math.round((q.score / total) * 100) : 0;
    return toCsvRow([
      q.id,
      formatDateIso(q.createdAtMs),
      q.title,
      q.sourceType,
      q.difficulty,
      q.completed ? 'Completed' : 'In Progress',
      q.score,
      q.totalQuestions,
      q.completed ? pct : '',
      q.timeSpentSec || 0,
    ]);
  });

  return `\uFEFF${[header, ...body].join('\r\n')}`;
}

export function buildFullStudyReportCsv(data: StudyExportPayload): string {
  const lines: string[] = [];

  // Section 1: Learning Analytics Summary
  lines.push(toCsvRow(['SECTION', 'LEARNING ANALYTICS SUMMARY']));
  lines.push(toCsvRow(['Category', 'Metric', 'Value']));
  for (const [metric, value, category] of computeAnalyticsRows(data)) {
    lines.push(toCsvRow([category, metric, value]));
  }

  lines.push('');

  // Section 2: Quiz History
  lines.push(toCsvRow(['SECTION', 'QUIZ HISTORY']));
  lines.push(
    toCsvRow([
      'Quiz ID',
      'Date (UTC)',
      'Title',
      'Source Type',
      'Difficulty',
      'Status',
      'Score',
      'Total Questions',
      'Accuracy (%)',
      'Time Spent (sec)',
    ]),
  );

  const sortedQuizzes = [...data.quizzes].sort(
    (a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0),
  );
  if (sortedQuizzes.length === 0) {
    lines.push(toCsvRow(['No quizzes recorded yet']));
  } else {
    for (const q of sortedQuizzes) {
      const total = Math.max(1, q.totalQuestions || q.questions?.length || 1);
      const pct = q.completed ? Math.round((q.score / total) * 100) : 0;
      lines.push(
        toCsvRow([
          q.id,
          formatDateIso(q.createdAtMs),
          q.title,
          q.sourceType,
          q.difficulty,
          q.completed ? 'Completed' : 'In Progress',
          q.score,
          q.totalQuestions,
          q.completed ? pct : '',
          q.timeSpentSec || 0,
        ]),
      );
    }
  }

  lines.push('');

  // Section 3: Flashcard Deck Mastery
  lines.push(toCsvRow(['SECTION', 'FLASHCARD DECK MASTERY']));
  lines.push(
    toCsvRow(['Deck Title', 'Subject', 'Total Cards', 'Due Cards', 'Up-to-Date (%)', 'Last Studied (UTC)']),
  );

  if (data.decks.length === 0) {
    lines.push(toCsvRow(['No flashcard decks created yet']));
  } else {
    for (const d of data.decks) {
      const totalCards = Math.max(0, d.cardCount || 0);
      const dueCards = Math.max(0, d.dueCount || 0);
      const masteryPct =
        totalCards > 0 ? Math.max(0, Math.round(((totalCards - dueCards) / totalCards) * 100)) : 0;
      lines.push(
        toCsvRow([
          d.title,
          d.subject,
          totalCards,
          dueCards,
          masteryPct,
          formatDateIso(d.lastStudiedAt),
        ]),
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface WeeklyAnalyticsExportPayload {
  profile: UserProfile | null;
  studentClass: string;
  streakHistory: Record<string, StreakDayRecord>;
  quizzes: QuizRecord[];
  decks: FlashcardDeck[];
  notes: StudyNote[];
  pdfs: PdfDocument[];
  events: StudyEvent[];
  homeworkTasks: HomeworkTask[];
  totalDueFlashcards: number;
}

export interface WeeklyDayAnalyticsRow {
  dateKey: string;
  dayLabel: string;
  isToday: boolean;
  minutesStudied: number;
  hoursStudied: number;
  targetHours: number;
  goalMet: boolean;
  activitiesCount: number;
  xpEarned: number;
  quizzesCompleted: number;
  avgQuizAccuracyPct: number | null;
}

function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeWeeklyDailyBreakdown(
  streakHistory: Record<string, StreakDayRecord>,
  profile: UserProfile | null,
  quizzes: QuizRecord[] = [],
): {
  days: WeeklyDayAnalyticsRow[];
  totalHours: number;
  prevWeekHours: number;
  weekOverWeekDeltaHours: number;
  weeklyTargetHours: number;
  weeklyGoalPct: number;
  daysMetTarget: number;
  consistencyPct: number;
  dailyAvgHours: number;
  totalActivities: number;
  totalWeeklyXp: number;
} {
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const utcTodayKey = today.toISOString().slice(0, 10);
  const targetHours = profile?.targetHours ?? 2;
  const completedHoursToday = profile?.completedHoursToday ?? 0;
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Group completed quizzes by local calendar day key
  const quizzesByDay = new Map<string, QuizRecord[]>();
  for (const q of quizzes) {
    if (!q.completed || !q.createdAtMs) continue;
    const key = toLocalDateKey(new Date(q.createdAtMs));
    const list = quizzesByDay.get(key) ?? [];
    list.push(q);
    quizzesByDay.set(key, list);
  }

  const days: WeeklyDayAnalyticsRow[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = toLocalDateKey(d);
    const isToday = key === todayKey;
    const rec = streakHistory[key] ?? (isToday ? streakHistory[utcTodayKey] : undefined);
    const minutesStudied = isToday
      ? Math.max(rec?.minutesStudied || 0, Math.round(completedHoursToday * 60))
      : rec?.minutesStudied || 0;
    const hoursStudied = Number((minutesStudied / 60).toFixed(2));
    const dayQuizzes = quizzesByDay.get(key) ?? [];
    const avgQuizAccuracyPct =
      dayQuizzes.length > 0
        ? Math.round(
            dayQuizzes.reduce(
              (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions || 1)) * 100,
              0,
            ) / dayQuizzes.length,
          )
        : null;

    days.push({
      dateKey: key,
      dayLabel: dayNames[d.getDay()],
      isToday,
      minutesStudied,
      hoursStudied,
      targetHours,
      goalMet: hoursStudied >= targetHours,
      activitiesCount: rec?.activitiesCount ?? 0,
      xpEarned: rec?.xpEarned ?? 0,
      quizzesCompleted: dayQuizzes.length,
      avgQuizAccuracyPct,
    });
  }

  let prevWeekMins = 0;
  for (let offset = 13; offset >= 7; offset--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    prevWeekMins += streakHistory[toLocalDateKey(d)]?.minutesStudied || 0;
  }

  const totalHours = Number(days.reduce((sum, item) => sum + item.hoursStudied, 0).toFixed(2));
  const prevWeekHours = Number((prevWeekMins / 60).toFixed(2));
  const weekOverWeekDeltaHours = Number((totalHours - prevWeekHours).toFixed(2));
  const weeklyTargetHours = Number((targetHours * 7).toFixed(1));
  const weeklyGoalPct = Math.min(
    100,
    Math.round((totalHours / Math.max(0.5, weeklyTargetHours)) * 100),
  );
  const daysMetTarget = days.filter((d) => d.goalMet).length;
  const consistencyPct = Math.round((daysMetTarget / 7) * 100);
  const dailyAvgHours = Number((totalHours / 7).toFixed(2));
  const totalActivities = days.reduce((sum, item) => sum + item.activitiesCount, 0);
  const totalWeeklyXp = days.reduce((sum, item) => sum + item.xpEarned, 0);

  return {
    days,
    totalHours,
    prevWeekHours,
    weekOverWeekDeltaHours,
    weeklyTargetHours,
    weeklyGoalPct,
    daysMetTarget,
    consistencyPct,
    dailyAvgHours,
    totalActivities,
    totalWeeklyXp,
  };
}

export function buildWeeklyLearningAnalyticsCsv(data: WeeklyAnalyticsExportPayload): string {
  const {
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
  } = data;

  const weekly = computeWeeklyDailyBreakdown(streakHistory, profile, quizzes);
  const startKey = weekly.days[0]?.dateKey ?? getDateStamp();
  const endKey = weekly.days[weekly.days.length - 1]?.dateKey ?? getDateStamp();
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const weeklyQuizzes = quizzes
    .filter((q) => (q.createdAtMs ?? 0) >= sevenDaysAgoMs)
    .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  const weeklyCompletedQuizzes = weeklyQuizzes.filter((q) => q.completed && q.totalQuestions > 0);
  const weeklyAvgQuizPct =
    weeklyCompletedQuizzes.length > 0
      ? Math.round(
          weeklyCompletedQuizzes.reduce(
            (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions)) * 100,
            0,
          ) / weeklyCompletedQuizzes.length,
        )
      : 0;

  const allCompletedQuizzes = quizzes.filter((q) => q.completed && q.totalQuestions > 0);
  const allTimeAvgQuizPct =
    allCompletedQuizzes.length > 0
      ? Math.round(
          allCompletedQuizzes.reduce(
            (acc, q) => acc + (q.score / Math.max(1, q.totalQuestions)) * 100,
            0,
          ) / allCompletedQuizzes.length,
        )
      : 0;

  const totalFlashcards = decks.reduce((acc, d) => acc + Math.max(0, d.cardCount || 0), 0);
  const completedTasks = homeworkTasks.filter((t) => t.done).length;
  const completedEvents = events.filter((e) => e.completed).length;
  const wowFormatted =
    weekly.weekOverWeekDeltaHours > 0
      ? `+${weekly.weekOverWeekDeltaHours}`
      : String(weekly.weekOverWeekDeltaHours);

  const lines: string[] = [];

  // Section 1: Weekly Learning Analytics Overview
  lines.push(toCsvRow(['SECTION', 'WEEKLY LEARNING ANALYTICS SUMMARY']));
  lines.push(toCsvRow(['Category', 'Metric', 'Value']));
  const summaryRows: [string, string, string | number][] = [
    ['Profile', 'Scholar Name', profile?.displayName || 'Scholar'],
    ['Profile', 'Student Level', studentClass || 'High School'],
    ['Profile', 'Reporting Window', `${startKey} to ${endKey}`],
    ['Profile', 'Exported At (UTC)', new Date().toISOString().replace('T', ' ').slice(0, 16)],
    ['Weekly Study Time', 'Total Study Hours (Last 7 Days)', weekly.totalHours],
    ['Weekly Study Time', 'Previous 7 Days Study Hours', weekly.prevWeekHours],
    ['Weekly Study Time', 'Week-over-Week Change (hrs)', wowFormatted],
    ['Weekly Study Time', 'Daily Average Study Time (hrs)', weekly.dailyAvgHours],
    ['Weekly Goals', 'Daily Target Hours', profile?.targetHours ?? 2],
    ['Weekly Goals', 'Weekly Target Hours', weekly.weeklyTargetHours],
    ['Weekly Goals', 'Weekly Goal Completion (%)', weekly.weeklyGoalPct],
    ['Weekly Goals', 'Days Target Met (of 7)', weekly.daysMetTarget],
    ['Weekly Goals', 'Weekly Consistency Rate (%)', weekly.consistencyPct],
    ['Engagement', 'Weekly Activities Logged', weekly.totalActivities],
    ['Engagement', 'Weekly XP Earned', weekly.totalWeeklyXp],
    ['Engagement', 'Total XP', profile?.xp ?? 0],
    ['Engagement', 'Current Streak (Days)', profile?.streakDays ?? 1],
    ['Quizzes', 'Quizzes Completed (Last 7 Days)', weeklyCompletedQuizzes.length],
    ['Quizzes', 'Weekly Average Quiz Accuracy (%)', weeklyAvgQuizPct],
    ['Quizzes', 'All-Time Average Quiz Accuracy (%)', allTimeAvgQuizPct],
    ['Quizzes', 'Best Quiz Score (%)', profile?.bestQuizScore ?? 0],
    ['Library & Planner', 'Flashcard Decks / Total Cards', `${decks.length} decks (${totalFlashcards} cards)`],
    ['Library & Planner', 'Due Flashcards', totalDueFlashcards],
    ['Library & Planner', 'Saved Notes / Uploaded PDFs', `${notes.length} notes / ${pdfs.length} PDFs`],
    ['Library & Planner', 'Completed Homework Tasks', `${completedTasks} / ${homeworkTasks.length}`],
    ['Library & Planner', 'Completed Study Blocks', `${completedEvents} / ${events.length}`],
  ];
  for (const row of summaryRows) {
    lines.push(toCsvRow(row));
  }

  lines.push('');

  // Section 2: Daily Breakdown (Last 7 Days)
  lines.push(toCsvRow(['SECTION', 'DAILY STUDY BREAKDOWN (LAST 7 DAYS)']));
  lines.push(
    toCsvRow([
      'Date',
      'Day',
      'Study Minutes',
      'Study Hours',
      'Target Hours',
      'Goal Met',
      'Activities Logged',
      'XP Earned',
      'Quizzes Completed',
      'Avg Quiz Accuracy (%)',
    ]),
  );
  for (const day of weekly.days) {
    lines.push(
      toCsvRow([
        day.dateKey,
        day.isToday ? `${day.dayLabel} (Today)` : day.dayLabel,
        day.minutesStudied,
        day.hoursStudied,
        day.targetHours,
        day.goalMet ? 'Yes' : 'No',
        day.activitiesCount,
        day.xpEarned,
        day.quizzesCompleted,
        day.avgQuizAccuracyPct !== null ? day.avgQuizAccuracyPct : '',
      ]),
    );
  }

  lines.push('');

  // Section 3: Quizzes Taken This Week
  lines.push(toCsvRow(['SECTION', 'WEEKLY QUIZ ACTIVITY (LAST 7 DAYS)']));
  lines.push(
    toCsvRow([
      'Date (UTC)',
      'Title',
      'Difficulty',
      'Source Type',
      'Status',
      'Score',
      'Total Questions',
      'Accuracy (%)',
      'Time Spent (min)',
    ]),
  );
  if (weeklyQuizzes.length === 0) {
    lines.push(toCsvRow(['No quizzes recorded in the last 7 days']));
  } else {
    for (const q of weeklyQuizzes) {
      const total = Math.max(1, q.totalQuestions || q.questions?.length || 1);
      const pct = q.completed ? Math.round((q.score / total) * 100) : '';
      lines.push(
        toCsvRow([
          formatDateIso(q.createdAtMs),
          q.title,
          q.difficulty,
          q.sourceType,
          q.completed ? 'Completed' : 'In Progress',
          q.score,
          q.totalQuestions,
          pct,
          Number(((q.timeSpentSec || 0) / 60).toFixed(1)),
        ]),
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
