import { Flashcard } from '../types/study';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface ScheduledReviewResult {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextDueAt: number;
  intervalLabel: string;
}

export const DAY_MS = 86_400_000;

/**
 * Formats an interval in days into a crisp human-readable label (e.g. "10m", "1d", "6d", "1.4mo").
 */
export function formatIntervalDays(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return 'Now';
  const minutes = Math.round(days * 24 * 60);
  if (minutes < 60) {
    return `${Math.max(1, minutes)}m`;
  }
  const hours = Math.round(days * 24);
  if (hours < 24) {
    return `${hours}h`;
  }
  if (days < 30) {
    const rounded = Math.round(days);
    return `${rounded}d`;
  }
  if (days < 365) {
    const months = days / 30;
    return months >= 2 ? `${Math.round(months)}mo` : `${months.toFixed(1)}mo`;
  }
  const years = days / 365;
  return `${years.toFixed(1)}y`;
}

/**
 * Pure SM-2 spaced-repetition scheduler.
 * Shared between StudyContext (mutation) and FlashcardsView (live button interval previews)
 * so previewed intervals and actual scheduled due dates always match identically.
 */
export function computeNextReview(
  card: Pick<Flashcard, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  rating: ReviewRating,
  now: number = Date.now(),
): ScheduledReviewResult {
  let ease = Number.isFinite(card.easeFactor) && card.easeFactor >= 1.3 ? card.easeFactor : 2.5;
  let reps = Number.isFinite(card.repetitions) && card.repetitions >= 0 ? card.repetitions : 0;
  let interval = Number.isFinite(card.intervalDays) && card.intervalDays >= 0 ? card.intervalDays : 0;

  if (rating === 'again') {
    reps = 0;
    interval = 10 / 1440; // 10 minutes
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 'hard') {
    reps = Math.max(1, reps + 1);
    interval = interval >= 1 ? Math.max(1, Math.round(interval * 1.2)) : 0.5; // 12 hours on first hard, else 1.2x
    ease = Math.max(1.3, ease - 0.15);
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) {
      interval = 1;
    } else if (reps === 2) {
      interval = 4;
    } else {
      interval = Math.max(1, Math.round(Math.max(1, interval) * ease));
    }
  } else {
    // easy
    reps += 1;
    if (reps === 1) {
      interval = 4;
    } else if (reps === 2) {
      interval = 7;
    } else {
      interval = Math.max(2, Math.round(Math.max(2, interval) * ease * 1.3));
    }
    ease = Math.min(3.2, ease + 0.15);
  }

  const nextDueAt = now + Math.round(interval * DAY_MS);

  return {
    easeFactor: Number(ease.toFixed(2)),
    intervalDays: Number(interval.toFixed(4)),
    repetitions: reps,
    nextDueAt,
    intervalLabel: formatIntervalDays(interval),
  };
}

export function previewRatingIntervals(
  card: Pick<Flashcard, 'easeFactor' | 'intervalDays' | 'repetitions'>,
  now: number = Date.now(),
): Record<ReviewRating, ScheduledReviewResult> {
  return {
    again: computeNextReview(card, 'again', now),
    hard: computeNextReview(card, 'hard', now),
    good: computeNextReview(card, 'good', now),
    easy: computeNextReview(card, 'easy', now),
  };
}

export function formatRelativeDue(nextDueAt: number, now: number = Date.now()): string {
  const diffMs = nextDueAt - now;
  if (diffMs <= 0) return 'Due now';
  const diffMins = Math.round(diffMs / 60_000);
  if (diffMins < 60) return `In ${Math.max(1, diffMins)}m`;
  const diffHours = Math.round(diffMs / 3_600_000);
  if (diffHours < 24) return `In ${diffHours}h`;
  const diffDays = Math.round(diffMs / DAY_MS);
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays < 30) return `In ${diffDays}d`;
  return new Date(nextDueAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function getCardStatus(
  card: Pick<Flashcard, 'repetitions' | 'intervalDays' | 'nextDueAt'>,
  now: number = Date.now(),
): 'New' | 'Due' | 'Mastered' | 'Scheduled' {
  if (card.repetitions === 0 && card.intervalDays === 0) return 'New';
  if (card.nextDueAt <= now) return 'Due';
  if (card.intervalDays >= 14) return 'Mastered';
  return 'Scheduled';
}

export function computeDeckDueCount(cards: Flashcard[], now: number = Date.now()): number {
  let count = 0;
  for (const c of cards) {
    if (c.nextDueAt <= now) count += 1;
  }
  return count;
}
