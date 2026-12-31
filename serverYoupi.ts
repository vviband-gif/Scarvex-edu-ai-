/**
 * SCARVEX EDU AI — YOUPI PG V2 Server-Side Payment Integration (INR / UPI)
 *
 * Implements the exact wire contract inspected from gxurav1710/YouPI-PG:
 * - POST ${YOUPI_API_URL}/api/v1/payments         (X-Merchant-Id, X-Merchant-Key, Idempotency-Key)
 * - GET  ${YOUPI_API_URL}/api/v1/payments/:id     (X-Merchant-Key for merchant-private fields)
 * - POST ${YOUPI_API_URL}/api/v1/checkout/:id/cancel
 * - POST /api/payment/webhook                     (raw body HMAC-SHA256, X-Gateway-Signature,
 *                                                  X-Gateway-Signature-V2, X-Gateway-Timestamp,
 *                                                  X-Gateway-Delivery-Id)
 *
 * CRITICAL SECURITY INVARIANTS:
 * 1. Merchant API key & webhook secret remain strictly server-side (never VITE_*).
 * 2. Client-supplied amounts are IGNORED — server looks up authoritative INR catalog prices.
 * 3. Frontend callbacks (youpi:payment:success, handler, returnUrl query params) are NEVER
 *    trusted as proof of payment.
 * 4. OBSERVED_SUCCESS, MANUAL_REVIEW, and COD/counter SUCCESS events NEVER unlock subscriptions.
 * 5. Subscriptions activate ONLY when:
 *    - HMAC-SHA256 signature validates against raw unparsed request bytes (timingSafeEqual)
 *    - Delivery timestamp is fresh & matches signed payload timestamp
 *    - Delivery ID has not been processed previously (idempotency ledger)
 *    - event === 'RECONCILED', settlementState === 'RECONCILED', method in ['UPI', 'MANUAL_UPI']
 *    - orderId, paymentId, amountPaise, and currency === 'INR' exactly match the stored order
 *    - Independent gateway re-check (GET /api/v1/payments/:id) confirms RECONCILED (unless
 *      explicitly disabled via YOUPI_REQUIRE_GATEWAY_RECHECK=false for isolated unit tests)
 * 6. Zero fabricated merchant keys, mock payments, or fake confirmations.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { recordServerEvent } from './serverAdmin.ts';
import { getClientIp, sanitizeErrorForClient } from './serverSecurity.ts';
import { appendAuditLog, sanitizeLogString } from './serverSecurityPanel.ts';

// ---------------------------------------------------------------------------
// Plans & Types
// ---------------------------------------------------------------------------

export interface ScarvexPaymentPlan {
  id: string;
  name: string;
  subtitle: string;
  amountRupees: string;
  amountPaise: number;
  currency: 'INR';
  durationDays: number;
  billingLabel: string;
  features: readonly string[];
}

export const SCARVEX_PAYMENT_PLANS: readonly ScarvexPaymentPlan[] = [
  {
    id: 'scarvex_pro_monthly',
    name: 'SCARVEX Pro Monthly',
    subtitle: 'Full AI Tutor, AR/VR Labs & Export Suite',
    amountRupees: '200.00',
    amountPaise: 20000,
    currency: 'INR',
    durationDays: 30,
    billingLabel: 'per month',
    features: [
      'Priority AI Tutor & Deep Reasoning Study Modes',
      'Full 3D / AR / VR Science & Engineering Labs',
      'Unlimited PDF Workspaces & Exam Packs',
      '30-day access · manual UPI renewal (no auto-debit)',
    ],
  },
  {
    id: 'scarvex_pro_yearly',
    name: 'SCARVEX Pro Yearly',
    subtitle: 'Best value for full academic year',
    amountRupees: '1999.00',
    amountPaise: 199900,
    currency: 'INR',
    durationDays: 365,
    billingLabel: 'per year',
    features: [
      'Everything in SCARVEX Pro Monthly',
      'Save 17% compared to monthly billing',
      'Priority Lab & Notebook Generation',
      '365-day access · verified INR receipt & UTR history',
    ],
  },
  {
    id: 'scarvex_campus_pack',
    name: 'SCARVEX Campus Cohort',
    subtitle: 'Educator & small study-group workspace',
    amountRupees: '4999.00',
    amountPaise: 499900,
    currency: 'INR',
    durationDays: 365,
    billingLabel: 'per year',
    features: [
      'Shared cohort study packs & live lab templates',
      'Verified educator quiz & paper-correction toolkit',
      'Dedicated reconciliation & invoice reference',
      '365-day access · manual bank-verified activation',
    ],
  },
] as const;

export function findPaymentPlan(planId: string): ScarvexPaymentPlan | null {
  const key = String(planId || '').trim();
  return SCARVEX_PAYMENT_PLANS.find((p) => p.id === key) || null;
}

export type YoupiPublicOutcome =
  | 'INITIATED'
  | 'ACTIVE'
  | 'QUEUED'
  | 'PROCESSING'
  | 'OBSERVED_SUCCESS'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'SUCCESS'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED';

export interface YoupiOrderRecord {
  orderId: string;
  paymentId: string | null;
  userId: string;
  userEmail: string;
  planId: string;
  planName: string;
  durationDays: number;
  amountRupees: string;
  amountPaise: number;
  currency: 'INR';
  method: string;
  status: string;
  settlementState: string;
  verificationLevel: number;
  verificationTag: string;
  utr: string;
  checkoutUrl: string;
  returnUrl: string;
  idempotencyKey: string;
  subscriptionActivated: boolean;
  gatewayVerifiedAt: string | null;
  reconciledBy: string | null;
  reconciliationNote: string;
  lastEventAction: string;
  createdAt: string;
  updatedAt: string;
}

export interface YoupiWebhookEventRecord {
  deliveryId: string;
  eventType: string;
  paymentId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  method: string;
  settlementState: string;
  utr: string;
  signatureValid: boolean;
  gatewayTimestamp: number | null;
  actionTaken: string;
  receivedAt: string;
}

export interface YoupiSubscriptionRecord {
  userId: string;
  planId: string;
  planName: string;
  status: 'active' | 'expired';
  lastOrderId: string;
  lastPaymentId: string;
  lastUtr: string;
  startsAt: string;
  expiresAt: string;
  updatedAt: string;
}

interface YoupiPersistedState {
  orders: Record<string, YoupiOrderRecord>;
  webhooks: Record<string, YoupiWebhookEventRecord>;
  subscriptions: Record<string, YoupiSubscriptionRecord>;
  failedWebhookSignatures: number;
}

// ---------------------------------------------------------------------------
// Configuration & Safe URL Validation
// ---------------------------------------------------------------------------

export interface YoupiRuntimeConfig {
  apiUrl: string;
  checkoutUrl: string;
  sdkScriptUrl: string;
  merchantId: string;
  apiKey: string;
  webhookSecret: string;
  returnUrl: string;
  toleranceMs: number;
  allowLocalhost: boolean;
  requireGatewayRecheck: boolean;
  isConfiguredForCheckout: boolean;
  isConfiguredForWebhooks: boolean;
  missingKeys: string[];
}

function isCloudMetadataHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return h === '169.254.169.254' || h === 'metadata.google.internal' || h.startsWith('169.254.');
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0') return true;
  if (isCloudMetadataHostname(h)) return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

export function validateGatewayOrigin(rawUrl: string, allowLocalhost: boolean): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (isCloudMetadataHostname(parsed.hostname)) return null;
  const isLocal = isPrivateOrLocalHostname(parsed.hostname);
  if (isLocal && !allowLocalhost) return null;
  if (parsed.protocol === 'https:') return parsed.origin;
  if (parsed.protocol === 'http:' && isLocal && allowLocalhost) return parsed.origin;
  return null;
}

function validateReturnUrl(rawUrl: string, allowLocalhost: boolean): string {
  const fallback = 'https://scarvexeduai.ai.studio/complete';
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return fallback;
    const isLocal = isPrivateOrLocalHostname(parsed.hostname);
    if (parsed.protocol === 'https:' && (!isLocal || allowLocalhost)) {
      return parsed.href;
    }
    if (parsed.protocol === 'http:' && isLocal && allowLocalhost) {
      return parsed.href;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function getYoupiConfig(env: NodeJS.ProcessEnv = process.env): YoupiRuntimeConfig {
  const allowLocalhost = String(env.YOUPI_ALLOW_LOCALHOST || '').toLowerCase() === 'true';
  const rawApiUrl = String(env.YOUPI_API_URL || '').trim();
  const rawCheckoutUrl = String(env.YOUPI_CHECKOUT_URL || rawApiUrl).trim();
  const apiUrl = validateGatewayOrigin(rawApiUrl, allowLocalhost) || '';
  const checkoutUrl = validateGatewayOrigin(rawCheckoutUrl, allowLocalhost) || apiUrl;
  const merchantId = String(env.YOUPI_MERCHANT_ID || '').trim();
  const apiKey = String(env.YOUPI_MERCHANT_API_KEY || '').trim();
  const webhookSecret = String(env.YOUPI_WEBHOOK_SECRET || '').trim();
  const defaultAppBase = String(env.APP_URL || '').trim();
  const derivedReturn =
    defaultAppBase && /^https?:\/\//i.test(defaultAppBase) && !defaultAppBase.includes('MY_APP_URL')
      ? `${defaultAppBase.replace(/\/+$/, '')}/complete`
      : 'https://scarvexeduai.ai.studio/complete';
  const returnUrl = validateReturnUrl(String(env.YOUPI_RETURN_URL || derivedReturn), allowLocalhost);
  const tolRaw = Number(env.YOUPI_WEBHOOK_TOLERANCE_MS);
  const toleranceMs = Number.isFinite(tolRaw) && tolRaw > 0 ? tolRaw : 2 * 60 * 60 * 1000;
  const requireGatewayRecheck =
    String(env.YOUPI_REQUIRE_GATEWAY_RECHECK ?? 'true').toLowerCase() !== 'false';

  const missingKeys: string[] = [];
  if (!apiUrl) missingKeys.push('YOUPI_API_URL');
  if (!merchantId) missingKeys.push('YOUPI_MERCHANT_ID');
  if (!apiKey) missingKeys.push('YOUPI_MERCHANT_API_KEY');
  if (!webhookSecret) missingKeys.push('YOUPI_WEBHOOK_SECRET');

  return {
    apiUrl,
    checkoutUrl,
    sdkScriptUrl: checkoutUrl ? `${checkoutUrl}/youpi.js` : '',
    merchantId,
    apiKey,
    webhookSecret,
    returnUrl,
    toleranceMs,
    allowLocalhost,
    requireGatewayRecheck,
    isConfiguredForCheckout: Boolean(apiUrl && merchantId && apiKey),
    isConfiguredForWebhooks: Boolean(webhookSecret),
    missingKeys,
  };
}

// ---------------------------------------------------------------------------
// Money, Signatures & Verification (Matches upstream packages/merchant-sdk)
// ---------------------------------------------------------------------------

export function toAmountPaise(value: string | number): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * 100);
  }
  const str = String(value || '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(str)) return null;
  const [rupees, frac = ''] = str.split('.');
  const paise = Number(rupees) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

function timingSafeHexEquals(expectedHex: string, providedHex: string): boolean {
  const a = Buffer.from(expectedHex.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(providedHex.trim().toLowerCase(), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface WebhookVerifyInput {
  rawBody: string;
  signatureHeader: string;
  signatureV2Header?: string;
  timestampHeader?: string;
  deliveryIdHeader?: string;
  secret: string;
  toleranceMs?: number;
  nowMs?: number;
}

export interface ParsedYoupiWebhookPayload {
  event: string;
  deliveryId?: string;
  timestamp?: number;
  paymentId: string;
  orderId: string;
  attemptId?: string;
  amount: string;
  amountPaise: number;
  currency: string;
  method: string;
  utr?: string;
  verificationTag?: string;
  verificationLevel?: number;
  settlementState?: string;
  completedAt?: string;
  metadata?: Record<string, unknown>;
}

const webhookPayloadSchema = z.object({
  event: z.string().min(1).max(40),
  deliveryId: z.string().min(1).max(160).optional(),
  timestamp: z.union([z.number(), z.string()]).optional(),
  paymentId: z.string().min(1).max(160),
  orderId: z.string().min(1).max(120),
  attemptId: z.string().max(160).optional(),
  amount: z.union([z.string(), z.number()]).transform((v) => String(v)),
  amountPaise: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  currency: z.string().min(1).max(8),
  method: z.string().min(1).max(40),
  utr: z.string().max(80).optional(),
  verificationTag: z.string().max(80).optional(),
  verificationLevel: z.number().int().min(0).max(10).optional(),
  settlementState: z.string().max(40).optional(),
  completedAt: z.string().max(80).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Verifies an incoming YOUPI PG V2 webhook using the exact contract in
 * packages/core/src/webhook-engine.js and packages/merchant-sdk/src/client.js:
 * - Signature computed over raw unparsed request bytes with HMAC-SHA256
 * - Supports X-Gateway-Signature (`sha256=<hmac(rawBody)>`) and
 *   X-Gateway-Signature-V2 (`sha256=<hmac(timestamp.rawBody)>`)
 * - Constant-time comparison via crypto.timingSafeEqual
 * - Timestamp freshness & header/body equality replay protection
 * - Delivery-ID header/body equality check
 */
