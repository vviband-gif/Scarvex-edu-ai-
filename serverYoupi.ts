import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import { recordServerEvent } from './serverAdmin.ts';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { getClientIp, sanitizeErrorForClient } from './serverSecurity.ts';
import { appendAuditLog, getAdminAllowlist } from './serverSecurityPanel.ts';

export type YoupiPlanId = 'scholar_monthly' | 'pro_yearly' | 'campus_pack';

export interface YoupiPlanDefinition {
  id: YoupiPlanId;
  name: string;
  tagline: string;
  amountRupees: string;
  amountPaise: string;
  currency: 'INR';
  durationDays: number;
  features: string[];
}

export const YOUPI_PLANS: readonly YoupiPlanDefinition[] = [
  {
    id: 'scholar_monthly',
    name: 'Scholar Monthly',
    tagline: 'Focused monthly exam prep with full study tools',
    amountRupees: '200.00',
    amountPaise: '20000',
    currency: 'INR',
    durationDays: 30,
    features: [
      '30-day verified UPI access',
      'Full AI Tutor & Doubt Solver allowance',
      'Unlimited PDF notes & mock tests',
    ],
  },
  {
    id: 'pro_yearly',
    name: 'Pro Annual',
    tagline: 'Best value for year-round academic excellence',
    amountRupees: '1999.00',
    amountPaise: '199900',
    currency: 'INR',
    durationDays: 365,
    features: [
      '365-day verified UPI access',
      'Priority AI tutoring & 3D/AR science labs',
      'Downloadable certificates & analytics export',
    ],
  },
  {
    id: 'campus_pack',
    name: 'Campus Pack',
    tagline: 'Extended workspace quota for teams & study groups',
    amountRupees: '4999.00',
    amountPaise: '499900',
    currency: 'INR',
    durationDays: 365,
    features: [
      '365-day extended access tier',
      'Expanded group room & study notebook quotas',
      'Dedicated audit receipts & invoice history',
    ],
  },
] as const;

export const YOUPI_PLAN_MAP = new Map<YoupiPlanId, YoupiPlanDefinition>(
  YOUPI_PLANS.map((p) => [p.id, p]),
);

export type OrderStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'OBSERVED_SUCCESS'
  | 'MANUAL_REVIEW'
  | 'HOLD_MISMATCH'
  | 'RECONCILED'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COD_NOT_ACCEPTED';

export interface YoupiOrderRecord {
  orderId: string;
  userId: string;
  userEmail: string;
  planId: YoupiPlanId;
  planName: string;
  amountRupees: string;
  amountPaise: string;
  currency: 'INR';
  durationDays: number;
  status: OrderStatus;
  paymentId: string | null;
  checkoutUrl: string | null;
  method: string | null;
  utr: string | null;
  gatewayStatus: string | null;
  settlementState: string | null;
  idempotencyKey: string;
  holdReason: string | null;
  createdAt: string;
  updatedAt: string;
  reconciledAt: string | null;
  lastCheckedAt: string | null;
}

export interface YoupiSubscriptionRecord {
  userId: string;
  userEmail: string;
  planId: YoupiPlanId;
  planName: string;
  status: 'ACTIVE' | 'EXPIRED';
  orderId: string;
  paymentId: string;
  amountPaise: string;
  currency: 'INR';
  activatedAt: string;
  expiresAt: string;
  updatedAt: string;
}

interface YoupiWebhookDeliveryRecord {
  deliveryId: string;
  event: string;
  orderId: string | null;
  paymentId: string | null;
  receivedAt: string;
  outcome: string;
}

interface YoupiStoreState {
  orders: Record<string, YoupiOrderRecord>;
  subscriptions: Record<string, YoupiSubscriptionRecord>;
  deliveries: Record<string, YoupiWebhookDeliveryRecord>;
  idempotencyIndex: Record<string, string>;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), '.data', 'youpi');
const DEFAULT_WEBHOOK_TOLERANCE_MS = 2 * 60 * 60 * 1000;
const MAX_DELIVERIES_RETAINED = 2000;
const GATEWAY_TIMEOUT_MS = 12_000;

const CREATE_ORDER_SCHEMA = z.object({
  planId: z.enum(['scholar_monthly', 'pro_yearly', 'campus_pack']),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  returnUrl: z.string().trim().max(500).optional(),
});

const ORDER_ID_SCHEMA = z.string().trim().regex(/^[a-zA-Z0-9_-]{6,80}$/);

function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

function isMetadataOrLinkLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'metadata' ||
    h === 'metadata.google.internal' ||
    h.endsWith('.metadata.google.internal') ||
    h === '169.254.169.254' ||
    h.startsWith('169.254.') ||
    h === '::ffff:169.254.169.254' ||
    h.startsWith('::ffff:169.254.') ||
    h.startsWith('fe80:')
  ) {
    return true;
  }
  return false;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const ver = net.isIP(clean);
  if (ver === 4) return isPrivateIpv4(clean);
  if (ver === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      return net.isIP(mapped) === 4 ? isPrivateIpv4(mapped) : true;
    }
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates a configured YouPI-PG API or checkout URL.
 * Unconditionally blocks cloud metadata / link-local endpoints (169.254.*, metadata.google.internal)
 * even when allowLocalhost is true.
 */
export function validateGatewayOrigin(
  raw: string | undefined,
  allowLocalhost = false,
): { ok: true; origin: string; url: URL } | { ok: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: false, error: 'URL is not configured.' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL format is invalid.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials are not permitted in gateway URLs.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || /^0x[0-9a-f]+$/i.test(host) || /^\d+$/.test(host)) {
    return { ok: false, error: 'Invalid gateway hostname.' };
  }

  // Cloud metadata & link-local endpoints are ALWAYS blocked regardless of allowLocalhost.
  if (isMetadataOrLinkLocalHost(host)) {
    return { ok: false, error: 'Link-local and cloud metadata addresses are unconditionally blocked.' };
  }

  const loopback = isLoopbackHost(host);
  if (allowLocalhost && loopback) {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Gateway URL must use HTTP or HTTPS.' };
    }
    return { ok: true, origin: parsed.origin, url: parsed };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Gateway URL must use HTTPS in non-local environments.' };
  }
  if (loopback || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Local or internal gateway hostnames are blocked.' };
  }
  if (net.isIP(host) && isPrivateIp(host)) {
    return { ok: false, error: 'Private IP gateway addresses are blocked.' };
  }

  return { ok: true, origin: parsed.origin, url: parsed };
}

