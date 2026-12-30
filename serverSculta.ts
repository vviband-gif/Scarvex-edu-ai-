import type express from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  loadSculta,
  type ScultaEngine,
  type ScultaExportFormat,
  type ScultaLintReport,
  type ScultaObservation,
  type ScultaUnit,
  type ScultaView,
} from 'sculta-3d';
import { sanitizeErrorForClient } from './serverSecurity.ts';
import { trackApiRequest, trackRateLimitBlock } from './serverAdmin.ts';

const ALLOWED_UNITS = new Set<ScultaUnit>(['m', 'cm', 'mm', 'um', 'in', 'ft']);
const ALLOWED_VIEWS = new Set<ScultaView>(['quad', 'front', 'back', 'right', 'left', 'top', 'iso']);
const ALLOWED_MODES = new Set(['shaded', 'section', 'wire', 'scale']);
const ALLOWED_FORMATS: Record<
  Exclude<ScultaExportFormat, 'stp'>,
  { ext: string; mime: string; label: string }
> = {
  glb: { ext: 'glb', mime: 'model/gltf-binary', label: 'GLB (3D Scene)' },
  step: { ext: 'step', mime: 'application/step', label: 'STEP (CAD AP214)' },
  '3mf': { ext: '3mf', mime: 'model/3mf', label: '3MF (3D Printing)' },
  stl: { ext: 'stl', mime: 'model/stl', label: 'STL (Mesh Print)' },
  obj: { ext: 'obj', mime: 'text/plain; charset=utf-8', label: 'OBJ (Universal)' },
  svg: { ext: 'svg', mime: 'image/svg+xml; charset=utf-8', label: 'SVG (Blueprint)' },
  png: { ext: 'png', mime: 'image/png', label: 'PNG (Studio Render)' },
};

const MAX_SCRIPT_CHARS = 24_000;
const MAX_PROMPT_CHARS = 1_200;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_EVAL_PER_MIN = 40;
const RATE_MAX_AI_PER_MIN = 16;

const evalRateBuckets = new Map<string, number[]>();
const aiRateBuckets = new Map<string, number[]>();

function checkRateLimit(bucketMap: Map<string, number[]>, key: string, maxPerMin: number, tag: string): boolean {
  const now = Date.now();
  const prev = (bucketMap.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= maxPerMin) {
    bucketMap.set(key, prev);
    trackRateLimitBlock(tag);
    return false;
  }
  prev.push(now);
  bucketMap.set(key, prev);
  if (bucketMap.size > 4000) {
    for (const [k, v] of bucketMap) {
      if (v.length === 0 || now - v[v.length - 1] > RATE_WINDOW_MS * 2) {
        bucketMap.delete(k);
      }
    }
  }
  return true;
}

function getActorIp(req: express.Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function safeUnit(raw: unknown): ScultaUnit {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : 'mm';
  return ALLOWED_UNITS.has(s as ScultaUnit) ? (s as ScultaUnit) : 'mm';
}

function safeView(raw: unknown): ScultaView {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : 'quad';
  return ALLOWED_VIEWS.has(s as ScultaView) ? (s as ScultaView) : 'quad';
}

function safeMode(raw: unknown): 'shaded' | 'section' | 'wire' | 'scale' {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : 'shaded';
  return (ALLOWED_MODES.has(s) ? s : 'shaded') as 'shaded' | 'section' | 'wire' | 'scale';
}

function safeSize(raw: unknown, fallback = 512): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(256, Math.min(1024, Math.round(n)));
}

function safeFilename(raw: unknown, ext: string): string {
  const base =
    typeof raw === 'string'
      ? raw
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48)
      : '';
  return `${base || 'scarvex_sculta_part'}.${ext}`;
}

let cachedScultaEnginePromise: Promise<ScultaEngine> | null = null;
function getScultaEngine(): Promise<ScultaEngine> {
  if (!cachedScultaEnginePromise) {
    cachedScultaEnginePromise = loadSculta();
  }
  return cachedScultaEnginePromise;
}

