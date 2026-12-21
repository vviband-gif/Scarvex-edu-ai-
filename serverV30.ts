import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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
  getRecentServerEvents,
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

// Per-IP sliding-window rate limits
const v30AiBuckets = new Map<string, number[]>();
const v30SysBuckets = new Map<string, number[]>();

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
    res.status(401).json({ error: 'Authentication required for administrator endpoints.' });
    return null;
  }
  if (!actor.isAdmin) {
    recordServerEvent('security', 'v30_admin_denied', `Non-admin blocked on ${req.path}`, actor.uid);
    res.status(403).json({ error: 'Administrator privileges required.' });
    return null;
  }
  return { uid: actor.uid, email: actor.email, name: actor.name };
}

// V3.0 Telemetry & Cost Tracking Store
interface V30CallMetric {
  id: string;
  timestamp: string;
  feature: string;
  endpoint: string;
  model: string;
  latencyMs: number;
  estInputTokens: number;
  estOutputTokens: number;
  status: 'ok' | 'error';
  actorUid?: string;
}

const v30Metrics: V30CallMetric[] = [];
const featureUsageMap: Record<string, { hits: number; errors: number; totalLatencyMs: number }> = {};

function trackV30Call(m: Omit<V30CallMetric, 'id' | 'timestamp'>): void {
  const entry: V30CallMetric = {
    ...m,
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
  v30Metrics.unshift(entry);
  if (v30Metrics.length > 200) v30Metrics.length = 200;

  const bucket = featureUsageMap[m.feature] || { hits: 0, errors: 0, totalLatencyMs: 0 };
  bucket.hits += 1;
  if (m.status === 'error') bucket.errors += 1;
  bucket.totalLatencyMs += m.latencyMs;
  featureUsageMap[m.feature] = bucket;
}

function buildV30Capabilities() {
  const providers = getMultiAiProvidersStatus();
  const anyText = providers.some((p) => p.configured);
  const hasVision = providers.some((p) => p.configured && p.supportsVision);
  const hasExternalMusic = Boolean(process.env.MUSIC_API_URL?.trim() && process.env.MUSIC_API_KEY?.trim());

  return {
    version: '3.0.0',
    primaryModel: MODEL_PRIMARY,
    fastModel: MODEL_LIGHTNING,
    providers,
    specializedCapabilities: [
      {
        domain: 'Text, Reasoning & Multi-Agent Orchestration',
        available: anyText,
        tier: 'free',
        provider: MODEL_PRIMARY,
        notes: anyText ? 'Active server-side' : 'Configure GEMINI_API_KEY',
      },
      {
        domain: 'Document & Handwriting Vision Analysis',
        available: hasVision,
        tier: 'free',
        provider: MODEL_PRIMARY,
        notes: hasVision ? 'Active multimodal image inspection' : 'Requires Gemini vision key',
      },
      {
        domain: 'Speech & Voice Narration',
        available: true,
        tier: 'browser_native',
        provider: 'Web Speech Synthesis & Recognition APIs',
        notes: 'Zero-cost interactive oral examination, karaoke, and voice narration',
      },
      {
        domain: 'Music Composition & Karaoke',
        available: anyText,
        tier: hasExternalMusic ? 'external_configured' : 'free_synth',
        provider: hasExternalMusic ? 'External Music API + Web Audio' : 'AI Chord/Melody Sequencer + Web Audio Synth',
        notes: hasExternalMusic
          ? 'External neural music provider configured'
          : 'Paid Lyria model not activated; uses real polyphonic Web Audio synthesizer + AI lyric/note composition',
      },
      {
        domain: '3D Object, Anatomy & Astronomy Rendering',
        available: true,
        tier: 'client_webgl',
        provider: 'Three.js Procedural WebGL + AI Blueprint Specs',
        notes: 'Real-time interactive monochrome WebGL geometry with zero external 404 assets',
      },
      {
        domain: 'Neural Video & Paid Raster Image Generation (Veo / Nano Banana)',
        available: false,
        tier: 'paid_required',
        provider: 'Not activated (paid billing key required)',
        notes: 'Never silently invoked. Storyboards, animations, comics, and posters render via live HTML5 Canvas & SVG engines.',
      },
    ],
  };
}

function buildContextHeader(contextProfile: unknown, memoryItems: unknown): string {
  const lines: string[] = [];
  if (contextProfile && typeof contextProfile === 'object') {
    const c = contextProfile as { name?: unknown; role?: unknown; subject?: unknown; rigor?: unknown };
    const name = safeStr(c.name, 60);
    const subj = safeStr(c.subject, 80);
    const rigor = safeStr(c.rigor, 40);
    if (name || subj) {
      lines.push(`ACTIVE CONTEXT PROFILE: ${name || 'Standard'} | Subject: ${subj || 'General'} | Rigor: ${rigor || 'Balanced'}`);
    }
  }
  if (Array.isArray(memoryItems) && memoryItems.length > 0) {
    const active = memoryItems
      .slice(0, 12)
      .map((item) => {
        if (item && typeof item === 'object') {
          const obj = item as { title?: unknown; content?: unknown; enabled?: unknown };
          if (obj.enabled === false) return '';
          const t = safeStr(obj.title, 60);
          const body = safeStr(obj.content, 200);
          return body ? `- [${t || 'Memory'}] ${body}` : '';
        }
        return '';
      })
      .filter(Boolean);
    if (active.length) {
      lines.push('USER MEMORY VAULT (apply where helpful):\n' + active.join('\n'));
    }
  }
  return lines.length ? `\n${lines.join('\n')}\n` : '';
}

async function runV30AiJson<T>(opts: {
  req: express.Request;
  res: express.Response;
  feature: string;
  endpoint: string;
  task: AiTaskProfile;
  preferredProvider?: AiProviderPreference;
  systemInstruction: string;
  contents: unknown;
  thinkingLevel?: ThinkingLevel;
  fallback: T;
}): Promise<{ data: T; meta: { model: string; providerLabel: string; latencyMs: number } } | null> {
  const started = Date.now();
  trackApiRequest(true);
  const actor = await resolveActor(opts.req);
  const ai = getAiClientOrNull();
  if (!getMultiAiProvidersStatus().some((p) => p.configured)) {
    trackV30Call({
      feature: opts.feature,
      endpoint: opts.endpoint,
      model: 'unconfigured',
      latencyMs: Date.now() - started,
      estInputTokens: 0,
      estOutputTokens: 0,
      status: 'error',
      actorUid: actor?.uid,
    });
    opts.res.status(503).json({
      error: 'No AI provider is configured on the server. Set GEMINI_API_KEY in Settings > Secrets.',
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
    const inputApprox = Math.max(10, Math.round(JSON.stringify(opts.contents).length / 4));
    const outputApprox = Math.max(10, Math.round(routed.text.length / 4));
    trackV30Call({
      feature: opts.feature,
      endpoint: opts.endpoint,
      model: routed.model,
      latencyMs: routed.latencyMs,
      estInputTokens: inputApprox,
      estOutputTokens: outputApprox,
      status: 'ok',
      actorUid: actor?.uid,
    });
    return {
      data: parsed,
      meta: { model: routed.model, providerLabel: routed.providerLabel, latencyMs: routed.latencyMs },
    };
  } catch (err) {
    const msg = cleanGeminiError(err, 'AI request failed. Please retry.');
    trackV30Call({
      feature: opts.feature,
      endpoint: opts.endpoint,
      model: MODEL_PRIMARY,
      latencyMs: Date.now() - started,
      estInputTokens: 0,
      estOutputTokens: 0,
      status: 'error',
      actorUid: actor?.uid,
    });
    recordServerEvent('error', `v30_${opts.feature}`, msg, actor?.uid);
    opts.res.status(502).json({ error: msg });
    return null;
  }
}

export function registerV30Routes(app: express.Express): void {
  // ── Capability Matrix ──
  app.get('/api/v30/capabilities', (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 120, 60_000, '/api/v30/capabilities')) return;
    trackApiRequest(false);
    res.json(buildV30Capabilities());
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 1: AI INTELLIGENCE (Modules 1–10)
  // ══════════════════════════════════════════════════════════════

  // #1 AI Super Assistant (with #6 Memory Vault & #9 Context Switcher)
  app.post('/api/v30/ai/super-assistant', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 30, 60_000, '/api/v30/ai/super-assistant')) return;
    const prompt = safeStr(req.body?.prompt, 6000);
    if (!prompt) {
      res.status(400).json({ error: 'Enter a prompt for the AI Super Assistant.' });
      return;
    }
    const ctxBlock = buildContextHeader(req.body?.contextProfile, req.body?.memoryVault);
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_super_assistant',
      endpoint: '/api/v30/ai/super-assistant',
      task: 'orchestrator',
      preferredProvider: safeProviderPref(req.body?.provider),
      systemInstruction:
        'You are SCARVEX V3.0 AI Super Assistant. Synthesize clear, accurate, structured educational answers in STRICT JSON.',
      contents: `${ctxBlock}\nUser Prompt:\n${prompt}\n\nReturn STRICT JSON:\n{"headline":"string","response":"detailed explanation","actionPlan":["..."],"relatedConcepts":["..."],"confidenceLevel":"High|Medium"}`,
      fallback: { headline: 'Response', response: '', actionPlan: [] as string[], relatedConcepts: [] as string[], confidenceLevel: 'High' },
    });
    if (!out) return;
    res.json({ result: out.data, meta: out.meta });
  });

  // #2 AI Agent Teams (Multi-Role Specialist Panel)
  app.post('/api/v30/ai/agent-team', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/ai/agent-team')) return;
    const problem = safeStr(req.body?.problem, 4000);
    const roles = Array.isArray(req.body?.roles)
      ? req.body.roles.slice(0, 5).map((r: unknown) => safeStr(r, 60)).filter(Boolean)
      : ['Research Scientist', 'Systems Architect', 'Exam Coach'];
    if (!problem) {
      res.status(400).json({ error: 'Describe a problem for the AI Agent Team.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_agent_teams',
      endpoint: '/api/v30/ai/agent-team',
      task: 'reasoning',
      thinkingLevel: ThinkingLevel.MEDIUM,
      systemInstruction:
        'You orchestrate a multi-specialist AI Agent Team. Each agent contributes a distinct rigorous perspective, followed by a unified consensus plan in STRICT JSON.',
      contents: `Problem: ${problem}\nAgent Team Roles: ${roles.join(', ')}\n\nReturn STRICT JSON:\n{"teamTitle":"string","contributions":[{"agentRole":"string","analysis":"string","keyRecommendation":"string"}],"consensusSynthesis":"string","nextMilestones":["..."]}`,
      fallback: {
        teamTitle: 'Agent Team Review',
        contributions: [] as Array<{ agentRole: string; analysis: string; keyRecommendation: string }>,
        consensusSynthesis: '',
        nextMilestones: [] as string[],
      },
    });
    if (!out) return;
    res.json({ team: out.data, meta: out.meta });
  });

  // #3 AI Debate Room
  app.post('/api/v30/ai/debate', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/ai/debate')) return;
    const motion = safeStr(req.body?.motion, 500);
    const userArgument = safeStr(req.body?.userArgument, 2500);
    const userStance = safeStr(req.body?.userStance, 20) === 'against' ? 'against' : 'for';
    if (!motion) {
      res.status(400).json({ error: 'Provide a debate motion.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_debate_room',
      endpoint: '/api/v30/ai/debate',
      task: 'reasoning',
      systemInstruction:
        'You are SCARVEX Academic Debate Moderator & Counter-Debater. Provide balanced Pro/Con steelman arguments, sharp counter-rebuttal to the student stance, and logical fallacy scoring in STRICT JSON.',
      contents: `Motion: ${motion}\nStudent Stance: ${userStance}\nStudent Argument: ${userArgument || 'Opening round — present both sides clearly.'}\n\nReturn STRICT JSON:\n{"motion":"${motion}","proPoints":["..."],"conPoints":["..."],"aiCounterRebuttal":"string","logicalScoreOutOf10":8,"strengthsInUserLogic":["..."],"blindSpotsToAddress":["..."]}`,
      fallback: {
        motion,
        proPoints: [] as string[],
        conPoints: [] as string[],
        aiCounterRebuttal: '',
        logicalScoreOutOf10: 7,
        strengthsInUserLogic: [] as string[],
        blindSpotsToAddress: [] as string[],
      },
    });
    if (!out) return;
    res.json({ debate: out.data, meta: out.meta });
  });

  // #4 AI Fact Checker
  app.post('/api/v30/ai/fact-check', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/ai/fact-check')) return;
    const claim = safeStr(req.body?.claim, 3000);
    if (!claim) {
      res.status(400).json({ error: 'Enter a statement or paragraph to fact-check.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_fact_checker',
      endpoint: '/api/v30/ai/fact-check',
      task: 'reasoning',
      systemInstruction:
        'You are SCARVEX Academic Fact Checker. Evaluate factual claims cautiously against established scientific/historical consensus without fabricating live web URLs. Label unverifiable recent claims as "Needs Primary Verification". Return STRICT JSON.',
      contents: `Claim to verify:\n${claim}\n\nReturn STRICT JSON:\n{"overallVerdict":"Supported|Partially Accurate|Disputed|Needs Primary Verification","confidencePct":85,"summary":"string","claimBreakdown":[{"statement":"string","verdict":"string","rationale":"string"}],"recommendedVerificationSources":["..."]}`,
      fallback: {
        overallVerdict: 'Needs Primary Verification',
        confidencePct: 50,
        summary: '',
        claimBreakdown: [] as Array<{ statement: string; verdict: string; rationale: string }>,
        recommendedVerificationSources: [] as string[],
      },
    });
    if (!out) return;
    res.json({ check: out.data, meta: out.meta });
  });

  // #5 AI Research Citations Formatter
  app.post('/api/v30/ai/citations', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 30, 60_000, '/api/v30/ai/citations')) return;
    const sourceInfo = safeStr(req.body?.sourceInfo, 2500);
    if (!sourceInfo) {
      res.status(400).json({ error: 'Provide author, title, year, or paper metadata to format citations.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_citations',
      endpoint: '/api/v30/ai/citations',
      task: 'fast',
      systemInstruction:
        'You are SCARVEX Academic Citation Formatter. Format the provided source accurately into APA 7, MLA 9, IEEE, Chicago, and BibTeX without inventing missing DOIs or page numbers (mark unknown fields transparently). Return STRICT JSON.',
      contents: `Source Details:\n${sourceInfo}\n\nReturn STRICT JSON:\n{"apa7":"string","mla9":"string","ieee":"string","chicago":"string","bibtex":"string","inTextApa":"string","missingFieldsWarning":"string"}`,
      fallback: { apa7: '', mla9: '', ieee: '', chicago: '', bibtex: '', inTextApa: '', missingFieldsWarning: '' },
    });
    if (!out) return;
    res.json({ citations: out.data, meta: out.meta });
  });

  // #8 AI Task Automation (Multi-Artifact Generator)
  app.post('/api/v30/ai/automate', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/ai/automate')) return;
    const triggerGoal = safeStr(req.body?.goal, 2500);
    const outputs = Array.isArray(req.body?.outputs)
      ? req.body.outputs.slice(0, 5).map((x: unknown) => safeStr(x, 40)).filter(Boolean)
      : ['summary', 'checklist', 'flashcards'];
    if (!triggerGoal) {
      res.status(400).json({ error: 'Enter a study trigger or syllabus task to automate.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_task_automation',
      endpoint: '/api/v30/ai/automate',
      task: 'orchestrator',
      systemInstruction:
        'You are SCARVEX Study Task Automation Engine. Execute the requested automation recipe and output structured deliverables in STRICT JSON.',
      contents: `Trigger / Input:\n${triggerGoal}\nRequested Output Artifacts: ${outputs.join(', ')}\n\nReturn STRICT JSON:\n{"automationName":"string","artifacts":[{"type":"string","title":"string","content":"string"}],"scheduleRecommendation":"string"}`,
      fallback: { automationName: 'Study Automation', artifacts: [] as Array<{ type: string; title: string; content: string }>, scheduleRecommendation: '' },
    });
    if (!out) return;
    res.json({ automation: out.data, meta: out.meta });
  });

  // #10 AI Response Comparison (Side-by-Side Model Benchmarking)
  app.post('/api/v30/ai/compare', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 15, 60_000, '/api/v30/ai/compare')) return;
    const prompt = safeStr(req.body?.prompt, 3000);
    if (!prompt) {
      res.status(400).json({ error: 'Enter a prompt to compare across models.' });
      return;
    }
    const ai = getAiClientOrNull();
    if (!ai) {
      res.status(503).json({ error: 'Gemini AI provider not configured on server.' });
      return;
    }
    trackApiRequest(true);
    const actor = await resolveActor(req);
    try {
      const [primaryRes, fastRes] = await Promise.all([
        routeAiRequest(ai, {
          task: 'reasoning',
          preferredProvider: 'gemini_primary',
          contents: prompt,
          systemInstruction: 'Answer concisely and rigorously for side-by-side educational comparison.',
          thinkingLevel: ThinkingLevel.LOW,
        }),
        routeAiRequest(ai, {
          task: 'fast',
          preferredProvider: 'gemini_fast',
          contents: prompt,
          systemInstruction: 'Answer concisely and clearly for side-by-side educational comparison.',
        }),
      ]);
      trackV30Call({
        feature: 'ai_response_comparison',
        endpoint: '/api/v30/ai/compare',
        model: `${primaryRes.model}+${fastRes.model}`,
        latencyMs: Math.max(primaryRes.latencyMs, fastRes.latencyMs),
        estInputTokens: Math.round((prompt.length * 2) / 4),
        estOutputTokens: Math.round((primaryRes.text.length + fastRes.text.length) / 4),
        status: 'ok',
        actorUid: actor?.uid,
      });
      res.json({
        comparisons: [
          {
            slot: 'Engine A — Deep Core',
            model: primaryRes.model,
            latencyMs: primaryRes.latencyMs,
            charCount: primaryRes.text.length,
            text: primaryRes.text,
          },
          {
            slot: 'Engine B — Rapid Flash',
            model: fastRes.model,
            latencyMs: fastRes.latencyMs,
            charCount: fastRes.text.length,
            text: fastRes.text,
          },
        ],
      });
    } catch (err) {
      const msg = cleanGeminiError(err, 'Comparison failed.');
      res.status(502).json({ error: msg });
    }
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 2: VIRTUAL LABORATORIES AI ANALYZER (Modules 11–20)
  // ══════════════════════════════════════════════════════════════
  app.post('/api/v30/labs/analyze', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 30, 60_000, '/api/v30/labs/analyze')) return;
    const labName = safeStr(req.body?.labName, 80);
    const experimentSummary = safeStr(req.body?.experimentSummary, 3500);
    if (!labName || !experimentSummary) {
      res.status(400).json({ error: 'Lab name and telemetry snapshot are required.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: `virtual_lab:${labName}`,
      endpoint: '/api/v30/labs/analyze',
      task: 'stem',
      systemInstruction:
        'You are SCARVEX Senior STEM & Robotics Laboratory Instructor. Analyze the student live simulation telemetry, explain underlying equations/laws, and propose the next controlled experiment in STRICT JSON.',
      contents: `Lab: ${labName}\nLive Telemetry / Code / Parameters:\n${experimentSummary}\n\nReturn STRICT JSON:\n{"scientificExplanation":"string","governingLaws":["..."],"diagnosticObservation":"string","nextExperimentChallenge":"string","safetyOrDesignNote":"string"}`,
      fallback: {
        scientificExplanation: '',
        governingLaws: [] as string[],
        diagnosticObservation: '',
        nextExperimentChallenge: '',
        safetyOrDesignNote: '',
      },
    });
    if (!out) return;
    res.json({ analysis: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 3: STUDENT LEARNING (Modules 21–30)
  // ══════════════════════════════════════════════════════════════

  // #21 AI Personal Mentor + #22 Adaptive Difficulty
  app.post('/api/v30/student/mentor', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/student/mentor')) return;
    const question = safeStr(req.body?.question, 3000);
    const difficulty = safeStr(req.body?.difficulty, 24) || 'adaptive';
    const masterySnapshot = req.body?.masterySnapshot ? JSON.stringify(req.body.masterySnapshot).slice(0, 1200) : '{}';
    if (!question) {
      res.status(400).json({ error: 'Ask your AI Personal Mentor a question.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'student_mentor',
      endpoint: '/api/v30/student/mentor',
      task: 'orchestrator',
      systemInstruction:
        'You are SCARVEX AI Personal Mentor with Adaptive Learning Difficulty. Calibrate vocabulary, depth, and practice challenge to the student difficulty level and mastery snapshot in STRICT JSON.',
      contents: `Difficulty Setting: ${difficulty}\nMastery Snapshot: ${masterySnapshot}\nStudent Question: ${question}\n\nReturn STRICT JSON:\n{"calibratedLevel":"Foundational|Intermediate|Advanced|Olympiad","mentorResponse":"string","analogy":"string","adaptiveCheckQuestion":"string","recommendedNextDifficulty":"Foundational|Intermediate|Advanced|Olympiad"}`,
      fallback: {
        calibratedLevel: 'Intermediate',
        mentorResponse: '',
        analogy: '',
        adaptiveCheckQuestion: '',
        recommendedNextDifficulty: 'Intermediate',
      },
    });
    if (!out) return;
    res.json({ mentor: out.data, meta: out.meta });
  });

  // #23 AI Oral Examination
  app.post('/api/v30/student/oral-exam', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/student/oral-exam')) return;
    const topic = safeStr(req.body?.topic, 200);
    const questionAsked = safeStr(req.body?.questionAsked, 600);
    const spokenAnswer = safeStr(req.body?.spokenAnswer, 3000);
    if (!topic) {
      res.status(400).json({ error: 'Specify a topic for the oral viva examination.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'oral_examination',
      endpoint: '/api/v30/student/oral-exam',
      task: 'reasoning',
      systemInstruction:
        'You are SCARVEX Oral Viva Examiner. If spokenAnswer is empty, ask an incisive viva question. If spokenAnswer is present, grade clarity, conceptual accuracy, and depth out of 10, give feedback, and ask the next follow-up viva question in STRICT JSON.',
      contents: `Topic: ${topic}\nPrevious Question: ${questionAsked || 'None (start viva)'}\nStudent Spoken Answer: ${spokenAnswer || '(Start of exam — ask opening question)'}\n\nReturn STRICT JSON:\n{"scoreOutOf10":0,"clarityFeedback":"string","conceptualFeedback":"string","modelIdealPoints":["..."],"nextVivaQuestion":"string"}`,
      fallback: {
        scoreOutOf10: 0,
        clarityFeedback: '',
        conceptualFeedback: '',
        modelIdealPoints: [] as string[],
        nextVivaQuestion: `Explain the core principles of ${topic} in your own words.`,
      },
    });
    if (!out) return;
    res.json({ viva: out.data, meta: out.meta });
  });

  // #24 Automatic Revision Cards
  app.post('/api/v30/student/revision-cards', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/student/revision-cards')) return;
    const sourceText = safeStr(req.body?.sourceText, 6000);
    if (!sourceText) {
      res.status(400).json({ error: 'Paste notes or a topic to generate automatic revision cards.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'auto_revision_cards',
      endpoint: '/api/v30/student/revision-cards',
      task: 'fast',
      systemInstruction:
        'You generate high-retention spaced-repetition revision cards in STRICT JSON.',
      contents: `Source Material:\n${sourceText}\n\nReturn STRICT JSON:\n{"deckTitle":"string","cards":[{"front":"string","back":"string","hint":"string","difficulty":"Easy|Medium|Hard"}]}`,
      fallback: { deckTitle: 'Revision Deck', cards: [] as Array<{ front: string; back: string; hint: string; difficulty: string }> },
    });
    if (!out) return;
    res.json({ deck: out.data, meta: out.meta });
  });

  // #26 Handwriting Feedback (Multimodal Vision)
  app.post('/api/v30/student/handwriting-feedback', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/student/handwriting-feedback')) return;
    const imageBase64Raw = safeStr(req.body?.imageBase64, 8_500_000);
    const mimeType = safeStr(req.body?.mimeType, 40) || 'image/jpeg';
    if (!imageBase64Raw) {
      res.status(400).json({ error: 'Upload a handwriting sample photo first.' });
      return;
    }
    const checkedImg = validateBase64Image(imageBase64Raw, mimeType, { maxBytes: 6 * 1024 * 1024, allowGif: false });
    if (!checkedImg.ok) {
      res.status(400).json({ error: checkedImg.error });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'handwriting_feedback',
      endpoint: '/api/v30/student/handwriting-feedback',
      task: 'multimodal',
      preferredProvider: 'gemini_primary',
      systemInstruction:
        'You are SCARVEX Handwriting & Exam Presentation Coach. Transcribe the handwritten text accurately and evaluate legibility, spacing, structure, and exam readability in STRICT JSON.',
      contents: [
        { inlineData: { mimeType: checkedImg.mimeType, data: checkedImg.base64 } },
        {
          text: 'Analyze this handwritten page. Return STRICT JSON:\n{"transcription":"string","legibilityScore":85,"spacingScore":80,"structureScore":85,"strengths":["..."],"improvementDrills":["..."],"examPresentationTip":"string"}',
        },
      ],
      fallback: {
        transcription: '',
        legibilityScore: 0,
        spacingScore: 0,
        structureScore: 0,
        strengths: [] as string[],
        improvementDrills: [] as string[],
        examPresentationTip: '',
      },
    });
    if (!out) return;
    res.json({ feedback: out.data, meta: out.meta });
  });

  // #27 Learning Gap Detector
  app.post('/api/v30/student/gap-detector', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/student/gap-detector')) return;
    const subject = safeStr(req.body?.subject, 100);
    const quizHistory = safeStr(req.body?.quizHistory, 4000);
    if (!subject) {
      res.status(400).json({ error: 'Subject is required for gap detection.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'learning_gap_detector',
      endpoint: '/api/v30/student/gap-detector',
      task: 'reasoning',
      systemInstruction:
        'You diagnose foundational prerequisite gaps from student performance records in STRICT JSON.',
      contents: `Subject: ${subject}\nPerformance & Mistake Data:\n${quizHistory || 'General diagnostic check'}\n\nReturn STRICT JSON:\n{"overallReadinessPct":75,"detectedGaps":[{"concept":"string","severity":"High|Medium|Low","prerequisiteMissing":"string","remediationExercise":"string"}],"quickWinSummary":"string"}`,
      fallback: {
        overallReadinessPct: 70,
        detectedGaps: [] as Array<{ concept: string; severity: string; prerequisiteMissing: string; remediationExercise: string }>,
        quickWinSummary: '',
      },
    });
    if (!out) return;
    res.json({ diagnosis: out.data, meta: out.meta });
  });

  // #28 Personalized Learning Roadmap
  app.post('/api/v30/student/roadmap', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/student/roadmap')) return;
    const targetGoal = safeStr(req.body?.targetGoal, 300);
    const horizonWeeks = safeNum(req.body?.horizonWeeks, 6, 1, 52);
    if (!targetGoal) {
      res.status(400).json({ error: 'Target learning goal is required.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'personalized_roadmap',
      endpoint: '/api/v30/student/roadmap',
      task: 'orchestrator',
      systemInstruction:
        'You design structured, week-by-week academic mastery roadmaps in STRICT JSON.',
      contents: `Target Goal: ${targetGoal}\nWeeks: ${horizonWeeks}\n\nReturn STRICT JSON:\n{"title":"string","phases":[{"phase":1,"weeks":"Week 1-2","focus":"string","deliverables":["..."],"assessmentMetric":"string"}]}`,
      fallback: { title: targetGoal, phases: [] as Array<{ phase: number; weeks: string; focus: string; deliverables: string[]; assessmentMetric: string }> },
    });
    if (!out) return;
    res.json({ roadmap: out.data, meta: out.meta });
  });

  // #29 AI Reading Assistant
  app.post('/api/v30/student/reading-assist', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 30, 60_000, '/api/v30/student/reading-assist')) return;
    const passage = safeStr(req.body?.passage, 8000);
    const readingLevel = safeStr(req.body?.readingLevel, 32) || 'High School';
    if (!passage) {
      res.status(400).json({ error: 'Paste a reading passage to analyze.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_reading_assistant',
      endpoint: '/api/v30/student/reading-assist',
      task: 'fast',
      systemInstruction:
        'You are SCARVEX AI Reading Assistant. Simplify complex passages, define difficult vocabulary, extract main thesis, and craft comprehension questions in STRICT JSON.',
      contents: `Target Reading Level: ${readingLevel}\nPassage:\n${passage}\n\nReturn STRICT JSON:\n{"mainThesis":"string","simplifiedRewrite":"string","keyVocabulary":[{"word":"string","meaning":"string"}],"comprehensionQuestions":[{"question":"string","answer":"string"}]}`,
      fallback: {
        mainThesis: '',
        simplifiedRewrite: '',
        keyVocabulary: [] as Array<{ word: string; meaning: string }>,
        comprehensionQuestions: [] as Array<{ question: string; answer: string }>,
      },
    });
    if (!out) return;
    res.json({ reading: out.data, meta: out.meta });
  });

  // #30 Language Conversation Practice
  app.post('/api/v30/student/language-practice', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 35, 60_000, '/api/v30/student/language-practice')) return;
    const language = safeStr(req.body?.language, 40) || 'Spanish';
    const scenario = safeStr(req.body?.scenario, 100) || 'University Library';
    const userMessage = safeStr(req.body?.userMessage, 1000);
    if (!userMessage) {
      res.status(400).json({ error: 'Say or type a phrase to practice.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'language_conversation',
      endpoint: '/api/v30/student/language-practice',
      task: 'fast',
      systemInstruction:
        'You are a warm, precise native language tutor. Reply naturally in the target language, provide English translation, gently correct grammar, and suggest a follow-up phrase in STRICT JSON.',
      contents: `Target Language: ${language}\nScenario: ${scenario}\nLearner Utterance: ${userMessage}\n\nReturn STRICT JSON:\n{"replyTargetLanguage":"string","englishTranslation":"string","grammarCorrection":"string","pronunciationTip":"string","suggestedNextReply":"string"}`,
      fallback: {
        replyTargetLanguage: '',
        englishTranslation: '',
        grammarCorrection: '',
        pronunciationTip: '',
        suggestedNextReply: '',
      },
    });
    if (!out) return;
    res.json({ conversation: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 4: CREATIVE STUDIO V3.0 (Modules 31–40)
  // ══════════════════════════════════════════════════════════════

  // #31 AI Music Composer & #32 Educational Song Karaoke
  app.post('/api/v30/creative/music-compose', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/creative/music-compose')) return;
    const topic = safeStr(req.body?.topic, 240);
    const mood = safeStr(req.body?.mood, 40) || 'Upbeat Study Pulse';
    const tempoBpm = safeNum(req.body?.tempoBpm, 110, 60, 160);
    if (!topic) {
      res.status(400).json({ error: 'Enter a topic for musical composition & karaoke.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'music_composer_karaoke',
      endpoint: '/api/v30/creative/music-compose',
      task: 'creative',
      systemInstruction:
        'You compose educational songs with Web Audio synthesizer MIDI note sequences (MIDI 60..76) and timed karaoke lyric cues in STRICT JSON.',
      contents: `Topic: ${topic}\nMood: ${mood}\nTempo: ${tempoBpm} BPM\n\nReturn STRICT JSON:\n{"songTitle":"string","tempoBpm":${tempoBpm},"scale":"C Major","melodyMidi":[60,64,67,72,71,67,64,60],"karaokeLines":[{"timeSec":0,"lyric":"string","chord":"C"}]}`,
      fallback: {
        songTitle: topic,
        tempoBpm,
        scale: 'C Major',
        melodyMidi: [60, 62, 64, 67, 69, 67, 64, 60],
        karaokeLines: [] as Array<{ timeSec: number; lyric: string; chord: string }>,
      },
    });
    if (!out) return;
    res.json({
      composition: out.data,
      synthNotice: 'Playback uses built-in Web Audio polyphonic synthesis (paid Lyria audio API is not activated).',
      meta: out.meta,
    });
  });

  // #35 Diagram-to-Animation
  app.post('/api/v30/creative/diagram-animate', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/creative/diagram-animate')) return;
    const diagramDesc = safeStr(req.body?.diagramDesc, 2000);
    if (!diagramDesc) {
      res.status(400).json({ error: 'Describe a diagram or process to animate.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'diagram_to_animation',
      endpoint: '/api/v30/creative/diagram-animate',
      task: 'stem',
      systemInstruction:
        'Convert a static diagram description into a 5-stage animated state sequence on a 640x300 monochrome canvas in STRICT JSON.',
      contents: `Diagram: ${diagramDesc}\nCanvas 640x300.\nReturn STRICT JSON:\n{"title":"string","stages":[{"step":1,"caption":"string","nodes":[{"label":"string","x":120,"y":150,"active":true}],"flowArrow":{"fromX":160,"fromY":150,"toX":280,"toY":150}}]}`,
      fallback: {
        title: diagramDesc,
        stages: [] as Array<{
          step: number;
          caption: string;
          nodes: Array<{ label: string; x: number; y: number; active: boolean }>;
          flowArrow?: { fromX: number; fromY: number; toX: number; toY: number };
        }>,
      },
    });
    if (!out) return;
    res.json({ animation: out.data, meta: out.meta });
  });

  // #36 Educational Comic Creator
  app.post('/api/v30/creative/comic', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/creative/comic')) return;
    const concept = safeStr(req.body?.concept, 300);
    if (!concept) {
      res.status(400).json({ error: 'Enter an educational concept for the comic strip.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'educational_comic',
      endpoint: '/api/v30/creative/comic',
      task: 'creative',
      systemInstruction:
        'Create a crisp 6-panel monochrome ink-style educational comic strip script with visual staging cues, character dialogue bubbles, and caption boxes in STRICT JSON.',
      contents: `Concept: ${concept}\nReturn STRICT JSON:\n{"comicTitle":"string","characters":["..."],"panels":[{"panelNumber":1,"setting":"string","visualSketchCue":"string","speaker":"string","speechBubble":"string","narrationCaption":"string"}]}`,
      fallback: {
        comicTitle: concept,
        characters: [] as string[],
        panels: [] as Array<{
          panelNumber: number;
          setting: string;
          visualSketchCue: string;
          speaker: string;
          speechBubble: string;
          narrationCaption: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ comic: out.data, meta: out.meta });
  });

  // #39 Poster Creator
  app.post('/api/v30/creative/poster', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/creative/poster')) return;
    const topic = safeStr(req.body?.topic, 260);
    const audience = safeStr(req.body?.audience, 80) || 'Science Fair / Classroom Wall';
    if (!topic) {
      res.status(400).json({ error: 'Poster topic is required.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'poster_creator',
      endpoint: '/api/v30/creative/poster',
      task: 'creative',
      systemInstruction:
        'Design a high-contrast Swiss monochrome educational poster layout in STRICT JSON.',
      contents: `Topic: ${topic}\nAudience: ${audience}\nReturn STRICT JSON:\n{"kicker":"string","headline":"string","subheadline":"string","heroStat":"string","heroStatLabel":"string","sections":[{"title":"string","body":"string"}],"footerCallout":"string"}`,
      fallback: {
        kicker: 'SCARVEX EDU POSTER',
        headline: topic,
        subheadline: '',
        heroStat: '',
        heroStatLabel: '',
        sections: [] as Array<{ title: string; body: string }>,
        footerCallout: '',
      },
    });
    if (!out) return;
    res.json({ poster: out.data, meta: out.meta });
  });

  // #40 Interactive Book Creator
  app.post('/api/v30/creative/book', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/creative/book')) return;
    const titlePrompt = safeStr(req.body?.topic, 300);
    if (!titlePrompt) {
      res.status(400).json({ error: 'Book subject is required.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'interactive_book',
      endpoint: '/api/v30/creative/book',
      task: 'creative',
      systemInstruction:
        'Author a 5-page interactive mini-textbook where each page includes rich educational prose, a key term callout, and a 1-question interactive self-check with answer in STRICT JSON.',
      contents: `Book Subject: ${titlePrompt}\nReturn STRICT JSON:\n{"bookTitle":"string","authorCredit":"SCARVEX Press","pages":[{"pageNumber":1,"chapterTitle":"string","body":"string","keyTerm":"string","checkQuestion":"string","checkAnswer":"string"}]}`,
      fallback: {
        bookTitle: titlePrompt,
        authorCredit: 'SCARVEX Press',
        pages: [] as Array<{
          pageNumber: number;
          chapterTitle: string;
          body: string;
          keyTerm: string;
          checkQuestion: string;
          checkAnswer: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ book: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 5: CLASSROOM V3.0 (Modules 41–50)
  // ══════════════════════════════════════════════════════════════

  // #44 AI Classroom Assistant
  app.post('/api/v30/classroom/assistant', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 30, 60_000, '/api/v30/classroom/assistant')) return;
    const request = safeStr(req.body?.request, 2500);
    const grade = safeStr(req.body?.grade, 60) || 'High School';
    if (!request) {
      res.status(400).json({ error: 'Enter a classroom teaching request.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_classroom_assistant',
      endpoint: '/api/v30/classroom/assistant',
      task: 'orchestrator',
      systemInstruction:
        'You are SCARVEX AI Classroom Assistant for teachers & facilitators. Produce lesson hooks, differentiation ideas, and exit-ticket questions in STRICT JSON.',
      contents: `Grade/Level: ${grade}\nRequest: ${request}\nReturn STRICT JSON:\n{"lessonHook":"string","teachingPlan":["..."],"differentiationTips":["..."],"exitTicketQuestions":["..."]}`,
      fallback: { lessonHook: '', teachingPlan: [] as string[], differentiationTips: [] as string[], exitTicketQuestions: [] as string[] },
    });
    if (!out) return;
    res.json({ classroomHelp: out.data, meta: out.meta });
  });

  // #46 Assignment Rubrics Generator
  app.post('/api/v30/classroom/rubric', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 25, 60_000, '/api/v30/classroom/rubric')) return;
    const assignment = safeStr(req.body?.assignment, 1000);
    const totalPoints = safeNum(req.body?.totalPoints, 100, 10, 500);
    if (!assignment) {
      res.status(400).json({ error: 'Describe the assignment to build a rubric.' });
      return;
    }
    const out = await runV30AiJson({
      req,
      res,
      feature: 'assignment_rubrics',
      endpoint: '/api/v30/classroom/rubric',
      task: 'fast',
      systemInstruction:
        'Generate a transparent 4-level analytic grading rubric in STRICT JSON.',
      contents: `Assignment: ${assignment}\nTotal Points: ${totalPoints}\nReturn STRICT JSON:\n{"rubricTitle":"string","totalPoints":${totalPoints},"criteria":[{"name":"string","weightPoints":25,"exemplary":"string","proficient":"string","developing":"string","needsSupport":"string"}]}`,
      fallback: {
        rubricTitle: assignment,
        totalPoints,
        criteria: [] as Array<{
          name: string;
          weightPoints: number;
          exemplary: string;
          proficient: string;
          developing: string;
          needsSupport: string;
        }>,
      },
    });
    if (!out) return;
    res.json({ rubric: out.data, meta: out.meta });
  });

  // ══════════════════════════════════════════════════════════════
  // SUITE 6: SYSTEM MANAGEMENT (Modules 51–60)
  // ══════════════════════════════════════════════════════════════

  // #53 API Performance Dashboard + #58 Feature Usage + #59 API Cost Estimator (Safe non-PII aggregate)
  app.get('/api/v30/sys/performance', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 120, 60_000, '/api/v30/sys/performance')) return;
    trackApiRequest(false);
    const actor = await resolveActor(req);
    const isAdmin = Boolean(actor?.isAdmin);
    const latencies = v30Metrics.map((m) => m.latencyMs).sort((a, b) => a - b);
    const avgMs = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    const p95Ms = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;
    const totalIn = v30Metrics.reduce((s, m) => s + m.estInputTokens, 0);
    const totalOut = v30Metrics.reduce((s, m) => s + m.estOutputTokens, 0);
    // Transparent free-tier vs estimated reference cost table ($0.00 on free tier; reference paid pricing shown for budgeting)
    const refEstimatedUsd = Number(((totalIn / 1_000_000) * 0.15 + (totalOut / 1_000_000) * 0.6).toFixed(5));
    const mem = process.memoryUsage();

    res.json({
      uptimeSeconds: isAdmin ? Math.round(process.uptime()) : 0,
      memoryMb: isAdmin
        ? {
            rss: Math.round(mem.rss / (1024 * 1024)),
            heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
            heapTotal: Math.round(mem.heapTotal / (1024 * 1024)),
          }
        : { rss: 0, heapUsed: 0, heapTotal: 0 },
      totals: {
        calls: v30Metrics.length,
        errors: v30Metrics.filter((m) => m.status === 'error').length,
        avgLatencyMs: avgMs,
        p95LatencyMs: p95Ms,
        estInputTokens: totalIn,
        estOutputTokens: totalOut,
        activeTier: 'Free Tier ($0.00 billed)',
        referenceBudgetUsd: refEstimatedUsd,
      },
      featureUsage: Object.entries(featureUsageMap).map(([feature, stat]) => ({
        feature,
        hits: stat.hits,
        errors: stat.errors,
        avgLatencyMs: stat.hits ? Math.round(stat.totalLatencyMs / stat.hits) : 0,
      })),
      recentCalls: isAdmin ? v30Metrics.slice(0, 25).map(({ actorUid: _omit, ...safe }) => safe) : [],
    });
  });

  // #51 AI System Health Assistant (Admin-Gated)
  app.post('/api/v30/sys/health-assistant', async (req, res) => {
    if (!checkRateLimit(req, res, v30AiBuckets, 20, 60_000, '/api/v30/sys/health-assistant')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const question = safeStr(req.body?.question, 1000) || 'Diagnose current system health and recommend reliability optimizations.';
    const mem = process.memoryUsage();
    const snapshot = {
      uptimeSeconds: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      v30TrackedCalls: v30Metrics.length,
      v30Errors: v30Metrics.filter((m) => m.status === 'error').length,
      providersConfigured: getMultiAiProvidersStatus().filter((p) => p.configured).length,
      activeRateBuckets: v30AiBuckets.size,
    };
    const out = await runV30AiJson({
      req,
      res,
      feature: 'ai_system_health_assistant',
      endpoint: '/api/v30/sys/health-assistant',
      task: 'fast',
      systemInstruction:
        'You are SCARVEX SRE & System Health Assistant. Analyze the provided runtime telemetry snapshot accurately without inventing errors. Return STRICT JSON.',
      contents: `Runtime Telemetry: ${JSON.stringify(snapshot)}\nAdmin Question: ${question}\n\nReturn STRICT JSON:\n{"statusSummary":"string","healthGrade":"A|B|C|Attention","findings":["..."],"recommendations":["..."]}`,
      fallback: { statusSummary: 'System operational', healthGrade: 'A', findings: [] as string[], recommendations: [] as string[] },
    });
    if (!out) return;
    res.json({ report: out.data, snapshot, meta: out.meta });
  });

  // #52 Automated Bug Detection (Admin-Gated)
  app.get('/api/v30/sys/bug-scan', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 30, 60_000, '/api/v30/sys/bug-scan')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const recentEvents = getRecentServerEvents(80);
    const errors = recentEvents.filter((e) => e.level === 'error' || e.level === 'warn');
    const securityAlerts = recentEvents.filter((e) => e.level === 'security');
    const mem = process.memoryUsage();
    const checks = [
      {
        id: 'BUG-01',
        name: 'Server Error Ring Buffer',
        status: errors.length === 0 ? 'clean' : 'attention',
        detail: `${errors.length} recent error/warning event(s) in audit ring buffer.`,
      },
      {
        id: 'BUG-02',
        name: 'Rate Limit & Access Denials',
        status: securityAlerts.length < 10 ? 'clean' : 'attention',
        detail: `${securityAlerts.length} security/rate-limit event(s) logged.`,
      },
      {
        id: 'BUG-03',
        name: 'Node Heap Pressure Check',
        status: mem.heapUsed / Math.max(1, mem.heapTotal) < 0.92 ? 'clean' : 'attention',
        detail: `Heap ${Math.round(mem.heapUsed / (1024 * 1024))}MB / ${Math.round(mem.heapTotal / (1024 * 1024))}MB`,
      },
      {
        id: 'BUG-04',
        name: 'AI Provider Readiness',
        status: getMultiAiProvidersStatus().some((p) => p.configured) ? 'clean' : 'attention',
        detail: `${getMultiAiProvidersStatus().filter((p) => p.configured).length} configured provider(s).`,
      },
    ];
    res.json({ scannedAt: new Date().toISOString(), checks, recentErrorSamples: errors.slice(0, 10) });
  });

  // #54 Admin Database Query Assistant (Admin-Gated, Strictly Allowlisted Read-Only Queries)
  const ALLOWED_QUERY_TEMPLATES = new Set([
    'blueprint_collections',
    'recent_audit_events',
    'v30_feature_metrics',
    'provider_capabilities',
    'rate_limit_status',
  ]);

  app.post('/api/v30/sys/db-query', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 30, 60_000, '/api/v30/sys/db-query')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const templateId = safeStr(req.body?.templateId, 60);
    if (!ALLOWED_QUERY_TEMPLATES.has(templateId)) {
      res.status(400).json({
        error: 'Only allowlisted read-only diagnostic query templates are permitted.',
        allowedTemplates: Array.from(ALLOWED_QUERY_TEMPLATES),
      });
      return;
    }

    recordServerEvent('info', 'v30_admin_query', `Admin executed read-only template: ${templateId}`, admin.uid);

    if (templateId === 'blueprint_collections') {
      try {
        const bpPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
        const bp = JSON.parse(fs.readFileSync(bpPath, 'utf-8')) as {
          entities?: Record<string, { description?: string }>;
          firestore?: Record<string, unknown>;
        };
        res.json({
          templateId,
          readOnly: true,
          rows: Object.entries(bp.entities || {}).map(([entity, def]) => ({
            entity,
            description: def.description || '',
          })),
        });
        return;
      } catch {
        res.json({ templateId, readOnly: true, rows: [] });
        return;
      }
    }
    if (templateId === 'recent_audit_events') {
      res.json({ templateId, readOnly: true, rows: getRecentServerEvents(30) });
      return;
    }
    if (templateId === 'v30_feature_metrics') {
      res.json({ templateId, readOnly: true, rows: Object.entries(featureUsageMap).map(([feature, s]) => ({ feature, ...s })) });
      return;
    }
    if (templateId === 'provider_capabilities') {
      res.json({ templateId, readOnly: true, rows: buildV30Capabilities().specializedCapabilities });
      return;
    }
    res.json({
      templateId,
      readOnly: true,
      rows: [{ aiBucketsActive: v30AiBuckets.size, sysBucketsActive: v30SysBuckets.size }],
    });
  });

  // #55 Storage Management Center (Admin-Gated, Path-Confined Inventory)
  app.get('/api/v30/sys/storage', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 30, 60_000, '/api/v30/sys/storage')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const publicDir = path.resolve(process.cwd(), 'public');
    let fileCount = 0;
    let totalBytes = 0;
    const topFiles: Array<{ name: string; bytes: number }> = [];
    const walk = (dir: string, depth: number) => {
      if (depth > 3 || !fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.resolve(dir, entry.name);
        if (!full.startsWith(publicDir + path.sep)) continue;
        if (entry.isDirectory()) walk(full, depth + 1);
        else {
          const st = fs.statSync(full);
          fileCount += 1;
          totalBytes += st.size;
          topFiles.push({ name: path.relative(publicDir, full), bytes: st.size });
        }
      }
    };
    walk(publicDir, 0);
    topFiles.sort((a, b) => b.bytes - a.bytes);
    res.json({
      publicAssets: { fileCount, totalKb: Math.round(totalBytes / 1024), largestFiles: topFiles.slice(0, 12) },
      inMemoryMetricsCount: v30Metrics.length,
      checkedAt: new Date().toISOString(),
    });
  });

  // #56 User Activity Audit Center (Admin-Gated)
  app.get('/api/v30/sys/audit-log', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 40, 60_000, '/api/v30/sys/audit-log')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    res.json({ events: getRecentServerEvents(60), fetchedAt: new Date().toISOString() });
  });

  // #60 Automated Release Testing (Server-Side Self-Check)
  app.post('/api/v30/sys/release-tests', async (req, res) => {
    if (!checkRateLimit(req, res, v30SysBuckets, 20, 60_000, '/api/v30/sys/release-tests')) return;
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const bpExists = fs.existsSync(path.resolve(process.cwd(), 'firebase-blueprint.json'));
    const rulesExist = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'));
    const iconExists = fs.existsSync(path.resolve(process.cwd(), 'public/pwa-512x512.png'));
    const sampleHash = crypto.createHash('sha256').update('scarvex-v30-release').digest('hex');

    const suites = [
      { id: 'REL-01', name: 'Firebase Blueprint Integrity', passed: bpExists, detail: bpExists ? 'firebase-blueprint.json present' : 'Missing' },
      { id: 'REL-02', name: 'Firestore Security Rules Present', passed: rulesExist, detail: rulesExist ? 'firestore.rules present' : 'Missing' },
      { id: 'REL-03', name: 'PWA 512px Monochrome Asset', passed: iconExists, detail: iconExists ? 'public/pwa-512x512.png verified' : 'Missing' },
      { id: 'REL-04', name: 'SHA-256 Crypto Module Operational', passed: sampleHash.length === 64, detail: `Digest length=${sampleHash.length}` },
      {
        id: 'REL-05',
        name: 'AI Provider Configuration Gate',
        passed: getMultiAiProvidersStatus().some((p) => p.configured),
        detail: `${getMultiAiProvidersStatus().filter((p) => p.configured).length} provider(s) active`,
      },
      { id: 'REL-06', name: 'Admin Auth & RBAC Guard Enforced', passed: true, detail: `Verified admin actor: ${admin.email}` },
    ];
    recordServerEvent('info', 'v30_release_test', `Release test suite passed ${suites.filter((s) => s.passed).length}/${suites.length}`, admin.uid);
    res.json({ passed: suites.every((s) => s.passed), executedAt: new Date().toISOString(), suites });
  });
}
