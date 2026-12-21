import path from 'node:path';
import type express from 'express';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { runServerSeoAudit, submitUrlsToIndexNow } from './serverSeo.ts';

export interface ServerAuditEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  actorUid?: string;
}

const MAX_AUDIT_ENTRIES = 150;
const auditRingBuffer: ServerAuditEntry[] = [];
let totalApiRequests = 0;
let totalAiRequests = 0;
let totalRateLimited = 0;
let totalErrors = 0;

export function recordServerEvent(
  level: ServerAuditEntry['level'],
  category: string,
  message: string,
  actorUid?: string,
): void {
  const entry: ServerAuditEntry = {
    id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    level,
    category: category.slice(0, 40),
    message: message.slice(0, 320),
    ...(actorUid ? { actorUid: actorUid.slice(0, 64) } : {}),
  };
  auditRingBuffer.unshift(entry);
  if (auditRingBuffer.length > MAX_AUDIT_ENTRIES) {
    auditRingBuffer.length = MAX_AUDIT_ENTRIES;
  }
  if (level === 'error') totalErrors += 1;
}

export function trackApiRequest(isAiRoute: boolean): void {
  totalApiRequests += 1;
  if (isAiRoute) totalAiRequests += 1;
}

export function trackRateLimitBlock(route: string): void {
  totalRateLimited += 1;
  recordServerEvent('security', 'rate_limit', `Rate limit enforced on ${route}`);
}

export function getRecentServerEvents(limitCount = 60): ServerAuditEntry[] {
  const safeLimit = Math.max(1, Math.min(MAX_AUDIT_ENTRIES, Math.round(limitCount)));
  return auditRingBuffer.slice(0, safeLimit);
}

interface AdminRouteDeps {
  getCacheStats: () => { entries: number; maxEntries: number; ttlMs: number };
  clearResponseCache: () => number;
  getConnectRuntimeStats: () => {
    activeRooms: number;
    activeClassroomPeers: number;
    onlineUsers: number;
    uploadedFilesCount: number;
    uploadedTotalBytes: number;
  };
  models: { primary: string; lightning: string };
}

async function requireAdminAuth(
  req: express.Request,
  res: express.Response,
): Promise<{ uid: string; email: string; name: string } | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required for admin endpoints.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
  if (!verified.isAdmin) {
    recordServerEvent(
      'security',
      'admin_access_denied',
      `Non-admin user attempted to access ${req.path}`,
      verified.uid,
    );
    res.status(403).json({ error: 'Administrator privileges required.' });
    return null;
  }
  return { uid: verified.uid, email: verified.email, name: verified.name };
}

