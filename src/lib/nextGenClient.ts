import { auth } from './firebase';
import { resilientFetch } from './resilientFetch';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Guest session proceeds without Bearer token
  }
  return headers;
}

async function postNextGen<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await resilientFetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    retries: 2,
    timeoutMs: 35_000,
    friendlyFallback: 'Connection interrupted while contacting the AI service. Please tap Retry.',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export interface Procedural3DPart {
  id: string;
  name: string;
  description: string;
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'capsule' | 'icosahedron' | 'ring';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  shade: string;
  metalness?: number;
  roughness?: number;
  opacity?: number;
  animate?: 'none' | 'spin_y' | 'spin_x' | 'bob_y' | 'orbit_y' | 'pulse';
}

export interface Procedural3DSimParam {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  defaultValue: number;
  effect: 'rotate' | 'oscillate' | 'pulse' | 'expand';
}

export interface Procedural3DBlueprint {
  title: string;
  subject: string;
  summary: string;
  scaleLabel?: string;
  formula?: string;
  learningObjectives?: string[];
  simulationParams?: Procedural3DSimParam[];
  parts: Procedural3DPart[];
  steps?: string[];
  vivaQuestions?: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}

export async function generateProcedural3DBlueprint(payload: {
  mode: 'text' | 'topic' | 'pdf' | 'image';
  prompt: string;
  sourceText?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ blueprint: Procedural3DBlueprint; meta: { model: string; generatedAt: number; aiGenerated: boolean; mode: string } }> {
  return postNextGen('/api/nextgen/3d-blueprint', payload);
}

export async function generateAiEnvironmentPatch(payload: {
  prompt: string;
  currentConfig?: Record<string, unknown>;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{
  patch: Record<string, unknown>;
  summary: string;
  meta: { model: string; generatedAt: number; aiGenerated: boolean };
}> {
  return postNextGen('/api/nextgen/3d-environment', payload);
}


export interface DeepPdfAnalysisResult {
  ocrPerformedPages?: number[];
  unreadableWarnings?: string[];
  headings?: Array<{ title: string; page: number; level?: number }>;
  formulas?: Array<{ expression: string; meaning: string; page: number }>;
  tablesDetected?: Array<{ caption: string; summary: string; page: number }>;
  detectedQuestions?: Array<{ number: string; text: string; page: number }>;
  summary?: string;
  keyPoints?: Array<{ point: string; page: number }>;
  mindMap?: Array<{ branch: string; subtopics: string[]; page?: number }>;
  shortQuestions?: Array<{ question: string; answer: string; page?: number }>;
  longQuestions?: Array<{ question: string; answerOutline: string; page?: number }>;
  revisionPlan?: Array<{ step: string; focusPages: string; estimatedMinutes: number }>;
  extractedOcrText?: Array<{ page: number; text: string }>;
}

export async function runDeepPdfAnalysis(payload: {
  title: string;
  language?: string;
  pages: Array<{ pageNumber: number; text: string; imageBase64?: string; mimeType?: string }>;
}): Promise<{
  analysis: DeepPdfAnalysisResult;
  meta: { model: string; ocrPagesProcessed: number[]; aiGenerated: boolean; analyzedAt: number };
}> {
  return postNextGen('/api/nextgen/pdf-analyze-deep', payload);
}

export interface PodcastEpisode {
  id?: string;
  title: string;
  subtitle?: string;
  format: string;
  language: string;
  estimatedDurationSec?: number;
  keyTakeaways?: string[];
  chapters?: Array<{ title: string; startLineIndex: number }>;
  script: Array<{ speaker: string; role?: string; text: string; pageRef?: string }>;
  createdAt?: number;
}

export async function generatePodcastEpisode(payload: {
  topic: string;
  sourceText?: string;
  format: 'single_host' | 'multi_speaker' | 'interview' | 'revision' | 'qa';
  language?: string;
}): Promise<{ podcast: PodcastEpisode; meta: { model: string; generatedAt: number; aiGenerated: boolean } }> {
  return postNextGen('/api/nextgen/podcast-generate', payload);
}

export interface StoryVideoScene {
  id: string;
  heading: string;
  narration: string;
  caption: string;
  visualType: 'diagram_flow' | 'orbit_motion' | 'timeline' | 'comparison' | 'wave_graph' | 'concept_cards';
  keyPoints: string[];
  durationSec: number;
  pageRef?: string;
}

export interface StoryVideoProject {
  id?: string;
  title: string;
  subject: string;
  style: string;
  language: string;
  sourceFidelityNote?: string;
  scenes: StoryVideoScene[];
  createdAt?: number;
}

export async function generateStoryVideoProject(payload: {
  topic: string;
  subject: string;
  sourceText?: string;
  style: 'historical' | 'scifi_educational' | 'concept_explainer' | 'character_story' | 'visual_revision';
  language?: string;
}): Promise<{ story: StoryVideoProject; meta: { model: string; generatedAt: number; aiGenerated: boolean } }> {
  return postNextGen('/api/nextgen/story-video-generate', payload);
}

export interface VrMissionData {
  missionTitle: string;
  briefing: string;
  difficulty: string;
  objectives: Array<{ id: string; instruction: string; hint?: string }>;
  verificationQuiz: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
}

export async function generateVrMission(payload: {
  environmentName: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  focusTopic?: string;
}): Promise<{ mission: VrMissionData; meta: { model: string; generatedAt: number; aiGenerated: boolean } }> {
  return postNextGen('/api/nextgen/vr-mission', payload);
}

export async function generateWebsiteLockerExtension(payload: {
  blockedDomains: string[];
  allowedDomains: string[];
  pin?: string;
  dailyLimitMinutes: number;
  breakMinutes: number;
  studyScheduleLabel: string;
}): Promise<{
  ok: boolean;
  manifestVersion: number;
  files: Array<{ filename: string; content: string; mimeType: string }>;
  generatedAt: number;
}> {
  return postNextGen('/api/nextgen/extension-package', payload);
}

export async function submitProblemReport(payload: {
  category: string;
  moduleName: string;
  description: string;
}): Promise<{ ok: boolean; ticketId: string; message: string }> {
  return postNextGen('/api/nextgen/report-problem', payload);
}
