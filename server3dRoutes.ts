import type { Express, Request, Response } from 'express';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import {
  assertSafePublicUrl,
  getClientIp,
  sanitizeErrorForClient,
  validateBase64Image,
} from './serverSecurity.ts';
import { recordServerEvent } from './serverAdmin.ts';
import { validateStrictObject } from './serverAuthSecurity.ts';
import { provider3DRegistry } from './server3dProvider.ts';
import {
  TRELLIS_CHECKPOINTS,
  TRELLIS_LICENSE_AUDIT,
  TRELLIS_NO_GPU_DETAIL,
  TRELLIS_NO_GPU_MESSAGE,
  sanitizeTrellisSettings,
  validateTrellisPrompt,
} from './src/lib/trellisCatalog.ts';
import type {
  Scarvex3DContextModule,
  TrellisCheckpointId,
  TrellisGenerationMode,
} from './src/types/trellis3d.ts';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;
const ALLOWED_MODULES = new Set<Scarvex3DContextModule>(['edu_ai', 'scarvex_labs', 'scarvex_build']);
const ALLOWED_EXTS = new Set<'glb' | 'obj' | 'ply'>(['glb', 'obj', 'ply']);

const jobOwnerMap = new Map<string, string>();
function rememberJobOwner(jobId: string, ownerId: string): void {
  if (jobOwnerMap.size >= 2000) {
    const firstKey = jobOwnerMap.keys().next().value;
    if (firstKey) jobOwnerMap.delete(firstKey);
  }
  jobOwnerMap.set(jobId, ownerId);
}

const routeRateMap = new Map<string, number[]>();
function enforceRateLimit(req: Request, res: Response, maxPerMin = 30): boolean {
  const key = `${getClientIp(req)}:3d`;
  const now = Date.now();
  const bucket = (routeRateMap.get(key) ?? []).filter((t) => now - t < 60_000);
  if (bucket.length >= maxPerMin) {
    res.setHeader('Retry-After', '15');
    res.status(429).json({ error: 'Too many 3D Engine requests. Please wait a moment and retry.' });
    return false;
  }
  bucket.push(now);
  routeRateMap.set(key, bucket);
  if (routeRateMap.size > 2000) {
    for (const [k, v] of routeRateMap) {
      if (v.every((t) => now - t >= 60_000)) routeRateMap.delete(k);
    }
  }
  return true;
}

async function requireUserAuth(
  req: Request,
  res: Response,
): Promise<{ uid: string; email: string; isAdmin: boolean } | null> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required for 3D AI Engine endpoints.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
  return { uid: verified.uid, email: verified.email, isAdmin: Boolean(verified.isAdmin) };
}

