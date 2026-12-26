/**
 * SCARVEX Universal Messaging Gateway / SCARVEX WhatsApp Connect
 * Provider-Switchable WhatsApp Architecture (Meta Cloud API + Experimental OpenWA v0.42.0)
 *
 * Compatibility & policy invariants:
 * - Official Meta WhatsApp Business Cloud API (`meta_cloud`) is PREFERRED for
 *   production school, student, and parent communication.
 * - Self-hosted OpenWA (`openwa`, https://github.com/rmyndharis/OpenWA, v0.42.0)
 *   uses unofficial WhatsApp Web client integrations. It is marked EXPERIMENTAL and
 *   only enabled when explicitly opted in via `OPENWA_EXPERIMENTAL_ENABLED=true`
 *   (or explicit admin runtime acknowledgement).
 * - OpenWA and Meta Cloud handle WhatsApp ONLY — NEVER carrier SMS. A separate
 *   provider-independent SMS adapter slot is preserved for future integration.
 * - All credentials stay strictly server-side (`process.env`).
 */
import crypto from 'node:crypto';
import { assertSafePublicUrl, sanitizeErrorForClient } from './serverSecurity.ts';
import type {
  ConsentBasis,
  MessageDeliveryStatus,
  MessageTemplateRecord,
  MessagingAuditLogEntry,
  MessagingChannel,
  MessagingMessageRecord,
  MessagingProviderHealth,
  MessagingRole,
  MessagingUsageStats,
  OpenWaSessionStatus,
  OpenWaWebhookSubscription,
  ScheduledNotificationRecord,
  ScopedApiKeyMetadata,
  SourceApp,
  TemplateCategory,
  WhatsAppProviderKind,
  WhatsAppSessionSummary,
} from './src/types/messaging.ts';

export const OPENWA_REPO_URL = 'https://github.com/rmyndharis/OpenWA';
export const OPENWA_TARGET_RELEASE = 'v0.42.0';
export const OPENWA_DISCONNECTED_MESSAGE = 'OpenWA Gateway: Ready for Backend Connection';
export const META_DISCONNECTED_MESSAGE = 'Meta WhatsApp Cloud API: Ready for Credentials';

export const OPENWA_SUPPORTED_EVENTS = [
  'message.received',
  'message.ack',
  'message.failed',
  'session.status',
  'session.qr',
  'session.connected',
  'session.disconnected',
] as const;

export interface SendMessageParams {
  sessionId: string;
  chatId: string;
  text: string;
  consentBasis: ConsentBasis;
  consentConfirmed: boolean;
  sourceApp: SourceApp;
  templateId?: string;
  actorUid?: string;
}

export interface SendMediaParams extends SendMessageParams {
  mediaUrl: string;
  mediaType: 'document' | 'image';
  filename?: string;
  caption?: string;
}

export interface SendMessageResult {
  externalMessageId?: string;
  status: MessageDeliveryStatus;
  rawStatus?: string;
}

export interface MessagingProviderAdapter {
  readonly id: string;
  readonly name: string;
  readonly channel: MessagingChannel;
  isConfigured(): boolean;
  getHealth(): Promise<MessagingProviderHealth>;
  sendTextMessage(params: SendMessageParams): Promise<SendMessageResult>;
}

const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
const WHATSAPP_JID_RE = /^(\d{7,15})@c\.us$|^([a-zA-Z0-9_-]{6,64})@g\.us$/;

export function maskWhatsAppChatId(chatId: string): string {
  const clean = String(chatId || '').trim();
  const [userPart, domain] = clean.split('@');
  if (!userPart) return '***';
  if (domain === 'g.us') {
    return `group:${userPart.slice(0, 4)}***${userPart.slice(-2)}@g.us`;
  }
  const digits = userPart.replace(/\D/g, '');
  if (digits.length <= 4) return '***@c.us';
  return `${digits.slice(0, 2)}${'*'.repeat(Math.max(2, digits.length - 4))}${digits.slice(-2)}@${domain || 'c.us'}`;
}

export function hashChatId(chatId: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(chatId.trim().toLowerCase())
    .digest('hex')
    .slice(0, 24);
}

export function normalizeWhatsAppChatId(
  rawInput: string,
): { ok: true; chatId: string } | { ok: false; error: string } {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Recipient phone number or WhatsApp chatId is required.' };
  }
  if (trimmed.includes('@')) {
    if (!WHATSAPP_JID_RE.test(trimmed)) {
      return {
        ok: false,
        error: 'Invalid WhatsApp JID format. Use <country+number>@c.us or <groupId>@g.us.',
      };
    }
    return { ok: true, chatId: trimmed };
  }
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      ok: false,
      error: 'Phone number must contain 7 to 15 digits including country code (e.g., 919876543210).',
    };
  }
  return { ok: true, chatId: `${digits}@c.us` };
}

function verifyHmacSha256Header(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  secret: string;
  headerLabel: string;
  minSecretLen: number;
}): { ok: boolean; reason?: string } {
  const secret = String(params.secret || '').trim();
  if (!secret || secret.length < params.minSecretLen) {
    return {
      ok: false,
      reason: `Webhook secret is not configured (minimum ${params.minSecretLen} characters required).`,
    };
  }
  const header = String(params.signatureHeader || '').trim();
  if (!header.startsWith('sha256=')) {
    return { ok: false, reason: `Missing or invalid ${params.headerLabel} prefix.` };
  }
  const providedHex = header.slice('sha256='.length).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    return { ok: false, reason: 'Malformed SHA-256 signature digest.' };
  }
  const bodyBuf = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : Buffer.from(String(params.rawBody || ''), 'utf8');
  const expectedHex = crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex').toLowerCase();
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false, reason: 'HMAC-SHA256 signature mismatch.' };
  }
  return { ok: true };
}

/** Constant-time HMAC-SHA256 verification for OpenWA `X-OpenWA-Signature` headers. */
export function verifyOpenWaSignature(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  secret: string;
}): { ok: boolean; reason?: string } {
  return verifyHmacSha256Header({
    ...params,
    headerLabel: 'X-OpenWA-Signature',
    minSecretLen: 16,
  });
}

/** Constant-time HMAC-SHA256 verification for Meta Cloud `X-Hub-Signature-256` headers. */
export function verifyMetaWebhookSignature(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  secret: string;
}): { ok: boolean; reason?: string } {
  return verifyHmacSha256Header({
    ...params,
    headerLabel: 'X-Hub-Signature-256',
    minSecretLen: 8,
  });
}