export function verifyYoupiWebhookSignature(input: WebhookVerifyInput): ParsedYoupiWebhookPayload {
  const {
    rawBody,
    signatureHeader,
    signatureV2Header = '',
    timestampHeader = '',
    deliveryIdHeader = '',
    secret,
    toleranceMs = 2 * 60 * 60 * 1000,
    nowMs = Date.now(),
  } = input;

  if (!secret) {
    throw new Error('Webhook verification secret is not configured.');
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    throw new Error('Invalid X-Gateway-Signature format. Expected sha256=<hex>.');
  }

  const providedSig = signatureHeader.slice('sha256='.length).trim();
  const expectedRawSig = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const expectedTsSig = timestampHeader
    ? crypto.createHmac('sha256', secret).update(`${timestampHeader}.${rawBody}`, 'utf8').digest('hex')
    : '';

  const matchesRaw = timingSafeHexEquals(expectedRawSig, providedSig);
  const matchesTs = Boolean(expectedTsSig) && timingSafeHexEquals(expectedTsSig, providedSig);

  if (!matchesRaw && !matchesTs) {
    throw new Error('Webhook signature mismatch.');
  }

  if (signatureV2Header) {
    if (!signatureV2Header.startsWith('sha256=') || !expectedTsSig) {
      throw new Error('Invalid X-Gateway-Signature-V2 header.');
    }
    const providedV2 = signatureV2Header.slice('sha256='.length).trim();
    if (!timingSafeHexEquals(expectedTsSig, providedV2)) {
      throw new Error('Webhook V2 timestamped signature mismatch.');
    }
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawBody);
  } catch {
    throw new Error('Webhook body is not valid JSON.');
  }

  const validated = webhookPayloadSchema.safeParse(parsedRaw);
  if (!validated.success) {
    throw new Error('Webhook payload failed schema validation.');
  }
  const payload = validated.data;

  // Validate timestamp header freshness if present
  if (timestampHeader) {
    const tsNum = Number(timestampHeader);
    if (!Number.isFinite(tsNum) || Math.abs(nowMs - tsNum) > toleranceMs) {
      throw new Error('Webhook timestamp header is outside the allowed tolerance window.');
    }
  }

  // Validate signed payload timestamp freshness and match with header
  const bodyTs =
    payload.timestamp !== undefined && payload.timestamp !== null
      ? Number(payload.timestamp)
      : null;

  if (bodyTs !== null) {
    if (!Number.isFinite(bodyTs) || Math.abs(nowMs - bodyTs) > toleranceMs) {
      throw new Error('Webhook payload timestamp is outside the allowed tolerance window.');
    }
    if (timestampHeader && String(timestampHeader).trim() !== String(payload.timestamp).trim()) {
      throw new Error('Webhook timestamp header does not match signed payload timestamp.');
    }
  } else if (timestampHeader && !matchesTs && !signatureV2Header) {
    throw new Error('Webhook timestamp header is not bound by signature.');
  }

  if (deliveryIdHeader && payload.deliveryId && deliveryIdHeader.trim() !== payload.deliveryId.trim()) {
    throw new Error('Webhook deliveryId header does not match signed payload deliveryId.');
  }

  if (!Number.isFinite(payload.amountPaise) || payload.amountPaise <= 0) {
    throw new Error('Webhook amountPaise must be a positive integer.');
  }

  return {
    ...payload,
    timestamp: bodyTs ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Atomic Persistent Store (.data/youpi/state.json — mirrors serverSecurityPanel)
// ---------------------------------------------------------------------------

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), '.data', 'youpi');