let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function stripCodeFences(raw: string): string {
  return String(raw ?? '')
    .replace(/^```(?:sculta|python|txt|text|pipe)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

const SCULTA_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-hydrogen'] as const;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateScultaCodeWithGemini(opts: {
  spec: string;
  prompt: string;
  unit: ScultaUnit;
  currentCode?: string;
  errorContext?: string;
}): Promise<{ code: string; model: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const systemInstruction = [
    'You are a parametric CAD engineer writing Sculta-Pipe code for sculta-3d v0.6.0.',
    'Output ONLY raw executable Sculta-Pipe code. NO markdown fences, NO explanations, NO prose.',
    'Syntax rules:',
    '- Primitives: box(x, y, z), cyl(r, h), pipe(r_out, r_in, h), gear(z, m=1.8, h=10, bore=6), sphere(r).',
    '- Pipes/transforms: | shell(2.5, open_top=true), | bevel("vertical", 3, 2), | bevel("outer_rim", 0.8, 2), | cut(shape, at=[(x,y,z), ...]), | add(shape, at=(x,y,z)), | move((x,y,z)).',
    '- Always apply realistic PBR materials: | mat("name", color=(r,g,b), metallic=0.88, roughness=0.25) with 0..1 floats.',
    '- When creating multi-part assemblies (2–5 parts), give each part its own contrasting material (e.g. steel, bronze, copper, titanium, anodized_navy, brass) and place parts flush or slightly clear.',
    '- Never put bevel before shell. Keep geometry watertight and modest (<50k tris).',
    'Verified examples:',
    'gear_ring = gear(24, m=1.8, h=10, bore=9) | mat("steel", color=(0.76,0.79,0.84), metallic=0.92, roughness=0.22)',
    'hub = pipe(9, 4, 15) | bevel("outer_rim", 0.8, 2) | mat("bronze", color=(0.82,0.62,0.34), metallic=0.9, roughness=0.28)',
    'flange = pipe(26, 10, 7) | cut(cyl(2.3, 12), at=[(19,0,0),(9.5,16.45,0),(-9.5,16.45,0),(-19,0,0),(-9.5,-16.45,0),(9.5,-16.45,0)]) | mat("titanium", color=(0.66,0.69,0.74), metallic=0.92, roughness=0.24)',
    'riser = pipe(15, 10, 28) | move((0,0,17.55)) | mat("copper", color=(0.82,0.48,0.30), metallic=0.94, roughness=0.22)',
    'housing = box(72, 48, 22) | shell(2.8, open_top=true) | cut(cyl(2.2, 26), at=[(-29,-17,0),(29,-17,0),(-29,17,0),(29,17,0)]) | mat("anodized_navy", color=(0.15,0.22,0.32), metallic=0.8, roughness=0.3)',
  ].join('\n');

  const parts: string[] = [`Unit: ${opts.unit}`, `Request: ${opts.prompt}`];
  if (opts.currentCode && opts.currentCode.trim()) {
    parts.push(`Existing script to refine:\n${opts.currentCode.trim()}`);
  }
  if (opts.errorContext && opts.errorContext.trim()) {
    parts.push(`Previous attempt failed in sculta-3d:\n${opts.errorContext.trim()}\nReturn the fixed code only.`);
  }
  const userInput = parts.join('\n\n');

  let lastErr: unknown = null;
  for (const model of SCULTA_MODELS) {
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: userInput,
          config: {
            systemInstruction,
            maxOutputTokens: 768,
            ...(model.startsWith('gemini-4-') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          },
        }),
        12_000,
        `sculta_${model}`,
      );
      const text = stripCodeFences((response.text ?? '').trim());
      if (text) {
        return { code: text, model };
      }
      lastErr = new Error(`Empty response from ${model}.`);
    } catch (err) {
      lastErr = err;
      const code = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
      console.info(`[Sculta AI Failover] ${model} (${code || 'retry'}), trying next model...`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to generate Sculta-Pipe script.');
}

interface EvaluatePayload {
  observation: ScultaObservation;
  lint: ScultaLintReport;
  glbBase64?: string;
  pngBase64?: string;
  svgBase64?: string;
}

const evalCache = new Map<string, EvaluatePayload>();
const MAX_EVAL_CACHE = 64;

async function runScultaEvaluation(opts: {
  code: string;
  unit: ScultaUnit;
  strict: boolean;
  view: ScultaView;
  mode: 'shaded' | 'section' | 'wire' | 'scale';
  size: number;
  includeGlb: boolean;
  includePng: boolean;
  includeSvg: boolean;
}): Promise<EvaluatePayload> {
  const cacheKey = `${opts.unit}|${opts.strict ? 1 : 0}|${opts.view}|${opts.mode}|${opts.size}|${opts.includeGlb ? 1 : 0}|${opts.includePng ? 1 : 0}|${opts.includeSvg ? 1 : 0}|${opts.code}`;
  const cached = evalCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const engine = await getScultaEngine();
  const session = engine.createSession();
  try {
    session.setUnit(opts.unit);
    const observation = session.eval(opts.code, { strict: opts.strict, unit: opts.unit });
    const lint = session.lint({ profile: 'general' });

    const payload: EvaluatePayload = { observation, lint };
    const hasParts = Object.keys(observation.parts || {}).length > 0;
    if (hasParts) {
      if (opts.includeGlb) {
        const glb = session.exportSceneBytes('glb');
        payload.glbBase64 = Buffer.from(glb).toString('base64');
      }
      if (opts.includePng) {
        const png = session.exportViewPngBytes({
          size: opts.size,
          view: opts.view,
          mode: opts.mode,
          scene: true,
          labels: true,
        });
        payload.pngBase64 = Buffer.from(png).toString('base64');
      }
      if (opts.includeSvg) {
        const svg = session.exportSceneSvg();
        payload.svgBase64 = Buffer.from(svg, 'utf8').toString('base64');
      }
    }
    if (hasParts && !opts.includePng) {
      evalCache.set(cacheKey, payload);
      if (evalCache.size > MAX_EVAL_CACHE) {
        const firstKey = evalCache.keys().next().value;
        if (firstKey) evalCache.delete(firstKey);
      }
    }
    return payload;
  } finally {
    session.free();
  }
}

export function registerScultaRoutes(app: express.Express): void {
  app.get('/api/sculta/status', async (_req, res) => {
    try {
      await getScultaEngine();
      res.json({
        available: true,
        engine: 'sculta-3d',
        version: '0.6.0',
        aiConfigured: Boolean(getGeminiClient()),
        units: Array.from(ALLOWED_UNITS),
        views: Array.from(ALLOWED_VIEWS),
        modes: Array.from(ALLOWED_MODES),
        formats: Object.entries(ALLOWED_FORMATS).map(([id, meta]) => ({ id, ...meta })),
      });
    } catch (err) {
      res.status(503).json({
        available: false,
        error: sanitizeErrorForClient(err, 'Sculta WASM engine unavailable.'),
      });
    }
  });

  app.post('/api/sculta/eval', async (req, res) => {
    trackApiRequest(false);
    const ip = getActorIp(req);
    if (!checkRateLimit(evalRateBuckets, ip, RATE_MAX_EVAL_PER_MIN, 'sculta_eval')) {
      res.status(429).json({ error: 'Too many CAD evaluations. Please wait a moment.' });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) {
      res.status(400).json({ error: 'Provide a Sculta-Pipe script to evaluate.' });
      return;
    }
    if (code.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: `Script exceeds ${MAX_SCRIPT_CHARS} character limit.` });
      return;
    }

    const unit = safeUnit(req.body?.unit);
    const strict = req.body?.strict !== false;
    const view = safeView(req.body?.view);
    const mode = safeMode(req.body?.mode);
    const size = safeSize(req.body?.size, 512);
    const includeGlb = req.body?.includeGlb !== false;
    const includePng = req.body?.includePng !== false;
    const includeSvg = req.body?.includeSvg === true;

    try {
      const result = await runScultaEvaluation({
        code,
        unit,
        strict,
        view,
        mode,
        size,
        includeGlb,
        includePng,
        includeSvg,
      });
      res.json({
        ok: true,
        code,
        unit,
        strict,
        view,
        mode,
        ...result,
      });
    } catch (err) {
      const message = sanitizeErrorForClient(err, 'Sculta evaluation failed.');
      res.status(422).json({ ok: false, error: message });
    }
  });

  app.post('/api/sculta/generate', async (req, res) => {
    trackApiRequest(true);
    const ip = getActorIp(req);
    if (!checkRateLimit(aiRateBuckets, ip, RATE_MAX_AI_PER_MIN, 'sculta_ai')) {
      res.status(429).json({ error: 'Rate limit reached for AI CAD generation. Please wait a moment.' });
      return;
    }

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (prompt.length < 4) {
      res.status(400).json({ error: 'Describe the 3D CAD part you want to create (at least 4 characters).' });
      return;
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
      res.status(400).json({ error: `Prompt exceeds ${MAX_PROMPT_CHARS} characters.` });
      return;
    }

    const currentCode =
      typeof req.body?.currentCode === 'string' ? req.body.currentCode.trim().slice(0, MAX_SCRIPT_CHARS) : '';
    const unit = safeUnit(req.body?.unit);
    const view = safeView(req.body?.view);
    const mode = safeMode(req.body?.mode);
    const strict = req.body?.strict !== false;

    try {
      const engine = await getScultaEngine();
      const spec = engine.spec();

      let generated = await generateScultaCodeWithGemini({
        spec,
        prompt,
        unit,
        currentCode: currentCode || undefined,
      });

      let repaired = false;
      try {
        const result = await runScultaEvaluation({
          code: generated.code,
          unit,
          strict,
          view,
          mode,
          size: 512,
          includeGlb: true,
          includePng: true,
          includeSvg: true,
        });
        res.json({
          ok: true,
          code: generated.code,
          model: generated.model,
          repaired,
          unit,
          strict,
          view,
          mode,
          ...result,
        });
        return;
      } catch (firstErr) {
        const errMsg = sanitizeErrorForClient(firstErr, 'Syntax or manifold validation error.');
        generated = await generateScultaCodeWithGemini({
          spec,
          prompt,
          unit,
          currentCode: generated.code,
          errorContext: errMsg,
        });
        repaired = true;
        const result = await runScultaEvaluation({
          code: generated.code,
          unit,
          strict: false,
          view,
          mode,
          size: 512,
          includeGlb: true,
          includePng: true,
          includeSvg: true,
        });
        res.json({
          ok: true,
          code: generated.code,
          model: generated.model,
          repaired,
          unit,
          strict: false,
          view,
          mode,
          ...result,
        });
      }
    } catch (err) {
      const message = sanitizeErrorForClient(err, 'Failed to generate a valid Sculta CAD model.');
      res.status(422).json({ ok: false, error: message });
    }
  });

  app.post('/api/sculta/export', async (req, res) => {
    trackApiRequest(false);
    const ip = getActorIp(req);
    if (!checkRateLimit(evalRateBuckets, ip, RATE_MAX_EVAL_PER_MIN, 'sculta_export')) {
      res.status(429).json({ error: 'Too many exports. Please wait a moment.' });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code || code.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: 'Provide a valid Sculta-Pipe script to export.' });
      return;
    }

    const rawFmt = typeof req.body?.format === 'string' ? req.body.format.trim().toLowerCase() : 'glb';
    const fmt = (rawFmt === 'stp' ? 'step' : rawFmt) as Exclude<ScultaExportFormat, 'stp'>;
    const meta = ALLOWED_FORMATS[fmt];
    if (!meta) {
      res.status(400).json({ error: 'Unsupported export format.' });
      return;
    }

    const unit = safeUnit(req.body?.unit);
    const strict = req.body?.strict === true;
    const view = safeView(req.body?.view);
    const mode = safeMode(req.body?.mode);
    const size = safeSize(req.body?.size, 768);
    const filename = safeFilename(req.body?.filename, meta.ext);

    const engine = await getScultaEngine();
    const session = engine.createSession();
    try {
      session.setUnit(unit);
      const obs = session.eval(code, { strict, unit });
      if (!Object.keys(obs.parts || {}).length) {
        res.status(422).json({ error: 'Script produced no exportable geometry.' });
        return;
      }

      let bytes: Buffer;
      if (fmt === 'svg') {
        bytes = Buffer.from(session.exportSceneSvg(), 'utf8');
      } else if (fmt === 'png') {
        bytes = Buffer.from(
          session.exportViewPngBytes({ size, view, mode, scene: true, labels: true }),
        );
      } else {
        bytes = Buffer.from(session.exportSceneBytes(fmt));
      }

      res.setHeader('Content-Type', meta.mime);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(bytes);
    } catch (err) {
      const message = sanitizeErrorForClient(err, 'Failed to export CAD file.');
      res.status(422).json({ error: message });
    } finally {
      session.free();
    }
  });
}
