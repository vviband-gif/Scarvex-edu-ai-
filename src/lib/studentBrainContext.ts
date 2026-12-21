import type {
  AccountRole,
  FlashcardDeck,
  HomeworkTask,
  PdfDocument,
  QuizRecord,
  StudyEvent,
  StudyNote,
  UserProfile,
} from '../types/study';
import type { BrainContextPermissions, SharedStudentContext } from '../types/v21';

const PERM_KEY = 'scarvex_v21_brain_permissions_v1';

export function loadBrainPermissions(): BrainContextPermissions {
  try {
    const raw = localStorage.getItem(PERM_KEY);
    if (!raw) {
      return {
        includeNotes: true,
        includePdfs: true,
        includeQuizzes: true,
        includeFlashcards: true,
        includePlanner: true,
        includeHomework: true,
        includeAnalytics: true,
      };
    }
    const parsed = JSON.parse(raw) as Partial<BrainContextPermissions>;
    return {
      includeNotes: parsed.includeNotes !== false,
      includePdfs: parsed.includePdfs !== false,
      includeQuizzes: parsed.includeQuizzes !== false,
      includeFlashcards: parsed.includeFlashcards !== false,
      includePlanner: parsed.includePlanner !== false,
      includeHomework: parsed.includeHomework !== false,
      includeAnalytics: parsed.includeAnalytics !== false,
    };
  } catch {
    return {
      includeNotes: true,
      includePdfs: true,
      includeQuizzes: true,
      includeFlashcards: true,
      includePlanner: true,
      includeHomework: true,
      includeAnalytics: true,
    };
  }
}

export function saveBrainPermissions(perms: BrainContextPermissions): void {
  try {
    localStorage.setItem(PERM_KEY, JSON.stringify(perms));
  } catch {
    // ignore storage quota errors
  }
}

export function buildSharedStudentContext(params: {
  role: AccountRole;
  profile: UserProfile | null;
  notes: StudyNote[];
  pdfs: PdfDocument[];
  quizzes: QuizRecord[];
  decks: FlashcardDeck[];
  totalDueFlashcards: number;
  events: StudyEvent[];
  homeworkTasks: HomeworkTask[];
  permissions: BrainContextPermissions;
}): SharedStudentContext {
  const {
    role,
    profile,
    notes,
    pdfs,
    quizzes,
    decks,
    totalDueFlashcards,
    events,
    homeworkTasks,
    permissions,
  } = params;

  const ctx: SharedStudentContext = {
    role,
    displayName: profile?.displayName || 'Scholar',
    preferredLanguage: profile?.preferredLanguage || 'English',
  };

  if (permissions.includeAnalytics && profile) {
    ctx.analytics = {
      xp: profile.xp || 0,
      streakDays: profile.streakDays || 0,
      bestQuizScore: profile.bestQuizScore || 0,
      quizzesCompleted: profile.quizzesCompleted || quizzes.filter((q) => q.completed).length,
      completedHoursToday: profile.completedHoursToday || 0,
      targetHours: profile.targetHours || 2,
    };
  }

  if (permissions.includeNotes) {
    ctx.notesSummary = notes.slice(0, 8).map((n) => ({
      title: n.title.slice(0, 80),
      subject: n.subject.slice(0, 40),
      excerpt: n.content.replace(/\s+/g, ' ').slice(0, 220),
    }));
  }

  if (permissions.includePdfs) {
    ctx.pdfsSummary = pdfs.slice(0, 6).map((p) => ({
      title: p.title.slice(0, 80),
      pageCount: p.pageCount,
      excerpt: (p.extractedPages?.[0] || '').replace(/\s+/g, ' ').slice(0, 220),
    }));
  }

  if (permissions.includeQuizzes) {
    const completed = quizzes.filter((q) => q.completed && q.totalQuestions > 0);
    const recentQuizzes = completed.slice(0, 8).map((q) => ({
      title: q.title.slice(0, 80),
      scorePct: Math.round((q.score / q.totalQuestions) * 100),
      difficulty: q.difficulty,
    }));
    const weakTopics = recentQuizzes
      .filter((q) => q.scorePct < 75)
      .map((q) => q.title)
      .slice(0, 6);
    ctx.quizPerformance = { recentQuizzes, weakTopics };
  }

  if (permissions.includeFlashcards) {
    ctx.flashcardsSummary = {
      totalDecks: decks.length,
      totalDue: totalDueFlashcards,
      deckSubjects: Array.from(new Set(decks.map((d) => d.subject))).slice(0, 8),
    };
  }

  if (permissions.includePlanner) {
    ctx.upcomingEvents = events.slice(0, 10).map((e) => ({
      title: e.title.slice(0, 80),
      subject: e.subject.slice(0, 40),
      date: e.date,
      startTime: e.startTime,
      completed: e.completed,
    }));
  }

  if (permissions.includeHomework) {
    ctx.homeworkSummary = homeworkTasks.slice(0, 8).map((h) => ({
      title: `${h.title.slice(0, 60)} (${h.subject}, due ${h.dueDate})`,
      status: h.done ? 'completed' : 'pending',
    }));
  }

  return ctx;
}

export function downloadVerifiedWorkspaceBackup(payload: {
  exportedAtIso: string;
  version: string;
  profile: UserProfile | null;
  notes: StudyNote[];
  decks: FlashcardDeck[];
  quizzes: QuizRecord[];
  events: StudyEvent[];
  homeworkTasks: HomeworkTask[];
}): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `scarvex-edu-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
