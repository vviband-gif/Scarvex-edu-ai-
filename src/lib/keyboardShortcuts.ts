import type { NavSection } from '../types/study';

export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  ) {
    return true;
  }
  return Boolean(el.closest?.('[data-shortcuts-ignore="true"]'));
}

export function isGlobalModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.body.dataset.scarvexModalOpen === 'true';
}

export const ALT_NUMBER_NAV: Record<string, { section: NavSection; label: string }> = {
  '1': { section: 'dashboard', label: 'Home Dashboard' },
  '2': { section: 'assistant', label: 'AI Tutor' },
  '3': { section: 'quizzes', label: 'Quiz Engine' },
  '4': { section: 'flashcards', label: 'Flashcards' },
  '5': { section: 'notes', label: 'Study Notes' },
  '6': { section: 'pdf', label: 'PDF Lab' },
  '7': { section: 'focus', label: 'Focus Mode' },
  '8': { section: 'v50_brain', label: 'SCARVEX Brain' },
  '9': { section: 'settings', label: 'Profile & Settings' },
};

export const GO_CHORD_NAV: Record<string, { section: NavSection; label: string }> = {
  h: { section: 'dashboard', label: 'Home Dashboard' },
  a: { section: 'assistant', label: 'AI Tutor' },
  f: { section: 'flashcards', label: 'Flashcards' },
  q: { section: 'quizzes', label: 'Quiz Engine' },
  n: { section: 'notes', label: 'Study Notes' },
  p: { section: 'pdf', label: 'PDF Lab' },
  o: { section: 'focus', label: 'Focus Mode' },
  b: { section: 'v50_brain', label: 'SCARVEX Brain' },
  k: { section: 'v50_knowledge', label: 'Knowledge Hub' },
  e: { section: 'v50_engineering', label: 'Engineering Lab' },
  c: { section: 'v50_connect', label: 'Study Connect' },
  s: { section: 'settings', label: 'Settings' },
};

export interface ShortcutEntry {
  keys: string[];
  description: string;
}

export interface ShortcutGroup {
  id: 'global' | 'chords' | 'flashcards' | 'quizzes';
  title: string;
  subtitle: string;
  items: ShortcutEntry[];
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'global',
    title: 'Global Navigation & Workspace',
    subtitle: 'Available across all SCARVEX workspaces (paused while typing)',
    items: [
      { keys: ['?'], description: 'Open or close this Keyboard Shortcuts guide' },
      { keys: ['Ctrl / ⌘', 'K'], description: 'Open Quick Jump & Global Search (↑/↓ + Enter to open)' },
      { keys: ['Ctrl / ⌘', '\\'], description: 'Collapse or expand desktop sidebar' },
      { keys: ['Ctrl / ⌘', 'J'], description: 'Launch Live Voice Tutor' },
      { keys: ['Alt', '← / →'], description: 'Navigate back / forward through visited sections' },
      { keys: ['Alt', '1–9'], description: 'Jump to Home, AI Tutor, Quizzes, Flashcards, Notes, PDF, Focus, Brain, Settings' },
      { keys: ['Esc'], description: 'Close active modal, palette, drawer, or study session' },
    ],
  },
  {
    id: 'flashcards',
    title: 'Flashcards Study Mode',
    subtitle: 'Active inside Flashcards deck study studio',
    items: [
      { keys: ['Space'], description: 'Flip active flashcard (or start studying selected deck)' },
      { keys: ['Enter', '↑ / ↓'], description: 'Flip active flashcard between prompt and answer' },
      { keys: ['← / →'], description: 'Move to previous or next flashcard' },
      { keys: ['1', '2', '3', '4'], description: 'Rate SM-2 recall: Again (1), Hard (2), Good (3), Easy (4)' },
      { keys: ['H'], description: 'Toggle card hint (when available)' },
      { keys: ['P'], description: 'Pause or resume auto-flip timer' },
      { keys: ['R'], description: 'Restart completed study deck session' },
      { keys: ['Esc'], description: 'Return to deck library' },
    ],
  },
  {
    id: 'quizzes',
    title: 'Quiz Engine Navigation',
    subtitle: 'Active during timed Exam Mode and guided Practice Mode',
    items: [
      { keys: ['← / →'], description: 'Go to previous or next quiz question' },
      { keys: ['↑ / ↓'], description: 'Cycle selection across answer choices A–D' },
      { keys: ['A–D', '1–4'], description: 'Select answer option directly' },
      { keys: ['Space / Enter'], description: 'Check answer (Practice Mode) or advance to next question' },
      { keys: ['H'], description: 'Request progressive AI Hint (Practice Mode)' },
      { keys: ['R'], description: 'Reveal answer (after checking) or Retry on results screen' },
      { keys: ['Esc'], description: 'Exit active quiz runner' },
    ],
  },
  {
    id: 'chords',
    title: 'Go-To Chords (Press G, then key)',
    subtitle: 'Fast two-key navigation sequences without modifier keys',
    items: [
      { keys: ['G', 'H'], description: 'Go to Home Dashboard' },
      { keys: ['G', 'F'], description: 'Go to Flashcards' },
      { keys: ['G', 'Q'], description: 'Go to Quiz Engine' },
      { keys: ['G', 'A'], description: 'Go to AI Tutor' },
      { keys: ['G', 'N'], description: 'Go to Study Notes' },
      { keys: ['G', 'P'], description: 'Go to PDF Lab' },
      { keys: ['G', 'B'], description: 'Go to SCARVEX Brain' },
      { keys: ['G', 'K'], description: 'Go to Knowledge Hub' },
      { keys: ['G', 'E'], description: 'Go to Engineering Lab' },
      { keys: ['G', 'C'], description: 'Go to Study Connect' },
      { keys: ['G', 'S'], description: 'Go to Profile & Settings' },
    ],
  },
];
