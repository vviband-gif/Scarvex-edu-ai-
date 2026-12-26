/**
 * SCARVEX EDU AI — Server-Side Auth Throttling & Strict Payload Validation
 *
 * Security invariants:
 * - Zero-dependency strict schema validator that rejects unknown/forbidden keys
 *   (preventing mass assignment such as role, isAdmin, plan, uid, permissions).
 * - Server-side brute-force lockout: 5 failed attempts trigger a 15-minute
 *   cooldown per IP and per HMAC-SHA256 hashed account identifier.
 * - Raw email addresses are NEVER stored in memory or written to logs.
 * - Authenticated clear endpoint requires a verified Firebase ID token matching
 *   the account email so attackers cannot bypass lockouts unauthenticated.
 * - Firebase Authentication remains the authoritative identity provider for
 *   password hashing (salted scrypt) and email/password lockout enforcement.
 */
import crypto from 'node:crypto';
import type express from 'express';
import { getClientIp } from './serverSecurity.ts';
import { verifyFirebaseIdToken } from './serverConnect.ts';

export type StrictFieldSpec =
  | {
      type: 'string';
      required?: boolean;
      trim?: boolean;
      minLength?: number;
      maxLength?: number;
      pattern?: RegExp;
      email?: boolean;
      enum?: readonly string[];
    }
  | {
      type: 'number';
      required?: boolean;
      integer?: boolean;
      min?: number;
      max?: number;
    }
  | {
      type: 'boolean';
      required?: boolean;
    };

export type StrictSchema = Record<string, StrictFieldSpec>;

export type StrictValidationResult<T extends Record<string, unknown>> =
  | { ok: true; value: T }
  | { ok: false; status: 400; error: string; fields?: Record<string, string> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Strictly validates an untrusted JSON request body against an explicit schema.
 * Rejects any unexpected/forbidden property (mass-assignment defense) and
 * returns clean HTTP 400 errors with zero stack traces or internal details.
 */
export function validateStrictObject<T extends Record<string, unknown>>(
  rawBody: unknown,
  schema: StrictSchema,
): StrictValidationResult<T> {
  if (!isPlainObject(rawBody)) {
    return {
      ok: false,
      status: 400,
      error: 'Request body must be a valid JSON object.',
    };
  }

  const allowedKeys = new Set(Object.keys(schema));
  const incomingKeys = Object.keys(rawBody);
  const unexpectedKeys = incomingKeys.filter(
    (k) => FORBIDDEN_PROTO_KEYS.has(k) || !allowedKeys.has(k),
  );

  if (unexpectedKeys.length > 0) {
    const fields: Record<string, string> = {};
    for (const k of unexpectedKeys.slice(0, 10)) {
      fields[k] = 'Field is not allowed.';
    }
    return {
      ok: false,
      status: 400,
      error: `Unexpected or forbidden field(s) rejected: ${unexpectedKeys.slice(0, 5).join(', ')}.`,
      fields,
    };
  }

  const output: Record<string, unknown> = {};
  const fieldErrors: Record<string, string> = {};

  for (const [key, spec] of Object.entries(schema)) {
    const hasProp = Object.prototype.hasOwnProperty.call(rawBody, key);
    const rawVal = hasProp ? rawBody[key] : undefined;

    if (rawVal === undefined || rawVal === null) {
      if (spec.required) {
        fieldErrors[key] = 'This field is required.';
      }
      continue;
    }

    if (spec.type === 'string') {
      if (typeof rawVal !== 'string') {
        fieldErrors[key] = 'Must be a string.';
        continue;
      }
      const val = spec.trim === false ? rawVal : rawVal.trim();
      if (spec.required && val.length === 0) {
        fieldErrors[key] = 'This field cannot be empty.';
        continue;
      }
      if (spec.minLength !== undefined && val.length < spec.minLength) {
        fieldErrors[key] = `Must be at least ${spec.minLength} characters.`;
        continue;
      }
      if (spec.maxLength !== undefined && val.length > spec.maxLength) {
        fieldErrors[key] = `Must be at most ${spec.maxLength} characters.`;
        continue;
      }
      if (spec.email && val.length > 0 && (val.length > 254 || !EMAIL_RE.test(val))) {
        fieldErrors[key] = 'Must be a valid email address.';
        continue;
      }
      if (spec.enum && !spec.enum.includes(val)) {
        fieldErrors[key] = `Must be one of: ${spec.enum.join(', ')}.`;
        continue;
      }
      if (spec.pattern && val.length > 0 && !spec.pattern.test(val)) {
        fieldErrors[key] = 'Invalid format.';
        continue;
      }
      output[key] = val;
      continue;
    }

    if (spec.type === 'number') {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
        fieldErrors[key] = 'Must be a valid finite number.';
        continue;
      }
      if (spec.integer && !Number.isInteger(rawVal)) {
        fieldErrors[key] = 'Must be a whole integer.';
        continue;
      }
      if (spec.min !== undefined && rawVal < spec.min) {
        fieldErrors[key] = `Must be at least ${spec.min}.`;
        continue;
      }
      if (spec.max !== undefined && rawVal > spec.max) {
        fieldErrors[key] = `Must be at most ${spec.max}.`;
        continue;
      }
      output[key] = rawVal;
      continue;
    }

    if (spec.type === 'boolean') {
      if (typeof rawVal !== 'boolean') {
        fieldErrors[key] = 'Must be a boolean.';
        continue;
      }
      output[key] = rawVal;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      status: 400,
      error: 'Validation failed. Please check the submitted fields.',
      fields: fieldErrors,
    };
  }

  return { ok: true, value: output as T };
}

