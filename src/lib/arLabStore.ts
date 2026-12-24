import type { ArLaunchMode, ArUserState } from '../types/arLab';

const STORAGE_PREFIX = 'scarvex_ar_lab_state_v1_';

const DEFAULT_STATE: ArUserState = {
  bookmarks: ['water_molecule', 'human_heart', 'solar_system'],
  history: [],
  lowEndMode: false,
};

function keyFor(uid?: string | null): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

export function loadArUserState(uid?: string | null): ArUserState {
  try {
    const raw = localStorage.getItem(keyFor(uid));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<ArUserState>;
    return {
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
      lowEndMode: Boolean(parsed.lowEndMode),
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveArUserState(uid: string | null | undefined, state: ArUserState): void {
  try {
    localStorage.setItem(keyFor(uid), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function toggleArBookmark(uid: string | null | undefined, modelId: string): ArUserState {
  const cur = loadArUserState(uid);
  const exists = cur.bookmarks.includes(modelId);
  const next: ArUserState = {
    ...cur,
    bookmarks: exists
      ? cur.bookmarks.filter((id) => id !== modelId)
      : [modelId, ...cur.bookmarks].slice(0, 30),
  };
  saveArUserState(uid, next);
  return next;
}

export function recordArModelVisit(
  uid: string | null | undefined,
  modelId: string,
  mode: ArLaunchMode,
): ArUserState {
  const cur = loadArUserState(uid);
  const existing = cur.history.find((h) => h.modelId === modelId);
  const updated = {
    modelId,
    lastOpenedAt: new Date().toISOString(),
    lastMode: mode,
    completedStepIds: existing?.completedStepIds || [],
  };
  const next: ArUserState = {
    ...cur,
    history: [updated, ...cur.history.filter((h) => h.modelId !== modelId)].slice(0, 30),
  };
  saveArUserState(uid, next);
  return next;
}

export function toggleArGuidedStep(
  uid: string | null | undefined,
  modelId: string,
  stepId: string,
): { state: ArUserState; newlyCompleted: boolean } {
  const cur = loadArUserState(uid);
  const existing = cur.history.find((h) => h.modelId === modelId) || {
    modelId,
    lastOpenedAt: new Date().toISOString(),
    lastMode: 'threejs_fallback' as ArLaunchMode,
    completedStepIds: [],
  };
  const alreadyDone = existing.completedStepIds.includes(stepId);
  const nextSteps = alreadyDone
    ? existing.completedStepIds.filter((s) => s !== stepId)
    : [...existing.completedStepIds, stepId];
  const updated = {
    ...existing,
    lastOpenedAt: new Date().toISOString(),
    completedStepIds: nextSteps,
  };
  const next: ArUserState = {
    ...cur,
    history: [updated, ...cur.history.filter((h) => h.modelId !== modelId)].slice(0, 30),
  };
  saveArUserState(uid, next);
  return { state: next, newlyCompleted: !alreadyDone };
}
