import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';
import { sanitizeErrorForClient } from './serverSecurity.ts';

export const MODEL_PRIMARY = 'gemini-4-hydrogen';
export const MODEL_LIGHTNING = 'gemini-3.5-flash-lite';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  const status =
    (err as { status?: number; code?: number })?.status ??
    (err as { code?: number })?.code;
  return (
    status === 503 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('deadline') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('thinking level')
  );
}

export function cleanGeminiError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  try {
    const start = raw.indexOf('{');
    if (start !== -1) {
      const parsed = JSON.parse(raw.slice(start));
      const inner = parsed?.error?.message || parsed?.message;
      const code = parsed?.error?.code;
      if (typeof inner === 'string' && inner.trim()) {
        if (inner.toLowerCase().includes('high demand') || code === 503) {
          return 'AI servers are experiencing a brief traffic spike. Please retry in a moment.';
        }
        if (code === 429 || inner.toLowerCase().includes('quota')) {
          return 'AI request rate limit reached briefly. Please retry in a few seconds.';
        }
        return sanitizeErrorForClient(inner.trim(), fallback);
      }
    }
  } catch {
    // not JSON
  }
  return sanitizeErrorForClient(raw, fallback);
}

/**
 * Normalizes model config to guarantee zero 400 INVALID_ARGUMENT errors:
 * - Never sends ThinkingLevel.MINIMAL to Gemini 4 models (upgrades to LOW).
 * - Omits redundant ThinkingLevel.MINIMAL on gemini-3.5-flash-lite (already default).
 * - Strips deprecated sampling parameters for Gemini 4 models.
 */
export function buildSafeModelConfig(
  model: string,
  baseConfig?: Record<string, unknown>,
  overrideThinkingLevel?: ThinkingLevel,
): Record<string, unknown> | undefined {
  if (!baseConfig && !overrideThinkingLevel) return undefined;
  const cfg: Record<string, unknown> = { ...(baseConfig ?? {}) };
  const isGemini4 = model.startsWith('gemini-4-');
  const isLite = model === MODEL_LIGHTNING;

  const existingThinking = cfg.thinkingConfig as { thinkingLevel?: ThinkingLevel } | undefined;
  let level = overrideThinkingLevel ?? existingThinking?.thinkingLevel;

  if (isGemini4) {
    if (level === ThinkingLevel.MINIMAL) {
      level = ThinkingLevel.LOW;
    }
    // Strip unsupported Gemini 4 fields if ever present
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
    if (cfg.thinkingConfig && typeof cfg.thinkingConfig === 'object') {
      const tc = { ...(cfg.thinkingConfig as Record<string, unknown>) };
      delete tc.thinkingBudget;
      cfg.thinkingConfig = tc;
    }
    if (level) {
      cfg.thinkingConfig = { ...(cfg.thinkingConfig as Record<string, unknown> | undefined), thinkingLevel: level };
    }
  } else if (isLite) {
    if (!level || level === ThinkingLevel.MINIMAL) {
      delete cfg.thinkingConfig;
    } else {
      cfg.thinkingConfig = { thinkingLevel: level };
    }
  }

  return Object.keys(cfg).length > 0 ? cfg : undefined;
}

/**
 * Resilient wrapper around ai.models.generateContent with automatic 503/429
 * failover between gemini-4-hydrogen and gemini-3.5-flash-lite, plus strict
 * ThinkingLevel safety so ThinkingLevel.MINIMAL is never sent to Gemini 4.
 */
const modelCooldownUntil = new Map<string, number>();

async function withAiTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model) || 0;
  return Date.now() < until;
}

function markModelCooldown(model: string, err: unknown): void {
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 429 || raw.includes('429') || raw.includes('resource_exhausted') || raw.includes('quota')) {
    modelCooldownUntil.set(model, Date.now() + 5 * 60_000);
  } else if (raw.includes('timeout')) {
    modelCooldownUntil.set(model, Date.now() + 60_000);
  }
}