export type AuthAttemptScope = 'login' | 'signup' | 'forgot' | 'otp';

export interface LockoutBucketState {
  failedAttempts: number;
  windowStartMs: number;
  lockedUntilMs: number;
  lastUpdatedMs: number;
}

export interface LockoutSnapshot {
  locked: boolean;
  failedAttempts: number;
  remainingAttempts: number;
  retryAfterSec: number;
}

export const AUTH_LOCKOUT_MAX_ATTEMPTS = 5;
export const AUTH_LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
export const AUTH_ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_BUCKETS = 4000;

export function createAuthLockoutEngine(options?: {
  maxAttempts?: number;
  lockoutMs?: number;
  windowMs?: number;
  hashSecret?: string;
  nowFn?: () => number;
}) {
  const maxAttempts = options?.maxAttempts ?? AUTH_LOCKOUT_MAX_ATTEMPTS;
  const lockoutMs = options?.lockoutMs ?? AUTH_LOCKOUT_DURATION_MS;
  const windowMs = options?.windowMs ?? AUTH_ATTEMPT_WINDOW_MS;
  const hashSecret =
    options?.hashSecret ||
    process.env.AUTH_RATE_LIMIT_SECRET?.trim() ||
    crypto.randomBytes(32).toString('hex');
  const nowFn = options?.nowFn ?? (() => Date.now());

  const buckets = new Map<string, LockoutBucketState>();

  function hmacKey(prefix: 'ip' | 'acct', rawValue: string, scope: AuthAttemptScope): string {
    const normalized = rawValue.trim().toLowerCase();
    const digest = crypto
      .createHmac('sha256', hashSecret)
      .update(`${prefix}:${scope}:${normalized}`)
      .digest('hex')
      .slice(0, 32);
    return `${prefix}:${scope}:${digest}`;
  }

  function pruneIfNeeded(now: number): void {
    if (buckets.size < MAX_BUCKETS) return;
    for (const [k, state] of buckets) {
      const expiredLock = state.lockedUntilMs <= now;
      const expiredWindow = now - state.windowStartMs > windowMs;
      if (expiredLock && expiredWindow) {
        buckets.delete(k);
      }
      if (buckets.size <= Math.floor(MAX_BUCKETS * 0.75)) break;
    }
    if (buckets.size >= MAX_BUCKETS) {
      const oldest = buckets.keys().next().value;
      if (oldest) buckets.delete(oldest);
    }
  }

  function readBucket(key: string, now: number): LockoutBucketState | null {
    const existing = buckets.get(key);
    if (!existing) return null;
    if (existing.lockedUntilMs > now) return existing;
    if (now - existing.windowStartMs >= windowMs || existing.lockedUntilMs > 0) {
      buckets.delete(key);
      return null;
    }
    return existing;
  }

  function inspectKeys(keys: string[], now: number): LockoutSnapshot {
    let maxFailures = 0;
    let maxLockedUntil = 0;
    for (const k of keys) {
      const b = readBucket(k, now);
      if (!b) continue;
      if (b.failedAttempts > maxFailures) maxFailures = b.failedAttempts;
      if (b.lockedUntilMs > maxLockedUntil) maxLockedUntil = b.lockedUntilMs;
    }
    if (maxLockedUntil > now) {
      return {
        locked: true,
        failedAttempts: Math.max(maxAttempts, maxFailures),
        remainingAttempts: 0,
        retryAfterSec: Math.max(1, Math.ceil((maxLockedUntil - now) / 1000)),
      };
    }
    return {
      locked: false,
      failedAttempts: maxFailures,
      remainingAttempts: Math.max(0, maxAttempts - maxFailures),
      retryAfterSec: 0,
    };
  }

  function bumpBucket(key: string, now: number): LockoutBucketState {
    const current = readBucket(key, now);
    if (!current) {
      pruneIfNeeded(now);
      const next: LockoutBucketState = {
        failedAttempts: 1,
        windowStartMs: now,
        lockedUntilMs: maxAttempts <= 1 ? now + lockoutMs : 0,
        lastUpdatedMs: now,
      };
      buckets.set(key, next);
      return next;
    }
    if (current.lockedUntilMs > now) {
      current.lastUpdatedMs = now;
      return current;
    }
    current.failedAttempts += 1;
    current.lastUpdatedMs = now;
    if (current.failedAttempts >= maxAttempts) {
      current.lockedUntilMs = now + lockoutMs;
    }
    buckets.set(key, current);
    return current;
  }

  function keysFor(ip: string, email: string | undefined, scope: AuthAttemptScope): string[] {
    const keys: string[] = [hmacKey('ip', ip || 'unknown', scope)];
    if (email && email.trim().length > 0) {
      keys.push(hmacKey('acct', email, scope));
    }
    return keys;
  }

  return {
    getStatus(params: { ip: string; email?: string; scope: AuthAttemptScope }): LockoutSnapshot {
      const now = nowFn();
      return inspectKeys(keysFor(params.ip, params.email, params.scope), now);
    },

    recordFailure(params: {
      ip: string;
      email?: string;
      scope: AuthAttemptScope;
      forceLock?: boolean;
    }): LockoutSnapshot {
      const now = nowFn();
      const keys = keysFor(params.ip, params.email, params.scope);
      for (const k of keys) {
        const updated = bumpBucket(k, now);
        if (params.forceLock) {
          updated.failedAttempts = Math.max(updated.failedAttempts, maxAttempts);
          updated.lockedUntilMs = Math.max(updated.lockedUntilMs, now + lockoutMs);
          buckets.set(k, updated);
        }
      }
      return inspectKeys(keys, now);
    },

    clearOnSuccess(params: { ip: string; email: string; scope: AuthAttemptScope }): void {
      const keys = keysFor(params.ip, params.email, params.scope);
      for (const k of keys) {
        buckets.delete(k);
      }
    },

    /** Exposes non-PII diagnostic key count for testing raw-email non-retention. */
    _inspectRawKeysForTest(): string[] {
      return Array.from(buckets.keys());
    },
  };
}

