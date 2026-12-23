import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AssistantMode,
  ImageAttachment,
  PaperCorrectionResult,
  PdfAttachment,
  PdfStudyPack,
  QuizQuestion,
} from '../types/study';
import { loadPdfBlob } from './localCache';
import { auth } from './firebase';

async function getOptionalAuthHeader(): Promise<Record<string, string>> {
  const cur = auth.currentUser;
  if (!cur) return {};
  try {
    const token = await cur.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type EcosystemAiTool =
  | 'homework'
  | 'study_twin'
  | 'projects'
  | 'career'
  | 'language_drill'
  | 'daily_brief'
  | 'planner_schedule'
  | 'progress_insights'
  | 'focus_plan'
  | 'mood_reset'
  | 'note_summarize'
  | 'quiz_coach';

export interface FlashcardMoodResponse {
  encouragement: string;
  pacingTip: string;
  adaptedExplanation: string;
  memoryHook: string;
}

// Pre-warm server HTTP keep-alive connection so the very first AI call starts instantly
if (typeof window !== 'undefined') {
  fetch('/api/health', { method: 'GET' }).catch(() => {});
}

// Fast 3-minute client-side cache for deterministic repeat AI tool calls (0ms repeat latency)
const CLIENT_AI_CACHE = new Map<string, { value: unknown; expiresAt: number }>();
const CLIENT_CACHE_TTL_MS = 3 * 60 * 1000;

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  offlineMode: boolean,
  cacheKey?: string,
): Promise<T> {
  if (offlineMode) {
    throw new Error('Offline Mode is enabled in Settings. Disable Offline Mode to use live AI features.');
  }

  if (cacheKey) {
    const hit = CLIENT_AI_CACHE.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      return hit.value as T;
    }
  }

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 320));
    }
    try {
      const authHeader = await getOptionalAuthHeader();
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (cacheKey) {
          if (CLIENT_AI_CACHE.size > 60) {
            const oldest = CLIENT_AI_CACHE.keys().next().value;
            if (oldest) CLIENT_AI_CACHE.delete(oldest);
          }
          CLIENT_AI_CACHE.set(cacheKey, { value: data, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
        }
        return data as T;
      }
      const msg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
      lastError = new Error(msg);
      if (![429, 500, 502, 503, 504].includes(res.status)) {
        throw lastError;
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Network error while contacting AI server.');
      if (attempt === 1) throw lastError;
    }
  }
  throw lastError ?? new Error('Unable to reach AI server. Please tap Retry.');
}

export function fileToImageAttachment(file: File): Promise<ImageAttachment> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, or WebP).'));
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      reject(new Error('Image must be smaller than 6 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      resolve({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        data: base64,
        previewUrl: dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Reads an uploaded .pdf File into a PdfAttachment containing BOTH:
 * 1) Raw base64 PDF binary for Gemini native multimodal page/diagram/handwriting vision
 * 2) Extracted text pages via pdfjs-dist as supplementary structured context
 */
export async function fileToPdfAttachment(file: File): Promise<PdfAttachment> {
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Please select a valid .pdf document.');
  }
  if (file.size > 14 * 1024 * 1024) {
    throw new Error('PDF file must be smaller than 14 MB for full AI analysis.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(arrayBuffer);

  let pageCount = 1;
  let extractedText = '';
  try {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
    pageCount = pdf.numPages;
    const maxPages = Math.min(pageCount, 30);
    const pages: string[] = [];
    for (let i = 1; i <= maxPages; i++) {
      const pg = await pdf.getPage(i);
      const content = await pg.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) {
        pages.push(`[Page ${i}] ${text}`);
      }
    }
    extractedText = pages.join('\n\n').slice(0, 28000);
  } catch {
    // Even if pdfjs text extraction fails (e.g. scanned/encrypted layout), Gemini reads the raw PDF binary directly!
  }

  return {
    name: file.name,
    mimeType: 'application/pdf',
    data: base64,
    pageCount,
    sizeBytes: file.size,
    extractedText,
  };
}

/**
 * Loads the raw binary PDF stored in IndexedDB for a library PdfDocument so AI endpoints
 * analyze every real page, figure, and scanned sheet instead of guessing from filename.
 */
