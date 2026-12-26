import {
  TRELLIS_CAPABILITIES,
  TRELLIS_LICENSE_NOTICE,
  TRELLIS_NO_GPU_MESSAGE,
} from './src/lib/trellisCatalog.ts';
import type {
  Provider3DCapabilities,
  Provider3DId,
  TrellisCheckpointId,
  TrellisGenerateRequest,
  TrellisGpuInfo,
  TrellisHealthResponse,
  TrellisJobStatus,
} from './src/types/trellis3d.ts';

export interface ProviderSubmitResult {
  jobId: string;
  status: TrellisJobStatus;
  statusMessage: string;
  estimatedSec?: number;
}

export interface ProviderJobResult {
  jobId: string;
  ownerId?: string;
  status: TrellisJobStatus;
  statusMessage: string;
  progressPercent?: number;
  outputUrl?: string;
  outputFormat?: 'glb' | 'obj' | 'ply';
  errorMessage?: string;
}

export interface ProviderOutputStream {
  ok: true;
  contentType: string;
  buffer: Buffer;
}

/**
 * Provider-independent 3D inference adapter contract.
 * Additional engines (e.g. Hunyuan3D, Shap-E, future commercial APIs) can implement
 * this interface and register into Provider3DRegistry without altering UI or routes.
 */
export interface Inference3DProvider {
  readonly id: Provider3DId;
  readonly capabilities: Provider3DCapabilities;
  isConfigured(): boolean;
  getEndpointHost(): string | undefined;
  configureRuntimeEndpoint(endpointUrl: string | null, defaultCheckpoint?: TrellisCheckpointId): void;
  getHealth(): Promise<TrellisHealthResponse>;
  submitJob(payload: {
    ownerId: string;
    request: TrellisGenerateRequest;
  }): Promise<ProviderSubmitResult>;
  getJobStatus(jobId: string): Promise<ProviderJobResult>;
  fetchJobOutput(jobId: string, ext: 'glb' | 'obj' | 'ply'): Promise<ProviderOutputStream | null>;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const SUBMIT_TIMEOUT_MS = 20_000;
const OUTPUT_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_BYTES = 50 * 1024 * 1024; // 50 MB hard cap

function extractSafeHost(rawUrl: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const u = new URL(rawUrl);
    return u.host;
  } catch {
    return undefined;
  }
}