const ATTEMPT_STATUS_SCHEMA: StrictSchema = {
  email: { type: 'string', required: false, email: true, maxLength: 254 },
  scope: { type: 'string', required: true, enum: ['login', 'signup', 'forgot', 'otp'] },
};

const ATTEMPT_RECORD_SCHEMA: StrictSchema = {
  email: { type: 'string', required: false, email: true, maxLength: 254 },
  scope: { type: 'string', required: true, enum: ['login', 'signup', 'forgot', 'otp'] },
  providerRateLimited: { type: 'boolean', required: false },
};

const ATTEMPT_CLEAR_SCHEMA: StrictSchema = {
  email: { type: 'string', required: true, email: true, maxLength: 254 },
  scope: { type: 'string', required: true, enum: ['login', 'signup', 'forgot', 'otp'] },
};

const globalAuthLockoutEngine = createAuthLockoutEngine();

export function getGlobalAuthLockoutEngine() {
  return globalAuthLockoutEngine;
}

export function registerAuthSecurityRoutes(app: express.Express): void {
  const endpointRateBuckets = new Map<string, number[]>();

  const enforceEndpointBurstLimit = (
    req: express.Request,
    res: express.Response,
    bucketName: string,
    maxPerMin: number,
  ): boolean => {
    const key = `${bucketName}:${getClientIp(req)}`;
    const now = Date.now();
    const hits = (endpointRateBuckets.get(key) ?? []).filter((t) => now - t < 60_000);
    if (hits.length >= maxPerMin) {
      res.setHeader('Retry-After', '30');
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return false;
    }
    hits.push(now);
    endpointRateBuckets.set(key, hits);
    if (endpointRateBuckets.size > 3000) {
      for (const [k, list] of endpointRateBuckets) {
        if (list.every((t) => now - t >= 60_000)) endpointRateBuckets.delete(k);
      }
    }
    return true;
  };

  // 1. Check current lockout status for IP + hashed account (non-enumerating)
  app.post('/api/auth/attempt/status', (req, res) => {
    if (!enforceEndpointBurstLimit(req, res, 'status', 60)) return;
    const check = validateStrictObject<{ email?: string; scope: AuthAttemptScope }>(
      req.body,
      ATTEMPT_STATUS_SCHEMA,
    );
    if (!check.ok) {
      res.status(check.status).json({ ok: false, error: check.error, fields: check.fields });
      return;
    }
    const status = globalAuthLockoutEngine.getStatus({
      ip: getClientIp(req),
      email: check.value.email,
      scope: check.value.scope,
    });
    if (status.locked) {
      res.setHeader('Retry-After', String(status.retryAfterSec));
      res.status(429).json({
        ok: false,
        ...status,
        maxAttempts: AUTH_LOCKOUT_MAX_ATTEMPTS,
        error: 'Too many failed attempts. Please wait before trying again.',
      });
      return;
    }
    res.status(200).json({
      ok: true,
      ...status,
      maxAttempts: AUTH_LOCKOUT_MAX_ATTEMPTS,
    });
  });

  // 2. Record a failed attempt (locks out IP + hashed account for 15 minutes after 5 failures)
  app.post('/api/auth/attempt/record-failure', (req, res) => {
    if (!enforceEndpointBurstLimit(req, res, 'fail', 40)) return;
    const check = validateStrictObject<{
      email?: string;
      scope: AuthAttemptScope;
      providerRateLimited?: boolean;
    }>(req.body, ATTEMPT_RECORD_SCHEMA);
    if (!check.ok) {
      res.status(check.status).json({ ok: false, error: check.error, fields: check.fields });
      return;
    }
    const status = globalAuthLockoutEngine.recordFailure({
      ip: getClientIp(req),
      email: check.value.email,
      scope: check.value.scope,
      forceLock: Boolean(check.value.providerRateLimited),
    });
    if (status.locked) {
      res.setHeader('Retry-After', String(status.retryAfterSec));
      res.status(429).json({
        ok: false,
        ...status,
        maxAttempts: AUTH_LOCKOUT_MAX_ATTEMPTS,
        error: 'Too many failed attempts. Please wait before trying again.',
      });
      return;
    }
    res.status(200).json({
      ok: true,
      ...status,
      maxAttempts: AUTH_LOCKOUT_MAX_ATTEMPTS,
    });
  });

  // 3. Clear lockout counter strictly after verified authentication (requires valid Firebase ID token)
  app.post('/api/auth/attempt/clear', async (req, res) => {
    if (!enforceEndpointBurstLimit(req, res, 'clear', 20)) return;
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      res.status(401).json({ ok: false, error: 'Authentication required to clear attempt counter.' });
      return;
    }
    const check = validateStrictObject<{ email: string; scope: AuthAttemptScope }>(
      req.body,
      ATTEMPT_CLEAR_SCHEMA,
    );
    if (!check.ok) {
      res.status(check.status).json({ ok: false, error: check.error, fields: check.fields });
      return;
    }
    const verified = await verifyFirebaseIdToken(match[1].trim());
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid or expired authentication token.' });
      return;
    }
    if (verified.email.trim().toLowerCase() !== check.value.email.trim().toLowerCase()) {
      res.status(403).json({ ok: false, error: 'Token does not match the specified account.' });
      return;
    }
    globalAuthLockoutEngine.clearOnSuccess({
      ip: getClientIp(req),
      email: verified.email,
      scope: check.value.scope,
    });
    res.status(200).json({ ok: true });
  });
}