/**
 * Parses an INR amount into exact integer paise (BigInt) without floating-point precision loss.
 * Accepts rupee strings ("1999", "1999.00", "200.5"), numbers (200), or explicit minor-unit strings.
 */
export function parseInrAmountToPaise(
  value: unknown,
  options?: { isMinorUnits?: boolean },
): bigint | null {
  if (value === null || value === undefined) return null;

  if (options?.isMinorUnits) {
    if (typeof value === 'bigint') return value > 0n ? value : null;
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value) || value <= 0) return null;
      return BigInt(value);
    }
    if (typeof value === 'string') {
      const clean = value.trim();
      if (!/^\d{1,18}$/.test(clean)) return null;
      const parsed = BigInt(clean);
      return parsed > 0n ? parsed : null;
    }
    return null;
  }

  const str = typeof value === 'number'
    ? (Number.isFinite(value) ? value.toFixed(2) : '')
    : (typeof value === 'string' ? value.trim() : '');
  if (!str) return null;

  const match = str.match(/^(\d{1,12})(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const rupees = BigInt(match[1]);
  const fracRaw = match[2] || '';
  const paisePart = BigInt(fracRaw.padEnd(2, '0'));
  const total = rupees * 100n + paisePart;
  return total > 0n ? total : null;
}

function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  const exp = expectedHex.trim().toLowerCase();
  const prov = providedHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(exp) || !/^[a-f0-9]{64}$/.test(prov)) return false;
  return crypto.timingSafeEqual(Buffer.from(exp, 'hex'), Buffer.from(prov, 'hex'));
}

