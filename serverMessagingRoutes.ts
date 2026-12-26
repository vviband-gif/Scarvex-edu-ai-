/**
 * SCARVEX Universal Messaging Gateway / SCARVEX WhatsApp Connect — Express Routes
 *
 * Security invariants:
 * - Every management route requires a verified Firebase ID token and RBAC role check.
 * - QR codes, API keys, webhook administration, provider switching, logs, and contact
 *   erasure are strictly ADMIN-only and NEVER cached (`Cache-Control: no-store`).
 * - Incoming webhooks verify HMAC-SHA256 against exact raw body bytes:
 *   - OpenWA: `X-OpenWA-Signature: sha256=<hex>`
 *   - Meta Cloud API: `X-Hub-Signature-256: sha256=<hex>`
 * - SCARVEX AI Assistant (`/ai/draft`) ONLY returns drafted text — it NEVER sends
 *   messages autonomously without explicit human authorization and consent confirmation.
 * - All JSON request bodies are strictly validated with unknown/forbidden keys rejected.
 */
import type { Express, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { buildSafeModelConfig, MODEL_LIGHTNING } from './serverAiHelper.ts';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { validateStrictObject } from './serverAuthSecurity.ts';
import { assertSafePublicUrl, getClientIp, sanitizeErrorForClient } from './serverSecurity.ts';
import { recordServerEvent } from './serverAdmin.ts';
import {
  OPENWA_DISCONNECTED_MESSAGE,
  OPENWA_REPO_URL,
  OPENWA_SUPPORTED_EVENTS,
  OPENWA_TARGET_RELEASE,
  getActiveWhatsAppProviderKind,
  messagingStore,
  metaCloudAdapter,
  normalizeWhatsAppChatId,
  openWaAdapter,
  renderTemplateBody,
  setRuntimeWhatsAppProvider,
  smsAdapter,
  verifyMetaWebhookSignature,
  verifyOpenWaSignature,
} from './serverMessagingProvider.ts';
import type {
  ConsentBasis,
  MessagingChannel,
  MessagingRole,
  SourceApp,
  TemplateCategory,
  WhatsAppProviderKind,
} from './src/types/messaging.ts';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;

const ALL_TEMPLATE_CATEGORIES = [
  'customer_support',
  'school_notification',
  'student_registration',
  'parent_notification',
  'admin_broadcast',
  'homework_notification',
  'exam_reminder',
  'timetable_update',
  'educational_resource',
  'class_announcement',
  'teacher_communication',
] as const;

const rateBuckets = new Map<string, number[]>();
function enforceRateLimit(req: Request, res: Response, scope: string, maxPerMin: number): boolean {
  const key = `${scope}:${getClientIp(req)}`;
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= maxPerMin) {
    res.setHeader('Retry-After', '20');
    res.status(429).json({
      error: 'Too many messaging gateway requests. Please wait a moment and try again.',
    });
    return false;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  if (rateBuckets.size > 3000) {
    for (const [k, v] of rateBuckets) {
      if (v.every((t) => now - t >= 60_000)) rateBuckets.delete(k);
    }
  }
  return true;
}

function getOperatorAllowlist(): Set<string> {
  const raw = String(process.env.MESSAGING_OPERATOR_EMAILS || '').trim();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function getViewerAllowlist(): Set<string> {
  const raw = String(process.env.MESSAGING_VIEWER_EMAILS || '').trim();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

function getOperatorSessionAllowlist(): Set<string> {
  const raw = String(process.env.MESSAGING_OPERATOR_SESSIONS || '').trim();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

async function requireMessagingRole(
  req: Request,
  res: Response,
  allowedRoles: readonly MessagingRole[],
): Promise<{ uid: string; email: string; role: MessagingRole } | null> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    res.status(401).json({ error: 'Authentication required for SCARVEX Messaging Gateway.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(match[1].trim());
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
  const emailLower = verified.email.trim().toLowerCase();
  let role: MessagingRole | null = null;
  if (verified.isAdmin) {
    role = 'admin';
  } else if (verified.emailVerified && getOperatorAllowlist().has(emailLower)) {
    role = 'operator';
  } else if (verified.emailVerified && getViewerAllowlist().has(emailLower)) {
    role = 'viewer';
  }

  if (!role || !allowedRoles.includes(role)) {
    messagingStore.addAuditLog({
      level: 'security',
      category: 'rbac',
      message: `Access denied on ${req.method} ${req.path} (required: ${allowedRoles.join('/')})`,
      actorUid: verified.uid,
      actorRole: role ?? undefined,
    });
    res.status(403).json({
      error: 'Insufficient privileges for this SCARVEX Messaging Gateway action.',
    });
    return null;
  }
  return { uid: verified.uid, email: verified.email, role };
}

function isSessionPermittedForRole(role: MessagingRole, sessionId: string): boolean {
  if (role === 'admin') return true;
  const allow = getOperatorSessionAllowlist();
  if (allow.size === 0) return false;
  return allow.has(sessionId);
}

function handleProviderError(res: Response, err: unknown, fallback: string): void {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'OPENWA_EXPERIMENTAL_DISABLED') {
    res.status(403).json({
      error:
        'OpenWA is disabled until experimental unofficial-client risks are acknowledged in Connection Settings.',
    });
    return;
  }
  if (msg === 'OPENWA_BACKEND_UNCONFIGURED') {
    res.status(503).json({
      connected: false,
      statusMessage: OPENWA_DISCONNECTED_MESSAGE,
      error: `${OPENWA_DISCONNECTED_MESSAGE}. Configure OPENWA_API_URL and OPENWA_API_KEY on the server.`,
    });
    return;
  }
  if (msg === 'META_WA_UNCONFIGURED') {
    res.status(503).json({
      connected: false,
      error: 'Meta WhatsApp Business Cloud API credentials are not configured on the server.',
    });
    return;
  }
  if (msg.startsWith('OPENWA_URL_REJECTED:') || msg.startsWith('MEDIA_URL_REJECTED:')) {
    res.status(400).json({ error: msg.replace(/^[A-Z_]+:/, '').trim() });
    return;
  }
  res.status(502).json({ error: sanitizeErrorForClient(err, fallback) });
}

export function registerMessagingRoutes(app: Express): void {
  // 1. Health & provider matrix
  app.get('/api/v1/messaging/health', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_health', 60)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;

    const [openwa, metaCloud, sms] = await Promise.all([
      openWaAdapter.getHealth(),
      metaCloudAdapter.getHealth(),
      smsAdapter.getHealth(),
    ]);
    const activeProvider = getActiveWhatsAppProviderKind();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      gateway: 'SCARVEX Universal Messaging Gateway',
      actorRole: actor.role,
      activeProvider,
      openWaRepository: OPENWA_REPO_URL,
      openWaTargetRelease: OPENWA_TARGET_RELEASE,
      channels: {
        whatsapp: activeProvider === 'meta_cloud' ? metaCloud : openwa,
        metaCloud,
        openwa,
        sms,
      },
      recommendation:
        'Prefer the official Meta WhatsApp Business Cloud API for production school, student, and parent communication. OpenWA uses unofficial WhatsApp client integrations and is experimental.',
      smsClarification:
        'WhatsApp providers send WhatsApp messages only, not carrier SMS. Carrier SMS requires a separate adapter.',
    });
  });

  // 2. Overview dashboard payload
  app.get('/api/v1/messaging/overview', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_overview', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;

    const [openwa, metaCloud, sms] = await Promise.all([
      openWaAdapter.getHealth(),
      metaCloudAdapter.getHealth(),
      smsAdapter.getHealth(),
    ]);
    const activeProvider = getActiveWhatsAppProviderKind();
    let sessions: unknown[] = [];
    if (openwa.connected) {
      sessions = await openWaAdapter.listSessions().catch(() => []);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      actorRole: actor.role,
      activeProvider,
      channels: {
        whatsapp: activeProvider === 'meta_cloud' ? metaCloud : openwa,
        metaCloud,
        openwa,
        sms,
      },
      sessionsCount: sessions.length,
      defaultSession: openWaAdapter.getDefaultSession() || null,
      templatesCount: messagingStore.listTemplates().length,
      usage: messagingStore.getUsageStats(),
      supportedWebhookEvents: OPENWA_SUPPORTED_EVENTS,
      architecture: [
        'SCARVEX LABS (https://scarvexlabs.ai.studio/)',
        'SCARVEX EDU AI (https://scarvexeduai.ai.studio/)',
        'SCARVEX Communication Hub / Messaging Dashboard (RBAC)',
        'Secure SCARVEX Backend (API keys + HMAC + Rate Limit + Consent Gate)',
        'Provider Switch: Meta WhatsApp Cloud API (Recommended) | OpenWA v0.42.0 (Experimental)',
        'WhatsApp',
      ],
    });
  });

  // 3. Provider switch (admin-only; explicit risk ack required for experimental OpenWA)
  app.get('/api/v1/messaging/provider', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_provider_get', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;
    const [metaCloud, openwa] = await Promise.all([metaCloudAdapter.getHealth(), openWaAdapter.getHealth()]);
    res.status(200).json({
      activeProvider: getActiveWhatsAppProviderKind(),
      metaCloud,
      openwa,
    });
  });

  app.patch('/api/v1/messaging/provider', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_provider_set', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const check = validateStrictObject<{
      provider: WhatsAppProviderKind;
      acknowledgeUnofficialRisk?: boolean;
    }>(req.body, {
      provider: { type: 'string', required: true, enum: ['meta_cloud', 'openwa', 'none'] },
      acknowledgeUnofficialRisk: { type: 'boolean', required: false },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    const switched = setRuntimeWhatsAppProvider(check.value.provider, check.value.acknowledgeUnofficialRisk);
    if (!switched.ok) {
      res.status(400).json({ error: switched.error });
      return;
    }
    messagingStore.addAuditLog({
      level: check.value.provider === 'openwa' ? 'warn' : 'info',
      category: 'provider',
      message: `Admin switched active WhatsApp provider to "${check.value.provider}"`,
      actorUid: actor.uid,
      actorRole: actor.role,
    });
    res.status(200).json(switched);
  });

  // 4. Admin-only OpenWA endpoint runtime connection test (strict SSRF protection)
  app.post('/api/v1/messaging/connect', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_connect', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const check = validateStrictObject<{
      apiUrl?: string;
      defaultSession?: string;
      acknowledgeUnofficialRisk?: boolean;
    }>(req.body ?? {}, {
      apiUrl: { type: 'string', required: false, maxLength: 512 },
      defaultSession: { type: 'string', required: false, maxLength: 80, pattern: /^[a-zA-Z0-9_-]*$/ },
      acknowledgeUnofficialRisk: { type: 'boolean', required: false },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    if (check.value.acknowledgeUnofficialRisk) {
      openWaAdapter.setExperimentalAcknowledgement(true);
    }

    const rawUrl = (check.value.apiUrl || '').trim();
    if (!rawUrl) {
      openWaAdapter.configureRuntimeEndpoint(null, check.value.defaultSession);
      const health = await openWaAdapter.getHealth();
      messagingStore.addAuditLog({
        level: 'info',
        category: 'gateway',
        message: 'Cleared runtime OpenWA endpoint override',
        actorUid: actor.uid,
        actorRole: actor.role,
      });
      res.status(200).json({ health });
      return;
    }

    const allowLocal = String(process.env.OPENWA_ALLOW_LOCAL_HTTP || '').toLowerCase() === 'true';
    const safeUrl = await assertSafePublicUrl(rawUrl, {
      httpsOnly: !allowLocal,
      resolveDns: !allowLocal,
    });
    if (!safeUrl.ok) {
      res.status(400).json({ error: `OpenWA API URL rejected: ${safeUrl.error}` });
      return;
    }

    const normalizedOrigin = safeUrl.url.origin + safeUrl.url.pathname.replace(/\/+$/, '');
    openWaAdapter.configureRuntimeEndpoint(normalizedOrigin, check.value.defaultSession);
    const health = await openWaAdapter.getHealth();

    messagingStore.addAuditLog({
      level: health.connected ? 'info' : 'warn',
      category: 'gateway',
      message: health.connected
        ? `Admin verified OpenWA connection (${health.endpointHost || 'endpoint'})`
        : `OpenWA connection probe failed (${health.statusMessage})`,
      actorUid: actor.uid,
      actorRole: actor.role,
    });
    recordServerEvent('info', 'openwa_connect_probe', `connected=${health.connected}`, actor.uid);

    res.status(health.connected ? 200 : 503).json({ health });
  });

  // 5. Sessions (OpenWA multi-session)
  app.get('/api/v1/messaging/sessions', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_sessions', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;

    res.setHeader('Cache-Control', 'no-store');
    if (!openWaAdapter.isConfigured()) {
      res.status(200).json({
        connected: false,
        experimentalEnabled: openWaAdapter.isExperimentalEnabled(),
        statusMessage: openWaAdapter.isExperimentalEnabled()
          ? OPENWA_DISCONNECTED_MESSAGE
          : 'OpenWA is disabled pending experimental risk acknowledgement.',
        sessions: [],
      });
      return;
    }
    try {
      const all = await openWaAdapter.listSessions();
      const visible =
        actor.role === 'admin'
          ? all
          : all.filter((s) => isSessionPermittedForRole(actor.role, s.id));
      res.status(200).json({ connected: true, experimentalEnabled: true, sessions: visible });
    } catch (err) {
      handleProviderError(res, err, 'Unable to list OpenWA sessions.');
    }
  });

  app.post('/api/v1/messaging/sessions', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_session_create', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const check = validateStrictObject<{ name: string }>(req.body, {
      name: { type: 'string', required: true, minLength: 2, maxLength: 64, pattern: /^[a-zA-Z0-9_-]+$/ },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    try {
      const session = await openWaAdapter.createSession(check.value.name);
      messagingStore.addAuditLog({
        level: 'info',
        category: 'session',
        message: `Created WhatsApp session "${session.name}"`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId: session.id,
        channel: 'whatsapp',
      });
      res.status(201).json({ session });
    } catch (err) {
      handleProviderError(res, err, 'Unable to create OpenWA session.');
    }
  });

  app.post('/api/v1/messaging/sessions/:sessionId/:action', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_session_action', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const sessionId = String(req.params.sessionId || '').trim();
    const action = String(req.params.action || '').trim().toLowerCase();
    if (!SAFE_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    if (action !== 'start' && action !== 'stop' && action !== 'restart' && action !== 'logout') {
      res.status(400).json({ error: 'Unsupported session action. Use start, stop, restart, or logout.' });
      return;
    }

    try {
      const result = await openWaAdapter.sessionAction(sessionId, action);
      messagingStore.addAuditLog({
        level: action === 'logout' ? 'warn' : 'info',
        category: 'session',
        message: `Session "${sessionId}" action "${action}" -> HTTP ${result.status}`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId,
        channel: 'whatsapp',
      });
      res.status(result.ok ? 200 : 502).json({ ok: result.ok, sessionId, action });
    } catch (err) {
      handleProviderError(res, err, `Unable to ${action} OpenWA session.`);
    }
  });

  app.delete('/api/v1/messaging/sessions/:sessionId', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_session_del', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const sessionId = String(req.params.sessionId || '').trim();
    if (!SAFE_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    try {
      const result = await openWaAdapter.deleteSession(sessionId);
      messagingStore.addAuditLog({
        level: 'warn',
        category: 'session',
        message: `Deleted WhatsApp session "${sessionId}" -> HTTP ${result.status}`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId,
        channel: 'whatsapp',
      });
      res.status(result.ok ? 200 : 502).json({ ok: result.ok, sessionId });
    } catch (err) {
      handleProviderError(res, err, 'Unable to delete OpenWA session.');
    }
  });

  // 6. Admin-only QR pairing image retrieval (NEVER cached, NEVER exposed publicly)
  app.get('/api/v1/messaging/sessions/:sessionId/qr', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_qr', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const sessionId = String(req.params.sessionId || '').trim();
    if (!SAFE_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const qr = await openWaAdapter.getSessionQr(sessionId);
      messagingStore.addAuditLog({
        level: 'security',
        category: 'qr_access',
        message: `Admin fetched QR pairing state for session "${sessionId}" (available=${qr.available})`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId,
        channel: 'whatsapp',
      });
      res.status(200).json(qr);
    } catch (err) {
      handleProviderError(res, err, 'Unable to retrieve QR code from OpenWA.');
    }
  });

  // 7. Send consented text message via active WhatsApp provider (Meta Cloud preferred | OpenWA experimental)
  app.post('/api/v1/messaging/messages/send', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_send', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;

    const check = validateStrictObject<{
      channel: MessagingChannel;
      sessionId: string;
      recipient: string;
      text: string;
      consentBasis: ConsentBasis;
      consentConfirmed: boolean;
      sourceApp?: SourceApp;
      templateId?: string;
    }>(req.body, {
      channel: { type: 'string', required: true, enum: ['whatsapp', 'sms'] },
      sessionId: { type: 'string', required: true, minLength: 2, maxLength: 80, pattern: /^[a-zA-Z0-9_-]+$/ },
      recipient: { type: 'string', required: true, minLength: 7, maxLength: 80 },
      text: { type: 'string', required: true, minLength: 1, maxLength: 2000 },
      consentBasis: {
        type: 'string',
        required: true,
        enum: [
          'explicit_opt_in',
          'student_registration',
          'parent_notice',
          'school_notification',
          'support_reply',
        ],
      },
      consentConfirmed: { type: 'boolean', required: true },
      sourceApp: { type: 'string', required: false, enum: ['scarvex_labs', 'scarvex_edu_ai', 'scarvex_gateway'] },
      templateId: { type: 'string', required: false, maxLength: 64, pattern: /^[a-zA-Z0-9_-]+$/ },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    if (check.value.channel === 'sms') {
      res.status(503).json({
        error:
          'Carrier SMS adapter is not configured. OpenWA and Meta Cloud handle WhatsApp only, not SMS.',
      });
      return;
    }

    if (!isSessionPermittedForRole(actor.role, check.value.sessionId)) {
      res.status(403).json({ error: 'You do not have permission to send messages from this session.' });
      return;
    }

    if (!check.value.consentConfirmed) {
      res.status(400).json({ error: 'Explicit recipient consent confirmation is required before sending.' });
      return;
    }

    const normalized = normalizeWhatsAppChatId(check.value.recipient);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }

    if (messagingStore.isOptedOut(normalized.chatId)) {
      res.status(409).json({ error: 'Recipient has opted out and is suppressed from outbound messaging.' });
      return;
    }

    const activeProvider = getActiveWhatsAppProviderKind();
    const adapter = activeProvider === 'meta_cloud' ? metaCloudAdapter : openWaAdapter;
    const sourceApp: SourceApp = check.value.sourceApp || 'scarvex_edu_ai';

    try {
      if (activeProvider === 'none') {
        throw new Error('META_WA_UNCONFIGURED');
      }
      const sent = await adapter.sendTextMessage({
        sessionId: check.value.sessionId,
        chatId: normalized.chatId,
        text: check.value.text,
        consentBasis: check.value.consentBasis,
        consentConfirmed: true,
        sourceApp,
        templateId: check.value.templateId,
        actorUid: actor.uid,
      });

      const record = messagingStore.recordMessage({
        externalMessageId: sent.externalMessageId,
        sessionId: check.value.sessionId,
        channel: 'whatsapp',
        providerId: activeProvider,
        direction: 'outbound',
        rawChatId: normalized.chatId,
        body: check.value.text,
        templateId: check.value.templateId,
        consentBasis: check.value.consentBasis,
        consentConfirmed: true,
        sourceApp,
        status: sent.status,
        actorUid: actor.uid,
      });

      messagingStore.addAuditLog({
        level: 'info',
        category: 'message_send',
        message: `Sent WhatsApp message via ${activeProvider} ("${check.value.sessionId}", ${record.chatIdMasked}, basis: ${check.value.consentBasis})`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId: check.value.sessionId,
        channel: 'whatsapp',
      });

      res.status(200).json({ ok: true, message: record });
    } catch (err) {
      messagingStore.recordMessage({
        sessionId: check.value.sessionId,
        channel: 'whatsapp',
        providerId: activeProvider,
        direction: 'outbound',
        rawChatId: normalized.chatId,
        body: check.value.text,
        templateId: check.value.templateId,
        consentBasis: check.value.consentBasis,
        consentConfirmed: true,
        sourceApp,
        status: 'failed',
        actorUid: actor.uid,
        errorMessage: sanitizeErrorForClient(err, 'Delivery failed'),
      });
      handleProviderError(res, err, 'Unable to send WhatsApp message.');
    }
  });

  // 8. Send consented media/document message (HTTPS-validated URL)
  app.post('/api/v1/messaging/messages/send-media', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_send_media', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;

    const check = validateStrictObject<{
      sessionId: string;
      recipient: string;
      mediaUrl: string;
      mediaType: 'document' | 'image';
      filename?: string;
      caption?: string;
      consentBasis: ConsentBasis;
      consentConfirmed: boolean;
      sourceApp?: SourceApp;
    }>(req.body, {
      sessionId: { type: 'string', required: true, minLength: 2, maxLength: 80, pattern: /^[a-zA-Z0-9_-]+$/ },
      recipient: { type: 'string', required: true, minLength: 7, maxLength: 80 },
      mediaUrl: { type: 'string', required: true, minLength: 10, maxLength: 1024 },
      mediaType: { type: 'string', required: true, enum: ['document', 'image'] },
      filename: { type: 'string', required: false, maxLength: 120 },
      caption: { type: 'string', required: false, maxLength: 1000 },
      consentBasis: {
        type: 'string',
        required: true,
        enum: [
          'explicit_opt_in',
          'student_registration',
          'parent_notice',
          'school_notification',
          'support_reply',
        ],
      },
      consentConfirmed: { type: 'boolean', required: true },
      sourceApp: { type: 'string', required: false, enum: ['scarvex_labs', 'scarvex_edu_ai', 'scarvex_gateway'] },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }
    if (!isSessionPermittedForRole(actor.role, check.value.sessionId)) {
      res.status(403).json({ error: 'You do not have permission to send media on this session.' });
      return;
    }
    if (!check.value.consentConfirmed) {
      res.status(400).json({ error: 'Explicit recipient consent confirmation is required.' });
      return;
    }
    const normalized = normalizeWhatsAppChatId(check.value.recipient);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    if (messagingStore.isOptedOut(normalized.chatId)) {
      res.status(409).json({ error: 'Recipient has opted out and is suppressed.' });
      return;
    }

    const activeProvider = getActiveWhatsAppProviderKind();
    try {
      const result =
        activeProvider === 'meta_cloud'
          ? await metaCloudAdapter.sendMediaMessage({
              sessionId: check.value.sessionId,
              chatId: normalized.chatId,
              text: check.value.caption || '',
              mediaUrl: check.value.mediaUrl,
              mediaType: check.value.mediaType,
              filename: check.value.filename,
              caption: check.value.caption,
              consentBasis: check.value.consentBasis,
              consentConfirmed: true,
              sourceApp: check.value.sourceApp || 'scarvex_edu_ai',
              actorUid: actor.uid,
            })
          : await openWaAdapter.sendMediaMessage({
              sessionId: check.value.sessionId,
              chatId: normalized.chatId,
              text: check.value.caption || '',
              mediaUrl: check.value.mediaUrl,
              mediaType: check.value.mediaType,
              filename: check.value.filename,
              caption: check.value.caption,
              consentBasis: check.value.consentBasis,
              consentConfirmed: true,
              sourceApp: check.value.sourceApp || 'scarvex_edu_ai',
              actorUid: actor.uid,
            });
      const rec = messagingStore.recordMessage({
        externalMessageId: result.externalMessageId,
        sessionId: check.value.sessionId,
        channel: 'whatsapp',
        providerId: activeProvider,
        direction: 'outbound',
        rawChatId: normalized.chatId,
        body: check.value.caption || `[${check.value.mediaType}] ${check.value.filename || 'Shared resource'}`,
        mediaUrl: check.value.mediaUrl,
        mediaType: check.value.mediaType,
        consentBasis: check.value.consentBasis,
        consentConfirmed: true,
        sourceApp: check.value.sourceApp || 'scarvex_edu_ai',
        status: result.status,
        actorUid: actor.uid,
      });
      res.status(200).json({ ok: true, message: rec });
    } catch (err) {
      handleProviderError(res, err, 'Unable to share media/document via WhatsApp.');
    }
  });

  // 9. SCARVEX AI Message Assistant (DRAFT-ONLY — NEVER sends autonomously!)
  app.post('/api/v1/messaging/ai/draft', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_ai_draft', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;

    const check = validateStrictObject<{
      task: 'draft' | 'faq' | 'summarize' | 'translate';
      audience?: 'student' | 'parent' | 'teacher' | 'class' | 'support';
      language?: string;
      context: string;
    }>(req.body, {
      task: { type: 'string', required: true, enum: ['draft', 'faq', 'summarize', 'translate'] },
      audience: { type: 'string', required: false, enum: ['student', 'parent', 'teacher', 'class', 'support'] },
      language: { type: 'string', required: false, maxLength: 40 },
      context: { type: 'string', required: true, minLength: 5, maxLength: 2000 },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'SCARVEX AI key is not configured on the server (GEMINI_API_KEY).',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const lang = check.value.language || 'English';
      const audience = check.value.audience || 'student';
      const systemInstruction =
        'You are the SCARVEX EDU AI Communication Drafting Assistant. Produce crisp, respectful, plain-text educational WhatsApp drafts suitable for consented recipients (no HTML, no markdown asterisks). Never claim the message was already sent.';
      const taskInstructions: Record<string, string> = {
        draft: `Draft a clear WhatsApp notification for a ${audience} in ${lang}. Include a concise opt-out reminder ("Reply STOP to opt out.") when appropriate.`,
        faq: `Suggest a helpful, accurate FAQ reply for a ${audience} in ${lang}. Keep it under 4 sentences.`,
        summarize: `Summarize the following communication thread concisely in ${lang} in 2-4 bullet lines.`,
        translate: `Translate the following educational notice faithfully into ${lang}. Preserve dates, times, and links.`,
      };
      const cfg = buildSafeModelConfig(MODEL_LIGHTNING, { systemInstruction }, ThinkingLevel.MINIMAL);
      const response = await ai.models.generateContent({
        model: MODEL_LIGHTNING,
        contents: `${taskInstructions[check.value.task]}\n\nCONTENT:\n${check.value.context}`,
        ...(cfg ? { config: cfg as never } : {}),
      });
      const draft = (response.text || '').trim().slice(0, 2000);
      messagingStore.addAuditLog({
        level: 'info',
        category: 'ai_draft',
        message: `AI generated "${check.value.task}" draft for ${audience} (${lang}) — NOT sent automatically`,
        actorUid: actor.uid,
        actorRole: actor.role,
      });
      res.status(200).json({
        ok: true,
        draft,
        autonomousSend: false,
        note: 'Review, verify recipient consent, and explicitly authorize before sending.',
      });
    } catch (err) {
      res.status(503).json({
        error: sanitizeErrorForClient(err, 'Unable to generate AI message draft right now.'),
      });
    }
  });

  // 10. Conversations feed
  app.get('/api/v1/messaging/conversations', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_conv', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;

    const all = messagingStore.listMessages(120);
    const visible =
      actor.role === 'admin'
        ? all
        : all.filter((m) => isSessionPermittedForRole(actor.role, m.sessionId));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ messages: visible });
  });

  // 11. Scheduled notifications (review/authorization queue — never auto-sends AI drafts)
  app.get('/api/v1/messaging/schedules', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_sch_get', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;
    res.status(200).json({ schedules: messagingStore.listSchedules() });
  });

  app.post('/api/v1/messaging/schedules', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_sch_post', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;

    const check = validateStrictObject<{
      title: string;
      sessionId: string;
      recipient: string;
      category: TemplateCategory;
      body: string;
      scheduledForIso: string;
      consentBasis: ConsentBasis;
      consentConfirmed: boolean;
    }>(req.body, {
      title: { type: 'string', required: true, minLength: 3, maxLength: 100 },
      sessionId: { type: 'string', required: true, minLength: 2, maxLength: 80, pattern: /^[a-zA-Z0-9_-]+$/ },
      recipient: { type: 'string', required: true, minLength: 7, maxLength: 80 },
      category: { type: 'string', required: true, enum: ALL_TEMPLATE_CATEGORIES },
      body: { type: 'string', required: true, minLength: 3, maxLength: 2000 },
      scheduledForIso: { type: 'string', required: true, minLength: 10, maxLength: 40 },
      consentBasis: {
        type: 'string',
        required: true,
        enum: [
          'explicit_opt_in',
          'student_registration',
          'parent_notice',
          'school_notification',
          'support_reply',
        ],
      },
      consentConfirmed: { type: 'boolean', required: true },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }
    const normalized = normalizeWhatsAppChatId(check.value.recipient);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    const schedule = messagingStore.addSchedule({
      title: check.value.title,
      sessionId: check.value.sessionId,
      rawChatId: normalized.chatId,
      category: check.value.category,
      body: check.value.body,
      scheduledForIso: check.value.scheduledForIso,
      consentBasis: check.value.consentBasis,
      consentConfirmed: check.value.consentConfirmed,
      createdByUid: actor.uid,
    });
    res.status(201).json({ schedule });
  });

  app.delete('/api/v1/messaging/schedules/:scheduleId', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_sch_del', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;
    const ok = messagingStore.cancelSchedule(String(req.params.scheduleId || '').trim());
    res.status(ok ? 200 : 404).json({ ok });
  });

  // 12. Templates CRUD + safe preview
  app.get('/api/v1/messaging/templates', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_tpl_get', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;
    res.status(200).json({ templates: messagingStore.listTemplates() });
  });

  app.post('/api/v1/messaging/templates', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_tpl_post', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const check = validateStrictObject<{
      id?: string;
      name: string;
      category: TemplateCategory;
      channel: MessagingChannel;
      appScope: 'all' | 'scarvex_labs' | 'scarvex_edu_ai';
      body: string;
    }>(req.body, {
      id: { type: 'string', required: false, maxLength: 64, pattern: /^[a-zA-Z0-9_-]+$/ },
      name: { type: 'string', required: true, minLength: 3, maxLength: 100 },
      category: { type: 'string', required: true, enum: ALL_TEMPLATE_CATEGORIES },
      channel: { type: 'string', required: true, enum: ['whatsapp', 'sms'] },
      appScope: { type: 'string', required: true, enum: ['all', 'scarvex_labs', 'scarvex_edu_ai'] },
      body: { type: 'string', required: true, minLength: 5, maxLength: 1500 },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }

    const template = messagingStore.saveTemplate(check.value);
    messagingStore.addAuditLog({
      level: 'info',
      category: 'template',
      message: `Saved messaging template "${template.name}" (${template.channel})`,
      actorUid: actor.uid,
      actorRole: actor.role,
      channel: template.channel,
    });
    res.status(201).json({ template });
  });

  app.delete('/api/v1/messaging/templates/:templateId', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_tpl_del', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;
    const templateId = String(req.params.templateId || '').trim();
    if (!SAFE_ID_RE.test(templateId)) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    const deleted = messagingStore.deleteTemplate(templateId);
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  });

  app.post('/api/v1/messaging/templates/preview', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_tpl_prev', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;

    const templateId = typeof req.body?.templateId === 'string' ? req.body.templateId.trim() : '';
    const tpl = messagingStore.getTemplate(templateId);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    const rawVars =
      req.body?.variables && typeof req.body.variables === 'object' && !Array.isArray(req.body.variables)
        ? (req.body.variables as Record<string, unknown>)
        : {};
    const safeVars: Record<string, string> = {};
    for (const key of tpl.variables) {
      if (typeof rawVars[key] === 'string') {
        safeVars[key] = String(rawVars[key]).slice(0, 300);
      }
    }
    res.status(200).json({
      templateId: tpl.id,
      renderedText: renderTemplateBody(tpl.body, safeVars),
    });
  });

  // 13. OpenWA Webhook management (admin-only)
  app.get('/api/v1/messaging/webhooks', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_wh_get', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const sessionId = String(req.query?.sessionId || openWaAdapter.getDefaultSession() || '').trim();
    if (!openWaAdapter.isConfigured() || !sessionId || !SAFE_ID_RE.test(sessionId)) {
      res.status(200).json({
        connected: openWaAdapter.isConfigured(),
        webhookSecretConfigured: openWaAdapter.getWebhookSecret().length >= 16,
        metaSecretConfigured: Boolean(metaCloudAdapter.getAppSecret()),
        webhooks: [],
        supportedEvents: OPENWA_SUPPORTED_EVENTS,
      });
      return;
    }
    try {
      const webhooks = await openWaAdapter.listWebhooks(sessionId);
      res.status(200).json({
        connected: true,
        sessionId,
        webhookSecretConfigured: openWaAdapter.getWebhookSecret().length >= 16,
        metaSecretConfigured: Boolean(metaCloudAdapter.getAppSecret()),
        webhooks,
        supportedEvents: OPENWA_SUPPORTED_EVENTS,
      });
    } catch (err) {
      handleProviderError(res, err, 'Unable to list OpenWA webhooks.');
    }
  });

  app.post('/api/v1/messaging/webhooks', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_wh_post', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const rawSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const rawEvents: unknown[] = Array.isArray(req.body?.events) ? req.body.events : [];
    const retryCountRaw = Number(req.body?.retryCount ?? 3);

    if (!SAFE_ID_RE.test(rawSessionId)) {
      res.status(400).json({ error: 'Valid sessionId is required.' });
      return;
    }
    const allowLocal = String(process.env.OPENWA_ALLOW_LOCAL_HTTP || '').toLowerCase() === 'true';
    const urlCheck = await assertSafePublicUrl(rawUrl, {
      httpsOnly: !allowLocal,
      resolveDns: !allowLocal,
    });
    if (!urlCheck.ok) {
      res.status(400).json({ error: `Webhook URL rejected: ${urlCheck.error}` });
      return;
    }
    const allowedEvents = new Set<string>(OPENWA_SUPPORTED_EVENTS);
    const events: string[] = rawEvents
      .map((e: unknown) => String(e).trim())
      .filter((e: string) => allowedEvents.has(e));
    if (events.length === 0) {
      res.status(400).json({ error: 'Select at least one valid OpenWA webhook event.' });
      return;
    }
    const retryCount = Number.isInteger(retryCountRaw) ? Math.max(0, Math.min(5, retryCountRaw)) : 3;

    try {
      const webhook = await openWaAdapter.createWebhook({
        sessionId: rawSessionId,
        url: urlCheck.url.toString(),
        events,
        retryCount,
      });
      messagingStore.addAuditLog({
        level: 'info',
        category: 'webhook',
        message: `Registered OpenWA webhook on session "${rawSessionId}" for [${events.join(', ')}]`,
        actorUid: actor.uid,
        actorRole: actor.role,
        sessionId: rawSessionId,
      });
      res.status(201).json({ webhook });
    } catch (err) {
      handleProviderError(res, err, 'Unable to register OpenWA webhook.');
    }
  });

  app.delete('/api/v1/messaging/webhooks/:sessionId/:webhookId', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_wh_del', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const sessionId = String(req.params.sessionId || '').trim();
    const webhookId = String(req.params.webhookId || '').trim();
    if (!SAFE_ID_RE.test(sessionId) || !SAFE_ID_RE.test(webhookId)) {
      res.status(400).json({ error: 'Invalid sessionId or webhookId.' });
      return;
    }
    try {
      const result = await openWaAdapter.deleteWebhook(sessionId, webhookId);
      res.status(result.ok ? 200 : 502).json({ ok: result.ok });
    } catch (err) {
      handleProviderError(res, err, 'Unable to delete OpenWA webhook.');
    }
  });

  // 14. Secure HMAC-SHA256 verified OpenWA webhook receiver
  app.post('/api/v1/messaging/webhooks/openwa', (req: RawBodyRequest, res: Response) => {
    if (!enforceRateLimit(req, res, 'msg_wh_in', 180)) return;
    const signatureHeader = req.headers['x-openwa-signature'];
    const sigStr = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const verified = verifyOpenWaSignature({
      rawBody,
      signatureHeader: sigStr,
      secret: openWaAdapter.getWebhookSecret(),
    });
    if (!verified.ok) {
      messagingStore.incrementRejectedWebhook();
      messagingStore.addAuditLog({
        level: 'security',
        category: 'webhook',
        message: `Rejected OpenWA webhook: ${verified.reason || 'signature verification failed'}`,
      });
      res.status(401).json({ error: verified.reason || 'Invalid webhook signature.' });
      return;
    }
    const eventHeader = req.headers['x-openwa-event'];
    const eventName = Array.isArray(eventHeader)
      ? eventHeader[0]
      : String(eventHeader || req.body?.event || '');
    const payload =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    res.status(200).json({ ok: true, ...messagingStore.processOpenWaWebhookEvent({ event: eventName, payload }) });
  });

  // 15. Official Meta WhatsApp Cloud API webhook verification & receiver
  app.get('/api/v1/messaging/webhooks/meta', (req, res) => {
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    const expected = metaCloudAdapter.getVerifyToken();
    if (mode === 'subscribe' && expected && token === expected) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    res.status(403).send('Forbidden');
  });

  app.post('/api/v1/messaging/webhooks/meta', (req: RawBodyRequest, res: Response) => {
    if (!enforceRateLimit(req, res, 'msg_wh_meta', 180)) return;
    const signatureHeader = req.headers['x-hub-signature-256'];
    const sigStr = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const verified = verifyMetaWebhookSignature({
      rawBody,
      signatureHeader: sigStr,
      secret: metaCloudAdapter.getAppSecret(),
    });
    if (!verified.ok) {
      messagingStore.incrementRejectedWebhook();
      res.status(401).json({ error: verified.reason || 'Invalid Meta webhook signature.' });
      return;
    }
    const payload =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    res.status(200).json({ ok: true, ...messagingStore.processMetaWebhookPayload(payload) });
  });

  // 16. Least-privilege OpenWA API key management (admin-only)
  app.get('/api/v1/messaging/api-keys', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_keys_get', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;
    res.setHeader('Cache-Control', 'no-store');
    if (!openWaAdapter.isConfigured()) {
      res.status(200).json({ connected: false, keys: [] });
      return;
    }
    try {
      res.status(200).json({ connected: true, keys: await openWaAdapter.listApiKeys() });
    } catch (err) {
      handleProviderError(res, err, 'Unable to read OpenWA API keys.');
    }
  });

  app.post('/api/v1/messaging/api-keys', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_keys_post', 10)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const roleRaw = String(req.body?.role || 'viewer').toLowerCase();
    const role: MessagingRole = roleRaw === 'admin' || roleRaw === 'operator' ? roleRaw : 'viewer';
    const rawSessions: unknown[] = Array.isArray(req.body?.allowedSessions) ? req.body.allowedSessions : [];
    const rawChats: unknown[] = Array.isArray(req.body?.allowedChats) ? req.body.allowedChats : [];
    const allowedSessions: string[] = rawSessions
      .map((s: unknown) => String(s))
      .filter((s: string) => SAFE_ID_RE.test(s))
      .slice(0, 20);
    const allowedChats: string[] = rawChats
      .map((s: unknown) => String(s).trim())
      .filter(Boolean)
      .slice(0, 50);

    if (name.length < 2) {
      res.status(400).json({ error: 'API key name must be at least 2 characters.' });
      return;
    }

    try {
      const created = await openWaAdapter.createScopedApiKey({ name, role, allowedSessions, allowedChats });
      messagingStore.addAuditLog({
        level: 'security',
        category: 'api_key',
        message: `Admin provisioned scoped OpenWA key "${name}" (role=${role}, sessions=${allowedSessions.length})`,
        actorUid: actor.uid,
        actorRole: actor.role,
      });
      res.status(201).json(created);
    } catch (err) {
      handleProviderError(res, err, 'Unable to create scoped OpenWA API key.');
    }
  });

  app.delete('/api/v1/messaging/api-keys/:keyId', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_keys_del', 15)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;
    const keyId = String(req.params.keyId || '').trim();
    if (!SAFE_ID_RE.test(keyId)) {
      res.status(400).json({ error: 'Invalid API key identifier.' });
      return;
    }
    try {
      const result = await openWaAdapter.deleteApiKey(keyId);
      res.status(result.ok ? 200 : 502).json({ ok: result.ok });
    } catch (err) {
      handleProviderError(res, err, 'Unable to revoke OpenWA API key.');
    }
  });

  // 17. Security posture summary (admin-only — zero secret values)
  app.get('/api/v1/messaging/security', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_sec', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;

    const env = { ...metaCloudAdapter.getEnvStatus(), ...openWaAdapter.getEnvStatus() };
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      activeProvider: getActiveWhatsAppProviderKind(),
      env,
      controls: [
        {
          id: 'provider_policy',
          label: 'Provider-switchable (Meta Cloud recommended, OpenWA experimental)',
          active: true,
          detail: 'OpenWA unofficial client is disabled unless explicitly opted in.',
        },
        {
          id: 'backend_only_creds',
          label: 'Backend-only credentials (never in frontend bundle)',
          active: true,
          detail: 'META_WA_* and OPENWA_* tokens stay strictly in server process.env.',
        },
        {
          id: 'hmac_webhooks',
          label: 'HMAC-SHA256 raw-body webhook verification',
          active: Boolean(env.META_WA_APP_SECRET || env.OPENWA_WEBHOOK_SECRET),
          detail: 'Verifies X-Hub-Signature-256 (Meta) and X-OpenWA-Signature (OpenWA) with timingSafeEqual.',
        },
        {
          id: 'ai_no_autonomous_send',
          label: 'AI drafts require explicit human authorization',
          active: true,
          detail: '/api/v1/messaging/ai/draft only generates text; it never sends messages automatically.',
        },
        {
          id: 'consent_and_erasure',
          label: 'Opt-in consent gate, STOP opt-out, and contact deletion',
          active: true,
          detail: 'Every outbound send requires consent confirmation; phone numbers are masked in logs.',
        },
        {
          id: 'rbac_scoping',
          label: 'RBAC + session-scoped permissions',
          active: true,
          detail: 'Admin-only QR, API keys, webhooks, provider switching, and logs; operator session scoping.',
        },
      ],
    });
  });

  // 18. Audit logs, usage stats, opt-out & contact erasure
  app.get('/api/v1/messaging/logs', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_logs', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ logs: messagingStore.listLogs(150) });
  });

  app.get('/api/v1/messaging/usage', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_usage', 40)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator', 'viewer']);
    if (!actor) return;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      usage: messagingStore.getUsageStats(),
      sessionStatuses: messagingStore.getSessionStatusMap(),
    });
  });

  app.post('/api/v1/messaging/consent/opt-out', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_optout', 30)) return;
    const actor = await requireMessagingRole(req, res, ['admin', 'operator']);
    if (!actor) return;
    const check = validateStrictObject<{ recipient: string }>(req.body, {
      recipient: { type: 'string', required: true, minLength: 7, maxLength: 80 },
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, fields: check.fields });
      return;
    }
    const normalized = normalizeWhatsAppChatId(check.value.recipient);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    messagingStore.optOutRecipient(normalized.chatId);
    messagingStore.addAuditLog({
      level: 'info',
      category: 'consent',
      message: 'Added recipient to opt-out suppression list',
      actorUid: actor.uid,
      actorRole: actor.role,
    });
    res.status(200).json({ ok: true });
  });

  app.delete('/api/v1/messaging/contacts/:chatIdHash', async (req, res) => {
    if (!enforceRateLimit(req, res, 'msg_erase', 20)) return;
    const actor = await requireMessagingRole(req, res, ['admin']);
    if (!actor) return;
    const hash = String(req.params.chatIdHash || '').trim();
    if (!/^[a-f0-9]{12,64}$/i.test(hash)) {
      res.status(400).json({ error: 'Invalid contact hash identifier.' });
      return;
    }
    const deleted = messagingStore.deleteContactData(hash);
    messagingStore.addAuditLog({
      level: 'info',
      category: 'privacy',
      message: `Erased contact history (${deleted.deletedMessages} messages, ${deleted.deletedSchedules} schedules)`,
      actorUid: actor.uid,
      actorRole: actor.role,
    });
    res.status(200).json({ ok: true, ...deleted });
  });
}