/** Safe plain-text variable rendering for message templates (never injects HTML). */
export function renderTemplateBody(templateBody: string, variables: Record<string, string>): string {
  return String(templateBody || '').replace(/\{\{\s*([a-zA-Z0-9_]{1,40})\s*\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return typeof val === 'string' && val.trim().length > 0 ? val.trim().slice(0, 300) : `{{${key}}}`;
  });
}

export function extractTemplateVariables(templateBody: string): string[] {
  const vars = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]{1,40})\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(templateBody)) !== null) {
    vars.add(m[1]);
  }
  return Array.from(vars);
}

function normalizeOpenWaStatus(raw: unknown): OpenWaSessionStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'ready' || s === 'connected' || s === 'open' || s === 'working') return 'ready';
  if (s === 'qr_ready' || s === 'qr' || s === 'scan_qr_code') return 'qr_ready';
  if (s === 'initializing' || s === 'starting') return 'initializing';
  if (s === 'authenticating' || s === 'pairing') return 'authenticating';
  if (s === 'disconnected' || s === 'close' || s === 'closed') return 'disconnected';
  if (s === 'stopped') return 'stopped';
  if (s === 'failed' || s === 'error') return 'failed';
  return 'created';
}

function mapOpenWaAckToStatus(ack: unknown): MessageDeliveryStatus {
  if (typeof ack === 'number') {
    if (ack >= 3) return 'read';
    if (ack === 2) return 'delivered';
    if (ack === 1) return 'sent';
    if (ack < 0) return 'failed';
    return 'queued';
  }
  const s = String(ack || '').trim().toLowerCase();
  if (s === 'read' || s === 'played' || s === 'viewed') return 'read';
  if (s === 'delivered' || s === 'device') return 'delivered';
  if (s === 'sent' || s === 'server' || s === 'ok') return 'sent';
  if (s === 'failed' || s === 'error') return 'failed';
  return 'queued';
}

function parseEndpointHost(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

/**
 * Official Meta WhatsApp Business Cloud API Adapter (PREFERRED for production schools & parents).
 */
export class MetaWhatsAppCloudAdapter implements MessagingProviderAdapter {
  readonly id = 'meta_cloud';
  readonly name = 'Meta WhatsApp Business Cloud API (Official)';
  readonly channel: MessagingChannel = 'whatsapp';

  private getPhoneNumberId(): string {
    return String(process.env.META_WA_PHONE_NUMBER_ID || '').trim();
  }

  private getAccessToken(): string {
    return String(process.env.META_WA_ACCESS_TOKEN || '').trim();
  }

  private getGraphVersion(): string {
    const raw = String(process.env.META_WA_GRAPH_VERSION || 'v21.0').trim();
    return /^v\d{1,2}\.\d{1,2}$/.test(raw) ? raw : 'v21.0';
  }

  getAppSecret(): string {
    return String(process.env.META_WA_APP_SECRET || '').trim();
  }

  getVerifyToken(): string {
    return String(process.env.META_WA_VERIFY_TOKEN || '').trim();
  }

  getEnvStatus() {
    return {
      META_WA_PHONE_NUMBER_ID: Boolean(this.getPhoneNumberId()),
      META_WA_ACCESS_TOKEN: Boolean(this.getAccessToken()),
      META_WA_APP_SECRET: Boolean(this.getAppSecret()),
      META_WA_VERIFY_TOKEN: Boolean(this.getVerifyToken()),
    };
  }

  isConfigured(): boolean {
    return Boolean(this.getPhoneNumberId() && this.getAccessToken());
  }

  async getHealth(): Promise<MessagingProviderHealth> {
    const nowIso = new Date().toISOString();
    const configured = this.isConfigured();
    if (!configured) {
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: true,
        experimental: false,
        enabled: false,
        configured: false,
        connected: false,
        statusMessage: META_DISCONNECTED_MESSAGE,
        webhookSecretConfigured: Boolean(this.getAppSecret()),
        lastCheckedAt: nowIso,
      };
    }

    const started = Date.now();
    try {
      const url = `https://graph.facebook.com/${this.getGraphVersion()}/${encodeURIComponent(this.getPhoneNumberId())}?fields=verified_name,display_phone_number`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.getAccessToken()}` },
        signal: AbortSignal.timeout(6_000),
      });
      const latencyMs = Date.now() - started;
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: true,
        experimental: false,
        enabled: true,
        configured: true,
        connected: resp.ok,
        statusMessage: resp.ok
          ? `Connected to Meta WhatsApp Cloud API (${this.getGraphVersion()})`
          : `Meta Cloud API responded with HTTP ${resp.status}`,
        endpointHost: 'graph.facebook.com',
        webhookSecretConfigured: Boolean(this.getAppSecret()),
        lastCheckedAt: nowIso,
        latencyMs,
      };
    } catch (err) {
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: true,
        experimental: false,
        enabled: true,
        configured: true,
        connected: false,
        statusMessage: sanitizeErrorForClient(err, 'Unable to reach Meta WhatsApp Cloud API.'),
        endpointHost: 'graph.facebook.com',
        webhookSecretConfigured: Boolean(this.getAppSecret()),
        lastCheckedAt: nowIso,
      };
    }
  }

  async sendTextMessage(params: SendMessageParams): Promise<SendMessageResult> {
    if (!this.isConfigured()) throw new Error('META_WA_UNCONFIGURED');
    const digits = params.chatId.replace(/@.+$/, '').replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) throw new Error('INVALID_META_RECIPIENT');

    const url = `https://graph.facebook.com/${this.getGraphVersion()}/${encodeURIComponent(this.getPhoneNumberId())}/messages`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.getAccessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digits,
        type: 'text',
        text: { preview_url: false, body: params.text },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) throw new Error(`META_WA_SEND_FAILED_${resp.status}`);
    const data = (await resp.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> };
    return {
      externalMessageId: data.messages?.[0]?.id,
      status: 'sent',
      rawStatus: 'accepted',
    };
  }

  async sendMediaMessage(params: SendMediaParams): Promise<SendMessageResult> {
    if (!this.isConfigured()) throw new Error('META_WA_UNCONFIGURED');
    const digits = params.chatId.replace(/@.+$/, '').replace(/\D/g, '');
    const safeUrl = await assertSafePublicUrl(params.mediaUrl, { httpsOnly: true, resolveDns: true });
    if (!safeUrl.ok) throw new Error(`MEDIA_URL_REJECTED: ${safeUrl.error}`);

    const url = `https://graph.facebook.com/${this.getGraphVersion()}/${encodeURIComponent(this.getPhoneNumberId())}/messages`;
    const mediaPayload =
      params.mediaType === 'document'
        ? {
            link: safeUrl.url.toString(),
            caption: params.caption || params.text,
            ...(params.filename ? { filename: params.filename.slice(0, 120) } : {}),
          }
        : {
            link: safeUrl.url.toString(),
            caption: params.caption || params.text,
          };

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.getAccessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: digits,
        type: params.mediaType,
        [params.mediaType]: mediaPayload,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!resp.ok) throw new Error(`META_WA_MEDIA_FAILED_${resp.status}`);
    const data = (await resp.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> };
    return {
      externalMessageId: data.messages?.[0]?.id,
      status: 'sent',
      rawStatus: 'accepted',
    };
  }
}

