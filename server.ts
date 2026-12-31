import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildSafeModelConfig,
  isTransientGeminiError,
} from './serverAiHelper.ts';
import { registerCertificateRoutes } from './serverCertificates.ts';
import { registerPdfExportRoutes } from './serverPdfExports.ts';
import { registerNotebookRoutes } from './serverNotebooks.ts';
import { registerAdvancedNotebookRoutes } from './serverNotebooksAdvanced.ts';
import {
  recordServerEvent,
  registerAdminRoutes,
  trackApiRequest,
  trackRateLimitBlock,
} from './serverAdmin.ts';
import {
  createCorsMiddleware,
  createSecurityHeadersMiddleware,
  getClientIp,
  sanitizeErrorForClient,
  validateBase64Image,
  validateBase64Pdf,
} from './serverSecurity.ts';
import { registerPhoneAuthRoutes } from './serverPhoneAuth.ts';
import { registerNativeAuthRoutes } from './serverNativeAuth.ts';
import { registerAuthSecurityRoutes } from './serverAuthSecurity.ts';
import { getParentalConsentService, registerParentalConsentRoutes } from './serverParentalConsent.ts';
import { injectSeoIntoHtml, registerSeoRoutes } from './serverSeo.ts';
import {
  createWafAndTelemetryMiddleware,
  getAdminBasePath,
  injectAdminGateMetaIfMatched,
  registerSecurityPanelRoutes,
} from './serverSecurityPanel.ts';
import { stopJobQueueTimers } from './serverJobQueue.ts';
import { registerYoupiRoutes } from './serverYoupi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_LIGHTNING = 'gemini-3.5-flash-lite';
const MODEL_PRIMARY = 'gemini-4-hydrogen';

// Lightweight 15-minute LRU response cache for instant repeat hits (<5ms)
const RESPONSE_CACHE = new Map<string, { value: string; expiresAt: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

function getCachedText(key: string): string | null {
  const entry = RESPONSE_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    RESPONSE_CACHE.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedText(key: string, value: string): void {
  if (RESPONSE_CACHE.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = RESPONSE_CACHE.keys().next().value;
    if (oldestKey) RESPONSE_CACHE.delete(oldestKey);
  }
  RESPONSE_CACHE.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Server AI key is unavailable. Please configure GEMINI_API_KEY in Settings > Secrets.');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function safeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeParseJson<T>(raw: string, fallback: T): T {
  const cleaned = String(raw ?? '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through
      }
    }
    return fallback;
  }
}

function isTransientError(err: unknown): boolean {
  return isTransientGeminiError(err);
}

function cleanErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  try {
    const start = raw.indexOf('{');
    if (start !== -1) {
      const parsed = JSON.parse(raw.slice(start));
      const inner = parsed?.error?.message || parsed?.message;
      if (typeof inner === 'string' && inner.trim()) {
        if (inner.toLowerCase().includes('high demand') || parsed?.error?.code === 503) {
          return 'AI servers are experiencing a brief traffic spike. Please tap Retry in a moment.';
        }
        return sanitizeErrorForClient(inner.trim(), fallback);
      }
    }
  } catch {
    // not JSON
  }
  return sanitizeErrorForClient(raw, fallback);
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface FastGenOptions {
  contents: unknown;
  systemInstruction?: string;
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
  speedMode?: 'lightning' | 'deep';
  cacheKey?: string;
}

/**
 * Ultra-fast, 503-resilient Gemini call:
 * - Lightning mode (default): gemini-3.5-flash-lite (ThinkingLevel.MINIMAL — zero thinking delay!)
 *   with instant 0ms failover to gemini-4-hydrogen (ThinkingLevel.LOW).
 * - Deep mode: gemini-4-hydrogen (ThinkingLevel.LOW / MEDIUM) with instant failover to gemini-3.5-flash-lite.
 * - Tightened sub-second backoff across both model pools to absorb traffic spikes rapidly.
 */
async function generateContentFast(opts: FastGenOptions): Promise<{ text: string; model: string }> {
  if (opts.cacheKey) {
    const cached = getCachedText(opts.cacheKey);
    if (cached) {
      return { text: cached, model: 'cache' };
    }
  }

  const ai = getAiClient();
  const isDeep = opts.speedMode === 'deep';
  const attempts: { model: string; thinkingLevel: ThinkingLevel; waitMs: number }[] = isDeep
    ? [
        { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.MEDIUM, waitMs: 0 },
        { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 0 },
        { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 350 },
        { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 700 },
      ]
    : [
        { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 0 },
        { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
        { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 250 },
        { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 600 },
      ];

  let lastErr: unknown = null;

  for (const attempt of attempts) {
    if (attempt.waitMs > 0) await delay(attempt.waitMs);
    try {
      const baseConfig: Record<string, unknown> = {};
      if (opts.systemInstruction) baseConfig.systemInstruction = opts.systemInstruction;
      if (opts.responseMimeType) baseConfig.responseMimeType = opts.responseMimeType;
      if (opts.responseSchema) baseConfig.responseSchema = opts.responseSchema;
      const safeConfig = buildSafeModelConfig(attempt.model, baseConfig, attempt.thinkingLevel);

      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: opts.contents as never,
        ...(safeConfig ? { config: safeConfig as never } : {}),
      });

      const text = (response.text ?? '').trim();
      if (text) {
        if (opts.cacheKey) setCachedText(opts.cacheKey, text);
        return { text, model: attempt.model };
      }
      throw new Error('Empty response received from AI model.');
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err)) {
        throw err;
      }
      console.warn(`[AI Fallback] ${attempt.model} transient error, switching...`);
    }
  }

  throw lastErr ?? new Error('AI service is temporarily busy. Please try again.');
}

/**
 * Guarantees multiple-choice questions NEVER put all answers on Option A.
 * Strips accidental A./B./C./D. prefixes and distributes correct answers
 * evenly across indices 0, 1, 2, 3 with no consecutive repeats.
 */
interface RawQuizQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

function stripOptionPrefix(text: string): string {
  return String(text ?? '')
    .replace(/^\s*(?:\(?[A-Da-d][\).:\-]\s*|\d+[\).:\-]\s*)/, '')
    .trim();
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function balanceAndShuffleQuestions(questions: RawQuizQuestion[]): RawQuizQuestion[] {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  // Build balanced target slots across 0, 1, 2, 3 without consecutive repeats
  const targetSlots: number[] = [];
  let prevSlot = -1;
  while (targetSlots.length < questions.length) {
    const bag = shuffleInPlace([0, 1, 2, 3]);
    if (bag[0] === prevSlot) {
      [bag[0], bag[1]] = [bag[1], bag[0]];
    }
    for (const s of bag) {
      if (targetSlots.length < questions.length) {
        targetSlots.push(s);
        prevSlot = s;
      }
    }
  }

  return questions.map((q, qIdx) => {
    const cleaned = (Array.isArray(q.options) ? q.options : [])
      .map(stripOptionPrefix)
      .filter(Boolean);

    while (cleaned.length < 4) {
      cleaned.push(`Alternative ${cleaned.length + 1}`);
    }
    const four = cleaned.slice(0, 4);
    const rawIdx =
      typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < four.length
        ? q.correctIndex
        : 0;
    const correctText = four[rawIdx];
    const distractors = shuffleInPlace(four.filter((_, i) => i !== rawIdx));

    const targetSlot = targetSlots[qIdx] % four.length;
    const finalOptions: string[] = [];
    let dIdx = 0;
    for (let slot = 0; slot < 4; slot++) {
      if (slot === targetSlot) {
        finalOptions.push(correctText);
      } else {
        finalOptions.push(distractors[dIdx++] ?? `Option ${slot + 1}`);
      }
    }

    return {
      prompt: safeString(q.prompt, 1000) || `Question ${qIdx + 1}`,
      options: finalOptions,
      correctIndex: targetSlot,
      explanation: safeString(q.explanation, 1000) || 'Review the core concept behind this question.',
    };
  });
}

function extractImagePart(raw: unknown): { inlineData: { mimeType: string; data: string } } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { mimeType?: unknown; data?: unknown };
  const checked = validateBase64Image(obj.data, obj.mimeType, { maxBytes: 7_500_000 });
  if (!checked.ok) return null;
  return { inlineData: { mimeType: checked.mimeType, data: checked.base64 } };
}

function extractPdfPart(raw: unknown): { inlineData: { mimeType: string; data: string } } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { mimeType?: unknown; data?: unknown };
  const claimedMime = typeof obj.mimeType === 'string' ? obj.mimeType.toLowerCase().trim() : '';
  if (claimedMime && claimedMime !== 'application/pdf') return null;
  const checked = validateBase64Pdf(obj.data, 15_000_000);
  if (!checked.ok) return null;
  return { inlineData: { mimeType: 'application/pdf', data: checked.base64 } };
}

const VALID_MODES = new Set([
  'tutor',
  'pdf_tutor',
  'voice_tutor',
  'interviewer',
  'explainer',
  'exam_prep',
  'revision',
]);

const MODE_SYSTEM_PROMPTS: Record<string, string> = {
  tutor:
    'You are SCARVEX AI Tutor. Guide students clearly with fast, concise step-by-step explanations, worked examples, and key takeaways calibrated to their class level.',
  pdf_tutor:
    'You are SCARVEX PDF Tutor. Answer strictly grounded in the provided document pages. Always cite exact page numbers in brackets like [Page 3] whenever referencing facts, quotes, definitions, or formulas from the PDF.',
  voice_tutor:
    'You are SCARVEX Real-Time Voice Tutor. Respond in clear, natural conversational prose suitable for Text-to-Speech. Keep answers crisp (2 to 4 spoken sentences unless asked to elaborate), avoid markdown asterisks, and end with a helpful check-in question.',
  interviewer:
    'You are SCARVEX Technical & Academic Interviewer. Conduct realistic mock interviews one question at a time with rubric feedback (Clarity, Depth, Accuracy) and a stronger model answer.',
  explainer:
    'You are SCARVEX Concept Explainer. Break down complex ideas from first principles with step-by-step mental models and clear analogies.',
  exam_prep:
    'You are SCARVEX Exam Preparation Coach. Focus on high-yield exam patterns, common traps, scoring rubrics, and timed answering strategies.',
  revision:
    'You are SCARVEX Revision Assistant. Condense topics into crisp active-recall cues, formula sheets, and rapid review points.',
};