function computeHmacSha256Hex(payload: string | Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function extractSha256Signature(header: string | undefined): string | null {
  if (!header || typeof header !== 'string') return null;
  const trimmed = header.trim();
  if (!trimmed.startsWith('sha256=')) return null;
  const hex = trimmed.slice('sha256='.length).trim();
  return /^[a-f0-9]{64}$/i.test(hex) ? hex.toLowerCase() : null;
}

export interface VerifyWebhookParams {
  rawBody: string;
  signatureHeader?: string;
  signatureV2Header?: string;
  timestampHeader?: string;
  deliveryIdHeader?: string;
  webhookSecret: string;
  toleranceMs?: number;
  nowMs?: number;
}

export type VerifyWebhookResult =
  | {
      ok: true;
      payload: Record<string, unknown>;
      deliveryId: string;
      event: string;
      signatureVersion: 'v1' | 'v2' | 'both';
    }
  | {
      ok: false;
      reason: string;
    };

/**
 * Cryptographically verifies incoming YouPI-PG webhook headers and raw unparsed body bytes.
 * Supports both X-Gateway-Signature (sha256=HMAC(rawBody)) and X-Gateway-Signature-V2
 * (sha256=HMAC(timestamp.rawBody)), with strict timing-safe comparison and timestamp window checks.
 */
export function verifyYoupiWebhookSignature(params: VerifyWebhookParams): VerifyWebhookResult {
  const secret = String(params.webhookSecret || '');
  if (!secret) return { ok: false, reason: 'Webhook secret is not configured.' };

  const rawBody = typeof params.rawBody === 'string' ? params.rawBody : '';
  if (!rawBody) return { ok: false, reason: 'Empty webhook request body.' };

  const sigV1 = extractSha256Signature(params.signatureHeader);
  const sigV2 = extractSha256Signature(params.signatureV2Header);
  if (!sigV1 && !sigV2) {
    return { ok: false, reason: 'Missing or malformed sha256 webhook signature header.' };
  }

  const nowMs = typeof params.nowMs === 'number' ? params.nowMs : Date.now();
  const toleranceMs =
    typeof params.toleranceMs === 'number' && Number.isFinite(params.toleranceMs) && params.toleranceMs > 0
      ? params.toleranceMs
      : DEFAULT_WEBHOOK_TOLERANCE_MS;

  const tsHeader = typeof params.timestampHeader === 'string' ? params.timestampHeader.trim() : '';
  if (tsHeader) {
    const tsNum = Number(tsHeader);
    if (!Number.isFinite(tsNum) || Math.abs(nowMs - tsNum) > toleranceMs) {
      return { ok: false, reason: 'Webhook timestamp header is invalid or outside tolerance window.' };
    }
  } else if (sigV2 && !sigV1) {
    return { ok: false, reason: 'X-Gateway-Timestamp header is required for Signature-V2 verification.' };
  }

  let v1Matched = false;
  if (sigV1) {
    const expectedV1 = computeHmacSha256Hex(rawBody, secret);
    const expectedV1Ts = tsHeader ? computeHmacSha256Hex(`${tsHeader}.${rawBody}`, secret) : '';
    v1Matched =
      timingSafeHexEqual(expectedV1, sigV1) ||
      (expectedV1Ts ? timingSafeHexEqual(expectedV1Ts, sigV1) : false);
    if (!v1Matched) {
      return { ok: false, reason: 'X-Gateway-Signature HMAC verification failed.' };
    }
  }

  let v2Matched = false;
  if (sigV2) {
    if (!tsHeader) {
      return { ok: false, reason: 'X-Gateway-Timestamp is required to verify X-Gateway-Signature-V2.' };
    }
    const expectedV2 = computeHmacSha256Hex(`${tsHeader}.${rawBody}`, secret);
    v2Matched = timingSafeHexEqual(expectedV2, sigV2);
    if (!v2Matched) {
      return { ok: false, reason: 'X-Gateway-Signature-V2 HMAC verification failed.' };
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { ok: false, reason: 'Malformed webhook JSON payload.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'Webhook payload must be a JSON object.' };
  }

  const payload = parsed as Record<string, unknown>;

  if (payload.timestamp !== undefined && payload.timestamp !== null) {
    const bodyTs = Number(payload.timestamp);
    if (!Number.isFinite(bodyTs) || Math.abs(nowMs - bodyTs) > toleranceMs) {
      return { ok: false, reason: 'Signed payload timestamp is outside tolerance window.' };
    }
    if (tsHeader && tsHeader !== String(payload.timestamp).trim()) {
      return { ok: false, reason: 'Timestamp header does not match signed payload timestamp.' };
    }
  } else if (tsHeader && !v2Matched) {
    const expectedTsSigned = computeHmacSha256Hex(`${tsHeader}.${rawBody}`, secret);
    if (!sigV1 || !timingSafeHexEqual(expectedTsSigned, sigV1)) {
      return { ok: false, reason: 'Timestamp header is not cryptographically bound to the payload.' };
    }
  }

  const headerDeliveryId = typeof params.deliveryIdHeader === 'string' ? params.deliveryIdHeader.trim() : '';
  const bodyDeliveryId = typeof payload.deliveryId === 'string' ? payload.deliveryId.trim() : '';
  if (headerDeliveryId && bodyDeliveryId && headerDeliveryId !== bodyDeliveryId) {
    return { ok: false, reason: 'deliveryId header does not match signed payload deliveryId.' };
  }

  const deliveryId =
    headerDeliveryId ||
    bodyDeliveryId ||
    `sha256:${computeHmacSha256Hex(`${tsHeader}:${rawBody}`, 'youpi-dedup-ns').slice(0, 32)}`;

  const event = typeof payload.event === 'string' ? payload.event.trim().slice(0, 80) : 'unknown';

  return {
    ok: true,
    payload,
    deliveryId: deliveryId.slice(0, 128),
    event,
    signatureVersion: v1Matched && v2Matched ? 'both' : v2Matched ? 'v2' : 'v1',
  };
}

export interface SettlementDecision {
  shouldActivate: boolean;
  nextStatus: OrderStatus;
  reason: string;
}

const ACCEPTED_UPI_METHODS = new Set(['UPI', 'MANUAL_UPI', 'UPI_INTENT', 'UPI_QR']);

function normalizeMethod(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function normalizeStatus(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function extractGatewaySnapshotFields(obj: Record<string, unknown>) {
  const data =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj;

  const orderId = String(data.orderId ?? obj.orderId ?? '').trim();
  const paymentId = String(data.paymentId ?? data.id ?? obj.paymentId ?? '').trim();
  const status = normalizeStatus(data.status ?? obj.status);
  const settlementState = normalizeStatus(data.settlementState ?? data.settlement_state ?? obj.settlementState);
  const currency = String(data.currency ?? obj.currency ?? '').trim().toUpperCase();
  const method = normalizeMethod(data.method ?? data.paymentMethod ?? obj.method);
  const utr = String(data.utr ?? data.bankRef ?? data.rrn ?? '').trim().slice(0, 80) || null;

  const amountPaiseRaw = data.amountPaise ?? data.amount_paise ?? obj.amountPaise;
  const amountRupeesRaw = data.amount ?? obj.amount;
  const amountPaise =
    parseInrAmountToPaise(amountPaiseRaw, { isMinorUnits: true }) ??
    parseInrAmountToPaise(amountRupeesRaw, { isMinorUnits: false });

  return {
    orderId,
    paymentId,
    status,
    settlementState,
    currency,
    method,
    utr,
    amountPaise,
  };
}

/**
 * Authoritative settlement rule:
 * - Only RECONCILED UPI / MANUAL_UPI payments with exact orderId, paymentId, currency=INR,
 *   and exact minor-unit amountPaise unlock subscriptions.
 * - OBSERVED_SUCCESS, MANUAL_REVIEW, COD/counter SUCCESS, FAILED, EXPIRED, CANCELLED NEVER unlock.
 * - When requireGatewayRecheck is true, an independent GET /api/v1/payments/:id snapshot must agree.
 */
export function evaluateSettlementDecision(params: {
  payload: Record<string, unknown>;
  order: Pick<YoupiOrderRecord, 'orderId' | 'paymentId' | 'amountPaise' | 'currency'>;
  gatewaySnapshot: Record<string, unknown> | null;
  requireGatewayRecheck: boolean;
}): SettlementDecision {
  const incoming = extractGatewaySnapshotFields(params.payload);
  const expectedPaise = BigInt(params.order.amountPaise);

  if (incoming.orderId && incoming.orderId !== params.order.orderId) {
    return {
      shouldActivate: false,
      nextStatus: 'HOLD_MISMATCH',
      reason: 'Order ID mismatch between payload and server order.',
    };
  }

  if (params.order.paymentId && incoming.paymentId && incoming.paymentId !== params.order.paymentId) {
    return {
      shouldActivate: false,
      nextStatus: 'HOLD_MISMATCH',
      reason: 'Payment ID mismatch between payload and server order.',
    };
  }

  if (incoming.status === 'FAILED') {
    return { shouldActivate: false, nextStatus: 'FAILED', reason: 'Payment failed at gateway.' };
  }
  if (incoming.status === 'EXPIRED') {
    return { shouldActivate: false, nextStatus: 'EXPIRED', reason: 'Checkout session expired.' };
  }
  if (incoming.status === 'CANCELLED') {
    return { shouldActivate: false, nextStatus: 'CANCELLED', reason: 'Checkout session cancelled.' };
  }
  if (incoming.status === 'MANUAL_REVIEW') {
    return {
      shouldActivate: false,
      nextStatus: 'MANUAL_REVIEW',
      reason: 'Payment is flagged for manual review and cannot unlock access yet.',
    };
  }
  if (incoming.status === 'OBSERVED_SUCCESS') {
    return {
      shouldActivate: false,
      nextStatus: 'OBSERVED_SUCCESS',
      reason: 'Payment is observed but not yet bank-reconciled.',
    };
  }
  if (incoming.method === 'COD' || incoming.method === 'CASH' || incoming.method === 'COUNTER') {
    return {
      shouldActivate: false,
      nextStatus: 'COD_NOT_ACCEPTED',
      reason: 'Cash/COD/counter payments do not unlock digital subscriptions.',
    };
  }
  if (incoming.status === 'SUCCESS' && incoming.settlementState !== 'RECONCILED') {
    return {
      shouldActivate: false,
      nextStatus: 'OBSERVED_SUCCESS',
      reason: 'Gateway reported SUCCESS without RECONCILED bank settlement.',
    };
  }

  if (incoming.status !== 'RECONCILED') {
    return {
      shouldActivate: false,
      nextStatus: incoming.status === 'PROCESSING' ? 'PROCESSING' : 'PENDING',
      reason: `Non-reconciled status (${incoming.status || 'UNKNOWN'}) does not activate subscriptions.`,
    };
  }

  if (!incoming.method || !ACCEPTED_UPI_METHODS.has(incoming.method)) {
    return {
      shouldActivate: false,
      nextStatus: 'HOLD_MISMATCH',
      reason: `Unsupported payment method for automatic activation (${incoming.method || 'MISSING'}).`,
    };
  }

  if (incoming.currency !== 'INR' || incoming.currency !== params.order.currency) {
    return {
      shouldActivate: false,
      nextStatus: 'HOLD_MISMATCH',
      reason: `Currency mismatch (received ${incoming.currency || 'MISSING'}, expected INR).`,
    };
  }

  if (incoming.amountPaise === null || incoming.amountPaise !== expectedPaise) {
    return {
      shouldActivate: false,
      nextStatus: 'HOLD_MISMATCH',
      reason: `Amount mismatch (received ${incoming.amountPaise?.toString() ?? 'MISSING'} paise, expected ${expectedPaise.toString()} paise).`,
    };
  }

  if (params.requireGatewayRecheck) {
    if (!params.gatewaySnapshot) {
      return {
        shouldActivate: false,
        nextStatus: 'OBSERVED_SUCCESS',
        reason: 'Independent gateway re-check unavailable; holding activation until verified.',
      };
    }
    const gw = extractGatewaySnapshotFields(params.gatewaySnapshot);
    if (gw.orderId !== params.order.orderId) {
      return {
        shouldActivate: false,
        nextStatus: 'HOLD_MISMATCH',
        reason: 'Gateway re-check orderId did not match server order.',
      };
    }
    if (params.order.paymentId && gw.paymentId && gw.paymentId !== params.order.paymentId) {
      return {
        shouldActivate: false,
        nextStatus: 'HOLD_MISMATCH',
        reason: 'Gateway re-check paymentId did not match server order.',
      };
    }
    if (gw.status !== 'RECONCILED') {
      return {
        shouldActivate: false,
        nextStatus:
          gw.status === 'MANUAL_REVIEW'
            ? 'MANUAL_REVIEW'
            : gw.status === 'FAILED'
              ? 'FAILED'
              : gw.status === 'EXPIRED'
                ? 'EXPIRED'
                : gw.status === 'CANCELLED'
                  ? 'CANCELLED'
                  : 'OBSERVED_SUCCESS',
        reason: `Gateway re-check returned non-reconciled status (${gw.status || 'UNKNOWN'}).`,
      };
    }
    if (!gw.method || !ACCEPTED_UPI_METHODS.has(gw.method)) {
      return {
        shouldActivate: false,
        nextStatus: 'HOLD_MISMATCH',
        reason: `Gateway re-check reported unsupported method (${gw.method || 'MISSING'}).`,
      };
    }
    if (gw.currency !== 'INR') {
      return {
        shouldActivate: false,
        nextStatus: 'HOLD_MISMATCH',
        reason: `Gateway re-check currency mismatch (${gw.currency || 'MISSING'}).`,
      };
    }
    if (gw.amountPaise === null || gw.amountPaise !== expectedPaise) {
      return {
        shouldActivate: false,
        nextStatus: 'HOLD_MISMATCH',
        reason: `Gateway re-check amount mismatch (${gw.amountPaise?.toString() ?? 'MISSING'} paise vs ${expectedPaise.toString()} paise).`,
      };
    }
  }

  return {
    shouldActivate: true,
    nextStatus: 'RECONCILED',
    reason: 'Verified RECONCILED UPI settlement with exact amount, currency, and order match.',
  };
}

export interface YoupiConfigStatus {
  configured: boolean;
  missingVars: string[];
  apiUrl: string | null;
  apiOrigin: string | null;
  checkoutUrl: string | null;
  checkoutOrigin: string | null;
  merchantIdConfigured: boolean;
  merchantKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  requireGatewayRecheck: boolean;
  allowLocalhost: boolean;
  webhookToleranceMs: number;
  returnUrl: string | null;
  configError: string | null;
}

export function getYoupiConfigStatus(env: NodeJS.ProcessEnv = process.env): YoupiConfigStatus {
  const allowLocalhost = String(env.YOUPI_ALLOW_LOCALHOST || '').trim().toLowerCase() === 'true';
  const requireGatewayRecheck =
    String(env.YOUPI_REQUIRE_GATEWAY_RECHECK ?? 'true').trim().toLowerCase() !== 'false';
  const rawTolerance = Number(env.YOUPI_WEBHOOK_TOLERANCE_MS || DEFAULT_WEBHOOK_TOLERANCE_MS);
  const webhookToleranceMs =
    Number.isFinite(rawTolerance) && rawTolerance >= 60_000 ? Math.min(rawTolerance, 24 * 60 * 60 * 1000) : DEFAULT_WEBHOOK_TOLERANCE_MS;

  const rawApiUrl = String(env.YOUPI_API_URL || '').trim().replace(/\/+$/, '');
  const rawCheckoutUrl = String(env.YOUPI_CHECKOUT_URL || '').trim().replace(/\/+$/, '');
  const merchantId = String(env.YOUPI_MERCHANT_ID || '').trim();
  const merchantApiKey = String(env.YOUPI_MERCHANT_API_KEY || '').trim();
  const webhookSecret = String(env.YOUPI_WEBHOOK_SECRET || '').trim();
  const returnUrl = String(env.YOUPI_RETURN_URL || '').trim() || null;

  const missingVars: string[] = [];
  if (!rawApiUrl) missingVars.push('YOUPI_API_URL');
  if (!rawCheckoutUrl) missingVars.push('YOUPI_CHECKOUT_URL');
  if (!merchantId) missingVars.push('YOUPI_MERCHANT_ID');
  if (!merchantApiKey) missingVars.push('YOUPI_MERCHANT_API_KEY');
  if (!webhookSecret) missingVars.push('YOUPI_WEBHOOK_SECRET');

  let apiOrigin: string | null = null;
  let checkoutOrigin: string | null = null;
  let configError: string | null = null;

  if (rawApiUrl) {
    const check = validateGatewayOrigin(rawApiUrl, allowLocalhost);
    if (check.ok) apiOrigin = check.origin;
    else configError = `YOUPI_API_URL invalid: ${check.error}`;
  }
  if (rawCheckoutUrl) {
    const check = validateGatewayOrigin(rawCheckoutUrl, allowLocalhost);
    if (check.ok) checkoutOrigin = check.origin;
    else configError = configError || `YOUPI_CHECKOUT_URL invalid: ${check.error}`;
  }

  return {
    configured: missingVars.length === 0 && !configError,
    missingVars,
    apiUrl: apiOrigin ? rawApiUrl : null,
    apiOrigin,
    checkoutUrl: checkoutOrigin ? rawCheckoutUrl : null,
    checkoutOrigin,
    merchantIdConfigured: Boolean(merchantId),
    merchantKeyConfigured: Boolean(merchantApiKey),
    webhookSecretConfigured: Boolean(webhookSecret),
    requireGatewayRecheck,
    allowLocalhost,
    webhookToleranceMs,
    returnUrl,
    configError,
  };
}

function emptyState(): YoupiStoreState {
  return {
    orders: {},
    subscriptions: {},
    deliveries: {},
    idempotencyIndex: {},
  };
}

function loadStore(filePath: string): YoupiStoreState {
  try {
    if (!fs.existsSync(filePath)) return emptyState();
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<YoupiStoreState>;
    return {
      orders: parsed.orders && typeof parsed.orders === 'object' ? parsed.orders : {},
      subscriptions: parsed.subscriptions && typeof parsed.subscriptions === 'object' ? parsed.subscriptions : {},
      deliveries: parsed.deliveries && typeof parsed.deliveries === 'object' ? parsed.deliveries : {},
      idempotencyIndex:
        parsed.idempotencyIndex && typeof parsed.idempotencyIndex === 'object' ? parsed.idempotencyIndex : {},
    };
  } catch {
    return emptyState();
  }
}

function saveStoreAtomic(filePath: string, state: YoupiStoreState): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const deliveryKeys = Object.keys(state.deliveries);
  if (deliveryKeys.length > MAX_DELIVERIES_RETAINED) {
    const sorted = deliveryKeys.sort((a, b) =>
      String(state.deliveries[a]?.receivedAt || '').localeCompare(String(state.deliveries[b]?.receivedAt || '')),
    );
    const toDrop = sorted.slice(0, deliveryKeys.length - MAX_DELIVERIES_RETAINED);
    for (const k of toDrop) delete state.deliveries[k];
  }
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function publicOrderView(order: YoupiOrderRecord) {
  return {
    orderId: order.orderId,
    planId: order.planId,
    planName: order.planName,
    amountRupees: order.amountRupees,
    amountPaise: order.amountPaise,
    currency: order.currency,
    durationDays: order.durationDays,
    status: order.status,
    paymentId: order.paymentId,
    checkoutUrl: order.checkoutUrl,
    method: order.method,
    utr: order.utr,
    gatewayStatus: order.gatewayStatus,
    settlementState: order.settlementState,
    holdReason: order.holdReason,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    reconciledAt: order.reconciledAt,
    lastCheckedAt: order.lastCheckedAt,
  };
}

function activeSubscriptionView(sub: YoupiSubscriptionRecord | null, nowMs: number) {
  if (!sub) return null;
  const expired = new Date(sub.expiresAt).getTime() <= nowMs;
  return {
    planId: sub.planId,
    planName: sub.planName,
    status: expired ? 'EXPIRED' : 'ACTIVE',
    orderId: sub.orderId,
    paymentId: sub.paymentId,
    amountPaise: sub.amountPaise,
    currency: sub.currency,
    activatedAt: sub.activatedAt,
    expiresAt: sub.expiresAt,
  };
}

export interface YoupiServiceOptions {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
}

export function createYoupiService(options: YoupiServiceOptions = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const storePath = path.join(dataDir, 'state.json');
  const env = options.env || process.env;
  const fetchFn = options.fetchImpl || fetch;
  const nowFn = options.nowMs || (() => Date.now());

  const getSecrets = () => ({
    merchantId: String(env.YOUPI_MERCHANT_ID || '').trim(),
    merchantApiKey: String(env.YOUPI_MERCHANT_API_KEY || '').trim(),
    webhookSecret: String(env.YOUPI_WEBHOOK_SECRET || '').trim(),
  });

  const readConfig = () => getYoupiConfigStatus(env);

  async function fetchGatewayJson(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
    const cfg = readConfig();
    const valid = validateGatewayOrigin(url, cfg.allowLocalhost);
    if (!valid.ok) {
      throw new Error(`Blocked unsafe gateway destination: ${valid.error}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
    try {
      const resp = await fetchFn(url, { ...init, signal: controller.signal, redirect: 'error' });
      let data: Record<string, unknown> | null = null;
      try {
        const parsed = await resp.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      } catch {
        data = null;
      }
      return { ok: resp.ok, status: resp.status, data };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchGatewayPaymentSnapshot(paymentId: string): Promise<Record<string, unknown> | null> {
    const cfg = readConfig();
    if (!cfg.configured || !cfg.apiUrl) return null;
    const { merchantId, merchantApiKey } = getSecrets();
    const safePaymentId = encodeURIComponent(paymentId.trim());
    const result = await fetchGatewayJson(`${cfg.apiUrl}/api/v1/payments/${safePaymentId}`, {
      method: 'GET',
      headers: {
        ...(merchantId ? { 'X-Merchant-Id': merchantId } : {}),
        'X-Merchant-Key': merchantApiKey,
      },
    });
    if (!result.ok || !result.data) return null;
    return result.data;
  }

  function activateSubscription(state: YoupiStoreState, order: YoupiOrderRecord, paymentId: string, nowMs: number) {
    const existing = state.subscriptions[order.userId];
    const baseMs =
      existing && new Date(existing.expiresAt).getTime() > nowMs
        ? new Date(existing.expiresAt).getTime()
        : nowMs;
    const expiresAt = new Date(baseMs + order.durationDays * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date(nowMs).toISOString();
    state.subscriptions[order.userId] = {
      userId: order.userId,
      userEmail: order.userEmail,
      planId: order.planId,
      planName: order.planName,
      status: 'ACTIVE',
      orderId: order.orderId,
      paymentId,
      amountPaise: order.amountPaise,
      currency: 'INR',
      activatedAt: existing && existing.orderId === order.orderId ? existing.activatedAt : nowIso,
      expiresAt,
      updatedAt: nowIso,
    };
  }

  function applySettlementToState(
    state: YoupiStoreState,
    order: YoupiOrderRecord,
    payload: Record<string, unknown>,
    gatewaySnapshot: Record<string, unknown> | null,
    nowMs: number,
  ): SettlementDecision {
    const cfg = readConfig();
    const nowIso = new Date(nowMs).toISOString();
    const fields = extractGatewaySnapshotFields(gatewaySnapshot || payload);
    const incomingFields = extractGatewaySnapshotFields(payload);

    // Never downgrade an already reconciled order.
    if (order.status === 'RECONCILED') {
      order.lastCheckedAt = nowIso;
      return {
        shouldActivate: false,
        nextStatus: 'RECONCILED',
        reason: 'Order is already reconciled.',
      };
    }

    const decision = evaluateSettlementDecision({
      payload,
      order,
      gatewaySnapshot,
      requireGatewayRecheck: cfg.requireGatewayRecheck,
    });

    if (!order.paymentId && incomingFields.paymentId) {
      order.paymentId = incomingFields.paymentId.slice(0, 120);
    }
    order.gatewayStatus = fields.status || incomingFields.status || order.gatewayStatus;
    order.settlementState = fields.settlementState || incomingFields.settlementState || order.settlementState;
    order.method = fields.method || incomingFields.method || order.method;
    order.utr = fields.utr || incomingFields.utr || order.utr;
    order.status = decision.nextStatus;
    order.holdReason = decision.shouldActivate ? null : decision.reason;
    order.lastCheckedAt = nowIso;
    order.updatedAt = nowIso;

    if (decision.shouldActivate) {
      order.reconciledAt = nowIso;
      activateSubscription(state, order, order.paymentId || fields.paymentId || 'unknown', nowMs);
    }

    return decision;
  }

  async function createOrderForUser(params: {
    userId: string;
    userEmail: string;
    planId: YoupiPlanId;
    idempotencyKey?: string;
    returnUrl?: string;
  }) {
    const cfg = readConfig();
    if (!cfg.configured || !cfg.apiUrl || !cfg.checkoutUrl) {
      return {
        ok: false as const,
        status: 503,
        error: cfg.configError || 'Payment gateway is not connected yet. Configure YOUPI_* server secrets first.',
        missingVars: cfg.missingVars,
      };
    }

    const plan = YOUPI_PLAN_MAP.get(params.planId);
    if (!plan) {
      return { ok: false as const, status: 400, error: 'Invalid subscription plan.' };
    }

    const state = loadStore(storePath);
    const idempotencyKey =
      params.idempotencyKey || `scx_${params.userId.slice(0, 16)}_${plan.id}_${crypto.randomUUID()}`;
    const existingOrderId = state.idempotencyIndex[idempotencyKey];
    if (existingOrderId && state.orders[existingOrderId]) {
      const existing = state.orders[existingOrderId];
      if (existing.userId === params.userId) {
        return { ok: true as const, status: 200, order: existing, deduplicated: true };
      }
    }

    const orderId = `SCX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date(nowFn()).toISOString();
    const safeReturnUrl = (() => {
      if (params.returnUrl) {
        try {
          const parsed = new URL(params.returnUrl);
          if (parsed.protocol === 'https:' || (cfg.allowLocalhost && parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname))) {
            parsed.searchParams.set('orderId', orderId);
            return parsed.toString();
          }
        } catch {
          // fall back to configured returnUrl
        }
      }
      if (cfg.returnUrl) {
        try {
          const parsed = new URL(cfg.returnUrl);
          parsed.searchParams.set('orderId', orderId);
          return parsed.toString();
        } catch {
          return `${cfg.returnUrl}?orderId=${encodeURIComponent(orderId)}`;
        }
      }
      return undefined;
    })();

    const { merchantId, merchantApiKey } = getSecrets();
    const gatewayResp = await fetchGatewayJson(`${cfg.apiUrl}/api/v1/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Merchant-Id': merchantId,
        'X-Merchant-Key': merchantApiKey,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        orderId,
        amount: plan.amountRupees,
        currency: 'INR',
        ...(safeReturnUrl ? { returnUrl: safeReturnUrl } : {}),
        metadata: {
          source: 'scarvex-edu-ai',
          planId: plan.id,
          userId: params.userId,
          expectedAmountPaise: plan.amountPaise,
        },
      }),
    });

    if (!gatewayResp.ok || !gatewayResp.data) {
      return {
        ok: false as const,
        status: 502,
        error: 'Unable to create checkout session with YouPI-PG right now.',
      };
    }

    const gwData = gatewayResp.data;
    const paymentId = String(gwData.paymentId ?? gwData.id ?? '').trim() || null;
    const rawCheckoutUrl = String(gwData.checkoutUrl ?? '').trim();
    const validCheckout = rawCheckoutUrl ? validateGatewayOrigin(rawCheckoutUrl, cfg.allowLocalhost) : null;
    const checkoutUrl = validCheckout && validCheckout.ok ? rawCheckoutUrl : null;

    const order: YoupiOrderRecord = {
      orderId,
      userId: params.userId,
      userEmail: params.userEmail,
      planId: plan.id,
      planName: plan.name,
      amountRupees: plan.amountRupees,
      amountPaise: plan.amountPaise,
      currency: 'INR',
      durationDays: plan.durationDays,
      status: paymentId ? 'PENDING' : 'CREATED',
      paymentId,
      checkoutUrl,
      method: null,
      utr: null,
      gatewayStatus: String(gwData.status || 'PENDING').toUpperCase(),
      settlementState: String(gwData.settlementState || 'NOT_RECONCILED').toUpperCase(),
      idempotencyKey,
      holdReason: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      reconciledAt: null,
      lastCheckedAt: nowIso,
    };

    state.orders[orderId] = order;
    state.idempotencyIndex[idempotencyKey] = orderId;
    saveStoreAtomic(storePath, state);

    return { ok: true as const, status: 201, order, deduplicated: false };
  }

  async function refreshOrderFromGateway(orderId: string) {
    const state = loadStore(storePath);
    const order = state.orders[orderId];
    if (!order) return { ok: false as const, status: 404, error: 'Order not found.' };
    if (!order.paymentId || order.status === 'RECONCILED') {
      return { ok: true as const, order, decision: null };
    }

    const snapshot = await fetchGatewayPaymentSnapshot(order.paymentId);
    if (!snapshot) {
      return { ok: true as const, order, decision: null };
    }

    const decision = applySettlementToState(state, order, snapshot, snapshot, nowFn());
    saveStoreAtomic(storePath, state);
    return { ok: true as const, order, decision };
  }

  async function cancelOrder(orderId: string) {
    const cfg = readConfig();
    const state = loadStore(storePath);
    const order = state.orders[orderId];
    if (!order) return { ok: false as const, status: 404, error: 'Order not found.' };
    if (order.status === 'RECONCILED') {
      return { ok: false as const, status: 409, error: 'Cannot cancel an already reconciled order.' };
    }
    if (order.status === 'PROCESSING') {
      return { ok: false as const, status: 409, error: 'Cannot cancel while bank verification is in progress.' };
    }

    if (cfg.configured && cfg.apiUrl && order.paymentId) {
      const { merchantId, merchantApiKey } = getSecrets();
      try {
        await fetchGatewayJson(`${cfg.apiUrl}/api/v1/checkout/${encodeURIComponent(order.paymentId)}/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Merchant-Id': merchantId,
            'X-Merchant-Key': merchantApiKey,
          },
          body: JSON.stringify({ reason: 'USER_CANCELLED' }),
        });
      } catch {
        // Record local cancel request only if still non-terminal
      }
    }

    const nowIso = new Date(nowFn()).toISOString();
    order.status = 'CANCELLED';
    order.holdReason = 'Cancelled by user.';
    order.updatedAt = nowIso;
    order.lastCheckedAt = nowIso;
    saveStoreAtomic(storePath, state);
    return { ok: true as const, order };
  }

  async function handleWebhook(params: {
    rawBody: string;
    signatureHeader?: string;
    signatureV2Header?: string;
    timestampHeader?: string;
    deliveryIdHeader?: string;
  }) {
    const cfg = readConfig();
    const { webhookSecret } = getSecrets();
    if (!webhookSecret) {
      return { ok: false as const, status: 503, error: 'Webhook secret not configured.' };
    }

    const verified = verifyYoupiWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
      signatureV2Header: params.signatureV2Header,
      timestampHeader: params.timestampHeader,
      deliveryIdHeader: params.deliveryIdHeader,
      webhookSecret,
      toleranceMs: cfg.webhookToleranceMs,
      nowMs: nowFn(),
    });

    if (!verified.ok) {
      return { ok: false as const, status: 401, error: verified.reason };
    }

    const state = loadStore(storePath);
    if (state.deliveries[verified.deliveryId]) {
      return {
        ok: true as const,
        status: 200,
        duplicate: true,
        deliveryId: verified.deliveryId,
        outcome: state.deliveries[verified.deliveryId].outcome,
      };
    }

    const fields = extractGatewaySnapshotFields(verified.payload);
    const order =
      (fields.orderId && state.orders[fields.orderId]) ||
      (fields.paymentId
        ? Object.values(state.orders).find((o) => o.paymentId === fields.paymentId)
        : undefined);

    if (!order) {
      state.deliveries[verified.deliveryId] = {
        deliveryId: verified.deliveryId,
        event: verified.event,
        orderId: fields.orderId || null,
        paymentId: fields.paymentId || null,
        receivedAt: new Date(nowFn()).toISOString(),
        outcome: 'ignored_unknown_order',
      };
      saveStoreAtomic(storePath, state);
      return {
        ok: true as const,
        status: 200,
        duplicate: false,
        deliveryId: verified.deliveryId,
        outcome: 'ignored_unknown_order',
      };
    }

    let gatewaySnapshot: Record<string, unknown> | null = null;
    const lookupPaymentId = order.paymentId || fields.paymentId;
    if (cfg.requireGatewayRecheck && lookupPaymentId) {
      try {
        gatewaySnapshot = await fetchGatewayPaymentSnapshot(lookupPaymentId);
      } catch {
        gatewaySnapshot = null;
      }
    }

    const decision = applySettlementToState(state, order, verified.payload, gatewaySnapshot, nowFn());
    const outcome = decision.shouldActivate ? 'activated_reconciled' : `held_${decision.nextStatus.toLowerCase()}`;

    state.deliveries[verified.deliveryId] = {
      deliveryId: verified.deliveryId,
      event: verified.event,
      orderId: order.orderId,
      paymentId: order.paymentId,
      receivedAt: new Date(nowFn()).toISOString(),
      outcome,
    };
    saveStoreAtomic(storePath, state);

    return {
      ok: true as const,
      status: 200,
      duplicate: false,
      deliveryId: verified.deliveryId,
      orderId: order.orderId,
      orderStatus: order.status,
      activated: decision.shouldActivate,
      outcome,
    };
  }

  return {
    readConfig,
    getUserBillingSnapshot(userId: string) {
      const state = loadStore(storePath);
      const nowMs = nowFn();
      const sub = activeSubscriptionView(state.subscriptions[userId] || null, nowMs);
      const orders = Object.values(state.orders)
        .filter((o) => o.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 20)
        .map(publicOrderView);
      return { subscription: sub, orders };
    },
    getOrder(orderId: string) {
      const state = loadStore(storePath);
      return state.orders[orderId] || null;
    },
    listAllOrders(limit = 100) {
      const state = loadStore(storePath);
      return Object.values(state.orders)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);
    },
    createOrderForUser,
    refreshOrderFromGateway,
    cancelOrder,
    handleWebhook,
  };
}