export async function loadLibraryPdfAttachment(
  pdfId: string,
  fileName: string,
  pageCount: number,
): Promise<PdfAttachment | null> {
  try {
    const buffer = await loadPdfBlob(pdfId);
    if (!buffer || buffer.byteLength === 0 || buffer.byteLength > 14 * 1024 * 1024) {
      return null;
    }
    return {
      name: fileName,
      mimeType: 'application/pdf',
      data: arrayBufferToBase64(buffer),
      pageCount,
      sizeBytes: buffer.byteLength,
    };
  } catch {
    return null;
  }
}

export function sendAssistantChat(params: {
  mode: AssistantMode;
  language: string;
  studentClass?: string;
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  pdfTitle?: string;
  pdfPages?: string[];
  image?: ImageAttachment | null;
  speedMode?: 'lightning' | 'deep';
  offlineMode: boolean;
}) {
  return postJson<{ reply: string; citations: number[] }>(
    '/api/ai/chat',
    {
      mode: params.mode,
      language: params.language,
      studentClass: params.studentClass,
      message: params.message,
      history: params.history,
      pdfTitle: params.pdfTitle,
      pdfPages: params.pdfPages,
      speedMode: params.speedMode ?? 'lightning',
      image: params.image
        ? { mimeType: params.image.mimeType, data: params.image.data }
        : undefined,
    },
    params.offlineMode,
  );
}

/**
 * Live token-by-token streaming for AI Tutor (lightning-fast TTFT + 503 resilience + AbortSignal).
 */
export async function streamAssistantChat(
  params: {
    mode: AssistantMode;
    language: string;
    studentClass?: string;
    message: string;
    history: { role: 'user' | 'assistant'; content: string }[];
    pdfTitle?: string;
    pdfPages?: string[];
    image?: ImageAttachment | null;
    speedMode?: 'lightning' | 'deep';
    signal?: AbortSignal;
    offlineMode: boolean;
  },
  onToken: (accumulatedText: string) => void,
): Promise<{ reply: string; citations: number[] }> {
  if (params.offlineMode) {
    throw new Error('Offline Mode is enabled in Settings. Disable Offline Mode to use live AI features.');
  }

  const authHeader = await getOptionalAuthHeader();
  const res = await fetch('/api/ai/chat-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader },
    signal: params.signal,
    body: JSON.stringify({
      mode: params.mode,
      language: params.language,
      studentClass: params.studentClass,
      message: params.message,
      history: params.history,
      pdfTitle: params.pdfTitle,
      pdfPages: params.pdfPages,
      speedMode: params.speedMode ?? 'lightning',
      image: params.image
        ? { mimeType: params.image.mimeType, data: params.image.data }
        : undefined,
    }),
  });

  if (!res.ok || !res.body) {
    return sendAssistantChat(params);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let citations: number[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const rawEvent of events) {
        const line = rawEvent.trim();
        if (!line.startsWith('data:')) continue;
        const payloadStr = line.slice(5).trim();
        if (!payloadStr) continue;
        let payload: {
          chunk?: string;
          done?: boolean;
          citations?: number[];
          error?: string;
        };
        try {
          payload = JSON.parse(payloadStr);
        } catch {
          continue;
        }
        if (payload.error) {
          throw new Error(payload.error);
        }
        if (payload.chunk) {
          fullText += payload.chunk;
          onToken(fullText);
        }
        if (payload.done && Array.isArray(payload.citations)) {
          citations = payload.citations;
        }
      }
    }
  } catch (err) {
    if (params.signal?.aborted && fullText.trim()) {
      return { reply: fullText.trim(), citations };
    }
    throw err;
  }

  if (!fullText.trim()) {
    return sendAssistantChat(params);
  }
  return { reply: fullText.trim(), citations };
}

export function generateAiQuiz(params: {
  topic: string;
  sourceText?: string;
  sourceType: 'topic' | 'note' | 'pdf' | 'mock_exam' | 'predictor';
  difficulty: string;
  count: number;
  image?: ImageAttachment | null;
  pdfFile?: PdfAttachment | null;
  offlineMode: boolean;
}) {
  return postJson<{ title: string; analyzedTopics?: string[]; questions: QuizQuestion[] }>(
    '/api/ai/generate-quiz',
    {
      topic: params.topic,
      sourceText: params.sourceText,
      sourceType: params.sourceType,
      difficulty: params.difficulty,
      count: params.count,
      image: params.image
        ? { mimeType: params.image.mimeType, data: params.image.data }
        : undefined,
      pdfFile: params.pdfFile
        ? { mimeType: params.pdfFile.mimeType, data: params.pdfFile.data }
        : undefined,
    },
    params.offlineMode,
  );
}

