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
import {
  recordServerEvent,
  trackApiRequest,
  trackRateLimitBlock,
} from './serverAdmin.ts';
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

const v40AiBuckets = new Map<string, number[]>();
const v40OpsBuckets = new Map<string, number[]>();

function checkRateLimit(
  req: express.Request,
  res: express.Response,
  buckets: Map<string, number[]>,
  maxReq: number,
  windowMs: number,
  routeName: string,
): boolean {
  const ip = getClientIp(req);
  const now = Date.now();
  const list = (buckets.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxReq) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    trackRateLimitBlock(routeName);
    res.status(429).json({
      error: `Rate limit reached for ${routeName}. Retry in ${retryAfterSec}s.`,
      retryAfterSec,
    });
    return false;
  }
  list.push(now);
  buckets.set(ip, list);
  if (buckets.size > 4000) {
    for (const [k, v] of buckets) {
      if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
    }
  }
  return true;
}

async function resolveActor(
  req: express.Request,
): Promise<{ uid: string; email: string; name: string; isAdmin: boolean } | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  try {
    const verified = await verifyFirebaseIdToken(match[1].trim());
    if (!verified) return null;
    return {
      uid: verified.uid,
      email: verified.email,
      name: verified.name,
      isAdmin: verified.isAdmin,
    };
  } catch {
    return null;
  }
}

async function requireAdmin(
  req: express.Request,
  res: express.Response,
): Promise<{ uid: string; email: string; name: string } | null> {
  const actor = await resolveActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Authentication required for institutional/admin endpoints.' });
    return null;
  }
  if (!actor.isAdmin) {
    recordServerEvent('security', 'v40_admin_denied', `Non-admin blocked on ${req.path}`, actor.uid);
    res.status(403).json({ error: 'Administrator privileges required.' });
    return null;
  }
  return { uid: actor.uid, email: actor.email, name: actor.name };
}

// #10 Task Execution History (in-memory bounded server audit ring, non-PII)
export interface V40ExecutionEntry {
  id: string;
  timestamp: string;
  module: string;
  endpoint: string;
  model: string;
  latencyMs: number;
  status: 'ok' | 'error';
  summary: string;
}

const executionHistory: V40ExecutionEntry[] = [];