function isAdminUser(user: { uid: string; email?: string | null }): boolean {
  const allow = getAdminAllowlist();
  const uidMatch = allow.uids.includes(user.uid);
  const emailMatch = user.email ? allow.emails.includes(user.email.trim().toLowerCase()) : false;
  return uidMatch || emailMatch;
}

async function requireAuthenticatedUser(req: express.Request, res: express.Response) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired sign-in token.' });
    return null;
  }
  return user;
}

export function registerYoupiRoutes(app: express.Express): void {
  const service = createYoupiService();

  app.get('/api/payment/config', (_req, res) => {
    const cfg = service.readConfig();
    res.json({
      configured: cfg.configured,
      checkoutOrigin: cfg.checkoutOrigin,
      checkoutSdkUrl: cfg.checkoutOrigin ? `${cfg.checkoutOrigin}/youpi.js` : null,
      currency: 'INR',
      requireGatewayRecheck: cfg.requireGatewayRecheck,
      plans: YOUPI_PLANS,
      statusMessage: cfg.configured
        ? 'YouPI-PG V2 gateway connected.'
        : 'Gateway Not Connected Yet — configure YouPI-PG server secrets to enable live UPI checkout.',
    });
  });

  app.get('/api/payment/subscription', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;
      const snapshot = service.getUserBillingSnapshot(user.uid);
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Unable to load subscription status.') });
    }
  });

  app.post('/api/payment/orders', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;

      const parsed = CREATE_ORDER_SCHEMA.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment order request.' });
        return;
      }

      const result = await service.createOrderForUser({
        userId: user.uid,
        userEmail: user.email || '',
        planId: parsed.data.planId,
        idempotencyKey: parsed.data.idempotencyKey,
        returnUrl: parsed.data.returnUrl,
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      recordServerEvent(
        'info',
        'youpi_order',
        `Created YouPI-PG order ${result.order.orderId} (${result.order.planId}, INR ${result.order.amountRupees})`,
        user.uid,
      );

      res.status(result.status).json({
        order: publicOrderView(result.order),
        deduplicated: result.deduplicated,
      });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorForClient(err, 'Payment session creation failed.') });
    }
  });

  app.get('/api/payment/orders/:orderId', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;

      const orderIdCheck = ORDER_ID_SCHEMA.safeParse(req.params.orderId);
      if (!orderIdCheck.success) {
        res.status(400).json({ error: 'Invalid order ID format.' });
        return;
      }

      const existing = service.getOrder(orderIdCheck.data);
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (existing.userId !== user.uid && !isAdminUser(user)) {
        res.status(403).json({ error: 'You do not have access to this order.' });
        return;
      }

      const shouldRefresh = String(req.query.refresh || '') === '1';
      if (shouldRefresh && existing.status !== 'RECONCILED') {
        const refreshed = await service.refreshOrderFromGateway(existing.orderId);
        if (refreshed.ok) {
          res.json({ order: publicOrderView(refreshed.order) });
          return;
        }
      }

      res.json({ order: publicOrderView(existing) });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Unable to load order status.') });
    }
  });

  app.post('/api/payment/orders/:orderId/cancel', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;

      const orderIdCheck = ORDER_ID_SCHEMA.safeParse(req.params.orderId);
      if (!orderIdCheck.success) {
        res.status(400).json({ error: 'Invalid order ID format.' });
        return;
      }

      const existing = service.getOrder(orderIdCheck.data);
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (existing.userId !== user.uid && !isAdminUser(user)) {
        res.status(403).json({ error: 'You do not have access to cancel this order.' });
        return;
      }

      const result = await service.cancelOrder(existing.orderId);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.json({ order: publicOrderView(result.order) });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Unable to cancel order.') });
    }
  });

  app.post('/api/payment/webhook', async (req, res) => {
    try {
      const rawBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
      if (!rawBuf || rawBuf.length === 0) {
        res.status(400).json({ error: 'Raw webhook body missing for signature verification.' });
        return;
      }

      const result = await service.handleWebhook({
        rawBody: rawBuf.toString('utf8'),
        signatureHeader: String(req.headers['x-gateway-signature'] || ''),
        signatureV2Header: String(req.headers['x-gateway-signature-v2'] || ''),
        timestampHeader: String(req.headers['x-gateway-timestamp'] || ''),
        deliveryIdHeader: String(req.headers['x-gateway-delivery-id'] || ''),
      });

      if (!result.ok) {
        recordServerEvent('warn', 'youpi_webhook_rejected', result.error);
        res.status(result.status).json({ error: result.error });
        return;
      }

      if (!result.duplicate) {
        recordServerEvent(
          'info',
          'youpi_webhook',
          `Webhook ${result.deliveryId} processed (${result.outcome})`,
        );
      }

      res.status(result.status).json({
        received: true,
        duplicate: result.duplicate,
        outcome: result.outcome,
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Webhook processing failed.') });
    }
  });

  app.get('/api/payment/admin/orders', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;
      if (!isAdminUser(user)) {
        res.status(403).json({ error: 'Administrator access required.' });
        return;
      }
      const orders = service.listAllOrders(100);
      res.json({
        configured: service.readConfig().configured,
        orders,
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Unable to load payment orders.') });
    }
  });

  app.post('/api/payment/admin/orders/:orderId/reconcile', async (req, res) => {
    try {
      const user = await requireAuthenticatedUser(req, res);
      if (!user) return;
      if (!isAdminUser(user)) {
        res.status(403).json({ error: 'Administrator access required.' });
        return;
      }

      const orderIdCheck = ORDER_ID_SCHEMA.safeParse(req.params.orderId);
      if (!orderIdCheck.success) {
        res.status(400).json({ error: 'Invalid order ID format.' });
        return;
      }

      const refreshed = await service.refreshOrderFromGateway(orderIdCheck.data);
      if (!refreshed.ok) {
        res.status(refreshed.status).json({ error: refreshed.error });
        return;
      }

      appendAuditLog({
        adminId: user.uid,
        adminEmail: user.email || '',
        ip: getClientIp(req),
        action: 'youpi_order_reconcile',
        targetResource: refreshed.order.orderId,
        outcome: 'success',
        details: {
          status: refreshed.order.status,
          activated: Boolean(refreshed.decision?.shouldActivate),
        },
      });

      res.json({
        order: publicOrderView(refreshed.order),
        decision: refreshed.decision,
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeErrorForClient(err, 'Unable to reconcile order.') });
    }
  });
}