export async function generateContentResilient(
  ai: GoogleGenAI,
  params: {
    model?: string;
    contents: unknown;
    config?: Record<string, unknown>;
  },
): Promise<GenerateContentResponse> {
  const primaryModel = params.model || MODEL_PRIMARY;
  const hasTools = Boolean(params.config && Array.isArray(params.config.tools) && params.config.tools.length > 0);
  const preferLite = !hasTools && isModelCoolingDown(primaryModel);

  // If tools like urlContext/googleSearch are attached, keep attempts on MODEL_PRIMARY
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; waitMs: number }> = hasTools
    ? [
        { model: primaryModel, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
        { model: primaryModel, thinkingLevel: ThinkingLevel.LOW, waitMs: 450 },
      ]
    : preferLite
      ? [
          { model: MODEL_LIGHTNING, thinkingLevel: undefined, waitMs: 0 },
          { model: primaryModel, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
          { model: MODEL_LIGHTNING, thinkingLevel: undefined, waitMs: 400 },
        ]
      : [
          { model: primaryModel, thinkingLevel: ThinkingLevel.LOW, waitMs: 0 },
          { model: MODEL_LIGHTNING, thinkingLevel: undefined, waitMs: 0 },
          { model: MODEL_LIGHTNING, thinkingLevel: undefined, waitMs: 500 },
        ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    if (attempt.waitMs > 0) await delay(attempt.waitMs);
    try {
      const safeConfig = buildSafeModelConfig(attempt.model, params.config, attempt.thinkingLevel);
      const resp = await withAiTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents: params.contents as never,
          ...(safeConfig ? { config: safeConfig as never } : {}),
        }),
        attempt.model === MODEL_LIGHTNING ? 12_000 : 9_000,
        attempt.model,
      );
      if ((resp.text ?? '').trim().length > 0) {
        return resp;
      }
      throw new Error('Empty response received from AI model.');
    } catch (err) {
      lastErr = err;
      markModelCooldown(attempt.model, err);
      if (!isTransientGeminiError(err)) {
        throw err;
      }
      const errStatus =
        (err as { status?: number; code?: number })?.status ??
        (err as { code?: number })?.code ??
        'transient';
      console.info(`[AI Resilient Failover] ${attempt.model} (${errStatus}), trying next fallback...`);
    }
  }

  throw lastErr ?? new Error('AI service is temporarily busy. Please retry.');
}

export type AiTaskProfile =
  | 'orchestrator'
  | 'reasoning'
  | 'stem'
  | 'multimodal'
  | 'fast'
  | 'creative';

export type AiProviderPreference =
  | 'auto'
  | 'gemini_primary'
  | 'gemini_fast'
  | 'openai'
  | 'openrouter';

export interface MultiAiProviderInfo {
  id: Exclude<AiProviderPreference, 'auto'>;
  name: string;
  model: string;
  role: string;
  configured: boolean;
  supportsVision: boolean;
}

