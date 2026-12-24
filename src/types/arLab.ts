export type ArCategoryId =
  | 'chemistry'
  | 'biology'
  | 'physics'
  | 'astronomy'
  | 'engineering'
  | 'mathematics';

export type ArLaunchMode = 'webxr_ar' | 'camera_preview' | 'threejs_fallback';

export interface ArComponentPart {
  id: string;
  name: string;
  role: string;
  colorHex: string;
  fact: string;
}

export interface ArGuidedStep {
  id: string;
  title: string;
  instruction: string;
  expectedObservation: string;
}

export interface ArModelSpec {
  id: string;
  title: string;
  subtitle: string;
  category: ArCategoryId;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  formulaOrSpec: string;
  summary: string;
  accentHex: string;
  defaultScale: number;
  aiPromptHint: string;
  parts: ArComponentPart[];
  guidedSteps: ArGuidedStep[];
}

export interface ArHistoryEntry {
  modelId: string;
  lastOpenedAt: string;
  lastMode: ArLaunchMode;
  completedStepIds: string[];
}

export interface ArUserState {
  bookmarks: string[];
  history: ArHistoryEntry[];
  lowEndMode: boolean;
}

export interface ArCapabilityReport {
  webxrSupported: boolean;
  cameraSupported: boolean;
  isAndroidDevice: boolean;
  webglSupported: boolean;
  recommendedMode: ArLaunchMode;
  note: string;
}