export interface QuizHintResponse {
  hintLevel: 1 | 2;
  conceptFocus: string;
  hint: string;
  eliminatedOptionIndex: number | null;
}

export function generateQuizHint(params: {
  quizTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
  hintLevel: 1 | 2;
  offlineMode: boolean;
}) {
  const key = `qhint:${params.hintLevel}:${params.prompt.slice(0, 120)}:${params.correctIndex}`;
  return postJson<QuizHintResponse>(
    '/api/ai/quiz-hint',
    {
      quizTitle: params.quizTitle,
      prompt: params.prompt,
      options: params.options,
      correctIndex: params.correctIndex,
      explanation: params.explanation,
      hintLevel: params.hintLevel,
    },
    params.offlineMode,
    key,
  );
}

export function generateAiFlashcards(params: {
  title: string;
  sourceText?: string;
  mood?: string;
  count: number;
  image?: ImageAttachment | null;
  pdfFile?: PdfAttachment | null;
  offlineMode: boolean;
}) {
  return postJson<{
    deckTitle: string;
    subject: string;
    analyzedTopics?: string[];
    cards: { front: string; back: string; hint: string }[];
  }>(
    '/api/ai/generate-flashcards',
    {
      title: params.title,
      sourceText: params.sourceText,
      mood: params.mood,
      count: params.count,
      image: params.image
        ? { mimeType: params.image.mimeType, data: params.image.data }
        : undefined,
      pdfFile: params.pdfFile
        ? { mimeType: params.pdfFile.mimeType, data: params.pdfFile.data }
        : undefined,
    },
    params.offlineMode,
  );
}

export function runFlashcardMoodAi(params: {
  mood: string;
  deckTitle: string;
  cardFront?: string;
  cardBack?: string;
  studentClass?: string;
  offlineMode: boolean;
}) {
  const key = `mood:${params.mood}:${params.deckTitle}:${(params.cardFront || '').slice(0, 100)}`;
  return postJson<FlashcardMoodResponse>(
    '/api/ai/flashcard-mood',
    {
      mood: params.mood,
      deckTitle: params.deckTitle,
      cardFront: params.cardFront,
      cardBack: params.cardBack,
      studentClass: params.studentClass,
    },
    params.offlineMode,
    key,
  );
}

export function generateAiGameChallenge(params: {
  topic: string;
  count?: number;
  offlineMode: boolean;
}) {
  return postJson<{ questions: QuizQuestion[] }>(
    '/api/ai/game-challenge',
    {
      topic: params.topic,
      count: params.count ?? 5,
    },
    params.offlineMode,
  );
}

export function generateAiPdfStudyPack(params: {
  title: string;
  pages: string[];
  pdfFile?: PdfAttachment | null;
  offlineMode: boolean;
}) {
  return postJson<PdfStudyPack>(
    '/api/ai/pdf-study-pack',
    {
      title: params.title,
      pages: params.pages,
      pdfFile: params.pdfFile
        ? { mimeType: params.pdfFile.mimeType, data: params.pdfFile.data }
        : undefined,
    },
    params.offlineMode,
  );
}