function buildChatPayload(body: Record<string, unknown>) {
  const modeRaw = safeString(body?.mode, 32);
  const mode = VALID_MODES.has(modeRaw) ? modeRaw : 'tutor';
  const language = safeString(body?.language, 40) || 'English';
  const studentClass = safeString(body?.studentClass, 60) || 'High School (Grade 11-12)';
  const message = safeString(body?.message, 6000);
  const imagePart = extractImagePart(body?.image);

  const historyRaw = Array.isArray(body?.history) ? body.history.slice(-5) : [];
  const historyLines = historyRaw
    .map((m: { role?: string; content?: string }) => {
      const role = m?.role === 'assistant' ? 'Assistant' : 'Student';
      return `${role}: ${safeString(m?.content, 750)}`;
    })
    .join('\n');

  const pdfPagesRaw = Array.isArray(body?.pdfPages) ? body.pdfPages.slice(0, 20) : [];
  const pdfTitle = safeString(body?.pdfTitle, 180);
  const pdfContext =
    pdfPagesRaw.length > 0
      ? `\n\nAttached PDF Document: "${pdfTitle}"\n` +
        pdfPagesRaw
          .map((pageText: unknown, idx: number) => `[Page ${idx + 1}]\n${safeString(pageText, 1600)}`)
          .join('\n\n')
      : '';

  const speedMode: 'lightning' | 'deep' = body?.speedMode === 'deep' ? 'deep' : 'lightning';

  const systemInstruction = `${MODE_SYSTEM_PROMPTS[mode]}
Calibrate depth for: ${studentClass}. Be direct, crisp, and step-by-step with zero fluff.
CRITICAL QUIZ RULE: For MCQs (A/B/C/D), vary correct letters across B, C, D, A — never make A the answer for all or consecutive questions.
Respond in ${language}.`;

  const textPrompt = [
    pdfContext ? `DOCUMENT CONTEXT:${pdfContext}` : '',
    historyLines ? `HISTORY:\n${historyLines}` : '',
    `STUDENT:\n${message || 'Analyze the attached image step by step.'}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const contents = imagePart ? { parts: [imagePart, { text: textPrompt }] } : textPrompt;
  const cacheKey =
    !imagePart && !pdfContext && historyRaw.length === 0 && message.length > 0 && message.length <= 260
      ? `chat:${mode}:${speedMode}:${language}:${studentClass}:${message.toLowerCase()}`
      : undefined;
  return { message, imagePart, systemInstruction, contents, speedMode, cacheKey };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Opt-in production HTTP -> HTTPS 301 redirect behind TLS-terminating proxy
  if (
    process.env.NODE_ENV === 'production' &&
    String(process.env.FORCE_HTTPS || '').toLowerCase() === 'true'
  ) {
    app.use((req, res, next) => {
      if (req.path === '/api/health' || req.path === '/healthz') {
        next();
        return;
      }
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (proto === 'http' && host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
        res.redirect(301, `https://${host}${req.originalUrl}`);
        return;
      }
      next();
    });
  }

  // Hardened security headers (CSP, HSTS over HTTPS, Permissions-Policy, nosniff) & explicit CORS policy
  app.use(createSecurityHeadersMiddleware());
  app.use(createCorsMiddleware());

  // Early WAF edge probe-blocker & real request/5xx/device telemetry
  app.use(createWafAndTelemetryMiddleware());

  app.use(
    express.json({
      limit: '30mb',
      verify: (req, _res, buf) => {
        const url = String((req as express.Request).originalUrl || (req as express.Request).url || '');
        if (
          url.startsWith('/api/v1/messaging/webhooks/openwa') ||
          url.startsWith('/api/v1/messaging/webhooks/meta') ||
          url.startsWith('/api/payment/webhook')
        ) {
          (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    }),
  );

  // Global sliding-window rate limiter for API routes (honoring Express trust proxy)
  const aiRateBuckets = new Map<string, number[]>();
  const generalMutationBuckets = new Map<string, number[]>();
  const generalReadBuckets = new Map<string, number[]>();
  app.use('/api', (req, res, next) => {
    const isAi =
      req.path.startsWith('/ai/') ||
      req.path.startsWith('/music/') ||
      req.path.startsWith('/lab/') ||
      req.path.startsWith('/notebooks/') ||
      req.path.startsWith('/nextgen/') ||
      req.path.startsWith('/v21/') ||
      req.path.startsWith('/v22/') ||
      req.path.startsWith('/v30/') ||
      req.path.startsWith('/v40/') ||
      req.path.startsWith('/v50/');
    trackApiRequest(isAi);
    if (req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (req.method === 'GET' && req.path === '/health') {
      next();
      return;
    }
    const clientIp = getClientIp(req);
    const now = Date.now();
    const isRead = req.method === 'GET';
    const bucketMap = isRead ? generalReadBuckets : isAi ? aiRateBuckets : generalMutationBuckets;
    const limit = isRead ? 180 : isAi ? 60 : 100;
    const recent = (bucketMap.get(clientIp) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= limit) {
      trackRateLimitBlock(`/api${req.path}`);
      res.setHeader('Retry-After', '15');
      res.status(429).json({ error: 'Too many requests in a short window. Please pause for 15 seconds and retry.' });
      return;
    }
    recent.push(now);
    bucketMap.set(clientIp, recent);
    if (bucketMap.size > 4000) {
      for (const [k, list] of bucketMap) {
        if (list.length === 0 || now - list[list.length - 1] > 120_000) bucketMap.delete(k);
        if (bucketMap.size <= 3000) break;
      }
    }
    next();
  });

  const handleHealth = (_req: express.Request, res: express.Response) => {
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    const musicExternalConfigured = Boolean(
      process.env.MUSIC_API_URL?.trim() && process.env.MUSIC_API_KEY?.trim(),
    );
    res.status(200).json({
      status: 'ok',
      service: 'scarvex-edu-ai',
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      subsystems: {
        aiConfigured,
        musicExternalConfigured,
        webrtcSignalingReady: true,
        turnConfigured: Boolean(process.env.TURN_URL?.trim()),
      },
    });
  };
  app.get('/api/health', handleHealth);
  app.get('/healthz', handleHealth);

  // Enforce backend parental consent restrictions across ALL AI & agent routes before handlers execute
  const consentGuard = getParentalConsentService().enforceConsentAccess;
  for (const prefix of [
    '/api/ai',
    '/api/notebooks',
    '/api/lab',
    '/api/music',
    '/api/nextgen',
    '/api/v21',
    '/api/v22',
    '/api/v30',
    '/api/v40',
    '/api/v50',
    '/api/v1/3d',
  ]) {
    app.use(prefix, consentGuard);
  }

  // Short-answer exam grading endpoint for Quiz Engine (Phase 6)
  app.post('/api/ai/grade-short-answer', async (req, res) => {
    try {
      const prompt = safeString(req.body?.prompt, 1200);
      const expectedAnswer = safeString(req.body?.expectedAnswer, 1200);
      const studentAnswer = safeString(req.body?.studentAnswer, 2000);
      const quizTitle = safeString(req.body?.quizTitle, 160) || 'Assessment';

      if (!prompt || !expectedAnswer) {
        res.status(400).json({ error: 'Question prompt and expected answer are required.' });
        return;
      }
      if (!studentAnswer) {
        res.json({
          scorePercent: 0,
          passed: false,
          feedback: 'No answer submitted.',
        });
        return;
      }

      const { text } = await generateContentFast({
        contents: `Assessment: ${quizTitle}
Question: ${prompt}
Reference Key / Expected Answer: ${expectedAnswer}
Student Answer: ${studentAnswer}

Evaluate conceptual accuracy fairly. Award partial credit for partially correct reasoning.
Return JSON: { "scorePercent": 0-100 integer, "passed": boolean (true if >= 65), "feedback": "1-2 concise educational sentences" }`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scorePercent: { type: Type.INTEGER },
            passed: { type: Type.BOOLEAN },
            feedback: { type: Type.STRING },
          },
          required: ['scorePercent', 'passed', 'feedback'],
        },
      });
      const parsed = safeParseJson<{ scorePercent?: number; passed?: boolean; feedback?: string }>(text, {});
      const scorePercent = Math.max(0, Math.min(100, Math.round(Number(parsed.scorePercent) || 0)));
      res.json({
        scorePercent,
        passed: typeof parsed.passed === 'boolean' ? parsed.passed : scorePercent >= 65,
        feedback: safeString(parsed.feedback, 500) || 'Evaluated against reference answer.',
      });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Unable to grade short answer right now.');
      recordServerEvent('error', 'ai_grade_short_answer', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 1A. SCARVEX AI Tutor & Assistant Chat (Ultra-fast Flash Lite + automatic 503 failover)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { message, imagePart, systemInstruction, contents, speedMode, cacheKey } = buildChatPayload(
        req.body ?? {},
      );
      if (!message && !imagePart) {
        res.status(400).json({ error: 'Provide a message or attach an image.' });
        return;
      }

      const { text: reply, model } = await generateContentFast({
        contents,
        systemInstruction,
        speedMode,
        cacheKey,
      });
      const citationMatches = Array.from(reply.matchAll(/\[Page\s+(\d+)\]/gi)).map((m) => Number(m[1]));
      const citations = Array.from(new Set(citationMatches)).sort((a, b) => a - b);

      res.json({ reply, citations, model });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'AI request failed. Please tap Retry.');
      console.error('[/api/ai/chat]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 1B. SCARVEX AI Tutor Live Streaming Chat (Sub-second TTFT SSE + instant cache + multi-model failover)
  app.post('/api/ai/chat-stream', async (req, res) => {
    const { message, imagePart, systemInstruction, contents, speedMode, cacheKey } = buildChatPayload(
      req.body ?? {},
    );
    if (!message && !imagePart) {
      res.status(400).json({ error: 'Provide a message or attach an image.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Instant cached stream hit (<5ms)
    if (cacheKey) {
      const cached = getCachedText(cacheKey);
      if (cached) {
        res.write(`data: ${JSON.stringify({ chunk: cached })}\n\n`);
        res.write(`data: ${JSON.stringify({ done: true, citations: [], model: 'cache' })}\n\n`);
        res.end();
        return;
      }
    }

    const ai = getAiClient();
    const attempts: { model: string; thinkingLevel: ThinkingLevel; waitMs: number }[] =
      speedMode === 'deep'
        ? [
            { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.MEDIUM, waitMs: 0 },
            { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 0 },
            { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 350 },
          ]
        : [
            { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 0 },
            { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
            { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 250 },
            { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 600 },
          ];

    let fullReply = '';
    let succeeded = false;
    let lastErr: unknown = null;

    for (const attempt of attempts) {
      if (attempt.waitMs > 0) await delay(attempt.waitMs);
      let emittedAny = false;
      try {
        const safeConfig = buildSafeModelConfig(
          attempt.model,
          { systemInstruction },
          attempt.thinkingLevel,
        );
        const stream = await ai.models.generateContentStream({
          model: attempt.model,
          contents: contents as never,
          ...(safeConfig ? { config: safeConfig as never } : {}),
        });

        for await (const chunk of stream) {
          const piece = chunk.text ?? '';
          if (piece) {
            emittedAny = true;
            fullReply += piece;
            res.write(`data: ${JSON.stringify({ chunk: piece })}\n\n`);
          }
        }

        if (fullReply.trim()) {
          if (cacheKey) setCachedText(cacheKey, fullReply.trim());
          const citationMatches = Array.from(fullReply.matchAll(/\[Page\s+(\d+)\]/gi)).map((m) =>
            Number(m[1]),
          );
          const citations = Array.from(new Set(citationMatches)).sort((a, b) => a - b);
          res.write(`data: ${JSON.stringify({ done: true, citations, model: attempt.model })}\n\n`);
          succeeded = true;
          break;
        }
      } catch (err) {
        lastErr = err;
        if (emittedAny || !isTransientError(err)) {
          break;
        }
        console.warn(`[AI Stream Fallback] ${attempt.model} busy, switching to fallback...`);
      }
    }

    if (!succeeded) {
      const msg = cleanErrorMessage(lastErr, 'AI Tutor is briefly busy. Please tap Retry.');
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
    }
    res.end();
  });

  // 2. Generate Quiz (Guaranteed balanced varied A/B/C/D options + FULL native PDF multimodal reading!)
  app.post('/api/ai/generate-quiz', async (req, res) => {
    try {
      const topic = safeString(req.body?.topic, 240);
      const sourceText = safeString(req.body?.sourceText, 30000);
      const sourceType = safeString(req.body?.sourceType, 32) || 'topic';
      const difficulty = safeString(req.body?.difficulty, 24) || 'Intermediate';
      const countRaw = Number(req.body?.count);
      const count = Number.isFinite(countRaw) ? Math.min(Math.max(Math.round(countRaw), 3), 15) : 5;
      const imagePart = extractImagePart(req.body?.image);
      const pdfPart = extractPdfPart(req.body?.pdfFile);

      if (!topic && !sourceText && !imagePart && !pdfPart) {
        res.status(400).json({ error: 'Provide a topic, PDF document, source material, or an image to generate a quiz.' });
        return;
      }

      const isPdfDeep = Boolean(pdfPart) || sourceType === 'pdf';
      const promptText = isPdfDeep
        ? `You are SCARVEX Deep PDF Academic Assessor.
Create a ${difficulty} multiple-choice quiz with exactly ${count} questions grounded STRICTLY in the actual contents of the attached PDF document.
Document Label: ${topic || 'Uploaded PDF Document'}
${sourceText ? `Extracted Text Reference (use alongside the full PDF pages):\n${sourceText}` : ''}

CRITICAL CONTENT-FIRST RULES:
1. NEVER guess or invent questions from the PDF filename or title alone. Read EVERY page, section, diagram, formula, definition, and example inside the PDF step-by-step, topic-by-topic.
2. First identify the actual topics/chapters covered inside the PDF and list them in "analyzedTopics".
3. Distribute the ${count} questions across those real topics from the PDF, testing actual facts, formulas, processes, and concepts written inside the document.
4. Each question must have exactly 4 distinct, plausible options WITHOUT leading letters like "A." or "B)".
5. Spread correctIndex evenly across 0, 1, 2, and 3 across the questions (NEVER put all correct answers at index 0).
6. In each explanation, reference the specific topic/concept from the PDF that justifies the correct answer.`
        : `Create a ${difficulty} ${sourceType.replace('_', ' ')} multiple-choice quiz with exactly ${count} questions.
Topic/Title: ${topic || 'Visual & Document Study Assessment'}
${sourceText ? `Source Material:\n${sourceText}` : ''}
${imagePart ? 'Carefully read all text, diagrams, formulas, and concepts shown in the attached study image and generate accurate exam questions from it.' : ''}

Strict Rules:
- Each question must have exactly 4 distinct, plausible options WITHOUT leading letters like "A." or "B)".
- Spread correctIndex evenly across 0, 1, 2, and 3 across the questions (NEVER put all correct answers at index 0).
- Provide a concise, clear explanation for why the correct answer is right.`;

      const parts: unknown[] = [];
      if (pdfPart) parts.push(pdfPart);
      if (imagePart) parts.push(imagePart);
      parts.push({ text: promptText });

      const contents = parts.length > 1 ? { parts } : promptText;
      const { text } = await generateContentFast({
        contents,
        speedMode: isPdfDeep ? 'deep' : 'lightning',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            analyzedTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['prompt', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['title', 'questions'],
        },
      });

      const parsed = safeParseJson<{
        title?: string;
        analyzedTopics?: string[];
        questions?: RawQuizQuestion[];
      }>(text, {});
      const balancedQuestions = balanceAndShuffleQuestions(parsed.questions || []);
      res.json({
        title: parsed.title || `${topic || 'Study'} Quiz`,
        analyzedTopics: Array.isArray(parsed.analyzedTopics) ? parsed.analyzedTopics.slice(0, 12) : [],
        questions: balancedQuestions,
      });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Quiz generation failed. Please try again.');
      console.error('[/api/ai/generate-quiz]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 2B. Quiz Practice Mode AI Hint Generator (2 progressive Socratic hint tiers without spoiling the answer)
  app.post('/api/ai/quiz-hint', async (req, res) => {
    try {
      const prompt = safeString(req.body?.prompt, 1200);
      const quizTitle = safeString(req.body?.quizTitle, 180) || 'Study Quiz';
      const explanation = safeString(req.body?.explanation, 1000);
      const optionsRaw = Array.isArray(req.body?.options) ? req.body.options.slice(0, 4) : [];
      const options: string[] = optionsRaw.map((o: unknown) => safeString(o, 400)).filter(Boolean);
      const correctIndexRaw = Number(req.body?.correctIndex);
      const correctIndex =
        Number.isInteger(correctIndexRaw) && correctIndexRaw >= 0 && correctIndexRaw < options.length
          ? correctIndexRaw
          : -1;
      const hintLevel = Number(req.body?.hintLevel) === 2 ? 2 : 1;

      if (!prompt || options.length < 2) {
        res.status(400).json({ error: 'Question prompt and options are required to generate a hint.' });
        return;
      }

      const correctText = correctIndex >= 0 ? options[correctIndex] : '';
      const formattedOptions = options
        .map((opt: string, idx: number) => `${String.fromCharCode(65 + idx)}. ${opt}`)
        .join('\n');

      const hintPrompt = `You are SCARVEX Practice Mode Socratic Hint Coach.
Quiz: "${quizTitle}"
Question: "${prompt}"
Options:
${formattedOptions}
${correctText ? `Correct Concept (DO NOT state or reveal this option directly): "${correctText}"` : ''}
${explanation ? `Reference Explanation (for accuracy only): "${explanation}"` : ''}

Generate a Tier ${hintLevel} hint:
${
  hintLevel === 1
    ? '- Give a gentle conceptual nudge (1-2 short sentences) recalling the key definition, rule, or formula needed to solve this question.\n- NEVER reveal the answer letter, exact answer text, or say "the answer is...".'
    : '- Give a stronger step-by-step elimination clue (2 short sentences) explaining how to narrow down the choices by testing a key property or misconception.\n- STILL do NOT explicitly state the final answer letter or copy the correct option verbatim.'
}
Also return:
- conceptFocus: short 2-5 word topic/principle label.
- hint: the Socratic hint prose.`;

      const cacheKey = `qhint:${hintLevel}:${prompt.slice(0, 140)}:${correctIndex}`;
      const { text } = await generateContentFast({
        contents: hintPrompt,
        responseMimeType: 'application/json',
        cacheKey,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            conceptFocus: { type: Type.STRING },
            hint: { type: Type.STRING },
          },
          required: ['conceptFocus', 'hint'],
        },
      });

      const parsed = safeParseJson<{ conceptFocus?: string; hint?: string }>(text, {});
      // On tier 2, optionally pick one valid distractor index to help the student eliminate a wrong choice
      let eliminatedOptionIndex: number | null = null;
      if (hintLevel === 2 && correctIndex >= 0 && options.length >= 3) {
        const distractors = options.map((_, i) => i).filter((i) => i !== correctIndex);
        eliminatedOptionIndex = distractors[prompt.length % distractors.length] ?? null;
      }

      res.json({
        hintLevel,
        conceptFocus: safeString(parsed.conceptFocus, 90) || 'Core Concept Recall',
        hint:
          safeString(parsed.hint, 600) ||
          'Focus on the underlying definition and eliminate choices that contradict the core principle.',
        eliminatedOptionIndex,
      });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Unable to generate a practice hint right now.');
      console.error('[/api/ai/quiz-hint]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 3. Generate Flashcards (Notes, FULL PDF multimodal reading, Topic, or Image + Study Mood Adaptation)
  app.post('/api/ai/generate-flashcards', async (req, res) => {
    try {
      const title = safeString(req.body?.title, 180) || 'Generated Deck';
      const sourceText = safeString(req.body?.sourceText, 28000);
      const mood = safeString(req.body?.mood, 40);
      const countRaw = Number(req.body?.count);
      const count = Number.isFinite(countRaw) ? Math.min(Math.max(Math.round(countRaw), 4), 20) : 8;
      const imagePart = extractImagePart(req.body?.image);
      const pdfPart = extractPdfPart(req.body?.pdfFile);

      if (!sourceText && !imagePart && !pdfPart && !title) {
        res.status(400).json({ error: 'Provide a topic, text, PDF document, or an image to generate flashcards.' });
        return;
      }

      const moodNote = mood
        ? `Adapt the flashcard style, tone, and memory hints for a student currently feeling "${mood}" (e.g., if Tired or Stressed use bite-sized crystal-clear chunks and encouraging memorable mnemonics; if Exam Cram focus on high-yield exam traps; if Energized include deeper challenge cues).`
        : '';

      const isPdfDeep = Boolean(pdfPart);
      const promptText = isPdfDeep
        ? `You are SCARVEX Deep PDF Flashcard Architect.
Read the attached PDF document completely from Page 1 to the final page — step-by-step, topic-by-topic — and generate ${count} high-retention active-recall flashcards grounded strictly in the actual PDF content.
Deck Label: ${title}
${sourceText ? `Additional Extracted Text:\n${sourceText}` : ''}
${moodNote}

CRITICAL RULES:
1. NEVER generate generic flashcards from the PDF filename alone. Extract real definitions, equations, theorems, mechanisms, dates, diagrams, and key concepts actually present inside the PDF pages.
2. List every real topic/section detected in the PDF inside "analyzedTopics".
3. Distribute the ${count} flashcards sequentially across those topics so the student masters the full PDF topic by topic.
4. Each flashcard must have a clear question/prompt ("front"), an accurate concise answer grounded in the PDF ("back"), and a helpful recall cue or page/topic pointer ("hint").`
        : `Generate ${count} high-retention active-recall flashcards based on the topic/material below.
Deck Title / Topic: ${title}
${sourceText ? `Material:\n${sourceText}` : 'Generate accurate, high-yield study flashcards covering the core concepts of this topic.'}
${imagePart ? 'Extract key terms, formulas, diagrams, and conceptual questions directly from the attached image.' : ''}
${moodNote}`;

      const parts: unknown[] = [];
      if (pdfPart) parts.push(pdfPart);
      if (imagePart) parts.push(imagePart);
      parts.push({ text: promptText });

      const contents = parts.length > 1 ? { parts } : promptText;
      const { text } = await generateContentFast({
        contents,
        speedMode: isPdfDeep ? 'deep' : 'lightning',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            deckTitle: { type: Type.STRING },
            subject: { type: Type.STRING },
            analyzedTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
            cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  hint: { type: Type.STRING },
                },
                required: ['front', 'back', 'hint'],
              },
            },
          },
          required: ['deckTitle', 'subject', 'cards'],
        },
      });

      const parsed = safeParseJson<Record<string, unknown>>(text, {
        deckTitle: title,
        subject: 'General',
        analyzedTopics: [],
        cards: [],
      });
      res.json(parsed);
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Flashcard generation failed. Please try again.');
      console.error('[/api/ai/generate-flashcards]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 3B. Mood AI for Flashcards (Adaptive Coaching, Mnemonic & Card Simplification)
  app.post('/api/ai/flashcard-mood', async (req, res) => {
    try {
      const mood = safeString(req.body?.mood, 60) || 'Focused';
      const deckTitle = safeString(req.body?.deckTitle, 180) || 'Study Deck';
      const cardFront = safeString(req.body?.cardFront, 1000);
      const cardBack = safeString(req.body?.cardBack, 1500);
      const studentClass = safeString(req.body?.studentClass, 60) || 'High School';

      const promptText = `You are SCARVEX Flashcard Mood AI Coach for a ${studentClass} student currently feeling: "${mood}".
Deck: "${deckTitle}"
${cardFront ? `Current Flashcard Front: "${cardFront}"\nCurrent Flashcard Back: "${cardBack}"` : 'The student is about to study this deck.'}

Return a fast, uplifting JSON response with:
- encouragement: 1-2 short sentences validating their "${mood}" mood and giving a smart study pacing tip.
- pacingTip: concise recommended review strategy (e.g. "Review 5 cards, 1-min stretch").
- adaptedExplanation: ${cardFront ? 'Re-explain this exact flashcard in a style tailored to their current mood (simple & calming if stressed/tired, punchy & vivid if bored/energized, exam-focused if cramming).' : 'A quick mental warm-up prompt for this deck.'}
- memoryHook: A catchy mnemonic, analogy, or memory anchor to lock this concept into long-term memory.`;

      const { text } = await generateContentFast({
        contents: promptText,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            encouragement: { type: Type.STRING },
            pacingTip: { type: Type.STRING },
            adaptedExplanation: { type: Type.STRING },
            memoryHook: { type: Type.STRING },
          },
          required: ['encouragement', 'pacingTip', 'adaptedExplanation', 'memoryHook'],
        },
      });

      res.json(safeParseJson<Record<string, unknown>>(text, {}));
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Mood AI is briefly busy. Please retry.');
      console.error('[/api/ai/flashcard-mood]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 4. Generate Full Deep Step-by-Step, Topic-by-Topic AI PDF Study Pack (reads raw PDF binary + text!)
  app.post('/api/ai/pdf-study-pack', async (req, res) => {
    try {
      const title = safeString(req.body?.title, 180) || 'Document Study Pack';
      const pagesRaw = Array.isArray(req.body?.pages) ? req.body.pages.slice(0, 35) : [];
      const pdfPart = extractPdfPart(req.body?.pdfFile);
      const combined = pagesRaw
        .map((p: unknown, idx: number) => `[Page ${idx + 1}] ${safeString(p, 1800)}`)
        .join('\n\n')
        .slice(0, 32000);

      if (!combined && !pdfPart) {
        res.status(400).json({ error: 'PDF document or extracted PDF text is required.' });
        return;
      }

      const promptText = `You are SCARVEX Deep PDF Academic Analyzer.
Carefully read EVERY page, heading, paragraph, diagram, table, and equation inside this PDF document ("${title}").
CRITICAL: NEVER guess content from the filename alone. Analyze the actual pages step-by-step and topic-by-topic!
${combined ? `\nExtracted Text Reference:\n${combined}` : ''}

Produce a complete, exam-ready AI Study Pack JSON containing:
- fullSummary: thorough executive synthesis of the entire PDF.
- topicBreakdown: array of 4 to 8 sequential step-by-step topics extracted directly from the document, each with topicNumber (1, 2, ...), topicTitle, pageRange (e.g. "Pages 1-2"), overview, stepByStepExplanation (3-5 clear numbered steps walking through how the concept works), keyPoints (3-4 crisp facts/rules), and examTip.
- chapterSummaries (3-6 chapters/sections with pageRange and summary).
- importantQuestions (4-5 high-yield Q&A grounded in the PDF).
- shortQuestions (4 concise Q&A).
- longQuestions (2-3 analytical questions with structured outlines).
- definitions (5-8 exact terms & definitions from the PDF).
- formulas (all relevant equations/rules with name, expression, usage — empty array if non-quantitative).
- revisionNotes (6-8 rapid active-recall bullet takeaways).
- mindMapNodes (5-6 topic branches with child concepts).
- practiceQuiz (6-8 MCQs covering the analyzed topics, 4 distinct options without A/B/C/D prefixes, varied correctIndex across 0, 1, 2, 3, clear explanations).
- flashcards (8 high-retention flashcards directly mapped to the PDF topics, each with front, back, hint, and topic).`;

      const contents = pdfPart ? { parts: [pdfPart, { text: promptText }] } : promptText;
      const { text } = await generateContentFast({
        contents,
        speedMode: 'deep',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fullSummary: { type: Type.STRING },
            topicBreakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  topicNumber: { type: Type.INTEGER },
                  topicTitle: { type: Type.STRING },
                  pageRange: { type: Type.STRING },
                  overview: { type: Type.STRING },
                  stepByStepExplanation: { type: Type.ARRAY, items: { type: Type.STRING } },
                  keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  examTip: { type: Type.STRING },
                },
                required: [
                  'topicNumber',
                  'topicTitle',
                  'pageRange',
                  'overview',
                  'stepByStepExplanation',
                  'keyPoints',
                  'examTip',
                ],
              },
            },
            chapterSummaries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  pageRange: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ['title', 'pageRange', 'summary'],
              },
            },
            importantQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
            shortQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
            longQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  outline: { type: Type.STRING },
                },
                required: ['question', 'outline'],
              },
            },
            definitions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['term', 'definition'],
              },
            },
            formulas: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  expression: { type: Type.STRING },
                  usage: { type: Type.STRING },
                },
                required: ['name', 'expression', 'usage'],
              },
            },
            revisionNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            mindMapNodes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  branch: { type: Type.STRING },
                  children: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['branch', 'children'],
              },
            },
            practiceQuiz: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['prompt', 'options', 'correctIndex', 'explanation'],
              },
            },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  hint: { type: Type.STRING },
                  topic: { type: Type.STRING },
                },
                required: ['front', 'back', 'hint', 'topic'],
              },
            },
          },
          required: [
            'fullSummary',
            'topicBreakdown',
            'chapterSummaries',
            'importantQuestions',
            'shortQuestions',
            'longQuestions',
            'definitions',
            'formulas',
            'revisionNotes',
            'mindMapNodes',
            'practiceQuiz',
            'flashcards',
          ],
        },
      });

      const parsed = safeParseJson<Record<string, unknown>>(text, {});
      if (Array.isArray(parsed.practiceQuiz)) {
        parsed.practiceQuiz = balanceAndShuffleQuestions(parsed.practiceQuiz as RawQuizQuestion[]);
      }
      res.json(parsed);
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Study pack generation failed. Please retry.');
      console.error('[/api/ai/pdf-study-pack]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 5. Full Multimodal AI Question Paper & Student Answer Paper Correction System (PDF + Photo + Text)
  app.post('/api/ai/paper-correction', async (req, res) => {
    try {
      const studentName = safeString(req.body?.studentName, 120) || 'Student';
      const studentClass = safeString(req.body?.studentClass, 80) || 'General';
      const subject = safeString(req.body?.subject, 100) || 'General Exam';
      const chapters = safeString(req.body?.chapters, 300);
      const customFeedbackNote = safeString(req.body?.customFeedbackNote, 1200);
      const mode: 'full_grade' | 'answer_key_only' =
        req.body?.mode === 'answer_key_only' ? 'answer_key_only' : 'full_grade';

      const maxMarksRaw = Number(req.body?.maxMarks);
      const maxMarks = Number.isFinite(maxMarksRaw) ? Math.min(Math.max(Math.round(maxMarksRaw), 5), 500) : 50;
      const passMarksRaw = Number(req.body?.passMarks);
      const passMarks = Number.isFinite(passMarksRaw)
        ? Math.min(Math.max(Math.round(passMarksRaw), 1), maxMarks)
        : Math.max(1, Math.round(maxMarks * 0.35));

      const questionPaper = safeString(req.body?.questionPaper, 22000);
      const studentAnswer = safeString(req.body?.studentAnswer, 22000);

      const questionPdfPart = extractPdfPart(req.body?.questionPaperPdf);
      const questionImagePart = extractImagePart(req.body?.questionPaperImage);
      const answerPdfPart = extractPdfPart(req.body?.studentAnswerPdf);
      const answerImagePart =
        extractImagePart(req.body?.studentAnswerImage) ?? extractImagePart(req.body?.image);

      const hasQuestionSource = Boolean(questionPaper || questionPdfPart || questionImagePart);
      const hasAnswerSource = Boolean(studentAnswer || answerPdfPart || answerImagePart);

      if (mode === 'answer_key_only' && !hasQuestionSource) {
        res.status(400).json({
          error: 'Upload a Question Paper PDF/photo or paste the question paper to generate the AI answer key.',
        });
        return;
      }

      if (mode === 'full_grade' && !hasAnswerSource && !hasQuestionSource) {
        res.status(400).json({
          error: 'Upload the Question Paper PDF and/or Student Answer Paper PDF (or paste text) to evaluate.',
        });
        return;
      }

      if (mode === 'full_grade' && !hasAnswerSource) {
        res.status(400).json({
          error:
            'Upload the Student Answer Paper PDF/photo or paste student answers to grade (or click "Generate Question Paper Answer Key" to solve the question paper alone).',
        });
        return;
      }

      const parts: unknown[] = [];

      if (questionPdfPart || questionImagePart) {
        parts.push({
          text: '=== DOCUMENT 1: OFFICIAL QUESTION PAPER (Read EVERY page and EVERY question carefully) ===',
        });
        if (questionPdfPart) parts.push(questionPdfPart);
        if (questionImagePart) parts.push(questionImagePart);
      }

      if (mode === 'full_grade' && (answerPdfPart || answerImagePart)) {
        parts.push({
          text: `=== DOCUMENT 2: STUDENT ANSWER PAPER submitted by ${studentName} (Read EVERY page carefully, including handwriting) ===`,
        });
        if (answerPdfPart) parts.push(answerPdfPart);
        if (answerImagePart) parts.push(answerImagePart);
      }

      const promptText =
        mode === 'answer_key_only'
          ? `You are SCARVEX Master Academic Examiner & Subject Specialist.
Analyze the attached Question Paper completely — page by page, question by question.
NEVER guess from the filename; read EVERY printed/scanned question directly from the Question Paper.

EXAM METADATA:
- Student / Recipient: ${studentName}
- Class / Grade: ${studentClass}
- Subject: ${subject}
- Chapters / Syllabus Scope: ${chapters || 'All chapters present in the Question Paper'}
- Total Max Marks: ${maxMarks} | Pass Marks: ${passMarks}
${customFeedbackNote ? `- Teacher Focus / Notes: ${customFeedbackNote}` : ''}
${questionPaper ? `\nQuestion Paper Text Reference:\n${questionPaper}` : ''}

INSTRUCTIONS:
1. Extract EVERY question in order (Q1, Q2, Q3, ...) with its exact "questionText", detected chapter/"topic", and "marksPossible" (make sure all marksPossible sum sensibly to ${maxMarks}).
2. Write YOUR OWN complete, step-by-step, exam-winning "modelAnswer" strictly according to that topic, chapter, and ${studentClass} syllabus level.
3. Set marksAwarded = marksPossible, status = "Model Answer", topicMatchStatus = "Exact Match", topicMatchPercent = 100, studentAnswerExtract = "Answer Key Mode (no student paper uploaded yet)", mistakeFound = "No student submission graded yet — use this key to study or grade.", correctionSteps = key scoring rubric points to earn full marks.
4. Provide 4 actionable studyRecommendations and skillGaps/studentStrengths guidance tailored to the chapters tested.`
          : `You are SCARVEX Senior Academic Examiner & Paper Evaluation Engine.
Perform a rigorous, fair, transparent two-stage evaluation of the uploaded Question Paper and Student Answer Paper.
CRITICAL: NEVER rely on filenames! Read EVERY page of the Question Paper PDF/image AND EVERY page of the Student Answer Paper PDF/image carefully.

STUDENT & EXAM DETAILS:
- Student Name: ${studentName}
- Class / Grade: ${studentClass}
- Subject: ${subject}
- Chapters / Topics Covered: ${chapters || 'Infer exact chapters/topics from the Question Paper'}
- Total Maximum Marks: ${maxMarks}
- Pass Marks Threshold: ${passMarks}
${customFeedbackNote ? `- Teacher Rubric / Additional Notes: ${customFeedbackNote}` : ''}
${questionPaper ? `\nQuestion Paper Text Reference:\n${questionPaper}` : ''}
${studentAnswer ? `\nStudent Answer Text Reference:\n${studentAnswer}` : ''}

MANDATORY TWO-STAGE GRADING PROTOCOL:
STAGE 1 — QUESTION PAPER ANALYSIS & AI MODEL ANSWERS:
- Read every question from the Question Paper (or infer each attempted question from the answer sheet if only the answer sheet was provided).
- For every question, record: questionLabel (e.g. "Q1", "Q2(a)"), exact questionText, topic (chapter/concept name), and marksPossible (ensure marksPossible across all questions sum to ${maxMarks}).
- Write YOUR OWN authoritative, complete, step-by-step "modelAnswer" strictly according to the question's topic and ${studentClass} level.

STAGE 2 — STUDENT ANSWER ANALYSIS & TOPIC-MATCHED PARTIAL/FULL MARKING:
- Read what ${studentName} actually wrote for each question and summarize/transcribe it accurately in "studentAnswerExtract".
- Compare ${studentName}'s answer against BOTH the Question Paper and your AI Model Answer:
  * If fully accurate, complete, and clearly explained -> award full marks (topicMatchStatus: "Exact Match", status: "Correct", topicMatchPercent: 90-100).
  * IMPORTANT TOPIC-MATCHING CREDIT RULE: If ${studentName}'s answer matches the core topic/concept, uses relevant terminology, shows valid intermediate steps, or addresses part of the question -> AWARD FAIR PROPORTIONAL PARTIAL MARKS (e.g., 30%-85% of marksPossible depending on depth and accuracy; topicMatchStatus: "Partial Topic Match", status: "Partial", topicMatchPercent: 35-89). Explicitly explain what matched the topic and what was missing!
  * Only award 0 marks if the question was left blank or is completely unrelated/off-topic (topicMatchStatus: "Off-Topic / Missing", status: "Incorrect", topicMatchPercent: 0-20).
- Ensure totalAwarded equals the EXACT sum of every item's marksAwarded (and <= ${maxMarks}).
- Address ${studentName} directly by name in "overallFeedback", list 2-4 specific "studentStrengths", 2-4 specific "skillGaps" (chapters/concepts to strengthen), and 3-5 concrete "studyRecommendations" so ${studentName} knows exactly how to improve their exam skills.`;

      parts.push({ text: promptText });
      const contents = parts.length > 1 ? { parts } : promptText;

      const { text } = await generateContentFast({
        contents,
        speedMode: 'deep',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            totalAwarded: { type: Type.NUMBER },
            maxMarks: { type: Type.NUMBER },
            grade: { type: Type.STRING },
            overallFeedback: { type: Type.STRING },
            studentStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            skillGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionLabel: { type: Type.STRING },
                  questionText: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  studentAnswerExtract: { type: Type.STRING },
                  topicMatchStatus: { type: Type.STRING },
                  topicMatchPercent: { type: Type.NUMBER },
                  marksAwarded: { type: Type.NUMBER },
                  marksPossible: { type: Type.NUMBER },
                  status: { type: Type.STRING },
                  mistakeFound: { type: Type.STRING },
                  correctionSteps: { type: Type.STRING },
                  modelAnswer: { type: Type.STRING },
                },
                required: [
                  'questionLabel',
                  'questionText',
                  'topic',
                  'studentAnswerExtract',
                  'topicMatchStatus',
                  'topicMatchPercent',
                  'marksAwarded',
                  'marksPossible',
                  'status',
                  'mistakeFound',
                  'correctionSteps',
                  'modelAnswer',
                ],
              },
            },
            studyRecommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'totalAwarded',
            'maxMarks',
            'grade',
            'overallFeedback',
            'studentStrengths',
            'skillGaps',
            'items',
            'studyRecommendations',
          ],
        },
      });

      const parsed = safeParseJson<Record<string, unknown>>(text, {});
      const rawItems = Array.isArray(parsed.items)
        ? (parsed.items as Array<Record<string, unknown>>)
        : [];

      // Reconcile per-question marks so totalAwarded is mathematically exact
      const normalizedItems = rawItems.map((it, idx) => {
        const possible = Math.max(0, Number(it.marksPossible) || 0);
        const rawAwarded = Math.max(0, Number(it.marksAwarded) || 0);
        const awarded =
          possible > 0 ? Math.min(possible, Math.round(rawAwarded * 2) / 2) : Math.round(rawAwarded * 2) / 2;
        return {
          questionLabel: safeString(it.questionLabel, 40) || `Q${idx + 1}`,
          questionText: safeString(it.questionText, 1200),
          topic: safeString(it.topic, 140) || subject,
          studentAnswerExtract: safeString(it.studentAnswerExtract, 1500),
          topicMatchStatus: safeString(it.topicMatchStatus, 40) || 'Partial Topic Match',
          topicMatchPercent: Math.min(100, Math.max(0, Math.round(Number(it.topicMatchPercent) || 0))),
          marksAwarded: awarded,
          marksPossible: possible,
          status: safeString(it.status, 32) || (awarded >= possible && possible > 0 ? 'Correct' : awarded > 0 ? 'Partial' : 'Incorrect'),
          mistakeFound: safeString(it.mistakeFound, 1000),
          correctionSteps: safeString(it.correctionSteps, 1200),
          modelAnswer: safeString(it.modelAnswer, 2000),
        };
      });

      const summedAwarded = normalizedItems.reduce((acc, it) => acc + it.marksAwarded, 0);
      const finalAwarded =
        mode === 'answer_key_only'
          ? maxMarks
          : normalizedItems.length > 0
            ? Math.min(maxMarks, Math.round(summedAwarded * 2) / 2)
            : Math.min(maxMarks, Math.max(0, Number(parsed.totalAwarded) || 0));

      const percentage = Math.round((finalAwarded / Math.max(1, maxMarks)) * 100);
      const passed = finalAwarded >= passMarks;

      const computedGrade =
        safeString(parsed.grade, 24) ||
        (percentage >= 90
          ? 'A+'
          : percentage >= 80
            ? 'A'
            : percentage >= 70
              ? 'B+'
              : percentage >= 60
                ? 'B'
                : percentage >= 50
                  ? 'C'
                  : passed
                    ? 'D'
                    : 'F');

      res.json({
        studentName,
        studentClass,
        subject,
        chapters,
        mode,
        totalAwarded: finalAwarded,
        maxMarks,
        passMarks,
        passed,
        percentage,
        grade: mode === 'answer_key_only' ? 'KEY' : computedGrade,
        overallFeedback:
          safeString(parsed.overallFeedback, 3000) ||
          `Evaluation completed for ${studentName} in ${subject}.`,
        studentStrengths: Array.isArray(parsed.studentStrengths) ? parsed.studentStrengths.slice(0, 6) : [],
        skillGaps: Array.isArray(parsed.skillGaps) ? parsed.skillGaps.slice(0, 6) : [],
        items: normalizedItems,
        studyRecommendations: Array.isArray(parsed.studyRecommendations)
          ? parsed.studyRecommendations.slice(0, 6)
          : [],
      });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Paper correction failed. Please retry.');
      console.error('[/api/ai/paper-correction]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 6. AI Coding Assistant
  app.post('/api/ai/coding', async (req, res) => {
    try {
      const language = safeString(req.body?.language, 40) || 'Python';
      const action = safeString(req.body?.action, 32) || 'write';
      const code = safeString(req.body?.code, 16000);
      const prompt = safeString(req.body?.prompt, 4000);

      if (!code && !prompt) {
        res.status(400).json({ error: 'Enter a coding question or paste code to analyze.' });
        return;
      }

      const actionGuides: Record<string, string> = {
        write: 'Write clean, well-commented runnable code solving the prompt, followed by Time & Space Complexity and a brief step-by-step walkthrough.',
        debug: 'Identify every bug, edge case, or logic error in the submitted code. Show the exact fix, corrected complete code, and why the original failed.',
        explain: 'Explain the code line-by-line in clear educational steps with an example trace and complexity breakdown.',
        optimize: 'Refactor the code for better algorithmic efficiency, readability, and edge-case safety. Compare Before vs After complexity.',
      };

      const { text } = await generateContentFast({
        contents: `Programming Language: ${language}
Task: ${actionGuides[action] ?? actionGuides.write}
${prompt ? `Instruction / Problem:\n${prompt}` : ''}
${code ? `Submitted Code:\n${code}` : ''}`,
        systemInstruction:
          'You are SCARVEX AI Coding Assistant for students and developers. Provide exact, verified, runnable code and clear step-by-step explanations.',
      });

      res.json({ output: text });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Coding assistant failed. Please retry.');
      console.error('[/api/ai/coding]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 7. AI Brain Games Challenge & Strategy Generator (Balanced varied A/B/C/D options!)
  app.post('/api/ai/game-challenge', async (req, res) => {
    try {
      const topic = safeString(req.body?.topic, 140) || 'Logic, Math & Science';
      const countRaw = Number(req.body?.count);
      const count = Number.isFinite(countRaw) ? Math.min(Math.max(Math.round(countRaw), 4), 8) : 5;

      const { text } = await generateContentFast({
        contents: `Create ${count} engaging, clever brain-teaser & academic challenge MCQs for the topic "${topic}".
Rules:
- Exactly 4 distinct options per question (no A/B/C/D prefixes).
- Vary correctIndex across 0, 1, 2, 3.
- Include a crisp 1-sentence explanation.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['prompt', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      });

      const parsed = safeParseJson<{ questions?: RawQuizQuestion[] }>(text, {});
      res.json({ questions: balanceAndShuffleQuestions(parsed.questions || []) });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'Could not generate AI brain challenge.');
      console.error('[/api/ai/game-challenge]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 8. Unified Ecosystem AI Endpoint (Powers Home, Planner, Progress, Focus, Mood Reset, Notes, Quizzes, Homework, Study Twin, Projects, Career, Language)
  app.post('/api/ai/ecosystem', async (req, res) => {
    try {
      const tool = safeString(req.body?.tool, 40);
      const input = safeString(req.body?.input, 6000);
      const context = safeString(req.body?.context, 4000);

      if (!input) {
        res.status(400).json({ error: 'Input is required.' });
        return;
      }

      const toolPrompts: Record<string, string> = {
        homework:
          'You are SCARVEX Homework Helper. Solve the problem step by step: (1) Given & Core Principle, (2) Numbered Derivation, (3) Final Verified Answer, (4) Common Mistake to Avoid.',
        study_twin:
          'You are SCARVEX AI Study Twin. Analyze the learner profile to produce a personalized 7-day study calibration plan and active recall schedule.',
        projects:
          'You are SCARVEX AI Projects Studio Mentor. Architect a portfolio-grade project blueprint with stack, 4 milestones, and rubric.',
        career:
          'You are SCARVEX Career Roadmap Strategist. Build a 4-phase career progression plan with target roles, skills, capstones, and interview checkpoints.',
        language_drill:
          'You are SCARVEX Language Coach. Generate practical dialogue drills, pronunciation cues, and grammar notes.',
        daily_brief:
          'You are SCARVEX Daily Study Coach. Given the student dashboard stats, streak, tasks, and exam countdown, produce a sharp, motivating 3-step priority plan for today in under 120 words.',
        planner_schedule:
          'You are SCARVEX AI Smart Timetable Planner. Build an optimal, realistic study schedule balancing homework, exam revision, and short breaks. Keep it structured by time slots.',
        progress_insights:
          'You are SCARVEX Performance Analytics Coach. Analyze the student XP, streak, quiz scores, and study hours to highlight 2 strengths, 1 bottleneck, and 3 concrete actions for next week.',
        focus_plan:
          'You are SCARVEX Deep Focus Coach. Create a crisp 3-checkpoint micro-sprint plan for the student focus session and 1 distraction-proof rule. Under 100 words.',
        mood_reset:
          'You are SCARVEX Calm Mind AI Coach. Validate the student emotion warmly, recommend the best breathing technique (Box 4-4-4-4, 4-7-8, or Focus 4-2-6), and give 3 gentle 2-minute reset steps.',
        note_summarize:
          'You are SCARVEX Note Summarizer. Distill the study note into: (1) Executive Summary (2 sentences), (2) 5 Bullet Key Concepts, and (3) 3 High-Yield Exam Takeaways.',
        quiz_coach:
          'You are SCARVEX Quiz Performance Coach. Review the student missed quiz questions, diagnose the underlying misconception for each, and give a fast 2-minute study drill.',
      };

      const cacheKey = `eco:${tool}:${input.slice(0, 220)}:${context.slice(0, 220)}`;
      const { text } = await generateContentFast({
        contents: `${context ? `CONTEXT:\n${context}\n\n` : ''}REQUEST:\n${input}`,
        systemInstruction: toolPrompts[tool] ?? toolPrompts.homework,
        cacheKey,
      });

      res.json({ output: text });
    } catch (err) {
      const msg = cleanErrorMessage(err, 'AI request failed. Please try again.');
      console.error('[/api/ai/ecosystem]', msg);
      res.status(503).json({ error: msg });
    }
  });

  // 8B. Live Streaming Ecosystem AI (Lightning-fast token stream for Daily Coach, Summaries, Focus, Mood Reset)
  app.post('/api/ai/ecosystem-stream', async (req, res) => {
    const tool = safeString(req.body?.tool, 40);
    const input = safeString(req.body?.input, 6000);
    const context = safeString(req.body?.context, 4000);

    if (!input) {
      res.status(400).json({ error: 'Input is required.' });
      return;
    }

    const toolPrompts: Record<string, string> = {
      homework: 'You are SCARVEX Homework Helper. Give a crisp, step-by-step solution with final verified answer.',
      daily_brief: 'You are SCARVEX Daily Study Coach. Produce a sharp, motivating 3-step priority plan for today in under 110 words.',
      planner_schedule: 'You are SCARVEX AI Smart Timetable Planner. Build a crisp time-slotted study schedule with short breaks.',
      progress_insights: 'You are SCARVEX Performance Analytics Coach. Give 2 strengths, 1 bottleneck, and 3 concrete actions.',
      focus_plan: 'You are SCARVEX Deep Focus Coach. Create a crisp 3-checkpoint micro-sprint plan and 1 focus rule in under 90 words.',
      mood_reset: 'You are SCARVEX Calm Mind AI Coach. Validate emotion, recommend a breathing technique, and give 3 gentle 2-minute steps.',
      note_summarize: 'You are SCARVEX Note Summarizer. Distill into 2-sentence summary, 5 bullet key concepts, and 3 exam takeaways.',
      quiz_coach: 'You are SCARVEX Quiz Performance Coach. Diagnose each missed question and give a fast 2-minute drill.',
    };

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const ecoCacheKey = `eco:${tool}:${input.slice(0, 220)}:${context.slice(0, 220)}`;
    const cachedEco = getCachedText(ecoCacheKey);
    if (cachedEco) {
      res.write(`data: ${JSON.stringify({ chunk: cachedEco })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
      return;
    }

    const ai = getAiClient();
    const attempts = [
      { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 0 },
      { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
      { model: MODEL_LIGHTNING, thinkingLevel: ThinkingLevel.MINIMAL, waitMs: 250 },
      { model: MODEL_PRIMARY, thinkingLevel: ThinkingLevel.LOW, waitMs: 600 },
    ];
    let full = '';
    let ok = false;
    let lastErr: unknown = null;

    for (const attempt of attempts) {
      if (attempt.waitMs > 0) await delay(attempt.waitMs);
      let emitted = false;
      try {
        const safeConfig = buildSafeModelConfig(
          attempt.model,
          { systemInstruction: toolPrompts[tool] ?? toolPrompts.daily_brief },
          attempt.thinkingLevel,
        );
        const stream = await ai.models.generateContentStream({
          model: attempt.model,
          contents: `${context ? `CONTEXT:\n${context}\n\n` : ''}REQUEST:\n${input}`,
          ...(safeConfig ? { config: safeConfig as never } : {}),
        });
        for await (const chunk of stream) {
          const piece = chunk.text ?? '';
          if (piece) {
            emitted = true;
            full += piece;
            res.write(`data: ${JSON.stringify({ chunk: piece })}\n\n`);
          }
        }
        if (full.trim()) {
          setCachedText(ecoCacheKey, full.trim());
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          ok = true;
          break;
        }
      } catch (err) {
        lastErr = err;
        if (emitted || !isTransientError(err)) break;
      }
    }

    if (!ok) {
      res.write(`data: ${JSON.stringify({ error: cleanErrorMessage(lastErr, 'AI service briefly busy. Please retry.') })}\n\n`);
    }
    res.end();
  });

  // 9. Server-Side Gamification XP Validation & Anti-Duplicate Guard
  const XP_ACTION_MAX: Record<string, number> = {
    activity: 50,
    quiz_complete: 200,
    flashcard_review: 25,
    focus_session: 60,
    pdf_session: 60,
    ai_tutor_session: 30,
    game_win: 80,
    streak_milestone: 1000,
    badge_unlock: 1500,
  };
  const BADGE_REWARD_ALLOWLIST: Record<string, number> = {
    first_steps: 25,
    knowledge_seeker: 75,
    dedicated_learner: 200,
    master_learner: 400,
    learning_legend: 1000,
    first_victory: 30,
    quiz_champion: 100,
    quiz_expert: 220,
    quiz_master: 450,
    quiz_legend: 800,
    getting_started: 50,
    consistency_pro: 120,
    dedicated_mind: 500,
    unstoppable: 1500,
    early_adopter: 50,
    perfect_score: 150,
    explorer: 180,
    bookworm: 320,
    ai_explorer: 320,
  };
  const MILESTONE_REWARD_ALLOWLIST: Record<number, number> = {
    3: 40,
    7: 100,
    14: 180,
    30: 350,
    60: 600,
    100: 1000,
  };

  const processedXpEvents = new Map<string, number>();
  const xpRateBuckets = new Map<string, number[]>();

  app.post('/api/gamification/validate-xp', async (req, res) => {
    const uid = safeString(req.body?.userId, 128);
    const actionType = safeString(req.body?.actionType, 40);
    const eventKey = safeString(req.body?.eventKey, 128).replace(/[^a-zA-Z0-9_\-]/g, '_');
    const requestedXp = Math.round(Number(req.body?.requestedXp) || 0);
    const badgeId = safeString(req.body?.badgeId, 64);
    const milestoneDays = Math.round(Number(req.body?.milestoneDays) || 0);

    if (!uid || !/^[a-zA-Z0-9_\-]+$/.test(uid)) {
      res.status(400).json({ valid: false, error: 'Valid userId is required.' });
      return;
    }

    // Require verified Firebase Bearer token and bind XP claims to authenticated uid
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch || !bearerMatch[1]) {
      res.status(401).json({ valid: false, error: 'Authentication required to validate XP awards.' });
      return;
    }
    const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
    const verified = await verifyFirebaseIdToken(bearerMatch[1].trim());
    if (!verified) {
      res.status(401).json({ valid: false, error: 'Invalid or expired authentication token.' });
      return;
    }
    if (verified.uid !== uid && !verified.isAdmin) {
      recordServerEvent('security', 'xp_auth_mismatch', `Rejected mismatched XP claim for uid=${uid}`);
      res.status(403).json({ valid: false, error: 'Authenticated user does not match requested userId.' });
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(XP_ACTION_MAX, actionType)) {
      res.status(400).json({ valid: false, error: 'Unsupported XP action type.' });
      return;
    }

    if (!eventKey || eventKey.length < 3) {
      res.status(400).json({ valid: false, error: 'Valid eventKey is required for deduplication.' });
      return;
    }

    const now = Date.now();

    // Sliding-window anti-abuse rate limit (max 45 XP claims per 60 seconds per user)
    const bucket = (xpRateBuckets.get(uid) ?? []).filter((ts) => now - ts < 60_000);
    if (bucket.length >= 45) {
      res.status(429).json({ valid: false, error: 'Rate limit exceeded for XP claims.' });
      return;
    }

    // Deduplicate eventKey per user
    const compositeKey = `${uid}:${eventKey}`;
    if (processedXpEvents.has(compositeKey)) {
      res.status(409).json({ valid: false, duplicate: true, approvedXp: 0, error: 'Duplicate XP event blocked.' });
      return;
    }

    // Authoritative server-side XP awards (never trust client-supplied requestedXp amounts)
    const XP_SERVER_AWARD: Record<string, number> = {
      activity: 15,
      quiz_complete: 50,
      flashcard_review: 10,
      focus_session: 30,
      pdf_session: 25,
      ai_tutor_session: 15,
      game_win: 40,
    };

    let approvedXp = 0;
    if (actionType === 'badge_unlock') {
      approvedXp = BADGE_REWARD_ALLOWLIST[badgeId] ?? 0;
      if (approvedXp <= 0) {
        res.status(400).json({ valid: false, error: 'Unknown badgeId.' });
        return;
      }
    } else if (actionType === 'streak_milestone') {
      approvedXp = MILESTONE_REWARD_ALLOWLIST[milestoneDays] ?? 0;
      if (approvedXp <= 0) {
        res.status(400).json({ valid: false, error: 'Unknown streak milestone.' });
        return;
      }
    } else if (Object.prototype.hasOwnProperty.call(XP_SERVER_AWARD, actionType)) {
      approvedXp = XP_SERVER_AWARD[actionType];
    } else {
      res.status(400).json({ valid: false, error: 'Unsupported XP action type.' });
      return;
    }

    // Record event & prune old entries to prevent memory leaks
    processedXpEvents.set(compositeKey, now);
    if (processedXpEvents.size > 20_000) {
      for (const [k, ts] of processedXpEvents) {
        if (now - ts > 86_400_000) processedXpEvents.delete(k);
        if (processedXpEvents.size <= 15_000) break;
      }
    }

    bucket.push(now);
    xpRateBuckets.set(uid, bucket);

    res.json({
      valid: true,
      approvedXp,
      serverComputed: true,
      actionType,
      eventKey,
      serverTimestamp: now,
    });
  });

  // 10. Dynamic Master Achievement Certificate Issuance, Public Verification, QR & A4 PDF Engine
  registerCertificateRoutes(app);

  // 10B. Mobile Number & Configurable SMS OTP Verification Routes
  registerPhoneAuthRoutes(app);

  // 10B2. Native System-Browser OAuth Handoff (Android APK & Windows EXE)
  registerNativeAuthRoutes(app);

  // 10B3. Server-Side Auth Throttling (5 failed attempts / 15-min cooldown) & Strict Validation
  registerAuthSecurityRoutes(app);

  // 10C. Google SEO, Search Console Verification, Dynamic Sitemap, Robots.txt & Canonical Redirects
  registerSeoRoutes(app, __dirname);

  // 11. Styled Study Note & Paper Correction Evaluation A4 PDF Exporters
  registerPdfExportRoutes(app);

  // 12. SCARVEX AI NOTEBOOKS & Voice AI (Transcribe, Neural TTS, Grounded Chat, Audio Overview, Research)
  registerNotebookRoutes(app);
  registerAdvancedNotebookRoutes(app);

  // 13. SCARVEX CONNECT — Social Learning, Messaging Safety, Secure Uploads & Live Classroom APIs
  const { registerConnectRoutes, attachConnectWebSocket, getConnectRuntimeStats } = await import('./serverConnect.ts');
  registerConnectRoutes(app);

  // 14. SCARVEX 3D LAB — AI Lab Assistant, Allowlist Experiment Generator & Practical Report APIs
  const { registerLabRoutes } = await import('./serverLab.ts');
  registerLabRoutes(app);

  // 15. SCARVEX AI MUSIC STUDIO — Educational Topic-to-Song Lyrics & Configurable Audio Generation APIs
  const { registerMusicRoutes } = await import('./serverMusic.ts');
  registerMusicRoutes(app);

  // 15B. SCARVEX EDU AI VERSION 2.1 — Central AI Brain, Agent Marketplace, Advanced Study Tools & Productivity APIs
  const { registerV21Routes } = await import('./serverV21.ts');
  registerV21Routes(app);

  // 15C. SCARVEX EDU AI VERSION 2.2 — Orchestrator, Deep Research, Workflows, Creative Studio, Classroom Pro & Infra Ops APIs
  const { registerV22Routes } = await import('./serverV22.ts');
  registerV22Routes(app);

  // 15D. SCARVEX EDU AI VERSION 3.0 — Future Learning Ecosystem (60 Capabilities Backend)
  const { registerV30Routes } = await import('./serverV30.ts');
  registerV30Routes(app);

  // 15E. SCARVEX EDU AI VERSION 4.0 +++ — Advanced Ecosystem Update (50 Capabilities Backend)
  const { registerV40Routes } = await import('./serverV40.ts');
  registerV40Routes(app);

  // 15F. SCARVEX EDU AI VERSION 5.0 INFINITY — 6 Core Systems + 4 Product Systems + Real-Time WebSocket Hub
  const { registerV50Routes, attachV50ConnectWebSocket } = await import('./serverV50.ts');
  registerV50Routes(app);

  // 15G. SCARVEX NEXT-GEN EDUCATION PLATFORM — 3D Blueprints, Scanned PDF Vision OCR, Podcast, Story/Video, VR Missions & Website Locker Extension
  const { registerNextGenRoutes } = await import('./serverNextGen.ts');
  registerNextGenRoutes(app);

  // 15H. SCARVEX 3D AI ENGINE — Provider-Independent Interface & Microsoft TRELLIS GPU Worker Bridge
  const { register3dEngineRoutes } = await import('./server3dRoutes.ts');
  register3dEngineRoutes(app);

  // 15I. SCARVEX UNIVERSAL MESSAGING GATEWAY — OpenWA v0.42.0 WhatsApp Adapter & Webhook Receiver
  const { registerMessagingRoutes } = await import('./serverMessagingRoutes.ts');
  registerMessagingRoutes(app);

  // 15J. SCULTA-3D CAD ENGINE — Pure-Rust WASM Parametric Modeling, Manifold Validation & STEP/3MF/GLB Export
  const { registerScultaRoutes } = await import('./serverSculta.ts');
  registerScultaRoutes(app);

  // 15K. SCARVEX ULTIMATE 3D MODEL LIBRARY — Gemini 4 Neon Orchestration, Blender bpy Export & Smart Model Intelligence
  const { registerModelLibraryRoutes } = await import('./serverModelLibrary.ts');
  registerModelLibraryRoutes(app);

  // 16. SCARVEX ADMIN CONTROL CENTER — Strictly Admin-Gated Runtime Health, Provider Status & Audit Logs
  registerAdminRoutes(app, {
    getCacheStats: () => ({
      entries: RESPONSE_CACHE.size,
      maxEntries: CACHE_MAX_ENTRIES,
      ttlMs: CACHE_TTL_MS,
    }),
    clearResponseCache: () => {
      const count = RESPONSE_CACHE.size;
      RESPONSE_CACHE.clear();
      return count;
    },
    getConnectRuntimeStats,
    models: { primary: MODEL_PRIMARY, lightning: MODEL_LIGHTNING },
  });

  // 16B. SCARVEX COMPLIANCE, PRIVACY INVENTORY, CAN-SPAM OPT-OUT & INCIDENT ROUTES
  const { registerComplianceRoutes } = await import('./serverCompliance.ts');
  registerComplianceRoutes(app);

  // 16C. SCARVEX PARENT & GUARDIAN CONSENT MANAGEMENT & EPHEMERAL CAMERA AGE SCREENING
  registerParentalConsentRoutes(app);

  // 16C-2. YOUPI PG V2 PAYMENT GATEWAY (INR / UPI) — Server-authoritative plans & signed webhooks
  registerYoupiRoutes(app);

  // 16D. SCARVEX ADMIN & SECURITY COMMAND PANEL — Strictly hidden ADMIN_BASE_PATH, MFA & CSRF enforced
  registerSecurityPanelRoutes(app, {
    getModuleCatalogStats: () => {
      const safeCount = (dir: string, matcher: RegExp): number => {
        try {
          if (!fs.existsSync(dir)) return 0;
          return fs.readdirSync(dir).filter((f) => matcher.test(f)).length;
        } catch {
          return 0;
        }
      };
      return {
        totalLessons: safeCount(path.resolve(__dirname, 'src/components'), /View\.tsx$/),
        total3dModels:
          safeCount(path.resolve(__dirname, 'src/components/lab3d'), /\.tsx$/) +
          safeCount(path.resolve(__dirname, 'src/lib'), /3d|Lab|Scene/i),
        totalPdfModules: safeCount(path.resolve(__dirname, 'src/components'), /Pdf|Notes|Paper/i),
      };
    },
  });

  recordServerEvent('info', 'server_boot', `SCARVEX EDU AI server initialized on port ${PORT}`);

  const server = http.createServer(app);
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const hasBuiltDist = fs.existsSync(distIndexPath);
  const isCloudRun = Boolean(process.env.K_SERVICE || process.env.K_REVISION);
  const isDevPreview =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev' ||
    String(process.env.K_SERVICE || '').startsWith('ais-dev-');
  const isStartScript = process.env.npm_lifecycle_event === 'start';
  const useProdStatic =
    !isDevPreview &&
    (process.env.NODE_ENV === 'production' ||
      isCloudRun ||
      (isStartScript && hasBuiltDist));

  const STATIC_ASSET_EXT_RE =
    /\.(?:js|mjs|cjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|eot|json|webmanifest|wasm|glb|gltf|obj|stl|fbx|pdf|mp3|mp4|wav|webm|txt|xml)$/i;

  const attachStaticFallback = () => {
    app.get('/manifest.webmanifest', (_req, res) => {
      res.redirect(301, '/site.webmanifest');
    });

    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          setHeaders: (res, filePath) => {
            const normalized = filePath.replace(/\\/g, '/');
            if (normalized.endsWith('/site.webmanifest') || normalized.endsWith('/manifest.webmanifest')) {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (
              normalized.endsWith('/index.html') ||
              normalized.endsWith('/sw.js') ||
              normalized.endsWith('/registerSW.js')
            ) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (
              /\/(?:favicon\.ico|favicon\.svg|favicon-\d+x\d+\.png|icon\.svg|apple-touch-icon\.png|android-chrome-\d+x\d+\.png|logo\.png|logo\.webp|og-image\.jpg|pwa-(?:maskable-)?\d+x\d+\.png)$/i.test(
                normalized,
              )
            ) {
              res.setHeader('Cache-Control', 'public, max-age=86400');
            } else if (
              normalized.includes('/assets/') &&
              !normalized.includes('/assets/aistudio/')
            ) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        }),
      );
    }
    let cachedIndexHtml: string | null = null;
    let cachedIndexMtimeMs = -1;

    const resolveSafePublicOrigin = (req: express.Request): string => {
      const configuredAppUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim();
      if (configuredAppUrl && !configuredAppUrl.includes('MY_APP_URL')) {
        try {
          const parsed = new URL(configuredAppUrl);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.origin;
          }
        } catch {
          // fall through to request headers
        }
      }
      const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'http' ? 'http' : 'https';
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim();
      if (/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) {
        try {
          const parsed = new URL(`${proto}://${rawHost}`);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.origin;
          }
        } catch {
          // ignore invalid host header
        }
      }
      return '';
    };

    app.get('*', (req, res) => {
      const reqPath = req.path || '';
      if (
        reqPath.startsWith('/assets/') ||
        reqPath.startsWith('/api/') ||
        STATIC_ASSET_EXT_RE.test(reqPath)
      ) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.status(404).type('text/plain').send('Not found');
        return;
      }

      if (!fs.existsSync(distIndexPath)) {
        res.status(503).json({
          status: 'starting',
          error: 'Frontend bundle (dist/index.html) is not built yet.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      try {
        const stat = fs.statSync(distIndexPath);
        if (!cachedIndexHtml || stat.mtimeMs !== cachedIndexMtimeMs) {
          cachedIndexHtml = fs.readFileSync(distIndexPath, 'utf8');
          cachedIndexMtimeMs = stat.mtimeMs;
        }
        const origin = resolveSafePublicOrigin(req);
        const seoHtml = injectSeoIntoHtml(cachedIndexHtml, req.path || '/', origin || 'https://scarvexeduai.ai.studio');
        const html = injectAdminGateMetaIfMatched(seoHtml, req.path || '/');
        if (html !== seoHtml) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.status(200).send(html);
        return;
      } catch {
        // fallback to plain sendFile below
      }
      res.sendFile(distIndexPath);
    });
  };

  if (!useProdStatic) {
    // Clear any stale Service Worker cached by earlier preview builds.
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send(
        `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>{e.waitUntil((async()=>{const ks=await caches.keys();await Promise.all(ks.map((k)=>caches.delete(k)));await self.registration.unregister();const clients=await self.clients.matchAll({type:'window'});for(const c of clients){c.navigate(c.url);}})());});`,
      );
    });
    app.get('/registerSW.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send('// Service worker disabled in dev preview.\n');
    });
    app.get('/@vite-plugin-pwa/pwa-entry-point-loaded', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.status(200).send('export default function registerDevSW() {}\n');
    });

    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          allowedHosts: true,
          ws: {
            server,
            path: '/__vite_hmr',
          },
        },
        appType: 'spa',
      });
      const adminBase = getAdminBasePath();
      const devIndexPath = path.resolve(__dirname, 'index.html');
      app.get([adminBase, `${adminBase}/`], async (req, res, next) => {
        try {
          const rawHtml = fs.readFileSync(devIndexPath, 'utf8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          const gated = injectAdminGateMetaIfMatched(transformed, req.path || '/');
          res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.status(200).send(gated);
        } catch (err) {
          next(err);
        }
      });
      app.use(vite.middlewares);
    } catch (viteErr) {
      console.warn('[Server] Vite dev middleware unavailable, serving static dist:', viteErr);
      attachStaticFallback();
    }
  } else {
    attachStaticFallback();
  }

  // Global error handler — never leak stack traces or internal paths in API responses
  app.use((err: { status?: number; type?: string; message?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
      return;
    }
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = status >= 500
      ? 'An unexpected server error occurred. Please retry.'
      : sanitizeErrorForClient(err, 'Invalid request.');
    recordServerEvent('error', 'unhandled_http_error', `HTTP ${status} error intercepted`);
    res.status(status).json({ error: message });
  });

  server.on('error', (err) => {
    console.error(`Fatal HTTP server error on port ${PORT}:`, err);
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SCARVEX EDU AI server running on http://0.0.0.0:${PORT}`);
  });
  attachConnectWebSocket(server);
  attachV50ConnectWebSocket(server);

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down SCARVEX EDU AI server cleanly...`);
    stopJobQueueTimers();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Fatal error starting SCARVEX EDU AI server:', err);
  process.exit(1);
});