export function registerAdminRoutes(app: express.Express, deps: AdminRouteDeps): void {
  // Strictly admin-gated system health, provider connectivity, and runtime telemetry
  app.get('/api/admin/overview', async (req, res) => {
    const admin = await requireAdminAuth(req, res);
    if (!admin) return;

    const mem = process.memoryUsage();
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    const musicExternalConfigured = Boolean(
      process.env.MUSIC_API_URL?.trim() && process.env.MUSIC_API_KEY?.trim(),
    );
    const turnConfigured = Boolean(process.env.TURN_URL?.trim());
    const turnEphemeralConfigured = Boolean(
      process.env.TURN_URL?.trim() && process.env.TURN_SECRET?.trim(),
    );
    const livekitConfigured = Boolean(
      process.env.LIVEKIT_URL?.trim() &&
        process.env.LIVEKIT_API_KEY?.trim() &&
        process.env.LIVEKIT_API_SECRET?.trim(),
    );
    const teacherCodeConfigured = Boolean(process.env.TEACHER_VERIFICATION_CODE?.trim());

    const cache = deps.getCacheStats();
    const connect = deps.getConnectRuntimeStats();

    res.json({
      adminEmail: admin.email,
      generatedAt: new Date().toISOString(),
      runtime: {
        status: 'healthy',
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        heapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
      },
      traffic: {
        totalApiRequests,
        totalAiRequests,
        totalRateLimited,
        totalErrors,
      },
      cache,
      connect,
      providers: [
        {
          id: 'gemini_ai',
          name: 'Gemini AI Learning Engine',
          configured: geminiConfigured,
          mode: `${deps.models.lightning} + ${deps.models.primary}`,
          detail: geminiConfigured
            ? 'Active with automatic transient failover and LRU caching'
            : 'GEMINI_API_KEY not configured in backend environment',
        },
        {
          id: 'music_studio',
          name: 'SCARVEX AI Music Studio',
          configured: geminiConfigured || musicExternalConfigured,
          mode: musicExternalConfigured
            ? `External (${process.env.MUSIC_PROVIDER_NAME?.trim() || 'Custom'}) + Neural Vocal Studio`
            : 'Built-in Neural Vocal & Studio Mastering Engine',
          detail: musicExternalConfigured
            ? 'External full-track music API connected alongside free-tier vocal synthesizer'
            : 'Using free-tier Gemini Voice Design + Web Audio Studio Mastering (optional MUSIC_API_URL available)',
        },
        {
          id: 'webrtc_turn',
          name: 'Live Classroom WebRTC & TURN',
          configured: true,
          mode: livekitConfigured
            ? 'LiveKit SFU + WebSocket Signaling'
            : turnEphemeralConfigured
              ? 'WebRTC Mesh + Ephemeral HMAC TURN'
              : turnConfigured
                ? 'WebRTC Mesh + Static TURN Relay'
                : 'WebRTC Mesh + Google STUN',
          detail: livekitConfigured
            ? 'LiveKit SFU configured for large classrooms'
            : turnConfigured
              ? 'TURN relay configured for strict institutional firewalls'
              : 'Using built-in STUN signaling; configure TURN_URL + TURN_SECRET for corporate firewalls',
        },
        {
          id: 'teacher_verification',
          name: 'Institutional Teacher Onboarding',
          configured: teacherCodeConfigured,
          mode: teacherCodeConfigured ? 'Instant Code + Admin Approval Queue' : 'Admin Approval Queue Only',
          detail: teacherCodeConfigured
            ? 'Timing-safe server code verification active'
            : 'Teachers submit verification requests to Admin Control Center',
        },
      ],
      envChecklist: [
        { key: 'GEMINI_API_KEY', required: true, configured: geminiConfigured },
        { key: 'APP_URL', required: false, configured: Boolean(process.env.APP_URL?.trim()) },
        { key: 'TURN_URL', required: false, configured: turnConfigured },
        { key: 'TURN_SECRET', required: false, configured: turnEphemeralConfigured },
        { key: 'LIVEKIT_URL', required: false, configured: livekitConfigured },
        { key: 'TEACHER_VERIFICATION_CODE', required: false, configured: teacherCodeConfigured },
        { key: 'MUSIC_API_URL', required: false, configured: musicExternalConfigured },
      ],
    });
  });

  // Strictly admin-gated recent structured audit & error logs
  app.get('/api/admin/audit-logs', async (req, res) => {
    const admin = await requireAdminAuth(req, res);
    if (!admin) return;
    const limitParam = Number(req.query.limit) || 50;
    res.json({
      entries: getRecentServerEvents(limitParam),
    });
  });

  // Strictly admin-gated response cache flush
  app.post('/api/admin/cache/clear', async (req, res) => {
    const admin = await requireAdminAuth(req, res);
    if (!admin) return;
    const cleared = deps.clearResponseCache();
    recordServerEvent(
      'info',
      'admin_cache_clear',
      `Admin cleared ${cleared} cached AI response entries.`,
      admin.uid,
    );
    res.json({ ok: true, cleared });
  });

  // Strictly admin-gated live technical SEO audit report
  app.get('/api/admin/seo-audit', async (req, res) => {
    const admin = await requireAdminAuth(req, res);
    if (!admin) return;
    const report = runServerSeoAudit(path.resolve(process.cwd()));
    recordServerEvent(
      'info',
      'admin_seo_audit',
      `Admin ran SEO audit (score ${report.score}%, ${report.summary.error} errors, ${report.summary.warning} warnings).`,
      admin.uid,
    );
    res.json(report);
  });

  // Strictly admin-gated IndexNow submission (uses server-only INDEXNOW_KEY)
  app.post('/api/admin/seo/indexnow', async (req, res) => {
    const admin = await requireAdminAuth(req, res);
    if (!admin) return;
    const result = await submitUrlsToIndexNow();
    recordServerEvent(
      result.ok ? 'info' : 'warn',
      'admin_indexnow',
      result.ok
        ? `Submitted ${result.submittedCount} URLs to IndexNow.`
        : `IndexNow skipped/failed: ${result.error || 'unknown'}`,
      admin.uid,
    );
    res.status(result.ok ? 200 : result.configured ? 502 : 400).json(result);
  });
}
