import { QuizQuestion } from '../types/study';

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

/**
 * Removes accidental "A. ", "B) ", "(C) " prefixes so shuffling never exposes stale letters.
 */
export function stripOptionPrefix(text: string): string {
  return String(text ?? '')
    .replace(/^\s*(?:\(?[A-Da-d][\).:\-]\s*|\d+[\).:\-]\s*)/, '')
    .trim();
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Re-shuffles a single multiple-choice question's options freshly while keeping
 * correctIndex strictly synchronized to the moved correct option.
 * Optional targetCorrectSlot enforces balanced A/B/C/D placement across a quiz.
 */
export function shuffleQuestionOptions<
  T extends { options: string[]; correctIndex: number }
>(question: T, targetCorrectSlot?: number): T {
  const cleanedOptions = question.options.map(stripOptionPrefix);
  const safeCorrectIndex =
    question.correctIndex >= 0 && question.correctIndex < cleanedOptions.length
      ? question.correctIndex
      : 0;

  if (
    typeof targetCorrectSlot === 'number' &&
    targetCorrectSlot >= 0 &&
    targetCorrectSlot < cleanedOptions.length
  ) {
    const correctText = cleanedOptions[safeCorrectIndex];
    const distractors = shuffleArray(cleanedOptions.filter((_, idx) => idx !== safeCorrectIndex));
    const placed: string[] = [];
    let dIdx = 0;
    for (let slot = 0; slot < cleanedOptions.length; slot++) {
      if (slot === targetCorrectSlot) {
        placed.push(correctText);
      } else {
        placed.push(distractors[dIdx++] ?? cleanedOptions[slot]);
      }
    }
    return {
      ...question,
      options: placed,
      correctIndex: targetCorrectSlot,
    };
  }

  const indexed = cleanedOptions.map((text, idx) => ({
    text,
    isCorrect: idx === safeCorrectIndex,
  }));
  const shuffled = shuffleArray(indexed);
  const newCorrectIndex = shuffled.findIndex((item) => item.isCorrect);

  return {
    ...question,
    options: shuffled.map((item) => item.text),
    correctIndex: newCorrectIndex >= 0 ? newCorrectIndex : 0,
  };
}

/**
 * Prepares a fresh quiz attempt with mathematically balanced A/B/C/D correct positions
 * (never all Option A and never repeating the same correct letter back-to-back).
 */
export function prepareQuizAttempt(
  questions: QuizQuestion[],
  shuffleQuestions = false,
): QuizQuestion[] {
  const base = shuffleQuestions ? shuffleArray(questions) : [...questions];
  if (base.length === 0) return [];

  const targetSlots: number[] = [];
  let prevSlot = -1;
  while (targetSlots.length < base.length) {
    const bag = shuffleArray([0, 1, 2, 3]);
    if (bag[0] === prevSlot) {
      [bag[0], bag[1]] = [bag[1], bag[0]];
    }
    for (const slot of bag) {
      if (targetSlots.length < base.length) {
        targetSlots.push(slot);
        prevSlot = slot;
      }
    }
  }

  return base.map((q, idx) => {
    const slot = targetSlots[idx] % Math.max(1, q.options.length);
    return shuffleQuestionOptions(q, slot);
  });
}