export function getMultiAiProvidersStatus(): MultiAiProviderInfo[] {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const hasOpenAi = Boolean((process.env.OPENAI_API_KEY || '').trim());
  const hasOpenRouter = Boolean((process.env.OPENROUTER_API_KEY || '').trim());
  return [
    {
      id: 'gemini_primary',
      name: 'SCARVEX Core Engine (Gemini 4 Hydrogen)',
      model: MODEL_PRIMARY,
      role: 'Deep STEM reasoning, multi-agent orchestration, vision OCR & synthesis',
      configured: hasGemini,
      supportsVision: true,
    },
    {
      id: 'gemini_fast',
      name: 'SCARVEX Rapid Engine (Gemini 3.5 Flash Lite)',
      model: MODEL_LIGHTNING,
      role: 'Low-latency vocabulary, flashcards, deadline parsing & schedules',
      configured: hasGemini,
      supportsVision: true,
    },
    {
      id: 'openai',
      name: 'OpenAI Server Connector',
      model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      role: 'Optional server-side failover & text reasoning provider',
      configured: hasOpenAi,
      supportsVision: false,
    },
    {
      id: 'openrouter',
      name: 'OpenRouter Multi-Model Gateway',
      model: (process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash').trim(),
      role: 'Optional multi-provider server failover gateway',
      configured: hasOpenRouter,
      supportsVision: false,
    },
  ];
}

async function callOpenAiCompatibleProvider(params: {
  url: string;
  apiKey: string;
  model: string;
  systemInstruction?: string;
  prompt: string;
  expectJson?: boolean;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 28_000);
  try {
    const messages: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    messages.push({ role: 'user', content: params.prompt });

    const body: Record<string, unknown> = {
      model: params.model,
      messages,
    };
    if (params.expectJson) {
      body.response_format = { type: 'json_object' };
    }

    const resp = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Provider HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data?.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('Empty response from secondary AI provider');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export interface RoutedAiResult {
  text: string;
  providerId: string;
  providerLabel: string;
  model: string;
  latencyMs: number;
}

/**
 * Multi-AI Brain Router: automatically picks the optimal engine based on task profile
 * and configured providers, with resilient failover across Gemini + optional server providers.
 */
export async function routeAiRequest(
  ai: GoogleGenAI | null,
  params: {
    task: AiTaskProfile;
    preferredProvider?: AiProviderPreference;
    contents: unknown;
    plainPromptForFallback?: string;
    systemInstruction?: string;
    expectJson?: boolean;
    thinkingLevel?: ThinkingLevel;
  },
): Promise<RoutedAiResult> {
  const started = Date.now();
  const pref = params.preferredProvider || 'auto';
  const isMultimodal = params.task === 'multimodal';
  const openAiKey = (process.env.OPENAI_API_KEY || '').trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();

  const plan: Array<Exclude<AiProviderPreference, 'auto'>> = [];
  if (pref !== 'auto') {
    plan.push(pref);
  } else if (params.task === 'fast') {
    plan.push('gemini_fast', 'gemini_primary');
  } else {
    plan.push('gemini_primary', 'gemini_fast');
  }
  if (!plan.includes('gemini_primary')) plan.push('gemini_primary');
  if (!plan.includes('gemini_fast')) plan.push('gemini_fast');
  if (!isMultimodal && openAiKey && !plan.includes('openai')) plan.push('openai');
  if (!isMultimodal && openRouterKey && !plan.includes('openrouter')) plan.push('openrouter');

  const baseConfig: Record<string, unknown> = {};
  if (params.systemInstruction) baseConfig.systemInstruction = params.systemInstruction;
  if (params.expectJson) baseConfig.responseMimeType = 'application/json';
  if (params.thinkingLevel) {
    baseConfig.thinkingConfig = { thinkingLevel: params.thinkingLevel };
  }

  let lastError: unknown = null;
  for (const target of plan) {
    try {
      if ((target === 'gemini_primary' || target === 'gemini_fast') && ai) {
        const model = target === 'gemini_primary' ? MODEL_PRIMARY : MODEL_LIGHTNING;
        const safeConfig = buildSafeModelConfig(
          model,
          baseConfig,
          target === 'gemini_primary' ? params.thinkingLevel ?? ThinkingLevel.LOW : undefined,
        );
        const resp = await ai.models.generateContent({
          model,
          contents: params.contents as never,
          ...(safeConfig ? { config: safeConfig as never } : {}),
        });
        const text = (resp.text ?? '').trim();
        if (!text) throw new Error('Empty AI response');
        return {
          text,
          providerId: target,
          providerLabel:
            target === 'gemini_primary'
              ? 'SCARVEX Core (Gemini 4 Hydrogen)'
              : 'SCARVEX Rapid (Gemini 3.5 Flash Lite)',
          model,
          latencyMs: Date.now() - started,
        };
      }

      if (target === 'openai' && openAiKey && !isMultimodal) {
        const model = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
        const promptStr =
          params.plainPromptForFallback ||
          (typeof params.contents === 'string' ? params.contents : JSON.stringify(params.contents));
        const text = await callOpenAiCompatibleProvider({
          url: 'https://api.openai.com/v1/chat/completions',
          apiKey: openAiKey,
          model,
          systemInstruction: params.systemInstruction,
          prompt: promptStr,
          expectJson: params.expectJson,
        });
        return {
          text,
          providerId: 'openai',
          providerLabel: `OpenAI (${model})`,
          model,
          latencyMs: Date.now() - started,
        };
      }

      if (target === 'openrouter' && openRouterKey && !isMultimodal) {
        const model = (process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash').trim();
        const promptStr =
          params.plainPromptForFallback ||
          (typeof params.contents === 'string' ? params.contents : JSON.stringify(params.contents));
        const text = await callOpenAiCompatibleProvider({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: openRouterKey,
          model,
          systemInstruction: params.systemInstruction,
          prompt: promptStr,
          expectJson: params.expectJson,
        });
        return {
          text,
          providerId: 'openrouter',
          providerLabel: `OpenRouter (${model})`,
          model,
          latencyMs: Date.now() - started,
        };
      }
    } catch (err) {
      lastError = err;
      console.warn(`[Multi-AI Router] ${target} failed, failing over...`, err instanceof Error ? err.message : String(err));
    }
  }

  throw lastError ?? new Error('No configured AI provider is currently available.');
}

export function parseAiJsonSafe<T>(raw: string, fallback: T): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf('{');
    const endObj = cleaned.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(cleaned.slice(startObj, endObj + 1)) as T;
      } catch {
        // ignore
      }
    }
    const startArr = cleaned.indexOf('[');
    const endArr = cleaned.lastIndexOf(']');
    if (startArr !== -1 && endArr > startArr) {
      try {
        return JSON.parse(cleaned.slice(startArr, endArr + 1)) as T;
      } catch {
        // ignore
      }
    }
    return fallback;
  }
}

