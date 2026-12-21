import type { ProgressEventCategory, VerifiedProgressEvent } from '../types/study';

const PROGRESS_EVENTS_PREFIX = 'scarvex_verified_progress_events_v1_';
const FAVORITES_PREFIX = 'scarvex_favorite_modules_v1_';
const RECENT_VIEWS_PREFIX = 'scarvex_recent_modules_v1_';

export function readVerifiedProgressEvents(uid: string | null): VerifiedProgressEvent[] {
  if (typeof window === 'undefined') return [];
  const key = `${PROGRESS_EVENTS_PREFIX}${uid || 'guest'}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VerifiedProgressEvent[]) : [];
  } catch {
    return [];
  }
}

export function recordVerifiedProgressEvent(
  uid: string | null,
  event: Omit<VerifiedProgressEvent, 'id' | 'timestampMs'> & { id?: string; timestampMs?: number },
): VerifiedProgressEvent {
  const normDur = Math.max(
    0,
    Math.round(Number(event.durationSeconds ?? event.durationSec) || 0),
  );
  const normAcc =
    typeof event.accuracy === 'number'
      ? Math.max(0, Math.min(100, Math.round(event.accuracy)))
      : typeof event.scorePercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(event.scorePercent)))
        : undefined;

  const entry: VerifiedProgressEvent = {
    id: event.id || `pe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    category: event.category,
    subject: (event.subject || 'General').trim().slice(0, 60),
    title: (event.title || 'Completed Activity').trim().slice(0, 140),
    durationSec: normDur,
    durationSeconds: normDur,
    scorePercent: normAcc,
    accuracy: normAcc,
    correctCount:
      typeof event.correctCount === 'number' ? Math.max(0, Math.round(event.correctCount)) : undefined,
    incorrectCount:
      typeof event.incorrectCount === 'number'
        ? Math.max(0, Math.round(event.incorrectCount))
        : undefined,
    stepsCompleted:
      typeof event.stepsCompleted === 'number'
        ? Math.max(0, Math.round(event.stepsCompleted))
        : typeof event.completedSteps === 'number'
          ? Math.max(0, Math.round(event.completedSteps))
          : undefined,
    stepsTotal:
      typeof event.stepsTotal === 'number'
        ? Math.max(0, Math.round(event.stepsTotal))
        : typeof event.totalSteps === 'number'
          ? Math.max(0, Math.round(event.totalSteps))
          : undefined,
    completed: event.completed !== false,
    timestampMs: event.timestampMs || Date.now(),
  };

  if (typeof window !== 'undefined') {
    const key = `${PROGRESS_EVENTS_PREFIX}${uid || 'guest'}`;
    try {
      const existing = readVerifiedProgressEvents(uid);
      const next = [entry, ...existing].slice(0, 500);
      window.localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('scarvex-progress-updated', { detail: entry }));
    } catch {
      // ignore storage quota
    }
  }

  return entry;
}

export function readFavoriteModules(uid: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${FAVORITES_PREFIX}${uid || 'guest'}`);
    if (!raw) return ['assistant', 'pdf', 'quizzes', 'lab3d'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return ['assistant', 'pdf', 'quizzes', 'lab3d'];
  }
}

export function toggleFavoriteModule(uid: string | null, sectionId: string): string[] {
  const current = readFavoriteModules(uid);
  const exists = current.includes(sectionId);
  const next = exists ? current.filter((x) => x !== sectionId) : [sectionId, ...current].slice(0, 16);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${FAVORITES_PREFIX}${uid || 'guest'}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export interface RecentModuleVisit {
  sectionId: string;
  visitedAtMs: number;
}

export function readRecentModules(uid: string | null): RecentModuleVisit[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${RECENT_VIEWS_PREFIX}${uid || 'guest'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentModuleVisit[]) : [];
  } catch {
    return [];
  }
}

export function recordRecentModuleVisit(uid: string | null, sectionId: string): RecentModuleVisit[] {
  const current = readRecentModules(uid).filter((r) => r.sectionId !== sectionId);
  const next: RecentModuleVisit[] = [{ sectionId, visitedAtMs: Date.now() }, ...current].slice(0, 12);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${RECENT_VIEWS_PREFIX}${uid || 'guest'}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export const PROGRESS_CATEGORY_LABELS: Record<ProgressEventCategory, string> = {
  quiz: 'Quizzes & Exams',
  flashcards: 'Flashcard Reviews',
  pdf: 'PDF Analysis',
  ai_tutor: 'AI Tutor',
  lab3d: '3D Experimental Lab',
  vr_lab: 'AI VR Lab',
  paper_correction: 'Paper Correction',
  podcast: 'AI Podcasts',
  story_video: 'AI Story & Video',
  study_mode: 'Study Mode Sessions',
  focus: 'Focus Sprints',
  assignment: 'Assignments',
};