/**
 * Self-hosted OpenWA v0.42.0 Adapter (Experimental / unofficial WhatsApp Web client).
 */
export class OpenWaProviderAdapter implements MessagingProviderAdapter {
  readonly id = 'openwa';
  readonly name = 'OpenWA v0.42.0 (Experimental Self-Hosted)';
  readonly channel: MessagingChannel = 'whatsapp';

  private runtimeUrlOverride: string | null = null;
  private defaultSessionOverride: string | null = null;
  private runtimeExperimentalAck = false;

  private getBaseUrl(): string | null {
    const candidate = (this.runtimeUrlOverride || process.env.OPENWA_API_URL || '').trim();
    if (!candidate) return null;
    return candidate.replace(/\/+$/, '');
  }

  private getApiKey(): string {
    return String(process.env.OPENWA_API_KEY || '').trim();
  }

  isExperimentalEnabled(): boolean {
    return (
      this.runtimeExperimentalAck ||
      String(process.env.OPENWA_EXPERIMENTAL_ENABLED || '').toLowerCase() === 'true'
    );
  }

  setExperimentalAcknowledgement(acknowledged: boolean): void {
    this.runtimeExperimentalAck = acknowledged;
  }

  getWebhookSecret(): string {
    return String(process.env.OPENWA_WEBHOOK_SECRET || '').trim();
  }

  getDefaultSession(): string {
    return (this.defaultSessionOverride || process.env.OPENWA_DEFAULT_SESSION || '').trim();
  }

  getEnvStatus() {
    return {
      OPENWA_EXPERIMENTAL_ENABLED: this.isExperimentalEnabled(),
      OPENWA_API_URL: Boolean(this.getBaseUrl()),
      OPENWA_API_KEY: Boolean(this.getApiKey()),
      OPENWA_WEBHOOK_SECRET: this.getWebhookSecret().length >= 16,
      OPENWA_DEFAULT_SESSION: Boolean(this.getDefaultSession()),
      OPENWA_ALLOW_LOCAL_HTTP: String(process.env.OPENWA_ALLOW_LOCAL_HTTP || '').toLowerCase() === 'true',
    };
  }

  configureRuntimeEndpoint(url: string | null, defaultSession?: string): void {
    this.runtimeUrlOverride = url ? url.replace(/\/+$/, '') : null;
    if (typeof defaultSession === 'string') {
      this.defaultSessionOverride = defaultSession.trim() || null;
    }
  }

  isConfigured(): boolean {
    return Boolean(this.isExperimentalEnabled() && this.getBaseUrl() && this.getApiKey());
  }

