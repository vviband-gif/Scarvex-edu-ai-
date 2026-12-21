import crypto from 'crypto';
import type express from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  cleanGeminiError,
  getMultiAiProvidersStatus,
  MODEL_LIGHTNING,
  MODEL_PRIMARY,
  parseAiJsonSafe,
  routeAiRequest,
  type AiProviderPreference,
  type AiTaskProfile,
} from './serverAiHelper.ts';
import { recordServerEvent, trackApiRequest, trackRateLimitBlock } from './serverAdmin.ts';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { getClientIp, validateBase64Image } from './serverSecurity.ts';

let cachedClient: GoogleGenAI | null = null;

function getAiClientOrNull(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function safeStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function safeProviderPref(val: unknown): AiProviderPreference {
  const s = safeStr(val, 24);
  if (s === 'gemini_primary' || s === 'gemini_fast' || s === 'openai' || s === 'openrouter') {
    return s;
  }
  return 'auto';
}

// Per-IP sliding-window rate limiter
const aiRateBuckets = new Map<string, number[]>();
const opsRateBuckets = new Map<string, number[]>();

function checkRateLimit(
  req: express.Request,
  res: express.Response,
  bucketMap: Map<string, number[]>,
  maxRequests: number,
  windowMs: number,
  routeLabel: string,
): boolean {
  const ip = getClientIp(req);
  const now = Date.now();
  const prev = (bucketMap.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (prev.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - prev[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    trackRateLimitBlock(routeLabel);
    res.status(429).json({
      error: `Rate limit reached for ${routeLabel}. Please retry in ${retryAfterSec}s.`,
      retryAfterSec,
    });
    return false;
  }
  prev.push(now);
  bucketMap.set(ip, prev);
  if (bucketMap.size > 4000) {
    for (const [k, list] of bucketMap) {
      if (!list.length || now - list[list.length - 1] > windowMs) bucketMap.delete(k);
    }
  }
  return true;
}

// Optional identity verifier (does not block guest mode; verifies Bearer token when provided)
async function resolveRequestActor(
  req: express.Request,
): Promise<{ uid: string; email: string; isAdmin: boolean } | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    const verified = await verifyFirebaseIdToken(match[1].trim());
    if (!verified) return null;
    return { uid: verified.uid, email: verified.email, isAdmin: verified.isAdmin };
  } catch {
    return null;
  }
}

// Live AI Usage Telemetry Store
interface UsageJobEntry {
  id: string;
  timestamp: string;
  module: string;
  providerId: string;
  model: string;
  latencyMs: number;
  status: 'ok' | 'error';
  actorUid?: string;
}

const usageJobs: UsageJobEntry[] = [];
const moduleCounts: Record<string, { total: number; ok: number; error: number; totalLatencyMs: number }> = {};
const providerCounts: Record<string, number> = {};
let v22TotalCalls = 0;
let v22SuccessCalls = 0;
let v22ErrorCalls = 0;

function recordUsage(entry: Omit<UsageJobEntry, 'id' | 'timestamp'>): void {
  v22TotalCalls += 1;
  if (entry.status === 'ok') v22SuccessCalls += 1;
  else v22ErrorCalls += 1;

  const mod = moduleCounts[entry.module] || { total: 0, ok: 0, error: 0, totalLatencyMs: 0 };
  mod.total += 1;
  if (entry.status === 'ok') mod.ok += 1;
  else mod.error += 1;
  mod.totalLatencyMs += entry.latencyMs;
  moduleCounts[entry.module] = mod;

  if (entry.providerId) {
    providerCounts[entry.providerId] = (providerCounts[entry.providerId] || 0) + 1;
  }

  usageJobs.unshift({
    ...entry,
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  });
  if (usageJobs.length > 100) usageJobs.length = 100;
}

function buildCapabilityMatrix() {
  const providers = getMultiAiProvidersStatus();
  const hasGemini = providers.some((p) => p.id === 'gemini_primary' && p.configured);
  const anyText = providers.some((p) => p.configured);
  const hasVision = providers.some((p) => p.configured && p.supportsVision);
  const hasMusicExternal = Boolean(process.env.MUSIC_API_URL?.trim() && process.env.MUSIC_API_KEY?.trim());

  return {
    version: '2.2.0',
    primaryModel: MODEL_PRIMARY,
    fastModel: MODEL_LIGHTNING,
    providers,
    capabilities: [
      {
        id: 'text_orchestration',
        label: 'Text & Structured JSON Orchestration',
        available: anyText,
        tier: 'free',
        model: MODEL_PRIMARY,
        reason: anyText ? 'Active via configured AI provider' : 'Configure GEMINI_API_KEY in server environment',
      },
      {
        id: 'vision_doubt_camera',
        label: 'Multimodal Image / Doubt Camera OCR',
        available: hasVision,
        tier: 'free',
        model: MODEL_PRIMARY,
        reason: hasVision ? 'Active via Gemini 4 Hydrogen vision' : 'Requires Gemini vision-capable provider',
      },
      {
        id: 'deep_research_workflows',
        label: 'Deep Research & Multi-Step Workflows',
        available: anyText,
        tier: 'free',
        model: MODEL_PRIMARY,
        reason: anyText ? 'Active with chained server-side step execution' : 'Requires configured text provider',
      },
      {
        id: 'creative_storyboards_svg_3d',
        label: 'Storyboards, Podcasts, 3D Specs, Flowcharts, Slides, Infographics',
        available: anyText,
        tier: 'free',
        model: MODEL_PRIMARY,
        reason: anyText
          ? 'Active via structured AI + client Canvas / Three.js / SVG / Web Speech engines'
          : 'Requires configured text provider',
      },
      {
        id: 'veo_video_render',
        label: 'Neural Video Rendering (Veo / Paid Video API)',
        available: false,
        tier: 'paid_required',
        model: 'veo-external',
        reason: 'Not invoked without billing-enabled paid API key. AI Video Studio uses free storyboard + animated monochrome Canvas player.',
      },
      {
        id: 'lyria_music_audio',
        label: 'Neural Music Audio Synthesis (Lyria / External Music API)',
        available: hasMusicExternal,
        tier: 'paid_required',
        model: hasMusicExternal ? 'configured-music-api' : 'lyria-3-pro',
        reason: hasMusicExternal
          ? 'External MUSIC_API_URL configured'
          : 'Paid music API not configured. Topic-to-Song uses free lyrics + interactive Web Audio synthesizer.',
      },
      {
        id: 'pdf_archive_export',
        label: 'Monochrome A4 PDF & SHA-256 JSON Backup Engine',
        available: true,
        tier: 'local_server',
        model: 'pdfkit + sha256',
        reason: 'Active server-side with zero external dependencies',
      },
    ],
  };
}

function buildMemoryContextBlock(rawMemory: unknown, enabled: boolean): string {
  if (!enabled || !Array.isArray(rawMemory) || rawMemory.length === 0) return '';
  const items = rawMemory
    .slice(0, 15)
    .map((item) => {
      if (typeof item === 'string') return safeStr(item, 180);
      if (item && typeof item === 'object') {
        const obj = item as { category?: unknown; content?: unknown; enabled?: unknown };
        if (obj.enabled === false) return '';
        const cat = safeStr(obj.category, 32) || 'preference';
        const content = safeStr(obj.content, 180);
        return content ? `[${cat}] ${content}` : '';
      }
      return '';
    })
    .filter(Boolean);
  if (!items.length) return '';
  return `\nUSER-APPROVED LEARNING MEMORY (honor these study preferences strictly):\n${items.map((x) => `- ${x}`).join('\n')}\n`;
}

async function runTrackedAiJson<T>(params: {
  req: express.Request;
  res: express.Response;
  moduleName: string;
  task: AiTaskProfile;
  preferredProvider?: AiProviderPreference;
  contents: unknown;
  plainPromptForFallback?: string;
  systemInstruction: string;
  thinkingLevel?: ThinkingLevel;
  fallback: T;
}): Promise<{ data: T; meta: { providerId: string; providerLabel: string; model: string; latencyMs: number } } | null> {
  const started = Date.now();
  trackApiRequest(true);
  const actor = await resolveRequestActor(params.req);
  const ai = getAiClientOrNull();
  const providers = getMultiAiProvidersStatus();
  if (!providers.some((p) => p.configured)) {
    recordUsage({
      module: params.moduleName,
      providerId: 'none',
      model: 'unconfigured',
      latencyMs: Date.now() - started,
      status: 'error',
      actorUid: actor?.uid,
    });
    params.res.status(503).json({
      error: 'No AI provider is configured on the server. Set GEMINI_API_KEY in Settings > Secrets.',
    });
    return null;
  }

  try {
    const routed = await routeAiRequest(ai, {
      task: params.task,
      preferredProvider: params.preferredProvider,
      contents: params.contents,
      plainPromptForFallback: params.plainPromptForFallback,
      systemInstruction: params.systemInstruction,
      expectJson: true,
      thinkingLevel: params.thinkingLevel,
    });
    const parsed = parseAiJsonSafe<T>(routed.text, params.fallback);
    recordUsage({
      module: params.moduleName,
      providerId: routed.providerId,
      model: routed.model,
      latencyMs: routed.latencyMs,
      status: 'ok',
      actorUid: actor?.uid,
    });
    return {
      data: parsed,
      meta: {
        providerId: routed.providerId,
        providerLabel: routed.providerLabel,
        model: routed.model,
        latencyMs: routed.latencyMs,
      },
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = cleanGeminiError(err, 'AI generation failed. Please retry.');
    recordUsage({
      module: params.moduleName,
      providerId: 'error',
      model: MODEL_PRIMARY,
      latencyMs,
      status: 'error',
      actorUid: actor?.uid,
    });
    recordServerEvent('error', `v22_${params.moduleName}`, msg, actor?.uid);
    params.res.status(502).json({ error: msg });
    return null;
  }
}

export function registerV22Routes(app: express.Express): void {
  // ── 1. Capability Matrix & Provider Verification ──
  app.get('/api/v22/capabilities', (req, res) => {
    if (!checkRateLimit(req, res, opsRateBuckets, 90, 60_000, '/api/v22/capabilities')) return;
    trackApiRequest(false);
    res.json(buildCapabilityMatrix());
  });

  // ── 2. Central AI Orchestrator (with User-Controlled Learning Memory) ──
  app.post('/api/v22/orchestrate', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 30, 60_000, '/api/v22/orchestrate')) return;
    const prompt = safeStr(req.body?.prompt, 6000);
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required for the Central AI Orchestrator.' });
      return;
    }
    const mode = safeStr(req.body?.mode, 32) || 'auto';
    const subject = safeStr(req.body?.subject, 80) || 'General Studies';
    const memoryEnabled = Boolean(req.body?.memoryEnabled);
    const memoryBlock = buildMemoryContextBlock(req.body?.learningMemory, memoryEnabled);
    const providerPref = safeProviderPref(req.body?.provider);

    const taskProfile: AiTaskProfile =
      mode === 'fast' ? 'fast' : mode === 'stem' ? 'stem' : mode === 'creative' ? 'creative' : 'orchestrator';

    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'orchestrator',
      task: taskProfile,
      preferredProvider: providerPref,
      systemInstruction:
        'You are SCARVEX V2.2 Central AI Orchestrator. Analyze the student request, select the optimal reasoning strategy, and return STRICT JSON only.',
      contents: `Subject: ${subject}\nRouting Mode: ${mode}${memoryBlock}\nRequest:\n${prompt}\n\nReturn JSON with exact keys:\n{"detectedIntent":"string","recommendedAgent":"string","confidenceNote":"string","answer":"clear detailed educational response","keyPoints":["..."],"followUpPrompts":["...","...","..."],"memoryApplied":${memoryEnabled ? 'true' : 'false'}}`,
      fallback: {
        detectedIntent: 'Study Inquiry',
        recommendedAgent: 'SCARVEX Core Orchestrator',
        confidenceNote: 'Standard structured synthesis',
        answer: '',
        keyPoints: [] as string[],
        followUpPrompts: [] as string[],
        memoryApplied: memoryEnabled,
      },
    });
    if (!result) return;
    res.json({ result: result.data, meta: result.meta });
  });

  // ── 3. Deep Research Mode ──
  app.post('/api/v22/research/deep', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/research/deep')) return;
    const topic = safeStr(req.body?.topic, 400);
    const depth = safeStr(req.body?.depth, 24) || 'academic';
    const contextText = safeStr(req.body?.context, 8000);
    if (!topic) {
      res.status(400).json({ error: 'Research topic is required.' });
      return;
    }
    const memoryBlock = buildMemoryContextBlock(req.body?.learningMemory, Boolean(req.body?.memoryEnabled));
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'deep_research',
      task: 'reasoning',
      preferredProvider: safeProviderPref(req.body?.provider),
      thinkingLevel: ThinkingLevel.MEDIUM,
      systemInstruction:
        'You are SCARVEX Deep Research Engine. Produce rigorous, structured, evidence-grounded academic research briefs in STRICT JSON. Do not invent fake DOIs or fake URLs; cite established foundational textbooks, theories, or verified concepts transparently.',
      contents: `Topic: ${topic}\nDepth: ${depth}${memoryBlock}${contextText ? `\nAdditional Context:\n${contextText}` : ''}\n\nReturn STRICT JSON:\n{"title":"string","executiveSummary":"string","researchQuestions":["..."],"hypotheses":["..."],"evidenceFindings":[{"heading":"string","analysis":"string","confidence":"High|Medium|Foundational"}],"counterpoints":["..."],"methodologyNotes":"string","referencePointers":["Textbook/Author/Paper concept pointer"],"studyTakeaways":["..."]}`,
      fallback: {
        title: topic,
        executiveSummary: '',
        researchQuestions: [] as string[],
        hypotheses: [] as string[],
        evidenceFindings: [] as Array<{ heading: string; analysis: string; confidence: string }>,
        counterpoints: [] as string[],
        methodologyNotes: '',
        referencePointers: [] as string[],
        studyTakeaways: [] as string[],
      },
    });
    if (!result) return;
    res.json({ brief: result.data, meta: result.meta });
  });

  // ── 4. Visual AI Workflow Builder (Real Chained Multi-Step Pipeline) ──
  const ALLOWED_WORKFLOW_STEPS = new Set([
    'extract_concepts',
    'deep_research',
    'formula_sheet',
    'flashcards',
    'quiz',
    'summary',
  ]);

  app.post('/api/v22/workflow/execute', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 15, 60_000, '/api/v22/workflow/execute')) return;
    const input = safeStr(req.body?.input, 7000);
    const rawSteps = Array.isArray(req.body?.steps) ? req.body.steps : [];
    const steps = rawSteps
      .map((s: unknown) => safeStr(s, 32))
      .filter((s: string) => ALLOWED_WORKFLOW_STEPS.has(s))
      .slice(0, 6);

    if (!input) {
      res.status(400).json({ error: 'Input topic or study material is required to run a workflow.' });
      return;
    }
    if (steps.length === 0) {
      res.status(400).json({ error: 'Select at least 1 valid workflow step.' });
      return;
    }

    const ai = getAiClientOrNull();
    if (!getMultiAiProvidersStatus().some((p) => p.configured)) {
      res.status(503).json({ error: 'No AI provider is configured on the server.' });
      return;
    }

    const providerPref = safeProviderPref(req.body?.provider);
    const actor = await resolveRequestActor(req);
    trackApiRequest(true);

    const stepOutputs: Array<{
      stepId: string;
      title: string;
      output: string;
      latencyMs: number;
      model: string;
    }> = [];

    let rollingContext = input;
    const stepPrompts: Record<string, { title: string; instruction: string }> = {
      extract_concepts: {
        title: 'Extract Core Concepts',
        instruction: 'Extract the 6–10 most essential concepts, definitions, and relationships cleanly as concise bullet points.',
      },
      deep_research: {
        title: 'Deep Analytical Expansion',
        instruction: 'Expand the material with deeper mechanistic explanations, edge cases, and real-world applications.',
      },
      formula_sheet: {
        title: 'Formula & Rule Sheet',
        instruction: 'Compile all key equations, laws, notation definitions, units, and solved micro-examples.',
      },
      flashcards: {
        title: 'Active Recall Flashcards',
        instruction: 'Create 6 crisp Q/A flashcards formatted cleanly as "Q: ... / A: ..." pairs.',
      },
      quiz: {
        title: 'Self-Test Quiz',
        instruction: 'Create 5 multiple-choice questions with options A-D, correct answer, and 1-sentence rationale.',
      },
      summary: {
        title: 'Executive Revision Summary',
        instruction: 'Synthesize everything into a high-yield 1-page exam revision cheat sheet.',
      },
    };

    try {
      for (const stepId of steps) {
        const spec = stepPrompts[stepId];
        const t0 = Date.now();
        const routed = await routeAiRequest(ai, {
          task: stepId === 'deep_research' ? 'reasoning' : 'fast',
          preferredProvider: providerPref,
          systemInstruction:
            'You are a step inside SCARVEX Visual AI Workflow Engine. Produce clear, concise plain-text/markdown output without unnecessary chatter.',
          contents: `Step: ${spec.title}\nInstruction: ${spec.instruction}\n\nSource & Prior Pipeline Output:\n${rollingContext.slice(0, 6500)}`,
        });
        const latencyMs = Date.now() - t0;
        recordUsage({
          module: `workflow:${stepId}`,
          providerId: routed.providerId,
          model: routed.model,
          latencyMs,
          status: 'ok',
          actorUid: actor?.uid,
        });
        stepOutputs.push({
          stepId,
          title: spec.title,
          output: routed.text,
          latencyMs,
          model: routed.model,
        });
        rollingContext = `${input.slice(0, 1800)}\n\n[${spec.title}]\n${routed.text.slice(0, 4200)}`;
      }
      res.json({
        completedSteps: stepOutputs.length,
        results: stepOutputs,
      });
    } catch (err) {
      const msg = cleanGeminiError(err, 'Workflow execution interrupted.');
      recordServerEvent('error', 'v22_workflow', msg, actor?.uid);
      res.status(502).json({ error: msg, partialResults: stepOutputs });
    }
  });

  // ── 5. Smart Study Coach ──
  app.post('/api/v22/coach/plan', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/coach/plan')) return;
    const goal = safeStr(req.body?.goal, 400) || 'Master upcoming exams systematically';
    const weakTopics = Array.isArray(req.body?.weakTopics)
      ? req.body.weakTopics.slice(0, 12).map((x: unknown) => safeStr(x, 80)).filter(Boolean)
      : [];
    const stats = req.body?.stats && typeof req.body.stats === 'object' ? req.body.stats : {};
    const dailyMinutes = safeNum(req.body?.dailyMinutes, 60, 15, 360);
    const memoryBlock = buildMemoryContextBlock(req.body?.learningMemory, Boolean(req.body?.memoryEnabled));

    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'study_coach',
      task: 'orchestrator',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Smart Study Coach. Deliver actionable, empathetic, data-grounded coaching plans in STRICT JSON.',
      contents: `Student Goal: ${goal}\nDaily Budget: ${dailyMinutes} minutes\nWeak/Mistake Topics: ${weakTopics.join(', ') || 'None specified'}\nLive Stats Snapshot: ${JSON.stringify(stats).slice(0, 1200)}${memoryBlock}\n\nReturn STRICT JSON:\n{"diagnosis":"string","focusScoreAdvice":"string","priorityDrills":[{"topic":"string","technique":"string","minutes":20,"why":"string"}],"sevenDayPlan":[{"day":"Day 1","focus":"string","tasks":["..."],"minutes":${dailyMinutes}}],"dailyHabitTip":"string"}`,
      fallback: {
        diagnosis: '',
        focusScoreAdvice: '',
        priorityDrills: [] as Array<{ topic: string; technique: string; minutes: number; why: string }>,
        sevenDayPlan: [] as Array<{ day: string; focus: string; tasks: string[]; minutes: number }>,
        dailyHabitTip: '',
      },
    });
    if (!result) return;
    res.json({ plan: result.data, meta: result.meta });
  });

  // ── 6. AI Doubt Camera (Multimodal Vision Solver) ──
  app.post('/api/v22/doubt-camera/solve', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/doubt-camera/solve')) return;
    const imageBase64Raw = safeStr(req.body?.imageBase64, 8_500_000);
    const mimeType = safeStr(req.body?.mimeType, 40) || 'image/jpeg';
    const extraQuestion = safeStr(req.body?.question, 800);
    const subject = safeStr(req.body?.subject, 80) || 'STEM / General';

    if (!imageBase64Raw) {
      res.status(400).json({ error: 'Capture or upload an image of your doubt first.' });
      return;
    }
    const checkedImg = validateBase64Image(imageBase64Raw, mimeType, {
      maxBytes: 6 * 1024 * 1024,
      allowGif: false,
    });
    if (!checkedImg.ok) {
      res.status(400).json({ error: checkedImg.error });
      return;
    }

    const ai = getAiClientOrNull();
    if (!ai) {
      res.status(503).json({
        error: 'Vision provider (Gemini 4 Hydrogen) is not configured on this server. Configure GEMINI_API_KEY to enable AI Doubt Camera.',
      });
      return;
    }

    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'doubt_camera',
      task: 'multimodal',
      preferredProvider: 'gemini_primary',
      systemInstruction:
        'You are SCARVEX AI Doubt Camera Vision Solver. Accurately read handwritten or printed problems from the image and solve them step-by-step in STRICT JSON.',
      contents: [
        { inlineData: { mimeType: checkedImg.mimeType, data: checkedImg.base64 } },
        {
          text: `Subject: ${subject}\nExtra Student Question: ${extraQuestion || 'Solve completely and explain every step.'}\n\nReturn STRICT JSON:\n{"detectedProblem":"exact transcription of problem in image","subjectArea":"string","stepByStepSolution":[{"step":1,"title":"string","explanation":"string","expression":"string"}],"finalAnswer":"string","commonMistakeWarning":"string","conceptTags":["..."]}`,
        },
      ],
      fallback: {
        detectedProblem: '',
        subjectArea: subject,
        stepByStepSolution: [] as Array<{ step: number; title: string; explanation: string; expression: string }>,
        finalAnswer: '',
        commonMistakeWarning: '',
        conceptTags: [] as string[],
      },
    });
    if (!result) return;
    res.json({ solution: result.data, meta: result.meta });
  });

  // ── 7. Exam Practice & Teacher Question Paper Generator (#9 & #27) ──
  app.post('/api/v22/exam/generate', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/exam/generate')) return;
    const subject = safeStr(req.body?.subject, 100);
    const topics = safeStr(req.body?.topics, 600);
    const gradeLevel = safeStr(req.body?.gradeLevel, 60) || 'High School / Undergraduate';
    const difficulty = safeStr(req.body?.difficulty, 24) || 'Balanced';
    const totalMarks = safeNum(req.body?.totalMarks, 50, 10, 200);
    const durationMinutes = safeNum(req.body?.durationMinutes, 60, 15, 240);
    const audience = safeStr(req.body?.audience, 20) === 'teacher' ? 'teacher' : 'student';

    if (!subject || !topics) {
      res.status(400).json({ error: 'Both subject and syllabus topics are required.' });
      return;
    }

    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: audience === 'teacher' ? 'question_paper' : 'exam_practice',
      task: 'stem',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Academic Examination Board Engine. Construct balanced, syllabus-aligned question papers with complete marking rubrics and model answers in STRICT JSON.',
      contents: `Audience: ${audience}\nSubject: ${subject}\nGrade/Level: ${gradeLevel}\nTopics: ${topics}\nDifficulty: ${difficulty}\nTotal Marks: ${totalMarks}\nDuration: ${durationMinutes} min\n\nReturn STRICT JSON:\n{"paperTitle":"string","subject":"${subject}","gradeLevel":"${gradeLevel}","totalMarks":${totalMarks},"durationMinutes":${durationMinutes},"instructions":["..."],"sections":[{"sectionName":"Section A — Objective / MCQ","sectionMarks":15,"questions":[{"id":"Q1","question":"string","type":"mcq|short|long","marks":2,"bloomLevel":"Remember|Understand|Apply|Analyze|Evaluate","options":["A) ...","B) ...","C) ...","D) ..."],"modelAnswer":"string","rubric":"string"}]}]}`,
      fallback: {
        paperTitle: `${subject} Examination`,
        subject,
        gradeLevel,
        totalMarks,
        durationMinutes,
        instructions: [] as string[],
        sections: [] as Array<{
          sectionName: string;
          sectionMarks: number;
          questions: Array<{
            id: string;
            question: string;
            type: string;
            marks: number;
            bloomLevel: string;
            options?: string[];
            modelAnswer: string;
            rubric: string;
          }>;
        }>,
      },
    });
    if (!result) return;
    res.json({ paper: result.data, meta: result.meta });
  });

  // ── 8. Learning Pathways (#12) ──
  app.post('/api/v22/pathway/generate', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/pathway/generate')) return;
    const goal = safeStr(req.body?.goal, 300);
    const currentLevel = safeStr(req.body?.currentLevel, 40) || 'Beginner';
    const weeks = safeNum(req.body?.weeks, 4, 1, 24);
    if (!goal) {
      res.status(400).json({ error: 'Learning pathway goal is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'learning_pathway',
      task: 'orchestrator',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Curriculum Architect. Build structured milestone learning pathways in STRICT JSON.',
      contents: `Goal: ${goal}\nCurrent Level: ${currentLevel}\nTarget Duration: ${weeks} weeks\n\nReturn STRICT JSON:\n{"title":"string","overview":"string","prerequisites":["..."],"milestones":[{"id":"m1","week":1,"title":"string","objectives":["..."],"estimatedHours":4,"checkpointProject":"string"}]}`,
      fallback: {
        title: goal,
        overview: '',
        prerequisites: [] as string[],
        milestones: [] as Array<{
          id: string;
          week: number;
          title: string;
          objectives: string[];
          estimatedHours: number;
          checkpointProject: string;
        }>,
      },
    });
    if (!result) return;
    res.json({ pathway: result.data, meta: result.meta });
  });

  // ── 9. AI Academic Dictionary (#13) ──
  app.post('/api/v22/dictionary/lookup', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 40, 60_000, '/api/v22/dictionary/lookup')) return;
    const term = safeStr(req.body?.term, 140);
    const domain = safeStr(req.body?.domain, 80) || 'General Academic';
    const language = safeStr(req.body?.language, 40) || 'English';
    if (!term) {
      res.status(400).json({ error: 'Enter a term to look up.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'ai_dictionary',
      task: 'fast',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Academic Dictionary. Return concise, precise scholarly definitions in STRICT JSON.',
      contents: `Term: ${term}\nAcademic Domain: ${domain}\nSecondary Language Gloss: ${language}\n\nReturn STRICT JSON:\n{"term":"${term}","pronunciation":"string","partOfSpeech":"string","plainDefinition":"string","academicDefinition":"string","etymology":"string","formulaOrExample":"string","synonyms":["..."],"relatedTerms":["..."],"secondaryLanguageGloss":"string"}`,
      fallback: {
        term,
        pronunciation: '',
        partOfSpeech: '',
        plainDefinition: '',
        academicDefinition: '',
        etymology: '',
        formulaOrExample: '',
        synonyms: [] as string[],
        relatedTerms: [] as string[],
        secondaryLanguageGloss: '',
      },
    });
    if (!result) return;
    res.json({ entry: result.data, meta: result.meta });
  });

  // ── 10. Creative Studio — AI Video Storyboard (#15) ──
  app.post('/api/v22/creative/video-storyboard', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/creative/video-storyboard')) return;
    const topic = safeStr(req.body?.topic, 300);
    const durationSec = safeNum(req.body?.durationSec, 45, 15, 180);
    const audience = safeStr(req.body?.audience, 80) || 'Students';
    if (!topic) {
      res.status(400).json({ error: 'Video topic is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_video',
      task: 'creative',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Educational Video Director. Create a high-clarity monochrome educational video storyboard in STRICT JSON.',
      contents: `Topic: ${topic}\nTarget Duration: ${durationSec}s\nAudience: ${audience}\n\nReturn STRICT JSON:\n{"title":"string","hook":"string","scenes":[{"sceneNumber":1,"title":"string","durationSec":8,"narration":"string","onScreenCaption":"string","visualCue":"diagram|equation|timeline|comparison|concept","keyStat":"string"}]}`,
      fallback: {
        title: topic,
        hook: '',
        scenes: [] as Array<{
          sceneNumber: number;
          title: string;
          durationSec: number;
          narration: string;
          onScreenCaption: string;
          visualCue: string;
          keyStat: string;
        }>,
      },
    });
    if (!result) return;
    res.json({
      storyboard: result.data,
      renderMode: 'monochrome_canvas_player',
      paidVideoNotice:
        'Neural video rendering (Veo) requires a billing-enabled paid key and is not called automatically. Play and narrate this storyboard live in the built-in Monochrome Canvas Player.',
      meta: result.meta,
    });
  });

  // ── 11. Creative Studio — AI Podcast Studio (#16) ──
  app.post('/api/v22/creative/podcast', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/creative/podcast')) return;
    const topic = safeStr(req.body?.topic, 400);
    const sourceNotes = safeStr(req.body?.sourceNotes, 5000);
    const tone = safeStr(req.body?.tone, 40) || 'Engaging Academic';
    if (!topic) {
      res.status(400).json({ error: 'Podcast topic is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_podcast',
      task: 'creative',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Educational Podcast Producer. Write a crisp dual-host dialogue between Host A (Dr. Vega) and Host B (Alex) in STRICT JSON.',
      contents: `Topic: ${topic}\nTone: ${tone}${sourceNotes ? `\nSource Notes:\n${sourceNotes}` : ''}\n\nReturn STRICT JSON:\n{"episodeTitle":"string","summary":"string","estimatedMinutes":4,"chapters":["..."],"dialogue":[{"speaker":"Host A","line":"string"},{"speaker":"Host B","line":"string"}],"takeaways":["..."]}`,
      fallback: {
        episodeTitle: topic,
        summary: '',
        estimatedMinutes: 4,
        chapters: [] as string[],
        dialogue: [] as Array<{ speaker: string; line: string }>,
        takeaways: [] as string[],
      },
    });
    if (!result) return;
    res.json({ podcast: result.data, meta: result.meta });
  });

  // ── 12. Creative Studio — 3D Model Creator (#17) ──
  app.post('/api/v22/creative/3d-spec', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/creative/3d-spec')) return;
    const prompt = safeStr(req.body?.prompt, 300);
    if (!prompt) {
      res.status(400).json({ error: 'Describe the 3D educational model to build.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_3d',
      task: 'stem',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX 3D Geometry Designer. Convert an educational prompt into a strict procedural Three.js primitive assembly spec (max 14 primitives, monochrome grayscale shades only) in STRICT JSON.',
      contents: `Concept: ${prompt}\n\nUse ONLY shape types from: "sphere","box","cylinder","cone","torus","octahedron". Keep coordinates within [-3.5, 3.5].\nReturn STRICT JSON:\n{"modelName":"string","subject":"string","explanation":"string","parts":[{"name":"string","shape":"sphere|box|cylinder|cone|torus|octahedron","position":[0,0,0],"scale":[1,1,1],"rotation":[0,0,0],"shade":"#FFFFFF|#D0D0D0|#808080|#303030","wireframe":false,"annotation":"string"}]}`,
      fallback: {
        modelName: prompt,
        subject: '3D Spatial Model',
        explanation: '',
        parts: [] as Array<{
          name: string;
          shape: string;
          position: [number, number, number];
          scale: [number, number, number];
          rotation: [number, number, number];
          shade: string;
          wireframe: boolean;
          annotation: string;
        }>,
      },
    });
    if (!result) return;
    res.json({ modelSpec: result.data, meta: result.meta });
  });

  // ── 13. Creative Studio — Presentation Studio (#18) ──
  app.post('/api/v22/creative/presentation', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/creative/presentation')) return;
    const topic = safeStr(req.body?.topic, 300);
    const slideCount = safeNum(req.body?.slideCount, 6, 3, 12);
    const audience = safeStr(req.body?.audience, 80) || 'Class Seminar';
    if (!topic) {
      res.status(400).json({ error: 'Presentation topic is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_slides',
      task: 'creative',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Presentation Architect. Produce concise, high-impact slide decks with speaker notes in STRICT JSON.',
      contents: `Topic: ${topic}\nSlide Count: ${slideCount}\nAudience: ${audience}\n\nReturn STRICT JSON:\n{"deckTitle":"string","subtitle":"string","slides":[{"slideNumber":1,"title":"string","keyStat":"string","bullets":["...","...","..."],"speakerNotes":"string"}]}`,
      fallback: {
        deckTitle: topic,
        subtitle: '',
        slides: [] as Array<{
          slideNumber: number;
          title: string;
          keyStat: string;
          bullets: string[];
          speakerNotes: string;
        }>,
      },
    });
    if (!result) return;
    res.json({ deck: result.data, meta: result.meta });
  });

  // ── 14. Creative Studio — AI Story Generator (#19) ──
  app.post('/api/v22/creative/story', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/creative/story')) return;
    const concept = safeStr(req.body?.concept, 300);
    const genre = safeStr(req.body?.genre, 60) || 'Historical Science Mystery';
    const ageGroup = safeStr(req.body?.ageGroup, 40) || 'High School';
    if (!concept) {
      res.status(400).json({ error: 'Concept to teach through story is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_story',
      task: 'creative',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Educational Storyteller. Craft engaging, concept-accurate narrative chapters that embed deep academic intuition in STRICT JSON.',
      contents: `Concept: ${concept}\nGenre: ${genre}\nAudience: ${ageGroup}\n\nReturn STRICT JSON:\n{"title":"string","setting":"string","chapters":[{"number":1,"heading":"string","body":"string","conceptLink":"string"}],"reflectionQuestions":["...","..."]}`,
      fallback: {
        title: concept,
        setting: '',
        chapters: [] as Array<{ number: number; heading: string; body: string; conceptLink: string }>,
        reflectionQuestions: [] as string[],
      },
    });
    if (!result) return;
    res.json({ story: result.data, meta: result.meta });
  });

  // ── 15. Creative Studio — Educational Animation Creator (#20) ──
  app.post('/api/v22/creative/animation', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 20, 60_000, '/api/v22/creative/animation')) return;
    const topic = safeStr(req.body?.topic, 300);
    if (!topic) {
      res.status(400).json({ error: 'Animation topic is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_animation',
      task: 'stem',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Educational Motion Designer. Output a 4-to-6 keyframe vector animation sequence on a 640x320 monochrome canvas in STRICT JSON.',
      contents: `Topic: ${topic}\nCanvas: 640x320 (x in [40..600], y in [40..280]). Allowed element types: "circle","rect","arrow","label".\nReturn STRICT JSON:\n{"title":"string","fps":1,"frames":[{"frameNumber":1,"caption":"string","elements":[{"type":"circle|rect|arrow|label","x":120,"y":160,"x2":240,"y2":160,"size":28,"label":"Node"}]}]}`,
      fallback: {
        title: topic,
        fps: 1,
        frames: [] as Array<{
          frameNumber: number;
          caption: string;
          elements: Array<{ type: string; x: number; y: number; x2?: number; y2?: number; size?: number; label?: string }>;
        }>,
      },
    });
    if (!result) return;
    res.json({ animation: result.data, meta: result.meta });
  });

  // ── 16. Creative Studio — AI Diagram & Flowchart Maker (#22) ──
  app.post('/api/v22/creative/flowchart', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/creative/flowchart')) return;
    const topic = safeStr(req.body?.topic, 400);
    const style = safeStr(req.body?.style, 40) || 'flowchart';
    if (!topic) {
      res.status(400).json({ error: 'Diagram or process description is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_flowchart',
      task: 'stem',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Technical Diagrammer. Produce clean directed graphs (5–10 nodes) with tier/column coordinates in STRICT JSON.',
      contents: `Topic: ${topic}\nDiagram Style: ${style}\nReturn STRICT JSON:\n{"title":"string","summary":"string","nodes":[{"id":"n1","label":"string","sublabel":"string","kind":"start|process|decision|end","tier":0,"col":0}],"edges":[{"from":"n1","to":"n2","label":"string"}]}`,
      fallback: {
        title: topic,
        summary: '',
        nodes: [] as Array<{ id: string; label: string; sublabel: string; kind: string; tier: number; col: number }>,
        edges: [] as Array<{ from: string; to: string; label: string }>,
      },
    });
    if (!result) return;
    res.json({ diagram: result.data, meta: result.meta });
  });

  // ── 17. Creative Studio — Interactive Timeline Creator (#23) ──
  app.post('/api/v22/creative/timeline', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/creative/timeline')) return;
    const topic = safeStr(req.body?.topic, 300);
    if (!topic) {
      res.status(400).json({ error: 'Timeline subject or historical era is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_timeline',
      task: 'fast',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Chronology Historian. Return 6–10 accurately ordered timeline milestones in STRICT JSON.',
      contents: `Subject: ${topic}\nReturn STRICT JSON:\n{"title":"string","span":"string","events":[{"id":"e1","date":"string","title":"string","category":"string","summary":"string","impact":"string"}]}`,
      fallback: {
        title: topic,
        span: '',
        events: [] as Array<{ id: string; date: string; title: string; category: string; summary: string; impact: string }>,
      },
    });
    if (!result) return;
    res.json({ timeline: result.data, meta: result.meta });
  });

  // ── 18. Creative Studio — AI Infographic Studio (#24) ──
  app.post('/api/v22/creative/infographic', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/creative/infographic')) return;
    const topic = safeStr(req.body?.topic, 300);
    if (!topic) {
      res.status(400).json({ error: 'Infographic topic is required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'creative_infographic',
      task: 'creative',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Monochrome Editorial Infographic Designer. Output crisp quantitative and conceptual infographic panels in STRICT JSON.',
      contents: `Topic: ${topic}\nReturn STRICT JSON:\n{"headline":"string","subtitle":"string","stats":[{"value":"string","label":"string","context":"string"}],"blocks":[{"heading":"string","detail":"string","tag":"string"}],"comparison":[{"aspect":"string","optionA":"string","optionB":"string"}],"takeawayFooter":"string"}`,
      fallback: {
        headline: topic,
        subtitle: '',
        stats: [] as Array<{ value: string; label: string; context: string }>,
        blocks: [] as Array<{ heading: string; detail: string; tag: string }>,
        comparison: [] as Array<{ aspect: string; optionA: string; optionB: string }>,
        takeawayFooter: '',
      },
    });
    if (!result) return;
    res.json({ infographic: result.data, meta: result.meta });
  });

  // ── 19. Classroom — Homework Grading Assistant (#26) ──
  app.post('/api/v22/classroom/grade-homework', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/classroom/grade-homework')) return;
    const assignmentPrompt = safeStr(req.body?.assignmentPrompt, 4000);
    const studentSubmission = safeStr(req.body?.studentSubmission, 8000);
    const rubricNotes = safeStr(req.body?.rubricNotes, 2000);
    const maxScore = safeNum(req.body?.maxScore, 20, 5, 200);
    if (!assignmentPrompt || !studentSubmission) {
      res.status(400).json({ error: 'Assignment prompt and student submission are both required.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'classroom_grade',
      task: 'reasoning',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Homework Grading Assistant for teachers. Grade fairly, transparently, and constructively against the rubric in STRICT JSON.',
      contents: `Assignment Prompt:\n${assignmentPrompt}\n\nRubric Guidance: ${rubricNotes || 'Evaluate accuracy, reasoning clarity, completeness, and presentation.'}\nMax Score: ${maxScore}\n\nStudent Submission:\n${studentSubmission}\n\nReturn STRICT JSON:\n{"scoreAwarded":0,"maxScore":${maxScore},"gradeBand":"A|B|C|D|Needs Review","criteria":[{"criterion":"string","awarded":0,"possible":0,"comment":"string"}],"strengths":["..."],"improvements":["..."],"teacherFeedbackDraft":"string"}`,
      fallback: {
        scoreAwarded: 0,
        maxScore,
        gradeBand: 'Needs Review',
        criteria: [] as Array<{ criterion: string; awarded: number; possible: number; comment: string }>,
        strengths: [] as string[],
        improvements: [] as string[],
        teacherFeedbackDraft: '',
      },
    });
    if (!result) return;
    res.json({ grading: result.data, meta: result.meta });
  });

  // ── 20. Classroom — Teacher Feedback Assistant (#30) ──
  app.post('/api/v22/classroom/teacher-feedback', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 30, 60_000, '/api/v22/classroom/teacher-feedback')) return;
    const studentName = safeStr(req.body?.studentName, 80) || 'Student';
    const subject = safeStr(req.body?.subject, 80) || 'Class';
    const observations = safeStr(req.body?.observations, 3000);
    const tone = safeStr(req.body?.tone, 32) || 'Constructive & Encouraging';
    if (!observations) {
      res.status(400).json({ error: 'Provide brief observations about the student performance.' });
      return;
    }
    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'classroom_feedback',
      task: 'fast',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Teacher Feedback Assistant. Draft specific, growth-mindset student feedback in STRICT JSON.',
      contents: `Student: ${studentName}\nSubject: ${subject}\nTone: ${tone}\nObservations: ${observations}\n\nReturn STRICT JSON:\n{"headline":"string","feedbackParagraph":"string","strengthHighlights":["..."],"actionableNextSteps":["..."],"shortReportCardComment":"string"}`,
      fallback: {
        headline: '',
        feedbackParagraph: '',
        strengthHighlights: [] as string[],
        actionableNextSteps: [] as string[],
        shortReportCardComment: '',
      },
    });
    if (!result) return;
    res.json({ feedback: result.data, meta: result.meta });
  });

  // ── 21. Classroom — Parent / Guardian Progress Report (#31) ──
  app.post('/api/v22/classroom/parent-report', async (req, res) => {
    if (!checkRateLimit(req, res, aiRateBuckets, 25, 60_000, '/api/v22/classroom/parent-report')) return;
    const studentName = safeStr(req.body?.studentName, 80) || 'Student';
    const guardianName = safeStr(req.body?.guardianName, 80) || 'Parent / Guardian';
    const attendancePct = safeNum(req.body?.attendancePct, 92, 0, 100);
    const averageScorePct = safeNum(req.body?.averageScorePct, 82, 0, 100);
    const highlights = safeStr(req.body?.highlights, 2500);
    const concerns = safeStr(req.body?.concerns, 2500);

    const result = await runTrackedAiJson({
      req,
      res,
      moduleName: 'classroom_parent_report',
      task: 'fast',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX Academic Communications Specialist. Write clear, respectful, jargon-free parent/guardian progress reports in STRICT JSON.',
      contents: `Student: ${studentName}\nGuardian: ${guardianName}\nAttendance: ${attendancePct}%\nAverage Assessment Mastery: ${averageScorePct}%\nHighlights: ${highlights || 'Consistent classroom participation'}\nAreas for Support: ${concerns || 'Continue regular revision habits'}\n\nReturn STRICT JSON:\n{"subjectLine":"string","greeting":"string","executiveSummary":"string","strengths":["..."],"focusAreas":["..."],"homeSupportTips":["..."],"closing":"string"}`,
      fallback: {
        subjectLine: `Progress Update for ${studentName}`,
        greeting: `Dear ${guardianName},`,
        executiveSummary: '',
        strengths: [] as string[],
        focusAreas: [] as string[],
        homeSupportTips: [] as string[],
        closing: '',
      },
    });
    if (!result) return;
    res.json({ report: result.data, meta: result.meta });
  });

  // ── 22. Infrastructure — API Health Monitoring (#34) ──
  app.get('/api/v22/ops/health', async (req, res) => {
    if (!checkRateLimit(req, res, opsRateBuckets, 90, 60_000, '/api/v22/ops/health')) return;
    trackApiRequest(false);
    const actor = await resolveRequestActor(req);
    const isAdmin = Boolean(actor?.isAdmin);
    const mem = process.memoryUsage();
    const matrix = buildCapabilityMatrix();
    const configuredCount = matrix.providers.filter((p) => p.configured).length;
    res.json({
      status: configuredCount > 0 ? 'healthy' : 'degraded_no_ai_key',
      version: '2.2.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: isAdmin ? Math.round(process.uptime()) : 0,
      memory: isAdmin
        ? {
            rssMb: Math.round(mem.rss / (1024 * 1024)),
            heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
            heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
          }
        : { rssMb: 0, heapUsedMb: 0, heapTotalMb: 0 },
      services: [
        { name: 'Express API Core', status: 'operational', latencyMs: 1 },
        {
          name: 'Gemini AI Primary (Hydrogen)',
          status: matrix.providers[0]?.configured ? 'operational' : 'unconfigured',
          model: MODEL_PRIMARY,
        },
        {
          name: 'Gemini AI Fast (Flash Lite)',
          status: matrix.providers[1]?.configured ? 'operational' : 'unconfigured',
          model: MODEL_LIGHTNING,
        },
        { name: 'Monochrome PDF Engine (PDFKit)', status: 'operational' },
        { name: 'SHA-256 Backup Verifier', status: 'operational' },
        {
          name: 'Rate Limiter & Security Headers',
          status: 'operational',
          ...(isAdmin ? { activeBuckets: aiRateBuckets.size } : {}),
        },
      ],
      configuredProviders: configuredCount,
    });
  });

  // ── 23. Infrastructure — AI Usage Dashboard (#33) ──
  app.get('/api/v22/ops/usage', async (req, res) => {
    if (!checkRateLimit(req, res, opsRateBuckets, 90, 60_000, '/api/v22/ops/usage')) return;
    trackApiRequest(false);
    const actor = await resolveRequestActor(req);
    const isAdmin = Boolean(actor?.isAdmin);
    const latencies = usageJobs.map((j) => j.latencyMs).sort((a, b) => a - b);
    const avgLatencyMs =
      latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    const p95LatencyMs =
      latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;

    res.json({
      totals: {
        totalCalls: v22TotalCalls,
        successCalls: v22SuccessCalls,
        errorCalls: v22ErrorCalls,
        errorRatePct: v22TotalCalls > 0 ? Number(((v22ErrorCalls / v22TotalCalls) * 100).toFixed(1)) : 0,
        avgLatencyMs,
        p95LatencyMs,
      },
      byModule: Object.entries(moduleCounts).map(([module, stats]) => ({
        module,
        total: stats.total,
        ok: stats.ok,
        error: stats.error,
        avgLatencyMs: stats.total > 0 ? Math.round(stats.totalLatencyMs / stats.total) : 0,
      })),
      byProvider: Object.entries(providerCounts).map(([providerId, count]) => ({ providerId, count })),
      recentJobs: isAdmin ? usageJobs.slice(0, 25).map(({ actorUid: _redacted, ...rest }) => rest) : [],
    });
  });

  // ── 24. Infrastructure — Database Backup Verification (#35) ──
  app.post('/api/v22/ops/verify-backup', (req, res) => {
    if (!checkRateLimit(req, res, opsRateBuckets, 45, 60_000, '/api/v22/ops/verify-backup')) return;
    trackApiRequest(false);
    const archive = req.body?.archive;
    if (!archive || typeof archive !== 'object') {
      res.status(400).json({ valid: false, error: 'Archive JSON object is required for verification.' });
      return;
    }

    const schemaId =
      typeof archive.schema === 'string' && archive.schema.trim()
        ? archive.schema.trim()
        : typeof archive.schemaVersion === 'string'
          ? archive.schemaVersion.trim()
          : '';
    const schemaVersion = typeof archive.schemaVersion === 'string' ? archive.schemaVersion : schemaId;
    const collections = archive.collections && typeof archive.collections === 'object' ? archive.collections : null;
    const expectedSha =
      typeof archive.integritySha256 === 'string' ? archive.integritySha256.trim().toLowerCase() : '';

    const checks: Array<{ name: string; passed: boolean; detail: string }> = [];

    const schemaValid =
      schemaId === 'scarvex.study_archive.v1' ||
      schemaId === 'scarvex.backup.v22' ||
      schemaVersion === 'scarvex.study_archive.v1';
    checks.push({
      name: 'Schema Version',
      passed: schemaValid,
      detail: schemaValid
        ? `Recognized schema "${schemaId}" (v${schemaVersion || '1'})`
        : `Unrecognized schema "${schemaId || 'missing'}"`,
    });

    const hasCollections = Boolean(collections);
    checks.push({
      name: 'Collections Container',
      passed: hasCollections,
      detail: hasCollections ? 'Collections payload present' : 'Missing collections object',
    });

    const counts: Record<string, number> = {};
    if (collections) {
      for (const [k, v] of Object.entries(collections as Record<string, unknown>)) {
        counts[k] = Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v as object).length : 0;
      }
    }

    let computedSha = '';
    let checksumPassed = false;
    if (collections) {
      computedSha = crypto
        .createHash('sha256')
        .update(JSON.stringify(collections))
        .digest('hex');
      if (expectedSha) {
        checksumPassed = computedSha === expectedSha;
        checks.push({
          name: 'SHA-256 Cryptographic Integrity',
          passed: checksumPassed,
          detail: checksumPassed
            ? 'Computed SHA-256 digest matches archive integritySha256 exactly.'
            : 'Checksum mismatch — archive payload may have been modified or corrupted.',
        });
      } else {
        checks.push({
          name: 'SHA-256 Cryptographic Integrity',
          passed: true,
          detail: 'Archive had no embedded integritySha256; computed fresh digest for verification.',
        });
        checksumPassed = true;
      }
    }

    const valid = checks.every((c) => c.passed);
    recordServerEvent(
      valid ? 'info' : 'warn',
      'v22_backup_verify',
      `Backup verification ${valid ? 'PASSED' : 'FAILED'} (schema=${schemaVersion || 'none'})`,
    );

    res.json({
      valid,
      schemaVersion: schemaVersion || 'unknown',
      computedSha256: computedSha,
      providedSha256: expectedSha || null,
      checksumMatched: expectedSha ? computedSha === expectedSha : null,
      counts,
      checks,
      verifiedAt: new Date().toISOString(),
    });
  });
}