export function register3dEngineRoutes(app: Express): void {
  // 1. Health & real GPU backend readiness check (safe non-sensitive summary)
  app.get('/api/v1/3d/health', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 60)) return;
    try {
      const provider = provider3DRegistry.getActive();
      const health = await provider.getHealth();
      res.status(200).json({
        ...health,
        providers: provider3DRegistry.listCapabilities(),
        checkpoints: TRELLIS_CHECKPOINTS,
      });
    } catch (err) {
      res.status(500).json({
        connected: false,
        generationEnabled: false,
        statusMessage: TRELLIS_NO_GPU_MESSAGE,
        error: sanitizeErrorForClient(err, 'Unable to read 3D AI Engine health.'),
      });
    }
  });

  // 2. Admin-gated GPU worker endpoint connection (strict SSRF protection + live probe)
  app.post('/api/v1/3d/connect', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 15)) return;
    const user = await requireUserAuth(req, res);
    if (!user) return;
    if (!user.isAdmin) {
      recordServerEvent(
        'security',
        'trellis_connect_denied',
        'Non-admin attempted to reconfigure TRELLIS GPU backend URL',
        user.uid,
      );
      res.status(403).json({ error: 'Administrator privileges are required to connect a GPU backend.' });
      return;
    }

    const bodyCheck = validateStrictObject<{
      backendUrl?: string;
      defaultCheckpoint?: string;
    }>(req.body ?? {}, {
      backendUrl: { type: 'string', required: false, maxLength: 512 },
      defaultCheckpoint: {
        type: 'string',
        required: false,
        enum: TRELLIS_CHECKPOINTS.map((c) => c.id),
      },
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({ error: bodyCheck.error, fields: bodyCheck.fields });
      return;
    }

    const rawUrl = bodyCheck.value.backendUrl || '';
    const provider = provider3DRegistry.getActive();

    // Allow clearing runtime override
    if (!rawUrl) {
      provider.configureRuntimeEndpoint(null);
      const health = await provider.getHealth();
      recordServerEvent('info', 'trellis_disconnected', 'Cleared runtime TRELLIS GPU backend endpoint', user.uid);
      res.status(200).json({
        connected: health.connected,
        generationEnabled: health.generationEnabled,
        statusMessage: health.statusMessage,
        health,
      });
      return;
    }

    const allowLocalDev = String(process.env.TRELLIS_ALLOW_LOCAL_WORKER || '').toLowerCase() === 'true';
    const safetyCheck = await assertSafePublicUrl(rawUrl, {
      httpsOnly: !allowLocalDev,
      resolveDns: !allowLocalDev,
    });
    if (!safetyCheck.ok) {
      res.status(400).json({ error: `GPU worker URL rejected: ${safetyCheck.error}` });
      return;
    }

    const requestedCheckpoint = bodyCheck.value.defaultCheckpoint
      ? (bodyCheck.value.defaultCheckpoint as TrellisCheckpointId)
      : undefined;

    // Temporarily probe the worker BEFORE committing the endpoint
    const previousConfigured = provider.isConfigured();
    const probeTarget = safetyCheck.url.origin + safetyCheck.url.pathname.replace(/\/+$/, '');
    provider.configureRuntimeEndpoint(probeTarget, requestedCheckpoint);
    const health = await provider.getHealth();

    if (!health.connected) {
      if (!previousConfigured) {
        provider.configureRuntimeEndpoint(null);
      }
      res.status(503).json({
        connected: false,
        generationEnabled: false,
        statusMessage: TRELLIS_NO_GPU_MESSAGE,
        error: 'Unable to reach a valid Microsoft TRELLIS GPU worker at that URL.',
        health,
      });
      return;
    }

    recordServerEvent(
      'info',
      'trellis_connected',
      `Admin connected TRELLIS worker (${health.endpointHost || 'endpoint'})`,
      user.uid,
    );
    res.status(200).json({
      connected: true,
      generationEnabled: health.generationEnabled,
      statusMessage: health.statusMessage,
      health,
    });
  });

  // 3. Submit Text-to-3D / Image-to-3D generation job (NEVER fakes generation when no GPU backend exists)
  app.post('/api/v1/3d/generate', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 20)) return;
    const user = await requireUserAuth(req, res);
    if (!user) return;

    const rawMode = req.body?.mode;
    const mode: TrellisGenerationMode | null =
      rawMode === 'text_to_3d' || rawMode === 'image_to_3d' ? rawMode : null;
    if (!mode) {
      res.status(400).json({ error: 'Invalid mode. Use "text_to_3d" or "image_to_3d".' });
      return;
    }

    const rawModule = req.body?.contextModule;
    const contextModule: Scarvex3DContextModule = ALLOWED_MODULES.has(rawModule) ? rawModule : 'edu_ai';
    const settings = sanitizeTrellisSettings(req.body?.settings, mode);
    const projectTitle =
      typeof req.body?.projectTitle === 'string'
        ? req.body.projectTitle.trim().slice(0, 120)
        : '';

    let validatedPrompt = '';
    let validatedImage: { base64: string; mimeType: string } | null = null;

    if (mode === 'text_to_3d') {
      const promptCheck = validateTrellisPrompt(req.body?.prompt);
      if (!promptCheck.ok) {
        res.status(400).json({ error: promptCheck.error });
        return;
      }
      validatedPrompt = promptCheck.value;
    } else {
      const imgCheck = validateBase64Image(req.body?.imageBase64, req.body?.imageMimeType, {
        maxBytes: 10 * 1024 * 1024,
        allowGif: false,
      });
      if (!imgCheck.ok) {
        res.status(400).json({ error: imgCheck.error });
        return;
      }
      validatedImage = { base64: imgCheck.base64, mimeType: imgCheck.mimeType };
      if (typeof req.body?.prompt === 'string') {
        validatedPrompt = req.body.prompt.trim().slice(0, 800);
      }
    }

    const provider = provider3DRegistry.getActive();
    const health = await provider.getHealth();
    if (!health.generationEnabled) {
      res.status(503).json({
        status: 'backend_unavailable',
        connected: health.connected,
        generationEnabled: false,
        provider: provider.id,
        statusMessage: TRELLIS_NO_GPU_MESSAGE,
        message: `${TRELLIS_NO_GPU_MESSAGE}. ${TRELLIS_NO_GPU_DETAIL}`,
      });
      return;
    }

    try {
      const submitted = await provider.submitJob({
        ownerId: user.uid,
        request: {
          mode,
          prompt: validatedPrompt,
          negativePrompt:
            typeof req.body?.negativePrompt === 'string'
              ? req.body.negativePrompt.trim().slice(0, 400)
              : undefined,
          imageBase64: validatedImage?.base64,
          imageMimeType: validatedImage?.mimeType,
          settings,
          contextModule,
          projectTitle,
        },
      });
      rememberJobOwner(submitted.jobId, user.uid);
      res.status(202).json({
        jobId: submitted.jobId,
        status: submitted.status,
        provider: provider.id,
        checkpoint: settings.checkpoint,
        outputFormat: settings.outputFormat,
        statusMessage: submitted.statusMessage,
        estimatedSec: submitted.estimatedSec,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'TRELLIS_BACKEND_UNAVAILABLE') {
        res.status(503).json({
          status: 'backend_unavailable',
          generationEnabled: false,
          statusMessage: TRELLIS_NO_GPU_MESSAGE,
          message: `${TRELLIS_NO_GPU_MESSAGE}. ${TRELLIS_NO_GPU_DETAIL}`,
        });
        return;
      }
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Failed to submit job to the TRELLIS GPU worker.'),
      });
    }
  });

  // 4. Poll real job status from connected GPU worker
  app.get('/api/v1/3d/jobs/:job_id', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 60)) return;
    const user = await requireUserAuth(req, res);
    if (!user) return;

    const jobId = String(req.params.job_id || '').trim();
    if (!SAFE_ID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid job identifier.' });
      return;
    }

    const provider = provider3DRegistry.getActive();
    if (!provider.isConfigured()) {
      res.status(503).json({
        status: 'backend_unavailable',
        statusMessage: TRELLIS_NO_GPU_MESSAGE,
        message: 'No GPU backend is connected to retrieve live job status.',
      });
      return;
    }

    try {
      const knownOwner = jobOwnerMap.get(jobId);
      if (knownOwner && knownOwner !== user.uid && !user.isAdmin) {
        res.status(403).json({ error: 'Access denied for this 3D generation job.' });
        return;
      }
      const job = await provider.getJobStatus(jobId);
      if (job.ownerId) {
        rememberJobOwner(jobId, job.ownerId);
        if (job.ownerId !== user.uid && !user.isAdmin) {
          res.status(403).json({ error: 'Access denied for this 3D generation job.' });
          return;
        }
      }
      res.status(200).json({
        jobId: job.jobId,
        status: job.status,
        provider: provider.id,
        statusMessage: job.statusMessage,
        progressPercent: job.progressPercent,
        outputFormat: job.outputFormat,
        outputUrl: job.outputUrl,
        errorMessage: job.errorMessage,
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to read job status from the GPU worker.'),
      });
    }
  });

  // 5. Proxy real generated GLB/OBJ/PLY outputs strictly from the authenticated connected worker
  app.get('/api/v1/3d/outputs/:job_file', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 30)) return;
    const user = await requireUserAuth(req, res);
    if (!user) return;

    const jobFile = String(req.params.job_file || '').trim();
    const match = jobFile.match(/^([a-zA-Z0-9_-]{4,128})\.(glb|obj|ply)$/i);
    if (!match) {
      res.status(400).json({ error: 'Invalid output file identifier.' });
      return;
    }
    const jobId = match[1];
    const ext = match[2].toLowerCase() as 'glb' | 'obj' | 'ply';
    if (!ALLOWED_EXTS.has(ext)) {
      res.status(400).json({ error: 'Unsupported output format.' });
      return;
    }

    const provider = provider3DRegistry.getActive();
    if (!provider.isConfigured()) {
      res.status(503).json({ error: TRELLIS_NO_GPU_MESSAGE });
      return;
    }

    try {
      let knownOwner = jobOwnerMap.get(jobId);
      if (!knownOwner && !user.isAdmin) {
        const job = await provider.getJobStatus(jobId).catch(() => null);
        if (job?.ownerId) {
          knownOwner = job.ownerId;
          rememberJobOwner(jobId, job.ownerId);
        }
      }
      if (!user.isAdmin && (!knownOwner || knownOwner !== user.uid)) {
        res.status(403).json({ error: 'Access denied for this 3D output file.' });
        return;
      }
      const output = await provider.fetchJobOutput(jobId, ext);
      if (!output) {
        res.status(404).json({ error: 'Generated 3D output file is not available.' });
        return;
      }
      res.setHeader('Content-Type', output.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('Content-Disposition', `attachment; filename="trellis-${jobId}.${ext}"`);
      res.status(200).send(output.buffer);
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to download 3D output from GPU worker.'),
      });
    }
  });

  // 6. User-scoped project storage contract & licensing manifest (records live in Firestore under owner-only rules)
  app.get('/api/v1/3d/projects', async (req: Request, res: Response) => {
    if (!enforceRateLimit(req, res, 40)) return;
    const user = await requireUserAuth(req, res);
    if (!user) return;

    const provider = provider3DRegistry.getActive();
    const health = await provider.getHealth();
    res.status(200).json({
      ownerId: user.uid,
      firestoreCollection: `users/${user.uid}/trellis_projects`,
      jobsCollection: `users/${user.uid}/trellis_jobs`,
      storagePrefix: `users/${user.uid}/trellis/`,
      backendConnected: health.connected,
      generationEnabled: health.generationEnabled,
      statusMessage: health.statusMessage,
      checkpoints: TRELLIS_CHECKPOINTS,
      licenseAudit: TRELLIS_LICENSE_AUDIT,
    });
  });
}