  private async requestOpenWa(
    method: 'GET' | 'POST' | 'DELETE',
    apiPath: string,
    body?: Record<string, unknown>,
    timeoutMs = 10_000,
  ): Promise<{ ok: boolean; status: number; data: unknown }> {
    if (!this.isExperimentalEnabled()) {
      throw new Error('OPENWA_EXPERIMENTAL_DISABLED');
    }
    const baseUrl = this.getBaseUrl();
    const apiKey = this.getApiKey();
    if (!baseUrl || !apiKey) {
      throw new Error('OPENWA_BACKEND_UNCONFIGURED');
    }

    const allowLocal = String(process.env.OPENWA_ALLOW_LOCAL_HTTP || '').toLowerCase() === 'true';
    const safety = await assertSafePublicUrl(`${baseUrl}${apiPath}`, {
      httpsOnly: !allowLocal,
      resolveDns: !allowLocal,
    });
    if (!safety.ok) {
      throw new Error(`OPENWA_URL_REJECTED: ${safety.error}`);
    }

    const resp = await fetch(safety.url.toString(), {
      method,
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const contentType = String(resp.headers.get('content-type') || '');
    const data = contentType.includes('application/json')
      ? await resp.json().catch(() => null)
      : await resp.text().catch(() => '');

    return { ok: resp.ok, status: resp.status, data };
  }

  async getHealth(): Promise<MessagingProviderHealth> {
    const baseUrl = this.getBaseUrl();
    const experimentalEnabled = this.isExperimentalEnabled();
    const configured = Boolean(baseUrl && this.getApiKey());
    const webhookSecretConfigured = this.getWebhookSecret().length >= 16;
    const nowIso = new Date().toISOString();

    if (!experimentalEnabled) {
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: false,
        experimental: true,
        enabled: false,
        repoUrl: OPENWA_REPO_URL,
        releaseVersion: OPENWA_TARGET_RELEASE,
        configured,
        connected: false,
        statusMessage: 'OpenWA disabled until experimental unofficial-client risk is acknowledged',
        endpointHost: parseEndpointHost(baseUrl),
        webhookSecretConfigured,
        lastCheckedAt: nowIso,
      };
    }

    if (!configured) {
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: false,
        experimental: true,
        enabled: true,
        repoUrl: OPENWA_REPO_URL,
        releaseVersion: OPENWA_TARGET_RELEASE,
        configured: false,
        connected: false,
        statusMessage: OPENWA_DISCONNECTED_MESSAGE,
        endpointHost: parseEndpointHost(baseUrl),
        webhookSecretConfigured,
        lastCheckedAt: nowIso,
      };
    }

    const started = Date.now();
    try {
      const res = await this.requestOpenWa('GET', '/api/health', undefined, 6_000);
      const latencyMs = Date.now() - started;
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: false,
        experimental: true,
        enabled: true,
        repoUrl: OPENWA_REPO_URL,
        releaseVersion: OPENWA_TARGET_RELEASE,
        configured: true,
        connected: res.ok,
        statusMessage: res.ok
          ? `Connected to OpenWA (${OPENWA_TARGET_RELEASE})`
          : `OpenWA endpoint responded with HTTP ${res.status}`,
        endpointHost: parseEndpointHost(baseUrl),
        webhookSecretConfigured,
        lastCheckedAt: nowIso,
        latencyMs,
      };
    } catch (err) {
      return {
        channel: 'whatsapp',
        providerId: this.id,
        providerName: this.name,
        official: false,
        experimental: true,
        enabled: true,
        repoUrl: OPENWA_REPO_URL,
        releaseVersion: OPENWA_TARGET_RELEASE,
        configured: true,
        connected: false,
        statusMessage: sanitizeErrorForClient(err, 'Unable to reach OpenWA API gateway.'),
        endpointHost: parseEndpointHost(baseUrl),
        webhookSecretConfigured,
        lastCheckedAt: nowIso,
      };
    }
  }

  async listSessions(): Promise<WhatsAppSessionSummary[]> {
    const res = await this.requestOpenWa('GET', '/api/sessions');
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const list = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { data?: unknown[] })?.data)
        ? (res.data as { data: unknown[] }).data
        : Array.isArray((res.data as { sessions?: unknown[] })?.sessions)
          ? (res.data as { sessions: unknown[] }).sessions
          : [];
    return list.map((item) => {
      const s = (item || {}) as Record<string, unknown>;
      const rawPhone = typeof s.phone === 'string' ? s.phone : typeof s.me === 'string' ? s.me : '';
      return {
        id: String(s.id || s.sessionId || s.name || '').trim(),
        name: String(s.name || s.id || 'session').trim(),
        status: normalizeOpenWaStatus(s.status),
        phoneNumberMasked: rawPhone ? maskWhatsAppChatId(rawPhone) : undefined,
        pushName: typeof s.pushName === 'string' ? s.pushName.slice(0, 80) : undefined,
        engine: typeof s.engine === 'string' ? s.engine.slice(0, 40) : undefined,
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : undefined,
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : undefined,
      };
    });
  }

  async createSession(name: string): Promise<WhatsAppSessionSummary> {
    const res = await this.requestOpenWa('POST', '/api/sessions', { name });
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const s = ((res.data as { data?: Record<string, unknown> })?.data || res.data || {}) as Record<
      string,
      unknown
    >;
    return {
      id: String(s.id || s.sessionId || name).trim(),
      name: String(s.name || name).trim(),
      status: normalizeOpenWaStatus(s.status || 'created'),
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
    };
  }

  async sessionAction(
    sessionId: string,
    action: 'start' | 'stop' | 'restart' | 'logout',
  ): Promise<{ ok: boolean; status: number }> {
    if (!SAFE_SESSION_ID_RE.test(sessionId)) throw new Error('INVALID_SESSION_ID');
    const res = await this.requestOpenWa('POST', `/api/sessions/${encodeURIComponent(sessionId)}/${action}`);
    return { ok: res.ok, status: res.status };
  }

  async deleteSession(sessionId: string): Promise<{ ok: boolean; status: number }> {
    if (!SAFE_SESSION_ID_RE.test(sessionId)) throw new Error('INVALID_SESSION_ID');
    const res = await this.requestOpenWa('DELETE', `/api/sessions/${encodeURIComponent(sessionId)}`);
    return { ok: res.ok, status: res.status };
  }

  async getSessionQr(sessionId: string): Promise<{
    available: boolean;
    qrDataUrl?: string;
    status?: OpenWaSessionStatus;
    message?: string;
  }> {
    if (!SAFE_SESSION_ID_RE.test(sessionId)) throw new Error('INVALID_SESSION_ID');
    const res = await this.requestOpenWa('GET', `/api/sessions/${encodeURIComponent(sessionId)}/qr`);
    if (res.status === 404 || res.status === 409) {
      return {
        available: false,
        message: 'No active QR code for this session. Start the session and wait for qr_ready status.',
      };
    }
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const obj = (res.data || {}) as Record<string, unknown>;
    const rawQr =
      typeof obj.qr === 'string'
        ? obj.qr
        : typeof obj.qrCode === 'string'
          ? obj.qrCode
          : typeof obj.data === 'string'
            ? obj.data
            : typeof (obj.data as Record<string, unknown>)?.qr === 'string'
              ? String((obj.data as Record<string, unknown>).qr)
              : '';
    if (!rawQr) {
      return {
        available: false,
        status: normalizeOpenWaStatus(obj.status),
        message: 'QR code is not yet ready from OpenWA.',
      };
    }
    const isSafeDataUrl = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawQr);
    return {
      available: isSafeDataUrl,
      qrDataUrl: isSafeDataUrl ? rawQr : undefined,
      status: 'qr_ready',
      message: isSafeDataUrl ? undefined : 'OpenWA returned an unsupported QR format.',
    };
  }

  async sendTextMessage(params: SendMessageParams): Promise<SendMessageResult> {
    if (!SAFE_SESSION_ID_RE.test(params.sessionId)) throw new Error('INVALID_SESSION_ID');
    const res = await this.requestOpenWa(
      'POST',
      `/api/sessions/${encodeURIComponent(params.sessionId)}/messages/send-text`,
      { chatId: params.chatId, text: params.text },
    );
    if (!res.ok) throw new Error(`OPENWA_SEND_FAILED_${res.status}`);
    const obj = (res.data || {}) as Record<string, unknown>;
    const inner = (obj.data || obj) as Record<string, unknown>;
    return {
      externalMessageId:
        typeof inner.id === 'string'
          ? inner.id
          : typeof inner.messageId === 'string'
            ? inner.messageId
            : undefined,
      status: 'sent',
      rawStatus: typeof inner.status === 'string' ? inner.status : 'sent',
    };
  }

  async sendMediaMessage(params: SendMediaParams): Promise<SendMessageResult> {
    if (!SAFE_SESSION_ID_RE.test(params.sessionId)) throw new Error('INVALID_SESSION_ID');
    const safeUrl = await assertSafePublicUrl(params.mediaUrl, { httpsOnly: true, resolveDns: true });
    if (!safeUrl.ok) throw new Error(`MEDIA_URL_REJECTED: ${safeUrl.error}`);
    const endpoint = params.mediaType === 'image' ? 'send-image' : 'send-file';
    const res = await this.requestOpenWa(
      'POST',
      `/api/sessions/${encodeURIComponent(params.sessionId)}/messages/${endpoint}`,
      {
        chatId: params.chatId,
        url: safeUrl.url.toString(),
        caption: params.caption || params.text,
        ...(params.filename ? { filename: params.filename.slice(0, 120) } : {}),
      },
    );
    if (!res.ok) throw new Error(`OPENWA_MEDIA_FAILED_${res.status}`);
    const obj = (res.data || {}) as Record<string, unknown>;
    const inner = (obj.data || obj) as Record<string, unknown>;
    return {
      externalMessageId:
        typeof inner.id === 'string'
          ? inner.id
          : typeof inner.messageId === 'string'
            ? inner.messageId
            : undefined,
      status: 'sent',
      rawStatus: typeof inner.status === 'string' ? inner.status : 'sent',
    };
  }

  async listWebhooks(sessionId: string): Promise<OpenWaWebhookSubscription[]> {
    if (!SAFE_SESSION_ID_RE.test(sessionId)) throw new Error('INVALID_SESSION_ID');
    const res = await this.requestOpenWa('GET', `/api/sessions/${encodeURIComponent(sessionId)}/webhooks`);
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const list = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { data?: unknown[] })?.data)
        ? (res.data as { data: unknown[] }).data
        : [];
    return list.map((item) => {
      const w = (item || {}) as Record<string, unknown>;
      return {
        id: String(w.id || ''),
        sessionId,
        url: String(w.url || ''),
        events: Array.isArray(w.events) ? w.events.map((e) => String(e)) : [],
        secretConfigured: Boolean(w.hasSecret || w.secret),
        retryCount: Number(w.retryCount ?? 3),
        active: w.active !== false,
        createdAt: typeof w.createdAt === 'string' ? w.createdAt : undefined,
      };
    });
  }

  async createWebhook(params: {
    sessionId: string;
    url: string;
    events: string[];
    secret?: string;
    retryCount?: number;
  }): Promise<OpenWaWebhookSubscription> {
    if (!SAFE_SESSION_ID_RE.test(params.sessionId)) throw new Error('INVALID_SESSION_ID');
    const payload: Record<string, unknown> = {
      url: params.url,
      events: params.events,
      retryCount: params.retryCount ?? 3,
    };
    const effectiveSecret = params.secret || this.getWebhookSecret();
    if (effectiveSecret) payload.secret = effectiveSecret;
    const res = await this.requestOpenWa(
      'POST',
      `/api/sessions/${encodeURIComponent(params.sessionId)}/webhooks`,
      payload,
    );
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const w = ((res.data as { data?: Record<string, unknown> })?.data || res.data || {}) as Record<
      string,
      unknown
    >;
    return {
      id: String(w.id || ''),
      sessionId: params.sessionId,
      url: String(w.url || params.url),
      events: Array.isArray(w.events) ? w.events.map((e) => String(e)) : params.events,
      secretConfigured: Boolean(effectiveSecret),
      retryCount: Number(w.retryCount ?? params.retryCount ?? 3),
      active: true,
      createdAt: typeof w.createdAt === 'string' ? w.createdAt : new Date().toISOString(),
    };
  }

  async deleteWebhook(sessionId: string, webhookId: string): Promise<{ ok: boolean; status: number }> {
    if (!SAFE_SESSION_ID_RE.test(sessionId) || !SAFE_SESSION_ID_RE.test(webhookId)) {
      throw new Error('INVALID_ID');
    }
    const res = await this.requestOpenWa(
      'DELETE',
      `/api/sessions/${encodeURIComponent(sessionId)}/webhooks/${encodeURIComponent(webhookId)}`,
    );
    return { ok: res.ok, status: res.status };
  }

  async listApiKeys(): Promise<ScopedApiKeyMetadata[]> {
    const res = await this.requestOpenWa('GET', '/api/keys');
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const list = Array.isArray(res.data)
      ? res.data
      : Array.isArray((res.data as { data?: unknown[] })?.data)
        ? (res.data as { data: unknown[] }).data
        : [];
    return list.map((item) => {
      const k = (item || {}) as Record<string, unknown>;
      const rawRole = String(k.role || 'viewer').toLowerCase();
      const role: MessagingRole = rawRole === 'admin' || rawRole === 'operator' ? rawRole : 'viewer';
      return {
        id: String(k.id || ''),
        name: String(k.name || 'Scoped Key').slice(0, 80),
        prefix: String(k.prefix || k.keyPrefix || 'owa_k1_***').slice(0, 24),
        role,
        allowedSessions: Array.isArray(k.allowedSessions) ? k.allowedSessions.map(String) : [],
        allowedChats: Array.isArray(k.allowedChats) ? k.allowedChats.map(String) : [],
        active: k.active !== false && !k.revoked,
        createdAt: typeof k.createdAt === 'string' ? k.createdAt : undefined,
        lastUsedAt: typeof k.lastUsedAt === 'string' ? k.lastUsedAt : undefined,
      };
    });
  }

  async createScopedApiKey(params: {
    name: string;
    role: MessagingRole;
    allowedSessions: string[];
    allowedChats: string[];
  }): Promise<{ metadata: ScopedApiKeyMetadata; oneTimeKey?: string }> {
    const res = await this.requestOpenWa('POST', '/api/keys', {
      name: params.name,
      role: params.role,
      ...(params.allowedSessions.length > 0 ? { allowedSessions: params.allowedSessions } : {}),
      ...(params.allowedChats.length > 0 ? { allowedChats: params.allowedChats } : {}),
    });
    if (!res.ok) throw new Error(`OPENWA_HTTP_${res.status}`);
    const k = ((res.data as { data?: Record<string, unknown> })?.data || res.data || {}) as Record<
      string,
      unknown
    >;
    const rawKey = typeof k.key === 'string' ? k.key : typeof k.apiKey === 'string' ? k.apiKey : undefined;
    return {
      metadata: {
        id: String(k.id || ''),
        name: String(k.name || params.name),
        prefix: rawKey ? `${rawKey.slice(0, 12)}***` : String(k.prefix || 'owa_k1_***'),
        role: params.role,
        allowedSessions: params.allowedSessions,
        allowedChats: params.allowedChats,
        active: true,
        createdAt: typeof k.createdAt === 'string' ? k.createdAt : new Date().toISOString(),
      },
      oneTimeKey: rawKey,
    };
  }

  async deleteApiKey(keyId: string): Promise<{ ok: boolean; status: number }> {
    if (!SAFE_SESSION_ID_RE.test(keyId)) throw new Error('INVALID_KEY_ID');
    const res = await this.requestOpenWa('DELETE', `/api/keys/${encodeURIComponent(keyId)}`);
    return { ok: res.ok, status: res.status };
  }
}