export function evaluateExamPaper(params: {
  studentName?: string;
  studentClass?: string;
  subject: string;
  chapters?: string;
  maxMarks: number;
  passMarks?: number;
  customFeedbackNote?: string;
  mode?: 'full_grade' | 'answer_key_only';
  questionPaper: string;
  questionPaperPdf?: PdfAttachment | null;
  questionPaperImage?: ImageAttachment | null;
  studentAnswer: string;
  studentAnswerPdf?: PdfAttachment | null;
  studentAnswerImage?: ImageAttachment | null;
  image?: ImageAttachment | null;
  offlineMode: boolean;
}) {
  return postJson<PaperCorrectionResult>(
    '/api/ai/paper-correction',
    {
      studentName: params.studentName,
      studentClass: params.studentClass,
      subject: params.subject,
      chapters: params.chapters,
      maxMarks: params.maxMarks,
      passMarks: params.passMarks,
      customFeedbackNote: params.customFeedbackNote,
      mode: params.mode ?? 'full_grade',
      questionPaper: params.questionPaper,
      questionPaperPdf: params.questionPaperPdf
        ? { mimeType: params.questionPaperPdf.mimeType, data: params.questionPaperPdf.data }
        : undefined,
      questionPaperImage: params.questionPaperImage
        ? { mimeType: params.questionPaperImage.mimeType, data: params.questionPaperImage.data }
        : undefined,
      studentAnswer: params.studentAnswer,
      studentAnswerPdf: params.studentAnswerPdf
        ? { mimeType: params.studentAnswerPdf.mimeType, data: params.studentAnswerPdf.data }
        : undefined,
      studentAnswerImage: params.studentAnswerImage
        ? { mimeType: params.studentAnswerImage.mimeType, data: params.studentAnswerImage.data }
        : undefined,
      image: params.image
        ? { mimeType: params.image.mimeType, data: params.image.data }
        : undefined,
    },
    params.offlineMode,
  );
}

export async function exportStudyNotePdf(params: {
  title: string;
  subject: string;
  folder: string;
  tags: string[];
  content: string;
  author?: string;
  aiSummary?: string | null;
  fontStyle?: 'sans' | 'serif' | 'mono';
  accentTheme?: 'purple' | 'slate' | 'emerald' | 'ink';
  pageSize?: 'A4' | 'LETTER';
  includeMetadata?: boolean;
  includeFooter?: boolean;
  includeToc?: boolean;
}): Promise<Blob> {
  const res = await fetch('/api/notes/export-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to export note PDF.');
  }
  return res.blob();
}

export async function exportPaperCorrectionPdf(params: {
  studentName: string;
  studentClass: string;
  subject: string;
  chapters?: string;
  result: PaperCorrectionResult;
}): Promise<Blob> {
  const res = await fetch('/api/paper-correction/export-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(typeof data?.error === 'string' ? data.error : 'Unable to export evaluation PDF.');
  }
  return res.blob();
}

export function runCodingAssistant(params: {
  language: string;
  action: 'write' | 'debug' | 'explain' | 'optimize';
  prompt: string;
  code: string;
  offlineMode: boolean;
}) {
  return postJson<{ output: string }>(
    '/api/ai/coding',
    {
      language: params.language,
      action: params.action,
      prompt: params.prompt,
      code: params.code,
    },
    params.offlineMode,
  );
}

export function runEcosystemAi(params: {
  tool: EcosystemAiTool;
  input: string;
  context?: string;
  offlineMode: boolean;
}) {
  const key = `eco:${params.tool}:${params.input.slice(0, 120)}:${(params.context || '').slice(0, 120)}`;
  return postJson<{ output: string }>(
    '/api/ai/ecosystem',
    {
      tool: params.tool,
      input: params.input,
      context: params.context,
    },
    params.offlineMode,
    key,
  );
}

export async function streamEcosystemAi(
  params: {
    tool: EcosystemAiTool;
    input: string;
    context?: string;
    offlineMode: boolean;
  },
  onToken: (accumulatedText: string) => void,
): Promise<{ output: string }> {
  if (params.offlineMode) {
    throw new Error('Offline Mode is enabled in Settings. Disable Offline Mode to use live AI features.');
  }

  const authHeader = await getOptionalAuthHeader();
  const res = await fetch('/api/ai/ecosystem-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader },
    body: JSON.stringify({
      tool: params.tool,
      input: params.input,
      context: params.context,
    }),
  });

  if (res.status === 403) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error ||
        'Restricted AI processing is paused until verifiable parent or legal guardian consent is approved.',
    );
  }
  if (!res.ok || !res.body) {
    return runEcosystemAi(params);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const rawEvent of events) {
      const line = rawEvent.trim();
      if (!line.startsWith('data:')) continue;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr) continue;
      let payload: { chunk?: string; error?: string };
      try {
        payload = JSON.parse(payloadStr);
      } catch {
        continue;
      }
      if (payload.error) throw new Error(payload.error);
      if (payload.chunk) {
        full += payload.chunk;
        onToken(full);
      }
    }
  }

  if (!full.trim()) {
    return runEcosystemAi(params);
  }
  return { output: full.trim() };
}