function createEmptyState(): YoupiPersistedState {
  return {
    orders: {},
    webhooks: {},
    subscriptions: {},
    failedWebhookSignatures: 0,
  };
}

export class YoupiPaymentStore {
  private readonly filePath: string;
  private state: YoupiPersistedState;

  constructor(dataDir: string = DEFAULT_DATA_DIR) {
    this.filePath = path.join(dataDir, 'state.json');
    this.state = this.load();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private load(): YoupiPersistedState {
    try {
      if (!fs.existsSync(this.filePath)) return createEmptyState();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<YoupiPersistedState>;
      return {
        orders: parsed.orders && typeof parsed.orders === 'object' ? parsed.orders : {},
        webhooks: parsed.webhooks && typeof parsed.webhooks === 'object' ? parsed.webhooks : {},
        subscriptions:
          parsed.subscriptions && typeof parsed.subscriptions === 'object'
            ? parsed.subscriptions
            : {},
        failedWebhookSignatures: Number(parsed.failedWebhookSignatures || 0),
      };
    } catch {
      return createEmptyState();
    }
  }

  private save(): void {
    this.ensureDir();
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  createOrder(order: YoupiOrderRecord): YoupiOrderRecord {
    this.state.orders[order.orderId] = order;
    this.save();
    return order;
  }

  getOrder(orderId: string): YoupiOrderRecord | null {
    return this.state.orders[orderId] || null;
  }

  findOrderByPaymentId(paymentId: string): YoupiOrderRecord | null {
    return Object.values(this.state.orders).find((o) => o.paymentId === paymentId) || null;
  }

  listOrdersForUser(userId: string): YoupiOrderRecord[] {
    return Object.values(this.state.orders)
      .filter((o) => o.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listAllOrders(limit = 100): YoupiOrderRecord[] {
    return Object.values(this.state.orders)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  updateOrder(orderId: string, updater: (prev: YoupiOrderRecord) => YoupiOrderRecord): YoupiOrderRecord | null {
    const prev = this.state.orders[orderId];
    if (!prev) return null;
    const next = updater(prev);
    this.state.orders[orderId] = next;
    this.save();
    return next;
  }

  hasWebhookDelivery(deliveryId: string): boolean {
    return Boolean(this.state.webhooks[deliveryId]);
  }

  recordWebhookEvent(evt: YoupiWebhookEventRecord): void {
    this.state.webhooks[evt.deliveryId] = evt;
    this.save();
  }

  listRecentWebhooks(limit = 50): YoupiWebhookEventRecord[] {
    return Object.values(this.state.webhooks)
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .slice(0, limit);
  }

  incrementFailedSignatures(): void {
    this.state.failedWebhookSignatures += 1;
    this.save();
  }

  getFailedSignatureCount(): number {
    return this.state.failedWebhookSignatures;
  }

  getSubscription(userId: string): YoupiSubscriptionRecord | null {
    const sub = this.state.subscriptions[userId];
    if (!sub) return null;
    if (sub.status === 'active' && Date.parse(sub.expiresAt) <= Date.now()) {
      return { ...sub, status: 'expired' };
    }
    return sub;
  }

  activateSubscriptionForOrder(order: YoupiOrderRecord, utr: string): YoupiSubscriptionRecord {
    const nowMs = Date.now();
    const existing = this.getSubscription(order.userId);
    const baseMs =
      existing && existing.status === 'active' && Date.parse(existing.expiresAt) > nowMs
        ? Date.parse(existing.expiresAt)
        : nowMs;
    const expiresAt = new Date(baseMs + order.durationDays * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date(nowMs).toISOString();
    const sub: YoupiSubscriptionRecord = {
      userId: order.userId,
      planId: order.planId,
      planName: order.planName,
      status: 'active',
      lastOrderId: order.orderId,
      lastPaymentId: order.paymentId || '',
      lastUtr: utr,
      startsAt: existing && existing.status === 'active' ? existing.startsAt : nowIso,
      expiresAt,
      updatedAt: nowIso,
    };
    this.state.subscriptions[order.userId] = sub;
    this.state.orders[order.orderId] = {
      ...order,
      subscriptionActivated: true,
      status: 'RECONCILED',
      settlementState: 'RECONCILED',
      utr: utr || order.utr,
      gatewayVerifiedAt: nowIso,
      updatedAt: nowIso,
    };
    this.save();
    return sub;
  }
}

// ---------------------------------------------------------------------------
// Gateway HTTP Client (Exact upstream API calls — no invented endpoints)
// ---------------------------------------------------------------------------

export interface YoupiCreateSessionResult {
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  currency: string;
  status: string;
  queuePosition?: number;
  checkoutUrl: string;
}

export interface YoupiPaymentDetailsResult {
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  currency: string;
  status: string;
  settlementState?: string;
  method: string;
  completedAt?: string | null;
  internalStatus?: string;
  verificationLevel?: number;
  verificationTag?: string;
  utr?: string;
  metadata?: Record<string, unknown>;
}

export interface YoupiHttpDeps {
  fetchImpl?: typeof fetch;
  getConfig?: () => YoupiRuntimeConfig;
  store?: YoupiPaymentStore;
}

const RECONCILABLE_UPI_METHODS = new Set(['UPI', 'MANUAL_UPI']);
const TERMINAL_NON_PAID_STATUSES = new Set(['FAILED', 'EXPIRED', 'CANCELLED']);

async function callGatewayCreatePayment(
  cfg: YoupiRuntimeConfig,
  fetchImpl: typeof fetch,
  params: {
    orderId: string;
    amount: string;
    currency: 'INR';
    returnUrl: string;
    idempotencyKey: string;
    metadata: Record<string, unknown>;
  },
): Promise<YoupiCreateSessionResult> {
  const res = await fetchImpl(`${cfg.apiUrl}/api/v1/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Merchant-Id': cfg.merchantId,
      'X-Merchant-Key': cfg.apiKey,
      'Idempotency-Key': params.idempotencyKey,
    },
    body: JSON.stringify({
      orderId: params.orderId,
      amount: params.amount,
      currency: params.currency,
      returnUrl: params.returnUrl,
      metadata: params.metadata,
    }),
    signal: AbortSignal.timeout(12000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Gateway create payment failed [HTTP ${res.status}]: ${text.slice(0, 200)}`);
  }
  const parsed = JSON.parse(text) as Partial<YoupiCreateSessionResult>;
  if (!parsed.paymentId || !parsed.checkoutUrl) {
    throw new Error('Gateway response missing paymentId or checkoutUrl.');
  }
  const safeCheckoutOrigin = validateGatewayOrigin(parsed.checkoutUrl, cfg.allowLocalhost);
  if (!safeCheckoutOrigin) {
    throw new Error('Gateway returned an invalid or disallowed checkoutUrl.');
  }
  return {
    paymentId: String(parsed.paymentId),
    orderId: String(parsed.orderId || params.orderId),
    amount: String(parsed.amount || params.amount),
    amountPaise: String(parsed.amountPaise || toAmountPaise(params.amount) || 0),
    currency: String(parsed.currency || 'INR'),
    status: String(parsed.status || 'INITIATED'),
    queuePosition: typeof parsed.queuePosition === 'number' ? parsed.queuePosition : 0,
    checkoutUrl: String(parsed.checkoutUrl),
  };
}

async function callGatewayGetPayment(
  cfg: YoupiRuntimeConfig,
  fetchImpl: typeof fetch,
  paymentId: string,
): Promise<YoupiPaymentDetailsResult> {
  const res = await fetchImpl(`${cfg.apiUrl}/api/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: {
      'X-Merchant-Key': cfg.apiKey,
    },
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Gateway get payment failed [HTTP ${res.status}]: ${text.slice(0, 200)}`);
  }
  return JSON.parse(text) as YoupiPaymentDetailsResult;
}

async function callGatewayCancelPayment(
  cfg: YoupiRuntimeConfig,
  fetchImpl: typeof fetch,
  paymentId: string,
): Promise<{ status: string }> {
  const res = await fetchImpl(
    `${cfg.apiUrl}/api/v1/checkout/${encodeURIComponent(paymentId)}/cancel`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Merchant-Key': cfg.apiKey,
      },
      signal: AbortSignal.timeout(10000),
    },
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Gateway cancel failed [HTTP ${res.status}]: ${text.slice(0, 200)}`);
  }
  const parsed = JSON.parse(text) as { status?: string };
  return { status: String(parsed.status || 'CANCELLED') };
}

// ---------------------------------------------------------------------------
// Core Event Settlement Processor (Shared by Webhook + Tests + Recheck)
// ---------------------------------------------------------------------------

export interface ProcessWebhookOutcome {
  httpStatus: number;
  body: Record<string, unknown>;
}

export async function processYoupiWebhookEvent(params: {
  rawBody: string;
  signatureHeader: string;
  signatureV2Header?: string;
  timestampHeader?: string;
  deliveryIdHeader?: string;
  ip: string;
  cfg: YoupiRuntimeConfig;
  store: YoupiPaymentStore;
  fetchImpl: typeof fetch;
}): Promise<ProcessWebhookOutcome> {
  const {
    rawBody,
    signatureHeader,
    signatureV2Header,
    timestampHeader,
    deliveryIdHeader,
    ip,
    cfg,
    store,
    fetchImpl,
  } = params;

  if (!cfg.isConfiguredForWebhooks) {
    return {
      httpStatus: 503,
      body: { error: 'YOUPI webhook secret is not configured on this server.' },
    };
  }

  let event: ParsedYoupiWebhookPayload;
  try {
    event = verifyYoupiWebhookSignature({
      rawBody,
      signatureHeader,
      signatureV2Header,
      timestampHeader,
      deliveryIdHeader,
      secret: cfg.webhookSecret,
      toleranceMs: cfg.toleranceMs,
    });
  } catch (err) {
    store.incrementFailedSignatures();
    appendAuditLog({
      adminId: 'youpi-webhook',
      adminEmail: 'gateway@youpi',
      ip,
      action: 'PAYMENT_WEBHOOK_SIGNATURE_REJECTED',
      targetResource: '/api/payment/webhook',
      outcome: 'denied',
      details: {
        reason: sanitizeLogString(err instanceof Error ? err.message : String(err), 160),
      },
    });
    return {
      httpStatus: 400,
      body: { error: 'Invalid webhook signature.' },
    };
  }

  const deliveryId =
    deliveryIdHeader?.trim() ||
    event.deliveryId?.trim() ||
    crypto.createHash('sha256').update(rawBody).digest('hex');

  // Strict replay / duplicate delivery protection
  if (store.hasWebhookDelivery(deliveryId)) {
    return {
      httpStatus: 200,
      body: { received: true, duplicate: true, deliveryId },
    };
  }

  const order = store.getOrder(event.orderId) || store.findOrderByPaymentId(event.paymentId);
  if (!order) {
    store.recordWebhookEvent({
      deliveryId,
      eventType: event.event,
      paymentId: event.paymentId,
      orderId: event.orderId,
      amountPaise: event.amountPaise,
      currency: event.currency,
      method: event.method,
      settlementState: event.settlementState || 'UNKNOWN',
      utr: event.utr || '',
      signatureValid: true,
      gatewayTimestamp: event.timestamp ?? null,
      actionTaken: 'ignored_unknown_order',
      receivedAt: new Date().toISOString(),
    });
    return {
      httpStatus: 200,
      body: { received: true, action: 'ignored_unknown_order' },
    };
  }

  // Validate paymentId binding if already assigned
  if (order.paymentId && order.paymentId !== event.paymentId) {
    store.recordWebhookEvent({
      deliveryId,
      eventType: event.event,
      paymentId: event.paymentId,
      orderId: order.orderId,
      amountPaise: event.amountPaise,
      currency: event.currency,
      method: event.method,
      settlementState: event.settlementState || 'UNKNOWN',
      utr: event.utr || '',
      signatureValid: true,
      gatewayTimestamp: event.timestamp ?? null,
      actionTaken: 'rejected_payment_id_mismatch',
      receivedAt: new Date().toISOString(),
    });
    appendAuditLog({
      adminId: 'youpi-webhook',
      adminEmail: 'gateway@youpi',
      ip,
      action: 'PAYMENT_ID_MISMATCH',
      targetResource: order.orderId,
      outcome: 'denied',
      details: { expected: order.paymentId, received: event.paymentId },
    });
    return {
      httpStatus: 409,
      body: { error: 'Payment ID mismatch.' },
    };
  }

  // Strict currency and exact minor-unit amount validation
  const eventCurrency = String(event.currency || '').toUpperCase();
  if (eventCurrency !== 'INR' || Number(event.amountPaise) !== order.amountPaise) {
    store.updateOrder(order.orderId, (prev) => ({
      ...prev,
      status: 'MANUAL_REVIEW',
      settlementState: 'MANUAL_REVIEW',
      lastEventAction: 'amount_or_currency_mismatch',
      updatedAt: new Date().toISOString(),
    }));
    store.recordWebhookEvent({
      deliveryId,
      eventType: event.event,
      paymentId: event.paymentId,
      orderId: order.orderId,
      amountPaise: event.amountPaise,
      currency: eventCurrency,
      method: event.method,
      settlementState: event.settlementState || 'UNKNOWN',
      utr: event.utr || '',
      signatureValid: true,
      gatewayTimestamp: event.timestamp ?? null,
      actionTaken: 'held_amount_mismatch',
      receivedAt: new Date().toISOString(),
    });
    appendAuditLog({
      adminId: 'youpi-webhook',
      adminEmail: 'gateway@youpi',
      ip,
      action: 'PAYMENT_AMOUNT_MISMATCH',
      targetResource: order.orderId,
      outcome: 'denied',
      details: {
        expectedPaise: order.amountPaise,
        receivedPaise: Number(event.amountPaise),
        currency: eventCurrency,
      },
    });
    return {
      httpStatus: 200,
      body: { received: true, action: 'held_amount_mismatch' },
    };
  }

  const normalizedEvent = String(event.event || '').toUpperCase();
  const normalizedMethod = String(event.method || '').toUpperCase();
  const normalizedSettlement = String(event.settlementState || '').toUpperCase();
  const nowIso = new Date().toISOString();
  let actionTaken = 'recorded';

  if (normalizedEvent === 'OBSERVED_SUCCESS') {
    // Bank/SMS alert matched — DO NOT fulfill or activate subscription.
    if (!order.subscriptionActivated) {
      store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        paymentId: prev.paymentId || event.paymentId,
        method: normalizedMethod,
        status: 'OBSERVED_SUCCESS',
        settlementState: 'NOT_RECONCILED',
        verificationLevel: event.verificationLevel ?? prev.verificationLevel,
        verificationTag: event.verificationTag || prev.verificationTag,
        utr: event.utr || prev.utr,
        lastEventAction: 'observed_pending_reconciliation',
        updatedAt: nowIso,
      }));
    }
    actionTaken = 'observed_pending_reconciliation';
  } else if (normalizedEvent === 'MANUAL_REVIEW') {
    // Hold order for manual review — DO NOT fulfill.
    if (!order.subscriptionActivated) {
      store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        paymentId: prev.paymentId || event.paymentId,
        method: normalizedMethod,
        status: 'MANUAL_REVIEW',
        settlementState: 'MANUAL_REVIEW',
        utr: event.utr || prev.utr,
        verificationTag: event.verificationTag || prev.verificationTag,
        lastEventAction: 'held_manual_review',
        updatedAt: nowIso,
      }));
    }
    actionTaken = 'held_manual_review';
  } else if (normalizedEvent === 'SUCCESS') {
    // COD or counter order placed — NEVER treat as reconciled UPI settlement!
    if (!order.subscriptionActivated) {
      store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        paymentId: prev.paymentId || event.paymentId,
        method: normalizedMethod,
        status: 'SUCCESS',
        settlementState: 'NOT_BANK_SETTLEMENT',
        lastEventAction: 'cod_or_counter_not_fulfilled',
        updatedAt: nowIso,
      }));
    }
    actionTaken = 'cod_or_counter_not_fulfilled';
  } else if (normalizedEvent === 'RECONCILED') {
    // ONLY unlock subscription for UPI / MANUAL_UPI with explicit RECONCILED settlementState.
    if (!RECONCILABLE_UPI_METHODS.has(normalizedMethod) || normalizedSettlement !== 'RECONCILED') {
      actionTaken = 'reconciled_rejected_invalid_method_or_state';
      store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        status: 'MANUAL_REVIEW',
        settlementState: normalizedSettlement || 'MANUAL_REVIEW',
        lastEventAction: actionTaken,
        updatedAt: nowIso,
      }));
    } else if (order.subscriptionActivated) {
      actionTaken = 'already_activated';
    } else {
      let gatewayConfirmed = !cfg.requireGatewayRecheck;
      let recheckReason = '';

      if (cfg.requireGatewayRecheck) {
        if (!cfg.isConfiguredForCheckout) {
          recheckReason = 'gateway_api_not_configured_for_recheck';
        } else {
          try {
            const remote = await callGatewayGetPayment(cfg, fetchImpl, event.paymentId);
            const remotePaise = Number(remote.amountPaise);
            const remoteSettlement = String(remote.settlementState || '').toUpperCase();
            const remoteMethod = String(remote.method || '').toUpperCase();
            if (
              remote.orderId === order.orderId &&
              remote.currency.toUpperCase() === 'INR' &&
              remotePaise === order.amountPaise &&
              remoteSettlement === 'RECONCILED' &&
              RECONCILABLE_UPI_METHODS.has(remoteMethod)
            ) {
              gatewayConfirmed = true;
            } else {
              recheckReason = 'gateway_recheck_mismatch';
            }
          } catch {
            recheckReason = 'gateway_recheck_unreachable';
          }
        }
      }

      if (gatewayConfirmed) {
        store.activateSubscriptionForOrder(order, event.utr || order.utr);
        actionTaken = 'subscription_activated';
        recordServerEvent(
          'info',
          'youpi_reconciled',
          `Subscription activated for order ${order.orderId} (${order.planId})`,
        );
        appendAuditLog({
          adminId: 'youpi-webhook',
          adminEmail: 'gateway@youpi',
          ip,
          action: 'PAYMENT_RECONCILED_SUBSCRIPTION_ACTIVATED',
          targetResource: order.orderId,
          outcome: 'success',
          details: {
            planId: order.planId,
            amountPaise: order.amountPaise,
            method: normalizedMethod,
            utr: event.utr || '',
          },
        });
      } else {
        // Hold safely until re-check succeeds or admin manually reconciles
        actionTaken = `reconciled_held_${recheckReason}`;
        store.updateOrder(order.orderId, (prev) => ({
          ...prev,
          paymentId: prev.paymentId || event.paymentId,
          method: normalizedMethod,
          status: 'MANUAL_REVIEW',
          settlementState: 'MANUAL_REVIEW',
          utr: event.utr || prev.utr,
          lastEventAction: actionTaken,
          updatedAt: nowIso,
        }));
      }
    }
  } else if (TERMINAL_NON_PAID_STATUSES.has(normalizedEvent)) {
    if (!order.subscriptionActivated) {
      store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        paymentId: prev.paymentId || event.paymentId,
        method: normalizedMethod,
        status: normalizedEvent,
        settlementState: 'NOT_APPLICABLE',
        lastEventAction: `marked_${normalizedEvent.toLowerCase()}`,
        updatedAt: nowIso,
      }));
    }
    actionTaken = `marked_${normalizedEvent.toLowerCase()}`;
  }

  store.recordWebhookEvent({
    deliveryId,
    eventType: normalizedEvent,
    paymentId: event.paymentId,
    orderId: order.orderId,
    amountPaise: Number(event.amountPaise),
    currency: eventCurrency,
    method: normalizedMethod,
    settlementState: normalizedSettlement || 'NOT_APPLICABLE',
    utr: event.utr || '',
    signatureValid: true,
    gatewayTimestamp: event.timestamp ?? null,
    actionTaken,
    receivedAt: nowIso,
  });

  return {
    httpStatus: 200,
    body: { received: true, deliveryId, action: actionTaken },
  };
}

// ---------------------------------------------------------------------------
// Express Auth Helpers & Route Registration
// ---------------------------------------------------------------------------

function extractBearerToken(req: express.Request): string {
  const header = String(req.headers.authorization || '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

async function requireAuthenticatedUser(req: express.Request, res: express.Response) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return null;
  }
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
    return null;
  }
  return user;
}

const createSessionSchema = z.object({
  planId: z.string().min(1).max(64),
});

const manualReconcileSchema = z.object({
  action: z.enum(['sync_gateway', 'approve_bank_verified', 'reject']),
  utr: z.string().max(64).optional(),
  note: z.string().min(4).max(300),
});

function sanitizeOrderForClient(order: YoupiOrderRecord) {
  return {
    orderId: order.orderId,
    paymentId: order.paymentId,
    planId: order.planId,
    planName: order.planName,
    durationDays: order.durationDays,
    amount: order.amountRupees,
    amountPaise: order.amountPaise,
    currency: order.currency,
    method: order.method,
    status: order.status,
    settlementState: order.settlementState,
    verificationLevel: order.verificationLevel,
    utr: order.utr,
    checkoutUrl: order.checkoutUrl,
    subscriptionActivated: order.subscriptionActivated,
    gatewayVerifiedAt: order.gatewayVerifiedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function generateUniqueOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `SCX-${ts}-${rand}`;
}

export function registerYoupiRoutes(app: express.Express, deps: YoupiHttpDeps = {}): void {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const getConfig = deps.getConfig || getYoupiConfig;
  const store = deps.store || new YoupiPaymentStore();

  // 1. Public health check (never leaks secrets or keys)
  app.get('/api/payment/health', async (_req, res) => {
    const cfg = getConfig();
    if (!cfg.isConfiguredForCheckout) {
      res.json({
        configured: false,
        webhooksConfigured: cfg.isConfiguredForWebhooks,
        gatewayReachable: false,
        missingKeys: cfg.missingKeys,
        currency: 'INR',
        method: 'UPI',
      });
      return;
    }
    let gatewayReachable = false;
    let gatewayStatus = 'UNREACHABLE';
    try {
      const resp = await fetchImpl(`${cfg.apiUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000),
      });
      gatewayReachable = resp.ok;
      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { status?: string };
        gatewayStatus = String(data.status || 'UP');
      } else {
        gatewayStatus = `HTTP_${resp.status}`;
      }
    } catch {
      gatewayReachable = false;
      gatewayStatus = 'UNREACHABLE';
    }
    res.json({
      configured: true,
      webhooksConfigured: cfg.isConfiguredForWebhooks,
      gatewayReachable,
      gatewayStatus,
      sdkScriptUrl: cfg.sdkScriptUrl,
      currency: 'INR',
      method: 'UPI',
    });
  });

  // 2. Public plan catalog & safe browser SDK info
  app.get('/api/payment/plans', (_req, res) => {
    const cfg = getConfig();
    res.json({
      currency: 'INR',
      method: 'UPI',
      configured: cfg.isConfiguredForCheckout,
      webhooksConfigured: cfg.isConfiguredForWebhooks,
      sdkScriptUrl: cfg.isConfiguredForCheckout ? cfg.sdkScriptUrl : '',
      merchantId: cfg.isConfiguredForCheckout ? cfg.merchantId : '',
      returnUrl: cfg.returnUrl,
      plans: SCARVEX_PAYMENT_PLANS,
    });
  });

  // 3. Create payment session (Authenticated; server-authoritative amount!)
  app.post('/api/payment/session', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;

    const cfg = getConfig();
    if (!cfg.isConfiguredForCheckout) {
      res.status(503).json({
        error:
          'YOUPI PG V2 payment gateway is not configured yet. Set YOUPI_API_URL, YOUPI_MERCHANT_ID, and YOUPI_MERCHANT_API_KEY on the server.',
        missingKeys: cfg.missingKeys,
      });
      return;
    }

    const parsed = createSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a valid subscription plan.' });
      return;
    }

    const plan = findPaymentPlan(parsed.data.planId);
    if (!plan) {
      res.status(400).json({ error: 'Selected plan does not exist.' });
      return;
    }

    const orderId = generateUniqueOrderId();
    const idempotencyKey = `scx_${crypto.randomBytes(12).toString('hex')}`;
    const returnUrlWithOrder = `${cfg.returnUrl}${cfg.returnUrl.includes('?') ? '&' : '?'}orderId=${encodeURIComponent(orderId)}`;

    try {
      const session = await callGatewayCreatePayment(cfg, fetchImpl, {
        orderId,
        amount: plan.amountRupees,
        currency: 'INR',
        returnUrl: returnUrlWithOrder,
        idempotencyKey,
        metadata: {
          productId: plan.id,
          planName: plan.name,
          userId: user.uid,
          source: 'SCARVEX_EDU_AI',
        },
      });

      const nowIso = new Date().toISOString();
      const record: YoupiOrderRecord = {
        orderId,
        paymentId: session.paymentId,
        userId: user.uid,
        userEmail: user.email,
        planId: plan.id,
        planName: plan.name,
        durationDays: plan.durationDays,
        amountRupees: plan.amountRupees,
        amountPaise: plan.amountPaise,
        currency: 'INR',
        method: 'UPI',
        status: session.status,
        settlementState: 'NOT_APPLICABLE',
        verificationLevel: 0,
        verificationTag: 'UNVERIFIED',
        utr: '',
        checkoutUrl: session.checkoutUrl,
        returnUrl: returnUrlWithOrder,
        idempotencyKey,
        subscriptionActivated: false,
        gatewayVerifiedAt: null,
        reconciledBy: null,
        reconciliationNote: '',
        lastEventAction: 'session_created',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.createOrder(record);

      res.status(201).json({
        order: sanitizeOrderForClient(record),
        sdkScriptUrl: cfg.sdkScriptUrl,
        merchantId: cfg.merchantId,
      });
    } catch (err) {
      res.status(502).json({
        error: sanitizeErrorForClient(err, 'Unable to initialize payment session with YOUPI gateway.'),
      });
    }
  });

  // 4. Authoritative signed webhook receiver (RAW BODY preserved in server.ts)
  app.post('/api/payment/webhook', async (req, res) => {
    const rawBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const rawBody = rawBuf ? rawBuf.toString('utf8') : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';

    if (!rawBody) {
      res.status(400).json({ error: 'Raw request body is required for signature verification.' });
      return;
    }

    const result = await processYoupiWebhookEvent({
      rawBody,
      signatureHeader: String(req.headers['x-gateway-signature'] || ''),
      signatureV2Header: String(req.headers['x-gateway-signature-v2'] || ''),
      timestampHeader: String(req.headers['x-gateway-timestamp'] || ''),
      deliveryIdHeader: String(req.headers['x-gateway-delivery-id'] || ''),
      ip: getClientIp(req),
      cfg: getConfig(),
      store,
      fetchImpl,
    });
    res.status(result.httpStatus).json(result.body);
  });

  // 5. List authenticated user's orders
  app.get('/api/payment/orders', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;
    res.json({
      orders: store.listOrdersForUser(user.uid).map(sanitizeOrderForClient),
    });
  });

  // 6. Get single order status (+ optional server-side refresh from gateway)
  app.get('/api/payment/orders/:orderId', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;

    const order = store.getOrder(String(req.params.orderId || '').trim());
    if (!order || (order.userId !== user.uid && !user.isAdmin)) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const shouldRefresh = String(req.query.refresh || '') === '1';
    const cfg = getConfig();
    if (shouldRefresh && order.paymentId && cfg.isConfiguredForCheckout && !order.subscriptionActivated) {
      try {
        const remote = await callGatewayGetPayment(cfg, fetchImpl, order.paymentId);
        const remoteStatus = String(remote.status || order.status).toUpperCase();
        const remoteSettlement = String(remote.settlementState || 'NOT_APPLICABLE').toUpperCase();
        const remoteMethod = String(remote.method || order.method).toUpperCase();
        const remotePaise = Number(remote.amountPaise);

        if (
          remote.orderId === order.orderId &&
          remote.currency.toUpperCase() === 'INR' &&
          remotePaise === order.amountPaise &&
          remoteStatus === 'RECONCILED' &&
          remoteSettlement === 'RECONCILED' &&
          RECONCILABLE_UPI_METHODS.has(remoteMethod)
        ) {
          store.activateSubscriptionForOrder(order, String(remote.utr || order.utr));
        } else if (remoteStatus !== order.status || remoteSettlement !== order.settlementState) {
          store.updateOrder(order.orderId, (prev) => ({
            ...prev,
            status: remoteStatus,
            settlementState: remoteSettlement,
            method: remoteMethod,
            verificationLevel: Number(remote.verificationLevel ?? prev.verificationLevel),
            verificationTag: String(remote.verificationTag || prev.verificationTag),
            updatedAt: new Date().toISOString(),
          }));
        }
      } catch {
        // Non-fatal: return latest known durable state
      }
    }

    const refreshed = store.getOrder(order.orderId)!;
    const subscription = store.getSubscription(user.uid);
    res.json({
      order: sanitizeOrderForClient(refreshed),
      subscription,
    });
  });

  // 7. Cancel active/queued payment session
  app.post('/api/payment/orders/:orderId/cancel', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;

    const order = store.getOrder(String(req.params.orderId || '').trim());
    if (!order || order.userId !== user.uid) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.subscriptionActivated || order.status === 'RECONCILED') {
      res.status(409).json({ error: 'Reconciled orders cannot be cancelled.' });
      return;
    }
    if (TERMINAL_NON_PAID_STATUSES.has(order.status)) {
      res.json({ order: sanitizeOrderForClient(order) });
      return;
    }

    const cfg = getConfig();
    if (order.paymentId && cfg.isConfiguredForCheckout) {
      try {
        await callGatewayCancelPayment(cfg, fetchImpl, order.paymentId);
      } catch {
        // Still mark local session cancelled only if gateway unreachable? Better to report honestly!
        res.status(502).json({ error: 'Could not cancel session on payment gateway. Please retry.' });
        return;
      }
    }

    const updated = store.updateOrder(order.orderId, (prev) => ({
      ...prev,
      status: 'CANCELLED',
      settlementState: 'NOT_APPLICABLE',
      lastEventAction: 'cancelled_by_user',
      updatedAt: new Date().toISOString(),
    }))!;

    res.json({ order: sanitizeOrderForClient(updated) });
  });

  // 8. Authenticated subscription status
  app.get('/api/payment/subscription', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;
    res.json({
      subscription: store.getSubscription(user.uid),
    });
  });

  // 9. Admin-only payment overview & manual bank-verified reconciliation
  app.get('/api/payment/admin/overview', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;
    if (!user.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    res.json({
      configured: getConfig().isConfiguredForCheckout,
      failedWebhookSignatures: store.getFailedSignatureCount(),
      orders: store.listAllOrders(100),
      webhooks: store.listRecentWebhooks(60),
    });
  });

  app.post('/api/payment/admin/reconcile/:orderId', async (req, res) => {
    const user = await requireAuthenticatedUser(req, res);
    if (!user) return;
    if (!user.isAdmin) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const order = store.getOrder(String(req.params.orderId || '').trim());
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const parsed = manualReconcileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid reconciliation action and audit note.' });
      return;
    }
    const { action, utr, note } = parsed.data;
    const nowIso = new Date().toISOString();

    if (action === 'sync_gateway') {
      const cfg = getConfig();
      if (!order.paymentId || !cfg.isConfiguredForCheckout) {
        res.status(503).json({ error: 'Gateway API is not configured or order lacks paymentId.' });
        return;
      }
      const remote = await callGatewayGetPayment(cfg, fetchImpl, order.paymentId);
      const remoteStatus = String(remote.status || order.status).toUpperCase();
      const remoteSettlement = String(remote.settlementState || 'NOT_APPLICABLE').toUpperCase();
      const remoteMethod = String(remote.method || order.method).toUpperCase();
      if (
        remote.orderId === order.orderId &&
        remote.currency.toUpperCase() === 'INR' &&
        Number(remote.amountPaise) === order.amountPaise &&
        remoteStatus === 'RECONCILED' &&
        remoteSettlement === 'RECONCILED' &&
        RECONCILABLE_UPI_METHODS.has(remoteMethod)
      ) {
        const sub = store.activateSubscriptionForOrder(order, String(remote.utr || utr || order.utr));
        appendAuditLog({
          adminId: user.uid,
          adminEmail: user.email,
          ip: getClientIp(req),
          action: 'PAYMENT_ADMIN_SYNC_RECONCILED',
          targetResource: order.orderId,
          outcome: 'success',
          details: { note: sanitizeLogString(note, 200) },
        });
        res.json({ order: sanitizeOrderForClient(store.getOrder(order.orderId)!), subscription: sub });
        return;
      }
      const updated = store.updateOrder(order.orderId, (prev) => ({
        ...prev,
        status: remoteStatus,
        settlementState: remoteSettlement,
        reconciliationNote: note,
        updatedAt: nowIso,
      }))!;
      res.json({ order: sanitizeOrderForClient(updated) });
      return;
    }

    if (action === 'approve_bank_verified') {
      if (!utr || utr.trim().length < 6) {
        res.status(400).json({ error: 'Verified bank UTR is required to approve payment.' });
        return;
      }
      const sub = store.activateSubscriptionForOrder(
        {
          ...order,
          reconciledBy: user.email || user.uid,
          reconciliationNote: note,
        },
        utr.trim(),
      );
      appendAuditLog({
        adminId: user.uid,
        adminEmail: user.email,
        ip: getClientIp(req),
        action: 'PAYMENT_ADMIN_MANUAL_APPROVE',
        targetResource: order.orderId,
        outcome: 'success',
        details: { utr: utr.trim(), note: sanitizeLogString(note, 200) },
      });
      res.json({ order: sanitizeOrderForClient(store.getOrder(order.orderId)!), subscription: sub });
      return;
    }

    // reject
    const rejected = store.updateOrder(order.orderId, (prev) => ({
      ...prev,
      status: 'FAILED',
      settlementState: 'NOT_APPLICABLE',
      reconciledBy: user.email || user.uid,
      reconciliationNote: note,
      lastEventAction: 'rejected_by_admin',
      updatedAt: nowIso,
    }))!;
    appendAuditLog({
      adminId: user.uid,
      adminEmail: user.email,
      ip: getClientIp(req),
      action: 'PAYMENT_ADMIN_MANUAL_REJECT',
      targetResource: order.orderId,
      outcome: 'success',
      details: { note: sanitizeLogString(note, 200) },
    });
    res.json({ order: sanitizeOrderForClient(rejected) });
  });
}