function logExecution(entry: Omit<V40ExecutionEntry, 'id' | 'timestamp'>): void {
  executionHistory.unshift({
    ...entry,
    id: `v40_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
  });
  if (executionHistory.length > 120) executionHistory.length = 120;
}

function formatContextMemory(memoryItems: unknown): string {
  if (!Array.isArray(memoryItems) || memoryItems.length === 0) return '';
  const lines = memoryItems
    .slice(0, 12)
    .map((item) => {
      if (item && typeof item === 'object') {
        const o = item as { label?: unknown; value?: unknown; active?: unknown };
        if (o.active === false) return '';
        const l = safeStr(o.label, 60);
        const v = safeStr(o.value, 220);
        return v ? `- [${l || 'Context'}] ${v}` : '';
      }
      return '';
    })
    .filter(Boolean);
  return lines.length ? `\nACTIVE CONTEXT MEMORY:\n${lines.join('\n')}\n` : '';
}

async function runV40AiJson<T>(opts: {
  req: express.Request;
  res: express.Response;
  module: string;
  endpoint: string;
  task: AiTaskProfile;
  preferredProvider?: AiProviderPreference;
  systemInstruction: string;
  contents: unknown;
  thinkingLevel?: ThinkingLevel;
  summaryLabel: string;
  fallback: T;
}): Promise<{ data: T; meta: { model: string; providerLabel: string; latencyMs: number } } | null> {
  const started = Date.now();
  trackApiRequest(true);
  const actor = await resolveActor(opts.req);
  const ai = getAiClientOrNull();

  if (!getMultiAiProvidersStatus().some((p) => p.configured)) {
    logExecution({
      module: opts.module,
      endpoint: opts.endpoint,
      model: 'unconfigured',
      latencyMs: Date.now() - started,
      status: 'error',
      summary: 'No AI provider configured',
    });
    opts.res.status(503).json({
      error: 'No AI provider is configured on the server. Configure GEMINI_API_KEY in Settings > Secrets.',
    });
    return null;
  }

  try {
    const routed = await routeAiRequest(ai, {
      task: opts.task,
      preferredProvider: opts.preferredProvider,
      contents: opts.contents,
      systemInstruction: opts.systemInstruction,
      expectJson: true,
      thinkingLevel: opts.thinkingLevel,
    });
    const parsed = parseAiJsonSafe<T>(routed.text, opts.fallback);
    logExecution({
      module: opts.module,
      endpoint: opts.endpoint,
      model: routed.model,
      latencyMs: routed.latencyMs,
      status: 'ok',
      summary: opts.summaryLabel.slice(0, 120),
    });
    return {
      data: parsed,
      meta: { model: routed.model, providerLabel: routed.providerLabel, latencyMs: routed.latencyMs },
    };
  } catch (err) {
    const msg = cleanGeminiError(err, 'V4.0 AI execution failed. Please retry.');
    logExecution({
      module: opts.module,
      endpoint: opts.endpoint,
      model: MODEL_PRIMARY,
      latencyMs: Date.now() - started,
      status: 'error',
      summary: msg.slice(0, 120),
    });
    recordServerEvent('error', `v40_${opts.module}`, msg, actor?.uid);
    opts.res.status(502).json({ error: msg });
    return null;
  }
}

export function registerV40Routes(app: express.Express): void {
  // ── Capability Matrix & Disclosure ──
  app.get('/api/v40/capabilities', (req, res) => {
    if (!checkRateLimit(req, res, v40OpsBuckets, 120, 60_000, '/api/v40/capabilities')) return;
    trackApiRequest(false);
    const providers = getMultiAiProvidersStatus();
    const hasAi = providers.some((p) => p.configured);
    const hasVision = providers.some((p) => p.configured && p.supportsVision);
    res.json({
      version: '4.0.0',
      primaryModel: MODEL_PRIMARY,
      fastModel: MODEL_LIGHTNING,
      providers,
      modulesImplemented: 50,
      capabilities: [
        {
          area: 'AI Intelligence & Autonomous Agents (#1–10)',
          status: hasAi ? 'active' : 'needs_key',
          provider: MODEL_PRIMARY,
          tier: 'free',
        },
        {
          area: 'Education & Multimodal Vision (#11–20)',
          status: hasVision ? 'active' : 'needs_key',
          provider: `${MODEL_PRIMARY} + Zero-Eval Math Engine`,
          tier: 'free',
        },
        {
          area: 'Robotics, Arduino/ESP32, PID & Three.js Mechanical Studio (#21–30)',
          status: 'active',
          provider: 'Client Three.js WebGL + Canvas Physics + AI Tutor',
          tier: 'free',
        },
        {
          area: 'Creative Studio & Narrated Canvas Video (#31–40)',
          status: hasAi ? 'active_canvas_synth' : 'needs_key',
          provider: 'AI Script/Director + HTML5 Canvas + Web Speech API + Three.js',
          tier: 'free',
          limitation: 'Paid neural video (Veo) and paid image/music APIs are NOT silently activated; live monochrome Canvas + Web Speech renderers are used.',
        },
        {
          area: 'Platform Ecosystem, Certificate Verification & API Portal (#41–50)',
          status: 'active',
          provider: 'SCARVEX Backend + Firebase Auth RBAC',
          tier: 'free',
          limitation: 'External School SIS/LMS sync (PowerSchool/Google Classroom/Canvas) requires institutional credentials and is intentionally not faked.',
        },
      ],
    });
  });

  // ── #10 Task Execution History ──
  app.get('/api/v40/history', async (req, res) => {
    if (!checkRateLimit(req, res, v40OpsBuckets, 120, 60_000, '/api/v40/history')) return;
    trackApiRequest(false);
    const actor = await resolveActor(req);
    const isAdmin = Boolean(actor?.isAdmin);
    res.json({
      totalTracked: executionHistory.length,
      entries: executionHistory.slice(0, 50).map((entry) => ({
        ...entry,
        summary: isAdmin ? entry.summary : '[Protected Execution Summary]',
      })),
    });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE A: AI INTELLIGENCE (#1–10)
  // ══════════════════════════════════════════════════════════════

  // #1 AI Chief Assistant
  app.post('/api/v40/ai/chief', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 30, 60_000, '/api/v40/ai/chief')) return;
    const objective = safeStr(req.body?.objective, 5000);
    if (!objective) {
      res.status(400).json({ error: 'Provide an objective or question for the AI Chief Assistant.' });
      return;
    }
    const memBlock = formatContextMemory(req.body?.contextMemory);
    const out = await runV40AiJson({
      req,
      res,
      module: 'ai_chief_assistant',
      endpoint: '/api/v40/ai/chief',
      task: 'orchestrator',
      preferredProvider: safeProviderPref(req.body?.provider),
      summaryLabel: objective,
      systemInstruction:
        'You are SCARVEX V4.0 AI Chief Assistant. Route the user objective across strategy, technical rigor, and concrete execution steps in STRICT JSON.',
      contents: `${memBlock}\nObjective:\n${objective}\n\nReturn STRICT JSON:\n{"executiveSummary":"string","strategicAnswer":"detailed answer","delegatedWorkstreams":[{"domain":"string","action":"string","priority":"High|Medium"}],"verificationChecklist":["..."],"recommendedNextModule":"string"}`,
      fallback: {
        executiveSummary: '',
        strategicAnswer: '',
        delegatedWorkstreams: [] as Array<{ domain: string; action: string; priority: string }>,
        verificationChecklist: [] as string[],
        recommendedNextModule: '',
      },
    });
    if (!out) return;
    res.json({ chief: out.data, meta: out.meta });
  });

  // #2 Autonomous Study Agent
  app.post('/api/v40/ai/autonomous-agent', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/ai/autonomous-agent')) return;
    const goal = safeStr(req.body?.goal, 2500);
    const hoursAvailable = safeNum(req.body?.hoursAvailable, 4, 1, 60);
    if (!goal) {
      res.status(400).json({ error: 'Provide a study goal for the Autonomous Study Agent.' });
      return;
    }
    const memBlock = formatContextMemory(req.body?.contextMemory);
    const out = await runV40AiJson({
      req,
      res,
      module: 'autonomous_study_agent',
      endpoint: '/api/v40/ai/autonomous-agent',
      task: 'reasoning',
      thinkingLevel: ThinkingLevel.MEDIUM,
      summaryLabel: goal,
      systemInstruction:
        'You are SCARVEX Autonomous Study Agent operating with least-privilege read/create/suggest permissions only (you cannot delete, drop, truncate, or execute destructive database actions). Break a study mission into ordered execution phases with concrete deliverables, practice questions, and completion criteria in STRICT JSON.',
      contents: `${memBlock}\nMission Goal: ${goal}\nTime Budget: ${hoursAvailable} hours\n\nReturn STRICT JSON:\n{"missionTitle":"string","strategy":"string","steps":[{"stepNumber":1,"phase":"string","task":"string","deliverable":"string","minutes":30,"selfCheckQuestion":"string","selfCheckAnswer":"string"}],"masteryMilestone":"string"}`,
      fallback: {
        missionTitle: goal,
        strategy: '',
        steps: [] as Array<{
          stepNumber: number;
          phase: string;
          task: string;
          deliverable: string;
          minutes: number;
          selfCheckQuestion: string;
          selfCheckAnswer: string;
        }>,
        masteryMilestone: '',
      },
    });
    if (!out) return;
    res.json({ mission: out.data, meta: out.meta });
  });

  // #3 Multi-Agent Debate
  app.post('/api/v40/ai/multi-debate', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/ai/multi-debate')) return;
    const topic = safeStr(req.body?.topic, 600);
    const agents = Array.isArray(req.body?.agents)
      ? req.body.agents.slice(0, 4).map((a: unknown) => safeStr(a, 50)).filter(Boolean)
      : ['Empirical Scientist', 'Systems Engineer', 'Ethics Philosopher'];
    if (!topic) {
      res.status(400).json({ error: 'Enter a debate topic for the multi-agent panel.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'multi_agent_debate',
      endpoint: '/api/v40/ai/multi-debate',
      task: 'reasoning',
      summaryLabel: topic,
      systemInstruction:
        'Simulate a rigorous multi-agent academic debate where distinct specialist agents critique each other and converge on a nuanced synthesis in STRICT JSON.',
      contents: `Topic: ${topic}\nParticipating Agents: ${agents.join(', ')}\n\nReturn STRICT JSON:\n{"topic":"${topic}","rounds":[{"agent":"string","position":"string","argument":"string","rebuttalTo":"string"}],"moderatorSynthesis":"string","unresolvedQuestions":["..."]}`,
      fallback: {
        topic,
        rounds: [] as Array<{ agent: string; position: string; argument: string; rebuttalTo: string }>,
        moderatorSynthesis: '',
        unresolvedQuestions: [] as string[],
      },
    });
    if (!out) return;
    res.json({ debate: out.data, meta: out.meta });
  });

  // #4 Knowledge Extractor
  app.post('/api/v40/ai/extract-knowledge', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/ai/extract-knowledge')) return;
    const sourceText = safeStr(req.body?.sourceText, 9000);
    if (!sourceText) {
      res.status(400).json({ error: 'Paste text or lecture notes to extract structured knowledge.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'knowledge_extractor',
      endpoint: '/api/v40/ai/extract-knowledge',
      task: 'fast',
      summaryLabel: sourceText.slice(0, 80),
      systemInstruction:
        'Extract atomic educational knowledge entities, key definitions, equations, and subject-predicate-object triplets in STRICT JSON.',
      contents: `Source Text:\n${sourceText}\n\nReturn STRICT JSON:\n{"title":"string","keyEntities":[{"term":"string","category":"Concept|Law|Formula|Person|Method","definition":"string"}],"relations":[{"from":"string","relation":"string","to":"string"}],"keyTakeaways":["..."]}`,
      fallback: {
        title: 'Extracted Knowledge',
        keyEntities: [] as Array<{ term: string; category: string; definition: string }>,
        relations: [] as Array<{ from: string; relation: string; to: string }>,
        keyTakeaways: [] as string[],
      },
    });
    if (!out) return;
    res.json({ extracted: out.data, meta: out.meta });
  });

  // #5 Research Paper Analyzer
  app.post('/api/v40/ai/research-paper', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/ai/research-paper')) return;
    const paperText = safeStr(req.body?.paperText, 12000);
    if (!paperText) {
      res.status(400).json({ error: 'Paste a paper abstract, excerpt, or full section to analyze.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'research_paper_analyzer',
      endpoint: '/api/v40/ai/research-paper',
      task: 'reasoning',
      summaryLabel: paperText.slice(0, 80),
      systemInstruction:
        'Analyze the provided academic paper text objectively without fabricating unstated datasets or citations. Return STRICT JSON.',
      contents: `Paper Text:\n${paperText}\n\nReturn STRICT JSON:\n{"paperTitleGuess":"string","coreThesis":"string","methodology":"string","keyFindings":["..."],"limitationsAndRisks":["..."],"replicationQuestions":["..."],"plainLanguageSummary":"string"}`,
      fallback: {
        paperTitleGuess: 'Research Analysis',
        coreThesis: '',
        methodology: '',
        keyFindings: [] as string[],
        limitationsAndRisks: [] as string[],
        replicationQuestions: [] as string[],
        plainLanguageSummary: '',
      },
    });
    if (!out) return;
    res.json({ analysis: out.data, meta: out.meta });
  });

  // #6 Answer Verification
  app.post('/api/v40/ai/verify-answer', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 30, 60_000, '/api/v40/ai/verify-answer')) return;
    const question = safeStr(req.body?.question, 2500);
    const candidateAnswer = safeStr(req.body?.candidateAnswer, 4000);
    if (!question || !candidateAnswer) {
      res.status(400).json({ error: 'Both the question and the answer to verify are required.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'answer_verification',
      endpoint: '/api/v40/ai/verify-answer',
      task: 'stem',
      thinkingLevel: ThinkingLevel.MEDIUM,
      summaryLabel: question.slice(0, 80),
      systemInstruction:
        'Independently solve the problem from first principles, then audit the candidate answer line-by-line for logic, unit, sign, or factual errors in STRICT JSON.',
      contents: `Question:\n${question}\n\nCandidate Answer:\n${candidateAnswer}\n\nReturn STRICT JSON:\n{"verdict":"Verified Correct|Partially Correct|Incorrect","accuracyScorePct":90,"stepAudit":[{"step":"string","status":"Valid|Flawed|Missing","note":"string"}],"correctedSolution":"string","unitAndBoundaryCheck":"string"}`,
      fallback: {
        verdict: 'Partially Correct',
        accuracyScorePct: 0,
        stepAudit: [] as Array<{ step: string; status: string; note: string }>,
        correctedSolution: '',
        unitAndBoundaryCheck: '',
      },
    });
    if (!out) return;
    res.json({ verification: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE B: EDUCATION (#11–20)
  // ══════════════════════════════════════════════════════════════

  // #11 Syllabus Mapper & #12 Chapter Navigator
  app.post('/api/v40/edu/syllabus-map', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/syllabus-map')) return;
    const course = safeStr(req.body?.course, 200);
    const syllabusText = safeStr(req.body?.syllabusText, 6000);
    if (!course) {
      res.status(400).json({ error: 'Enter a course or exam syllabus name.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'syllabus_mapper',
      endpoint: '/api/v40/edu/syllabus-map',
      task: 'orchestrator',
      summaryLabel: course,
      systemInstruction:
        'Convert the course/syllabus into a structured chapter navigation tree with estimated hours, exam weightage, and subtopics in STRICT JSON.',
      contents: `Course: ${course}\nSyllabus Notes: ${syllabusText || 'Standard comprehensive curriculum'}\n\nReturn STRICT JSON:\n{"courseTitle":"string","totalEstimatedHours":40,"chapters":[{"id":"ch1","number":1,"title":"string","weightPct":20,"hours":8,"subtopics":["..."],"keyOutcome":"string"}]}`,
      fallback: {
        courseTitle: course,
        totalEstimatedHours: 30,
        chapters: [] as Array<{
          id: string;
          number: number;
          title: string;
          weightPct: number;
          hours: number;
          subtopics: string[];
          keyOutcome: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ syllabus: out.data, meta: out.meta });
  });

  // #13 Question Bank Builder
  app.post('/api/v40/edu/question-bank', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/question-bank')) return;
    const topic = safeStr(req.body?.topic, 300);
    const count = safeNum(req.body?.count, 8, 3, 20);
    const level = safeStr(req.body?.level, 40) || 'High School / AP';
    if (!topic) {
      res.status(400).json({ error: 'Enter a topic to build a question bank.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'question_bank_builder',
      endpoint: '/api/v40/edu/question-bank',
      task: 'stem',
      summaryLabel: `${topic} (${count} Qs)`,
      systemInstruction:
        'Build a Bloom-taxonomy tagged academic question bank with answer keys and concise explanations in STRICT JSON.',
      contents: `Topic: ${topic}\nLevel: ${level}\nCount: ${count}\n\nReturn STRICT JSON:\n{"bankTitle":"string","questions":[{"id":"QB1","type":"MCQ|Short|Problem","bloom":"Remember|Apply|Analyze|Evaluate","difficulty":"Easy|Medium|Hard","prompt":"string","options":["A) ...","B) ...","C) ...","D) ..."],"answer":"string","explanation":"string"}]}`,
      fallback: {
        bankTitle: topic,
        questions: [] as Array<{
          id: string;
          type: string;
          bloom: string;
          difficulty: string;
          prompt: string;
          options?: string[];
          answer: string;
          explanation: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ bank: out.data, meta: out.meta });
  });

  // #14 Interactive Textbook Reader Assist
  app.post('/api/v40/edu/textbook-assist', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 30, 60_000, '/api/v40/edu/textbook-assist')) return;
    const excerpt = safeStr(req.body?.excerpt, 6000);
    const question = safeStr(req.body?.question, 800) || 'Explain this textbook section clearly with an example.';
    if (!excerpt) {
      res.status(400).json({ error: 'Select or paste a textbook section first.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'interactive_textbook_reader',
      endpoint: '/api/v40/edu/textbook-assist',
      task: 'fast',
      summaryLabel: question.slice(0, 80),
      systemInstruction:
        'Act as an interactive textbook margin tutor. Explain the highlighted excerpt clearly and generate a 1-question check in STRICT JSON.',
      contents: `Textbook Section:\n${excerpt}\n\nReader Question: ${question}\n\nReturn STRICT JSON:\n{"explanation":"string","workedExample":"string","marginTerms":[{"term":"string","gloss":"string"}],"quickCheckQuestion":"string","quickCheckAnswer":"string"}`,
      fallback: {
        explanation: '',
        workedExample: '',
        marginTerms: [] as Array<{ term: string; gloss: string }>,
        quickCheckQuestion: '',
        quickCheckAnswer: '',
      },
    });
    if (!out) return;
    res.json({ guide: out.data, meta: out.meta });
  });

  // #15 Diagram Explainer (Multimodal Image OR Text)
  app.post('/api/v40/edu/diagram-explain', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/edu/diagram-explain')) return;
    const imageBase64Raw = safeStr(req.body?.imageBase64, 8_500_000);
    const mimeType = safeStr(req.body?.mimeType, 40) || 'image/png';
    const description = safeStr(req.body?.description, 2500);
    if (!imageBase64Raw && !description) {
      res.status(400).json({ error: 'Upload a diagram image or describe a diagram to explain.' });
      return;
    }
    let contents: unknown = `Diagram Description:\n${description}\n\nReturn STRICT JSON:\n{"diagramTitle":"string","overview":"string","labeledParts":[{"part":"string","function":"string"}],"processFlow":["..."],"examTip":"string"}`;
    if (imageBase64Raw) {
      const checkedImg = validateBase64Image(imageBase64Raw, mimeType, { maxBytes: 6 * 1024 * 1024, allowGif: false });
      if (!checkedImg.ok) {
        res.status(400).json({ error: checkedImg.error });
        return;
      }
      contents = [
        { inlineData: { mimeType: checkedImg.mimeType, data: checkedImg.base64 } },
        {
          text: `Explain this educational diagram in detail.${description ? ` Student note: ${description}` : ''}\nReturn STRICT JSON:\n{"diagramTitle":"string","overview":"string","labeledParts":[{"part":"string","function":"string"}],"processFlow":["..."],"examTip":"string"}`,
        },
      ];
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'diagram_explainer',
      endpoint: '/api/v40/edu/diagram-explain',
      task: imageBase64Raw ? 'multimodal' : 'stem',
      preferredProvider: imageBase64Raw ? 'gemini_primary' : 'auto',
      summaryLabel: description || 'Uploaded diagram image',
      systemInstruction:
        'You are SCARVEX Visual Diagram Explainer. Break down labeled components, directional flows, and exam takeaways in STRICT JSON.',
      contents,
      fallback: {
        diagramTitle: 'Diagram Breakdown',
        overview: '',
        labeledParts: [] as Array<{ part: string; function: string }>,
        processFlow: [] as string[],
        examTip: '',
      },
    });
    if (!out) return;
    res.json({ explanation: out.data, meta: out.meta });
  });

  // #16 Formula Recognition (Multimodal Vision OR Raw Expression)
  app.post('/api/v40/edu/formula-recognize', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/formula-recognize')) return;
    const imageBase64Raw = safeStr(req.body?.imageBase64, 8_500_000);
    const mimeType = safeStr(req.body?.mimeType, 40) || 'image/png';
    const rawFormula = safeStr(req.body?.rawFormula, 1200);
    if (!imageBase64Raw && !rawFormula) {
      res.status(400).json({ error: 'Upload a formula photo or enter a raw formula expression.' });
      return;
    }
    let contents: unknown = `Formula Input:\n${rawFormula}\n\nReturn STRICT JSON:\n{"formulaName":"string","plainNotation":"string","latex":"string","domain":"string","variables":[{"symbol":"string","meaning":"string","siUnit":"string"}],"rearrangements":["..."],"workedNumericalExample":"string"}`;
    if (imageBase64Raw) {
      const checkedImg = validateBase64Image(imageBase64Raw, mimeType, { maxBytes: 6 * 1024 * 1024, allowGif: false });
      if (!checkedImg.ok) {
        res.status(400).json({ error: checkedImg.error });
        return;
      }
      contents = [
        { inlineData: { mimeType: checkedImg.mimeType, data: checkedImg.base64 } },
        {
          text: 'Recognize the mathematical or scientific formula in this image, transcribe to plain notation and LaTeX, list all variables with SI units, and show a worked numerical example. Return STRICT JSON:\n{"formulaName":"string","plainNotation":"string","latex":"string","domain":"string","variables":[{"symbol":"string","meaning":"string","siUnit":"string"}],"rearrangements":["..."],"workedNumericalExample":"string"}',
        },
      ];
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'formula_recognition',
      endpoint: '/api/v40/edu/formula-recognize',
      task: imageBase64Raw ? 'multimodal' : 'stem',
      preferredProvider: imageBase64Raw ? 'gemini_primary' : 'auto',
      summaryLabel: rawFormula || 'Formula vision scan',
      systemInstruction:
        'You are SCARVEX Mathematical Formula Recognition & Dimensional Analysis Engine. Output STRICT JSON.',
      contents,
      fallback: {
        formulaName: 'Formula Analysis',
        plainNotation: rawFormula,
        latex: '',
        domain: 'STEM',
        variables: [] as Array<{ symbol: string; meaning: string; siUnit: string }>,
        rearrangements: [] as string[],
        workedNumericalExample: '',
      },
    });
    if (!out) return;
    res.json({ formula: out.data, meta: out.meta });
  });

  // #18 Concept Relationship Explorer
  app.post('/api/v40/edu/concept-graph', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/concept-graph')) return;
    const rootConcept = safeStr(req.body?.concept, 200);
    if (!rootConcept) {
      res.status(400).json({ error: 'Enter a central concept to explore relationships.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'concept_relationship_explorer',
      endpoint: '/api/v40/edu/concept-graph',
      task: 'fast',
      summaryLabel: rootConcept,
      systemInstruction:
        'Generate an educational concept map with 7 to 9 nodes and labeled directional edges in STRICT JSON.',
      contents: `Root Concept: ${rootConcept}\nReturn STRICT JSON:\n{"root":"${rootConcept}","nodes":[{"id":"n1","label":"string","role":"Core|Prerequisite|Application|Related","summary":"string"}],"edges":[{"from":"n1","to":"n2","label":"string"}]}`,
      fallback: {
        root: rootConcept,
        nodes: [] as Array<{ id: string; label: string; role: string; summary: string }>,
        edges: [] as Array<{ from: string; to: string; label: string }>,
      },
    });
    if (!out) return;
    res.json({ graph: out.data, meta: out.meta });
  });

  // #19 Learning Difficulty Analyzer
  app.post('/api/v40/edu/difficulty-analyze', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/difficulty-analyze')) return;
    const material = safeStr(req.body?.material, 6000);
    if (!material) {
      res.status(400).json({ error: 'Paste study text or problem statement to analyze difficulty.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'learning_difficulty_analyzer',
      endpoint: '/api/v40/edu/difficulty-analyze',
      task: 'fast',
      summaryLabel: material.slice(0, 70),
      systemInstruction:
        'Evaluate the cognitive difficulty, prerequisite load, and scaffolding plan for the provided study text in STRICT JSON.',
      contents: `Study Material:\n${material}\n\nReturn STRICT JSON:\n{"difficultyScore100":68,"gradeBand":"string","cognitiveLoad":"Low|Moderate|High|Intensive","bottleneckTerms":["..."],"prerequisitesNeeded":["..."],"scaffoldingSteps":["..."]}`,
      fallback: {
        difficultyScore100: 50,
        gradeBand: 'High School',
        cognitiveLoad: 'Moderate',
        bottleneckTerms: [] as string[],
        prerequisitesNeeded: [] as string[],
        scaffoldingSteps: [] as string[],
      },
    });
    if (!out) return;
    res.json({ difficulty: out.data, meta: out.meta });
  });

  // #20 Exam Preparation Coach
  app.post('/api/v40/edu/exam-coach', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/edu/exam-coach')) return;
    const examName = safeStr(req.body?.examName, 200);
    const daysLeft = safeNum(req.body?.daysLeft, 14, 1, 365);
    const weakAreas = safeStr(req.body?.weakAreas, 1000);
    if (!examName) {
      res.status(400).json({ error: 'Enter your target exam name.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'exam_prep_coach',
      endpoint: '/api/v40/edu/exam-coach',
      task: 'orchestrator',
      summaryLabel: `${examName} (${daysLeft}d)`,
      systemInstruction:
        'Act as a high-precision Exam Preparation Coach. Deliver a realistic countdown strategy, daily drill schedule, and exam-day tactics in STRICT JSON.',
      contents: `Exam: ${examName}\nDays Remaining: ${daysLeft}\nWeak Areas: ${weakAreas || 'General coverage'}\n\nReturn STRICT JSON:\n{"readinessStrategy":"string","highYieldTopics":["..."],"countdownSchedule":[{"window":"string","focus":"string","mockTarget":"string"}],"examDayTactics":["..."]}`,
      fallback: {
        readinessStrategy: '',
        highYieldTopics: [] as string[],
        countdownSchedule: [] as Array<{ window: string; focus: string; mockTarget: string }>,
        examDayTactics: [] as string[],
      },
    });
    if (!out) return;
    res.json({ coach: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE C: ROBOTICS & ENGINEERING (#21–30)
  // ══════════════════════════════════════════════════════════════

  // #27 Robotics Tutor
  app.post('/api/v40/robotics/tutor', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/robotics/tutor')) return;
    const question = safeStr(req.body?.question, 3000);
    const hardwareContext = safeStr(req.body?.hardwareContext, 1200) || 'Arduino / ESP32 / DC Motor / Sensors';
    if (!question) {
      res.status(400).json({ error: 'Ask a robotics, electronics, or embedded firmware question.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'robotics_tutor',
      endpoint: '/api/v40/robotics/tutor',
      task: 'stem',
      summaryLabel: question.slice(0, 80),
      systemInstruction:
        'You are SCARVEX Senior Robotics & Mechatronics Tutor. Give accurate wiring pinouts, power safety checks, PID/kinematics guidance, and clean C++/Arduino snippets in STRICT JSON.',
      contents: `Hardware Context: ${hardwareContext}\nStudent Question: ${question}\n\nReturn STRICT JSON:\n{"conceptSummary":"string","stepByStepGuide":["..."],"wiringOrFormulaNote":"string","sampleCode":"string","hardwareSafetyWarning":"string"}`,
      fallback: {
        conceptSummary: '',
        stepByStepGuide: [] as string[],
        wiringOrFormulaNote: '',
        sampleCode: '',
        hardwareSafetyWarning: '',
      },
    });
    if (!out) return;
    res.json({ tutor: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE D: CREATIVE STUDIO V4.0 (#31–40)
  // ══════════════════════════════════════════════════════════════

  // #31 Lecture-to-Video & #38 Presentation-to-Video
  app.post('/api/v40/creative/lecture-video', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/creative/lecture-video')) return;
    const sourceContent = safeStr(req.body?.sourceContent, 8000);
    const mode = safeStr(req.body?.mode, 30) === 'presentation' ? 'presentation' : 'lecture';
    if (!sourceContent) {
      res.status(400).json({ error: 'Provide lecture notes or slide bullets to produce a narrated video sequence.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: mode === 'presentation' ? 'presentation_to_video' : 'lecture_to_video',
      endpoint: '/api/v40/creative/lecture-video',
      task: 'creative',
      summaryLabel: `${mode}: ${sourceContent.slice(0, 60)}`,
      systemInstruction:
        'Transform lecture notes or presentation slides into a timed monochrome narrated scene sequence in STRICT JSON.',
      contents: `Mode: ${mode}\nInput Material:\n${sourceContent}\n\nReturn STRICT JSON:\n{"videoTitle":"string","totalDurationSec":48,"scenes":[{"sceneNumber":1,"heading":"string","durationSec":8,"onScreenPoints":["..."],"voiceoverScript":"string","visualBadge":"string"}]}`,
      fallback: {
        videoTitle: 'Educational Video Sequence',
        totalDurationSec: 32,
        scenes: [] as Array<{
          sceneNumber: number;
          heading: string;
          durationSec: number;
          onScreenPoints: string[];
          voiceoverScript: string;
          visualBadge: string;
        }>,
      },
    });
    if (!out) return;
    res.json({
      video: out.data,
      renderNotice:
        'Played via built-in Monochrome Canvas Video Engine + Web Speech Narration (paid neural Veo rendering is not activated).',
      meta: out.meta,
    });
  });

  // #33 Documentary Builder
  app.post('/api/v40/creative/documentary', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/creative/documentary')) return;
    const topic = safeStr(req.body?.topic, 300);
    const eraOrAngle = safeStr(req.body?.angle, 120) || 'Scientific Discovery & Human Impact';
    if (!topic) {
      res.status(400).json({ error: 'Enter a documentary topic.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'documentary_builder',
      endpoint: '/api/v40/creative/documentary',
      task: 'creative',
      summaryLabel: topic,
      systemInstruction:
        'Write a crisp 4-act educational mini-documentary production script with narration, archival visual direction, and historical/scientific milestones in STRICT JSON.',
      contents: `Topic: ${topic}\nAngle: ${eraOrAngle}\nReturn STRICT JSON:\n{"title":"string","logline":"string","acts":[{"actNumber":1,"title":"string","visualDirection":"string","narration":"string","keyFactOverlay":"string"}],"closingReflection":"string"}`,
      fallback: {
        title: topic,
        logline: '',
        acts: [] as Array<{
          actNumber: number;
          title: string;
          visualDirection: string;
          narration: string;
          keyFactOverlay: string;
        }>,
        closingReflection: '',
      },
    });
    if (!out) return;
    res.json({ documentary: out.data, meta: out.meta });
  });

  // #34 Interactive Story Creator (Branching Educational Narrative)
  app.post('/api/v40/creative/interactive-story', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 20, 60_000, '/api/v40/creative/interactive-story')) return;
    const concept = safeStr(req.body?.concept, 300);
    if (!concept) {
      res.status(400).json({ error: 'Enter a concept for the interactive branching story.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'interactive_story_creator',
      endpoint: '/api/v40/creative/interactive-story',
      task: 'creative',
      summaryLabel: concept,
      systemInstruction:
        'Create a 5-node playable branching educational story where every node has 2 meaningful choices pointing to valid node IDs ("n1".."n5") and ends cleanly at "n5" in STRICT JSON.',
      contents: `Concept to Teach: ${concept}\nReturn STRICT JSON:\n{"storyTitle":"string","startNodeId":"n1","nodes":[{"id":"n1","heading":"string","narrative":"string","conceptInsight":"string","choices":[{"label":"string","nextNodeId":"n2"}]}]}`,
      fallback: {
        storyTitle: concept,
        startNodeId: 'n1',
        nodes: [] as Array<{
          id: string;
          heading: string;
          narrative: string;
          conceptInsight: string;
          choices: Array<{ label: string; nextNodeId: string }>;
        }>,
      },
    });
    if (!out) return;
    res.json({ story: out.data, meta: out.meta });
  });

  // #35 Audio Summarizer
  app.post('/api/v40/creative/audio-summarize', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/creative/audio-summarize')) return;
    const transcript = safeStr(req.body?.transcript, 10000);
    if (!transcript) {
      res.status(400).json({ error: 'Record or paste an audio lecture transcript to summarize.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'audio_summarizer',
      endpoint: '/api/v40/creative/audio-summarize',
      task: 'fast',
      summaryLabel: transcript.slice(0, 70),
      systemInstruction:
        'Distill a spoken lecture transcript into a crisp spoken executive audio brief, bullet notes, and action items in STRICT JSON.',
      contents: `Transcript:\n${transcript}\n\nReturn STRICT JSON:\n{"headline":"string","spokenBrief60Sec":"string","keyPoints":["..."],"actionItems":["..."]}`,
      fallback: { headline: 'Audio Summary', spokenBrief60Sec: '', keyPoints: [] as string[], actionItems: [] as string[] },
    });
    if (!out) return;
    res.json({ summary: out.data, meta: out.meta });
  });

  // #36 Multilingual Narrator
  app.post('/api/v40/creative/multilingual-narrator', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 30, 60_000, '/api/v40/creative/multilingual-narrator')) return;
    const text = safeStr(req.body?.text, 4000);
    const targetLanguage = safeStr(req.body?.targetLanguage, 40) || 'Spanish';
    if (!text) {
      res.status(400).json({ error: 'Enter educational text to translate and narrate.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'multilingual_narrator',
      endpoint: '/api/v40/creative/multilingual-narrator',
      task: 'fast',
      summaryLabel: `${targetLanguage} narration`,
      systemInstruction:
        'Translate the educational script accurately into the requested language with natural spoken cadence and key terminology notes in STRICT JSON.',
      contents: `Target Language: ${targetLanguage}\nSource Text:\n${text}\n\nReturn STRICT JSON:\n{"targetLanguage":"${targetLanguage}","bcp47Locale":"es-ES","translatedNarration":"string","phoneticGuide":"string","glossary":[{"source":"string","translated":"string"}]}`,
      fallback: {
        targetLanguage,
        bcp47Locale: 'en-US',
        translatedNarration: '',
        phoneticGuide: '',
        glossary: [] as Array<{ source: string; translated: string }>,
      },
    });
    if (!out) return;
    res.json({ narration: out.data, meta: out.meta });
  });

  // #37 Music-to-Quiz Converter
  app.post('/api/v40/creative/music-to-quiz', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/creative/music-to-quiz')) return;
    const lyrics = safeStr(req.body?.lyrics, 6000);
    if (!lyrics) {
      res.status(400).json({ error: 'Paste educational song lyrics to convert into a quiz.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'music_to_quiz',
      endpoint: '/api/v40/creative/music-to-quiz',
      task: 'fast',
      summaryLabel: lyrics.slice(0, 60),
      systemInstruction:
        'Convert educational song lyrics into a 5-question multiple-choice recall quiz with exact lyric cues in STRICT JSON.',
      contents: `Song Lyrics:\n${lyrics}\n\nReturn STRICT JSON:\n{"quizTitle":"string","questions":[{"question":"string","options":["A","B","C","D"],"correctIndex":0,"lyricCue":"string","explanation":"string"}]}`,
      fallback: {
        quizTitle: 'Lyric Recall Quiz',
        questions: [] as Array<{
          question: string;
          options: string[];
          correctIndex: number;
          lyricCue: string;
          explanation: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ quiz: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE E: PLATFORM ECOSYSTEM (#41–50)
  // ══════════════════════════════════════════════════════════════

  // #44 Internship Preparation
  app.post('/api/v40/ecosystem/internship-prep', async (req, res) => {
    if (!checkRateLimit(req, res, v40AiBuckets, 25, 60_000, '/api/v40/ecosystem/internship-prep')) return;
    const targetRole = safeStr(req.body?.targetRole, 160);
    const resumeSummary = safeStr(req.body?.resumeSummary, 4000);
    if (!targetRole) {
      res.status(400).json({ error: 'Specify your target internship role or field.' });
      return;
    }
    const out = await runV40AiJson({
      req,
      res,
      module: 'internship_preparation',
      endpoint: '/api/v40/ecosystem/internship-prep',
      task: 'orchestrator',
      summaryLabel: targetRole,
      systemInstruction:
        'Act as an Engineering & Research Internship Career Coach. Deliver concrete resume improvements, behavioral/technical interview questions, and portfolio project pitches in STRICT JSON.',
      contents: `Target Internship Role: ${targetRole}\nStudent Background:\n${resumeSummary || 'Undergraduate STEM student'}\n\nReturn STRICT JSON:\n{"fitScorePct":78,"resumeUpgrades":["..."],"technicalQuestions":[{"question":"string","strongAnswerOutline":"string"}],"portfolioPitch":"string","thirtyDayPrepPlan":["..."]}`,
      fallback: {
        fitScorePct: 75,
        resumeUpgrades: [] as string[],
        technicalQuestions: [] as Array<{ question: string; strongAnswerOutline: string }>,
        portfolioPitch: '',
        thirtyDayPrepPlan: [] as string[],
      },
    });
    if (!out) return;
    res.json({ prep: out.data, meta: out.meta });
  });

  // #48 School Management Integration (RBAC Admin-Gated Status & Honest Connector Spec)
  app.get('/api/v40/ecosystem/school-status', async (req, res) => {
    if (!checkRateLimit(req, res, v40OpsBuckets, 40, 60_000, '/api/v40/ecosystem/school-status')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    trackApiRequest(false);
    res.json({
      verifiedAdmin: admin.email,
      checkedAt: new Date().toISOString(),
      connectors: [
        {
          id: 'oneroster_csv',
          name: 'OneRoster 1.2 CSV Import/Export',
          status: 'ready_local',
          detail: 'Generates standards-compliant CSV templates locally without external credentials.',
        },
        {
          id: 'google_classroom',
          name: 'Google Classroom Roster Sync',
          status: 'requires_oauth_setup',
          detail: 'Requires institutional Google Workspace OAuth credentials; not simulated.',
        },
        {
          id: 'lti_13',
          name: 'LMS LTI 1.3 (Canvas / Moodle)',
          status: 'requires_institution_keys',
          detail: 'Requires school issuer URL & JWKS registration; not simulated.',
        },
      ],
    });
  });

  // #50 Developer API Portal — Live OpenAPI-style Catalog
  app.get('/api/v40/dev/openapi', (req, res) => {
    if (!checkRateLimit(req, res, v40OpsBuckets, 120, 60_000, '/api/v40/dev/openapi')) return;
    trackApiRequest(false);
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'SCARVEX EDU AI Platform API',
        version: '4.0.0',
        authScheme: 'Firebase ID Token via Authorization: Bearer <token>',
      },
      endpoints: [
        { method: 'GET', path: '/api/health', auth: 'Public', summary: 'Core server health & uptime probe' },
        { method: 'GET', path: '/api/v40/capabilities', auth: 'Public', summary: 'V4.0 active AI models & transparent capability matrix' },
        { method: 'GET', path: '/api/v40/history', auth: 'Public (non-PII)', summary: 'Recent V4.0 task execution metrics' },
        { method: 'GET', path: '/api/v30/sys/performance', auth: 'Public (non-PII)', summary: 'API latency, memory & token tracking' },
        { method: 'GET', path: '/api/certificates/verify/:certificateId', auth: 'Public', summary: 'Cryptographic Master Certificate verification' },
        { method: 'POST', path: '/api/v40/ai/chief', auth: 'Optional Bearer', summary: 'AI Chief Assistant orchestration' },
        { method: 'POST', path: '/api/v40/ai/verify-answer', auth: 'Optional Bearer', summary: 'Step-by-step STEM answer verification' },
        { method: 'POST', path: '/api/v40/edu/syllabus-map', auth: 'Optional Bearer', summary: 'Course syllabus & chapter tree mapper' },
        { method: 'POST', path: '/api/v40/robotics/tutor', auth: 'Optional Bearer', summary: 'Embedded & robotics engineering tutor' },
        { method: 'GET', path: '/api/v40/ecosystem/school-status', auth: 'Admin Bearer Required', summary: 'RBAC-protected school connector status' },
      ],
    });
  });
}