export class UnconfiguredSmsAdapter implements MessagingProviderAdapter {
  readonly id = 'sms_unconfigured';
  readonly name = 'Carrier SMS (Unconfigured)';
  readonly channel: MessagingChannel = 'sms';

  isConfigured(): boolean {
    return false;
  }

  async getHealth(): Promise<MessagingProviderHealth> {
    return {
      channel: 'sms',
      providerId: this.id,
      providerName: this.name,
      configured: false,
      connected: false,
      statusMessage:
        'Carrier SMS provider not configured — OpenWA and Meta Cloud handle WhatsApp only, not SMS.',
      lastCheckedAt: new Date().toISOString(),
    };
  }

  async sendTextMessage(): Promise<SendMessageResult> {
    throw new Error('SMS_PROVIDER_NOT_CONFIGURED');
  }
}

const DEFAULT_TEMPLATES: MessageTemplateRecord[] = [
  {
    id: 'tpl_homework',
    name: 'Homework Notification',
    category: 'homework_notification',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'SCARVEX Homework Update ({{subject}}): {{title}}. Due date: {{dueDate}}. Details: {{instructions}}',
    variables: ['subject', 'title', 'dueDate', 'instructions'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_exam_reminder',
    name: 'Examination Reminder',
    category: 'exam_reminder',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Exam Reminder: {{examName}} is scheduled on {{examDate}} at {{examTime}}. Syllabus focus: {{topics}}. Reply STOP to opt out.',
    variables: ['examName', 'examDate', 'examTime', 'topics'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_timetable',
    name: 'Timetable Update',
    category: 'timetable_update',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Timetable Update for {{className}}: {{changeSummary}}. Effective from {{effectiveDate}}.',
    variables: ['className', 'changeSummary', 'effectiveDate'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_resource_share',
    name: 'Educational Resource Share',
    category: 'educational_resource',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'New Study Resource ({{subject}}): {{resourceTitle}}. Access link: {{resourceUrl}}',
    variables: ['subject', 'resourceTitle', 'resourceUrl'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_class_announcement',
    name: 'Class Announcement',
    category: 'class_announcement',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Class Announcement ({{className}}): {{headline}} — {{message}}',
    variables: ['className', 'headline', 'message'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_student_reg',
    name: 'Student Registration Confirmation',
    category: 'student_registration',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Hello {{studentName}}, your SCARVEX EDU AI account registration is confirmed. Sign in at https://scarvexeduai.ai.studio. Reply STOP to opt out.',
    variables: ['studentName'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_parent_notice',
    name: 'Parent / Guardian Notification',
    category: 'parent_notification',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Hello {{guardianName}}, this is an update from SCARVEX EDU AI regarding {{studentName}}: {{summary}}. Reply STOP to opt out.',
    variables: ['guardianName', 'studentName', 'summary'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_teacher_comm',
    name: 'Teacher Communication',
    category: 'teacher_communication',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'Teacher Update ({{teacherName}}): {{subject}} — {{message}}',
    variables: ['teacherName', 'subject', 'message'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_school_notice',
    name: 'School Notification',
    category: 'school_notification',
    channel: 'whatsapp',
    appScope: 'scarvex_edu_ai',
    body: 'SCARVEX School Notice ({{schoolName}}): {{noticeTitle}} — {{details}}. Date: {{date}}.',
    variables: ['schoolName', 'noticeTitle', 'details', 'date'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_support_reply',
    name: 'Customer Support Reply',
    category: 'customer_support',
    channel: 'whatsapp',
    appScope: 'all',
    body: 'SCARVEX Support (Ticket #{{ticketId}}): {{message}} — Reply directly to this chat if you need more help.',
    variables: ['ticketId', 'message'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
  {
    id: 'tpl_admin_alert',
    name: 'Admin-Controlled Announcement',
    category: 'admin_broadcast',
    channel: 'whatsapp',
    appScope: 'scarvex_labs',
    body: 'SCARVEX LABS Announcement: {{headline}}. {{body}} Reply STOP to unsubscribe.',
    variables: ['headline', 'body'],
    requiresConsent: true,
    isSystemDefault: true,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    usageCount: 0,
  },
];

export function createMessagingGatewayStore(options?: { hashSecret?: string }) {
  const hashSecret =
    options?.hashSecret ||
    process.env.MESSAGING_HASH_SECRET?.trim() ||
    crypto.randomBytes(32).toString('hex');

  const messages: MessagingMessageRecord[] = [];
  const auditLogs: MessagingAuditLogEntry[] = [];
  const schedules: ScheduledNotificationRecord[] = [];
  const templates = new Map<string, MessageTemplateRecord>(
    DEFAULT_TEMPLATES.map((t) => [t.id, { ...t, variables: [...t.variables] }]),
  );
  const optOutHashes = new Set<string>();
  const sessionStatusCache = new Map<string, OpenWaSessionStatus>();

  const MAX_MESSAGES = 300;
  const MAX_LOGS = 400;
  const MAX_OPT_OUTS = 10_000;
  const MAX_SCHEDULES = 100;

  let webhookEventsReceived = 0;
  let webhookSignaturesRejected = 0;
  const byCategory: Record<TemplateCategory, number> = {
    customer_support: 0,
    school_notification: 0,
    student_registration: 0,
    parent_notification: 0,
    admin_broadcast: 0,
    homework_notification: 0,
    exam_reminder: 0,
    timetable_update: 0,
    educational_resource: 0,
    class_announcement: 0,
    teacher_communication: 0,
  };
  const bySourceApp: Record<SourceApp, number> = {
    scarvex_labs: 0,
    scarvex_edu_ai: 0,
    scarvex_gateway: 0,
  };

  const addAuditLog = (entry: Omit<MessagingAuditLogEntry, 'id' | 'timestamp'>): MessagingAuditLogEntry => {
    const full: MessagingAuditLogEntry = {
      id: `msg_log_${crypto.randomBytes(6).toString('hex')}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    auditLogs.unshift(full);
    if (auditLogs.length > MAX_LOGS) auditLogs.length = MAX_LOGS;
    return full;
  };

  const recordMessage = (params: {
    externalMessageId?: string;
    sessionId: string;
    channel: MessagingChannel;
    providerId?: WhatsAppProviderKind;
    direction: 'inbound' | 'outbound';
    rawChatId: string;
    body: string;
    mediaUrl?: string;
    mediaType?: 'document' | 'image';
    templateId?: string;
    consentBasis?: ConsentBasis;
    consentConfirmed: boolean;
    sourceApp: SourceApp;
    status: MessageDeliveryStatus;
    actorUid?: string;
    errorMessage?: string;
  }): MessagingMessageRecord => {
    const rec: MessagingMessageRecord = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      externalMessageId: params.externalMessageId,
      sessionId: params.sessionId,
      channel: params.channel,
      providerId: params.providerId,
      direction: params.direction,
      chatIdMasked: maskWhatsAppChatId(params.rawChatId),
      chatIdHash: hashChatId(params.rawChatId, hashSecret),
      body: params.body.slice(0, 2000),
      mediaUrl: params.mediaUrl,
      mediaType: params.mediaType,
      templateId: params.templateId,
      consentBasis: params.consentBasis,
      consentConfirmed: params.consentConfirmed,
      sourceApp: params.sourceApp,
      status: params.status,
      actorUid: params.actorUid,
      timestamp: new Date().toISOString(),
      errorMessage: params.errorMessage,
    };
    messages.unshift(rec);
    if (messages.length > MAX_MESSAGES) messages.length = MAX_MESSAGES;
    bySourceApp[params.sourceApp] = (bySourceApp[params.sourceApp] || 0) + 1;
    if (params.templateId) {
      const tpl = templates.get(params.templateId);
      if (tpl) {
        tpl.usageCount += 1;
        byCategory[tpl.category] = (byCategory[tpl.category] || 0) + 1;
      }
    }
    return rec;
  };

  const updateMessageStatusByExternalId = (externalMessageId: string, ack: unknown): boolean => {
    const status = mapOpenWaAckToStatus(ack);
    const target = messages.find((m) => m.externalMessageId === externalMessageId);
    if (!target) return false;
    target.status = status;
    return true;
  };

  const optOutRecipient = (rawChatId: string): string => {
    const h = hashChatId(rawChatId, hashSecret);
    if (optOutHashes.size < MAX_OPT_OUTS) {
      optOutHashes.add(h);
    }
    return h;
  };

  const isOptedOut = (rawChatId: string): boolean => {
    return optOutHashes.has(hashChatId(rawChatId, hashSecret));
  };

  const deleteContactData = (chatIdHash: string): { deletedMessages: number; deletedSchedules: number } => {
    let deletedMessages = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].chatIdHash === chatIdHash) {
        messages.splice(i, 1);
        deletedMessages += 1;
      }
    }
    let deletedSchedules = 0;
    for (let i = schedules.length - 1; i >= 0; i--) {
      if (schedules[i].recipientHash === chatIdHash) {
        schedules.splice(i, 1);
        deletedSchedules += 1;
      }
    }
    optOutHashes.delete(chatIdHash);
    return { deletedMessages, deletedSchedules };
  };

  const processOpenWaWebhookEvent = (params: {
    event: string;
    payload: Record<string, unknown>;
  }): { handled: boolean; action: string } => {
    webhookEventsReceived += 1;
    const eventName = String(params.event || params.payload.event || '').trim().toLowerCase();
    const sessionId = String(params.payload.sessionId || params.payload.session || 'default').slice(0, 80);
    const data = (params.payload.data || params.payload) as Record<string, unknown>;

    if (eventName === 'message.received') {
      const from = String(data.from || data.chatId || '').trim();
      const body = String(data.body || data.text || '').trim().slice(0, 2000);
      const externalMessageId = typeof data.id === 'string' ? data.id : undefined;
      if (from) {
        recordMessage({
          externalMessageId,
          sessionId,
          channel: 'whatsapp',
          providerId: 'openwa',
          direction: 'inbound',
          rawChatId: from,
          body: body || '[Media / non-text message]',
          consentConfirmed: true,
          sourceApp: 'scarvex_gateway',
          status: 'received',
        });
        if (/^(stop|unsubscribe|opt\s*out)$/i.test(body)) {
          optOutRecipient(from);
          addAuditLog({
            level: 'info',
            category: 'consent',
            message: `Auto-suppressed opted-out WhatsApp recipient (${maskWhatsAppChatId(from)})`,
            sessionId,
            channel: 'whatsapp',
          });
        }
      }
      addAuditLog({
        level: 'info',
        category: 'webhook',
        message: `Webhook received: message.received on session "${sessionId}"`,
        sessionId,
        channel: 'whatsapp',
      });
      return { handled: true, action: 'inbound_recorded' };
    }

    if (eventName === 'message.ack' || eventName === 'message.failed') {
      const extId = String(data.messageId || data.id || '').trim();
      const ackVal = eventName === 'message.failed' ? 'failed' : (data.ack ?? data.status);
      if (extId) updateMessageStatusByExternalId(extId, ackVal);
      addAuditLog({
        level: eventName === 'message.failed' ? 'warn' : 'info',
        category: 'webhook',
        message: `Webhook received: ${eventName} on session "${sessionId}"`,
        sessionId,
        channel: 'whatsapp',
      });
      return { handled: true, action: 'ack_updated' };
    }

    if (eventName === 'session.status' || eventName === 'session.connected' || eventName === 'session.disconnected') {
      const nextStatus =
        eventName === 'session.connected'
          ? 'ready'
          : eventName === 'session.disconnected'
            ? 'disconnected'
            : normalizeOpenWaStatus(data.status);
      sessionStatusCache.set(sessionId, nextStatus);
      addAuditLog({
        level: nextStatus === 'disconnected' || nextStatus === 'failed' ? 'warn' : 'info',
        category: 'session',
        message: `Session "${sessionId}" transitioned to "${nextStatus}"`,
        sessionId,
        channel: 'whatsapp',
      });
      return { handled: true, action: 'session_status_updated' };
    }

    if (eventName === 'session.qr') {
      sessionStatusCache.set(sessionId, 'qr_ready');
      addAuditLog({
        level: 'info',
        category: 'qr_access',
        message: `OpenWA emitted a refreshed QR event for session "${sessionId}" (QR data NOT logged)`,
        sessionId,
        channel: 'whatsapp',
      });
      return { handled: true, action: 'qr_event_logged' };
    }

    addAuditLog({
      level: 'info',
      category: 'webhook',
      message: `Webhook received: unhandled event "${eventName || 'unknown'}"`,
      sessionId,
      channel: 'whatsapp',
    });
    return { handled: false, action: 'ignored_event' };
  };

  const processMetaWebhookPayload = (payload: Record<string, unknown>): { handled: number } => {
    webhookEventsReceived += 1;
    let handled = 0;
    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray((entry as Record<string, unknown>)?.changes)
        ? ((entry as Record<string, unknown>).changes as Array<Record<string, unknown>>)
        : [];
      for (const ch of changes) {
        const value = (ch?.value || {}) as Record<string, unknown>;
        const phoneId = String((value.metadata as Record<string, unknown> | undefined)?.phone_number_id || 'meta_cloud');
        const inbound = Array.isArray(value.messages) ? (value.messages as Array<Record<string, unknown>>) : [];
        for (const msg of inbound) {
          const from = String(msg.from || '').trim();
          const body = String((msg.text as Record<string, unknown> | undefined)?.body || '[Media message]').slice(0, 2000);
          if (from) {
            recordMessage({
              externalMessageId: typeof msg.id === 'string' ? msg.id : undefined,
              sessionId: phoneId,
              channel: 'whatsapp',
              providerId: 'meta_cloud',
              direction: 'inbound',
              rawChatId: `${from}@c.us`,
              body,
              consentConfirmed: true,
              sourceApp: 'scarvex_gateway',
              status: 'received',
            });
            if (/^(stop|unsubscribe|opt\s*out)$/i.test(body)) {
              optOutRecipient(`${from}@c.us`);
            }
            handled += 1;
          }
        }
        const statuses = Array.isArray(value.statuses) ? (value.statuses as Array<Record<string, unknown>>) : [];
        for (const st of statuses) {
          const extId = String(st.id || '').trim();
          if (extId && updateMessageStatusByExternalId(extId, st.status)) {
            handled += 1;
          }
        }
      }
    }
    addAuditLog({
      level: 'info',
      category: 'webhook',
      message: `Meta Cloud webhook processed (${handled} event update(s))`,
      channel: 'whatsapp',
    });
    return { handled };
  };

  const addSchedule = (input: {
    title: string;
    sessionId: string;
    rawChatId: string;
    category: TemplateCategory;
    body: string;
    scheduledForIso: string;
    consentBasis: ConsentBasis;
    consentConfirmed: boolean;
    createdByUid?: string;
  }): ScheduledNotificationRecord => {
    const rec: ScheduledNotificationRecord = {
      id: `sch_${crypto.randomBytes(5).toString('hex')}`,
      title: input.title,
      sessionId: input.sessionId,
      recipientMasked: maskWhatsAppChatId(input.rawChatId),
      recipientHash: hashChatId(input.rawChatId, hashSecret),
      category: input.category,
      body: input.body.slice(0, 2000),
      scheduledForIso: input.scheduledForIso,
      consentBasis: input.consentBasis,
      consentConfirmed: input.consentConfirmed,
      status: input.consentConfirmed ? 'scheduled' : 'pending_review',
      createdByUid: input.createdByUid,
      createdAt: new Date().toISOString(),
    };
    schedules.unshift(rec);
    if (schedules.length > MAX_SCHEDULES) schedules.length = MAX_SCHEDULES;
    return rec;
  };

  const getUsageStats = (): MessagingUsageStats => {
    const outboundWhatsAppCount = messages.filter(
      (m) => m.channel === 'whatsapp' && m.direction === 'outbound',
    ).length;
    const inboundWhatsAppCount = messages.filter(
      (m) => m.channel === 'whatsapp' && m.direction === 'inbound',
    ).length;
    const deliveredCount = messages.filter(
      (m) => m.status === 'delivered' || m.status === 'read',
    ).length;
    const readCount = messages.filter((m) => m.status === 'read').length;
    const failedCount = messages.filter((m) => m.status === 'failed').length;
    const activeSessionCount = Array.from(sessionStatusCache.values()).filter(
      (s) => s === 'ready',
    ).length;

    return {
      outboundWhatsAppCount,
      inboundWhatsAppCount,
      deliveredCount,
      readCount,
      failedCount,
      outboundSmsCount: 0,
      optOutCount: optOutHashes.size,
      scheduledCount: schedules.filter((s) => s.status === 'scheduled').length,
      webhookEventsReceived,
      webhookSignaturesRejected,
      activeSessionCount,
      totalTemplatesCount: templates.size,
      byCategory: { ...byCategory },
      bySourceApp: { ...bySourceApp },
    };
  };

  return {
    addAuditLog,
    recordMessage,
    optOutRecipient,
    isOptedOut,
    deleteContactData,
    processOpenWaWebhookEvent,
    processMetaWebhookPayload,
    incrementRejectedWebhook: () => {
      webhookSignaturesRejected += 1;
    },
    listMessages: (limit = 100) => messages.slice(0, Math.min(200, Math.max(1, limit))),
    listLogs: (limit = 100) => auditLogs.slice(0, Math.min(300, Math.max(1, limit))),
    listSchedules: () => [...schedules],
    addSchedule,
    cancelSchedule: (id: string): boolean => {
      const target = schedules.find((s) => s.id === id);
      if (!target) return false;
      target.status = 'cancelled';
      return true;
    },
    listTemplates: () => Array.from(templates.values()),
    getTemplate: (id: string) => templates.get(id) ?? null,
    saveTemplate: (input: {
      id?: string;
      name: string;
      category: TemplateCategory;
      channel: MessagingChannel;
      appScope: 'all' | 'scarvex_labs' | 'scarvex_edu_ai';
      body: string;
    }): MessageTemplateRecord => {
      const now = new Date().toISOString();
      const id =
        input.id && /^[a-zA-Z0-9_-]{3,64}$/.test(input.id)
          ? input.id
          : `tpl_${crypto.randomBytes(5).toString('hex')}`;
      const existing = templates.get(id);
      const record: MessageTemplateRecord = {
        id,
        name: input.name,
        category: input.category,
        channel: input.channel,
        appScope: input.appScope,
        body: input.body,
        variables: extractTemplateVariables(input.body),
        requiresConsent: true,
        isSystemDefault: existing?.isSystemDefault ?? false,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        usageCount: existing?.usageCount ?? 0,
      };
      templates.set(id, record);
      return record;
    },
    deleteTemplate: (id: string): boolean => {
      const existing = templates.get(id);
      if (!existing || existing.isSystemDefault) return false;
      return templates.delete(id);
    },
    getUsageStats,
    getSessionStatusMap: () => Object.fromEntries(sessionStatusCache.entries()),
  };
}

let runtimeProviderOverride: WhatsAppProviderKind | null = null;

export const metaCloudAdapter = new MetaWhatsAppCloudAdapter();
export const openWaAdapter = new OpenWaProviderAdapter();
export const smsAdapter = new UnconfiguredSmsAdapter();
export const messagingStore = createMessagingGatewayStore();

export function getActiveWhatsAppProviderKind(): WhatsAppProviderKind {
  if (runtimeProviderOverride) return runtimeProviderOverride;
  const fromEnv = String(process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
  if (fromEnv === 'meta_cloud') return 'meta_cloud';
  if (fromEnv === 'openwa' && openWaAdapter.isExperimentalEnabled()) return 'openwa';
  if (metaCloudAdapter.isConfigured()) return 'meta_cloud';
  if (openWaAdapter.isConfigured()) return 'openwa';
  return 'none';
}

export function setRuntimeWhatsAppProvider(
  provider: WhatsAppProviderKind,
  acknowledgeUnofficialRisk?: boolean,
): { ok: true; activeProvider: WhatsAppProviderKind } | { ok: false; error: string } {
  if (provider === 'openwa') {
    if (!acknowledgeUnofficialRisk && !openWaAdapter.isExperimentalEnabled()) {
      return {
        ok: false,
        error:
          'OpenWA uses unofficial WhatsApp client integrations. Explicit risk acknowledgement is required before enabling it.',
      };
    }
    openWaAdapter.setExperimentalAcknowledgement(true);
  }
  runtimeProviderOverride = provider;
  return { ok: true, activeProvider: provider };
}