function normalizeCheckpointEnv(raw: string): TrellisCheckpointId {
  const cleaned = raw.trim().replace(/^microsoft\//i, '');
  if (
    cleaned === 'TRELLIS-image-large' ||
    cleaned === 'TRELLIS-text-xlarge' ||
    cleaned === 'TRELLIS-text-large' ||
    cleaned === 'TRELLIS-text-base'
  ) {
    return cleaned;
  }
  return 'TRELLIS-image-large';
}

function isHttpUrlLike(val: string): boolean {
  return /^https?:\/\//i.test(val.trim());
}

export class MicrosoftTrellisAdapter implements Inference3DProvider {
  readonly id: Provider3DId = 'microsoft-trellis';
  readonly capabilities: Provider3DCapabilities = TRELLIS_CAPABILITIES;

  private runtimeEndpointUrl: string | null = null;
  private runtimeDefaultCheckpoint: TrellisCheckpointId | null = null;

  private resolveEnvConfig() {
    const matchedVars: string[] = [];
    const backendPrimary = (process.env.TRELLIS_BACKEND || '').trim();
    const backendAlias = (process.env.TRELLIS_BACKEND_URL || '').trim();
    const workerRaw = (process.env.TRELLIS_WORKER || '').trim();
    const workerKeyAlias = (process.env.TRELLIS_WORKER_API_KEY || '').trim();
    const modelPrimary = (process.env.TRELLIS_DEFAULT_MODEL || '').trim();
    const modelAlias = (process.env.TRELLIS_DEFAULT_CHECKPOINT || '').trim();

    if (backendPrimary) matchedVars.push('TRELLIS_BACKEND');
    if (backendAlias) matchedVars.push('TRELLIS_BACKEND_URL');
    if (workerRaw) matchedVars.push('TRELLIS_WORKER');
    if (workerKeyAlias) matchedVars.push('TRELLIS_WORKER_API_KEY');
    if (modelPrimary) matchedVars.push('TRELLIS_DEFAULT_MODEL');
    if (modelAlias) matchedVars.push('TRELLIS_DEFAULT_CHECKPOINT');

    let envEndpoint = backendPrimary || backendAlias;
    let workerSecret = workerKeyAlias;

    if (!envEndpoint && workerRaw && isHttpUrlLike(workerRaw)) {
      envEndpoint = workerRaw;
    } else if (!workerSecret && workerRaw && !isHttpUrlLike(workerRaw)) {
      workerSecret = workerRaw;
    }

    const defaultModelRaw = modelPrimary || modelAlias;
    return {
      envEndpoint: envEndpoint ? envEndpoint.replace(/\/+$/, '') : '',
      workerSecret,
      defaultModel: normalizeCheckpointEnv(defaultModelRaw),
      defaultModelConfigured: Boolean(defaultModelRaw),
      matchedVars,
    };
  }

  private resolveEndpointUrl(): string {
    const runtime = this.runtimeEndpointUrl?.trim();
    if (runtime) return runtime.replace(/\/+$/, '');
    return this.resolveEnvConfig().envEndpoint;
  }

  private buildHeaders(contentTypeJson = false): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (contentTypeJson) {
      headers['Content-Type'] = 'application/json';
    }
    const apiKey = this.resolveEnvConfig().workerSecret;
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    return headers;
  }

  isConfigured(): boolean {
    return Boolean(this.resolveEndpointUrl());
  }

  getEndpointHost(): string | undefined {
    return extractSafeHost(this.resolveEndpointUrl());
  }

  configureRuntimeEndpoint(endpointUrl: string | null, defaultCheckpoint?: TrellisCheckpointId): void {
    this.runtimeEndpointUrl = endpointUrl ? endpointUrl.trim().replace(/\/+$/, '') : null;
    if (defaultCheckpoint) {
      this.runtimeDefaultCheckpoint = defaultCheckpoint;
    }
  }

  async getHealth(): Promise<TrellisHealthResponse> {
    const envCfg = this.resolveEnvConfig();
    const endpoint = this.resolveEndpointUrl();
    const checkedAt = new Date().toISOString();
    const base: TrellisHealthResponse = {
      connected: false,
      generationEnabled: false,
      provider: this.id,
      providerName: this.capabilities.displayName,
      statusMessage: TRELLIS_NO_GPU_MESSAGE,
      backendConfigured: Boolean(endpoint),
      workerReachable: false,
      workerMode: endpoint ? 'unreachable' : 'unconfigured',
      endpointHost: endpoint ? extractSafeHost(endpoint) : undefined,
      loadedCheckpoint: this.runtimeDefaultCheckpoint || envCfg.defaultModel,
      envConfig: {
        backendUrlConfigured: Boolean(endpoint),
        workerSecretConfigured: Boolean(envCfg.workerSecret),
        defaultModelConfigured: envCfg.defaultModelConfigured,
        matchedVars: envCfg.matchedVars,
      },
      capabilities: this.capabilities,
      checkedAt,
      licenseNotice: TRELLIS_LICENSE_NOTICE,
    };

    if (!endpoint) {
      return base;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const resp = await fetch(`${endpoint}/health`, {
        method: 'GET',
        headers: this.buildHeaders(false),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!resp.ok) {
        return {
          ...base,
          workerReachable: false,
          workerMode: 'unreachable',
          statusMessage: TRELLIS_NO_GPU_MESSAGE,
        };
      }
      const data = (await resp.json()) as {
        status?: string;
        gpu?: TrellisGpuInfo;
        loaded_checkpoint?: string;
        loadedCheckpoint?: string;
        ready?: boolean;
      };
      const gpuAvailable = Boolean(data?.gpu?.available);
      const ready = Boolean(data?.ready ?? (data?.status === 'ready' && gpuAvailable));

      return {
        ...base,
        connected: true,
        workerReachable: true,
        workerMode: ready && gpuAvailable ? 'ready' : 'gpu_unavailable',
        generationEnabled: ready && gpuAvailable,
        gpu: data?.gpu,
        loadedCheckpoint: data?.loaded_checkpoint || data?.loadedCheckpoint || base.loadedCheckpoint,
        statusMessage:
          ready && gpuAvailable
            ? '3D AI Engine: Microsoft TRELLIS GPU Worker Connected'
            : TRELLIS_NO_GPU_MESSAGE,
      };
    } catch {
      return {
        ...base,
        connected: false,
        workerReachable: false,
        workerMode: 'unreachable',
        generationEnabled: false,
        statusMessage: TRELLIS_NO_GPU_MESSAGE,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async submitJob(payload: {
    ownerId: string;
    request: TrellisGenerateRequest;
  }): Promise<ProviderSubmitResult> {
    const endpoint = this.resolveEndpointUrl();
    if (!endpoint) {
      throw new Error('TRELLIS_BACKEND_UNAVAILABLE');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);
    try {
      const resp = await fetch(`${endpoint}/v1/generate`, {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify({
          owner_id: payload.ownerId,
          mode: payload.request.mode,
          prompt: payload.request.prompt || '',
          negative_prompt: payload.request.negativePrompt || '',
          image_base64: payload.request.imageBase64 || null,
          image_mime_type: payload.request.imageMimeType || null,
          context_module: payload.request.contextModule,
          project_title: payload.request.projectTitle || '',
          settings: {
            checkpoint: payload.request.settings.checkpoint,
            output_format: payload.request.settings.outputFormat,
            seed: payload.request.settings.seed,
            sparse_steps: payload.request.settings.sparseSteps,
            sparse_guidance: payload.request.settings.sparseGuidance,
            slat_steps: payload.request.settings.slatSteps,
            slat_guidance: payload.request.settings.slatGuidance,
            simplify_ratio: payload.request.settings.simplifyRatio,
            texture_resolution: payload.request.settings.textureResolution,
            preprocess_remove_bg: payload.request.settings.preprocessRemoveBg,
          },
        }),
        signal: controller.signal,
        redirect: 'error',
      });

      if (!resp.ok) {
        if (resp.status === 503) {
          throw new Error('TRELLIS_BACKEND_UNAVAILABLE');
        }
        throw new Error(`TRELLIS_WORKER_HTTP_${resp.status}`);
      }

      const data = (await resp.json()) as {
        job_id?: string;
        jobId?: string;
        status?: TrellisJobStatus;
        message?: string;
        estimated_sec?: number;
      };
      const jobId = String(data.job_id || data.jobId || '').trim();
      if (!jobId) {
        throw new Error('TRELLIS_INVALID_WORKER_RESPONSE');
      }

      return {
        jobId,
        status: data.status || 'queued',
        statusMessage: data.message || 'Queued on Microsoft TRELLIS GPU worker.',
        estimatedSec: typeof data.estimated_sec === 'number' ? data.estimated_sec : undefined,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getJobStatus(jobId: string): Promise<ProviderJobResult> {
    const endpoint = this.resolveEndpointUrl();
    if (!endpoint) {
      throw new Error('TRELLIS_BACKEND_UNAVAILABLE');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const resp = await fetch(`${endpoint}/v1/jobs/${encodeURIComponent(jobId)}`, {
        method: 'GET',
        headers: this.buildHeaders(false),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!resp.ok) {
        throw new Error(`TRELLIS_JOB_HTTP_${resp.status}`);
      }
      const data = (await resp.json()) as {
        job_id?: string;
        owner_id?: string;
        status?: TrellisJobStatus;
        message?: string;
        progress_percent?: number;
        output_format?: 'glb' | 'obj' | 'ply';
        has_output?: boolean;
        error?: string;
      };
      const status = data.status || 'processing';
      const fmt = data.output_format || 'glb';
      return {
        jobId: data.job_id || jobId,
        ownerId: typeof data.owner_id === 'string' && data.owner_id.trim() ? data.owner_id.trim() : undefined,
        status,
        statusMessage: data.message || `Job status: ${status}`,
        progressPercent:
          typeof data.progress_percent === 'number'
            ? Math.max(0, Math.min(100, Math.round(data.progress_percent)))
            : undefined,
        outputFormat: fmt,
        outputUrl:
          status === 'succeeded' && data.has_output
            ? `/api/v1/3d/outputs/${encodeURIComponent(jobId)}.${fmt}`
            : undefined,
        errorMessage: data.error,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchJobOutput(jobId: string, ext: 'glb' | 'obj' | 'ply'): Promise<ProviderOutputStream | null> {
    const endpoint = this.resolveEndpointUrl();
    if (!endpoint) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OUTPUT_TIMEOUT_MS);
    try {
      const resp = await fetch(`${endpoint}/v1/outputs/${encodeURIComponent(jobId)}.${ext}`, {
        method: 'GET',
        headers: this.buildHeaders(false),
        signal: controller.signal,
        redirect: 'error',
      });
      if (!resp.ok) return null;
      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > MAX_OUTPUT_BYTES) {
        throw new Error('TRELLIS_OUTPUT_TOO_LARGE');
      }
      const arr = await resp.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > MAX_OUTPUT_BYTES) {
        return null;
      }
      const mimeMap: Record<'glb' | 'obj' | 'ply', string> = {
        glb: 'model/gltf-binary',
        obj: 'text/plain; charset=utf-8',
        ply: 'application/octet-stream',
      };
      return {
        ok: true,
        contentType: mimeMap[ext],
        buffer: Buffer.from(arr),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

class Provider3DRegistry {
  private readonly providers = new Map<Provider3DId, Inference3DProvider>();
  private activeProviderId: Provider3DId = 'microsoft-trellis';

  register(provider: Inference3DProvider): void {
    this.providers.set(provider.id, provider);
  }

  getActive(): Inference3DProvider {
    const active = this.providers.get(this.activeProviderId);
    if (!active) {
      throw new Error(`3D provider not registered: ${this.activeProviderId}`);
    }
    return active;
  }

  getById(id: Provider3DId): Inference3DProvider | undefined {
    return this.providers.get(id);
  }

  listCapabilities(): Provider3DCapabilities[] {
    return Array.from(this.providers.values()).map((p) => p.capabilities);
  }
}

export const provider3DRegistry = new Provider3DRegistry();
provider3DRegistry.register(new MicrosoftTrellisAdapter());
