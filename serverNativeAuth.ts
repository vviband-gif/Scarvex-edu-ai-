import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type express from 'express';
import { getClientIp } from './serverSecurity.ts';
import { validateStrictObject } from './serverAuthSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type NativeOAuthProvider = 'google' | 'apple';
export type NativeOAuthPlatform = 'android' | 'windows';

interface PendingNativeAuthSession {
  state: string;
  pollTokenHash: string;
  provider: NativeOAuthProvider;
  platform: NativeOAuthPlatform;
  status: 'pending' | 'completed' | 'failed';
  idToken?: string;
  accessToken?: string;
  errorMessage?: string;
  createdAtMs: number;
  expiresAtMs: number;
}

const SESSION_TTL_MS = 5 * 60 * 1000; // 5 minutes to finish signing in
const COMPLETED_TTL_MS = 60 * 1000; // 60 seconds to pick up completed token once
const MAX_SESSIONS = 500;
const STATE_RE = /^[a-f0-9]{32}$/;
const POLL_TOKEN_RE = /^[a-f0-9]{64}$/;

const DEFAULT_PUBLIC_WEB_ORIGIN = 'https://scarvexeduai.ai.studio';

const SESSIONS = new Map<string, PendingNativeAuthSession>();
const RATE_BUCKETS = new Map<string, { count: number; resetAtMs: number }>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length || !/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function readFirebaseWebApiKey(): string {
  const fromEnv = (process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  } catch {
    return '';
  }
}

function isNonPublicBridgeHost(hostname: string): boolean {
  return /^(?:localhost|127\.|ais-dev-|ais-pre-)/i.test(hostname);
}

function resolveAuthBridgeOrigin(req: express.Request): string {
  const configured = (process.env.PUBLIC_APP_URL || process.env.APP_URL || '').trim();
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === 'https:' && !isNonPublicBridgeHost(u.hostname)) {
        return u.origin;
      }
    } catch {
      // fall through
    }
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedHost && forwardedProto === 'https' && !isNonPublicBridgeHost(forwardedHost)) {
    return `https://${forwardedHost}`;
  }
  return DEFAULT_PUBLIC_WEB_ORIGIN;
}

function cleanupSessions(nowMs: number): void {
  for (const [key, sess] of SESSIONS.entries()) {
    if (nowMs >= sess.expiresAtMs) {
      SESSIONS.delete(key);
    }
  }
  if (SESSIONS.size > MAX_SESSIONS) {
    const sorted = Array.from(SESSIONS.entries()).sort((a, b) => a[1].createdAtMs - b[1].createdAtMs);
    const excess = SESSIONS.size - MAX_SESSIONS;
    for (let i = 0; i < excess; i++) {
      SESSIONS.delete(sorted[i][0]);
    }
  }
}

function checkRateLimit(bucketKey: string, maxHits: number, windowMs: number, nowMs: number): boolean {
  const existing = RATE_BUCKETS.get(bucketKey);
  if (!existing || nowMs >= existing.resetAtMs) {
    RATE_BUCKETS.set(bucketKey, { count: 1, resetAtMs: nowMs + windowMs });
    return true;
  }
  if (existing.count >= maxHits) {
    return false;
  }
  existing.count += 1;
  return true;
}

function extractBearerToken(req: express.Request): string {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return '';
  return authHeader.slice(7).trim();
}

async function verifyFirebaseIdTokenViaRest(
  firebaseIdToken: string,
  expectedProvider: NativeOAuthProvider,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const apiKey = readFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, error: 'Firebase Web API key is not configured on the server.' };
  }
  if (!firebaseIdToken || firebaseIdToken.length < 40 || firebaseIdToken.length > 8192) {
    return { ok: false, error: 'Invalid Firebase verification token.' };
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: firebaseIdToken }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!resp.ok) {
      return { ok: false, error: 'Could not verify sign-in session with Firebase.' };
    }
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) {
      return { ok: false, error: 'Firebase account verification failed.' };
    }
    const expectedId = expectedProvider === 'google' ? 'google.com' : 'apple.com';
    const hasProvider = (user.providerUserInfo || []).some((p) => p.providerId === expectedId);
    if (!hasProvider) {
      return { ok: false, error: `Verified session does not match ${expectedProvider} sign-in.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while verifying sign-in token.' };
  }
}

/**
 * Registers secure, single-use system-browser OAuth handoff routes so Android APK
 * (Capacitor WebView) and Windows EXE (Electron) can perform Google & Apple sign-in
 * in the real system browser without hitting Google's 403 disallowed_useragent block.
 */
export function registerNativeAuthRoutes(app: express.Express): void {
  // 1. Start a pending handoff session (called by APK / EXE)
  app.post('/api/auth/native/start', (req, res) => {
    const now = Date.now();
    const ip = getClientIp(req);
    if (!checkRateLimit(`start:${ip}`, 25, 15 * 60 * 1000, now)) {
      res.status(429).json({ ok: false, error: 'Too many sign-in attempts. Please wait a minute.' });
      return;
    }

    const bodyCheck = validateStrictObject<{
      provider: NativeOAuthProvider;
      platform?: NativeOAuthPlatform;
    }>(req.body, {
      provider: { type: 'string', required: true, enum: ['google', 'apple'] },
      platform: { type: 'string', required: false, enum: ['android', 'windows'] },
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({ ok: false, error: bodyCheck.error, fields: bodyCheck.fields });
      return;
    }

    const providerRaw = bodyCheck.value.provider;
    const platform: NativeOAuthPlatform = bodyCheck.value.platform === 'windows' ? 'windows' : 'android';

    cleanupSessions(now);

    const state = crypto.randomBytes(16).toString('hex');
    const pollToken = crypto.randomBytes(32).toString('hex');
    const expiresAtMs = now + SESSION_TTL_MS;

    SESSIONS.set(state, {
      state,
      pollTokenHash: sha256Hex(pollToken),
      provider: providerRaw,
      platform,
      status: 'pending',
      createdAtMs: now,
      expiresAtMs,
    });

    const bridgeOrigin = resolveAuthBridgeOrigin(req);
    const params = new URLSearchParams({
      native_auth: '1',
      provider: providerRaw,
      state,
      platform,
    });

    res.status(200).json({
      ok: true,
      state,
      pollToken,
      authUrl: `${bridgeOrigin}/?${params.toString()}`,
      expiresAtMs,
    });
  });

  // 2. Complete the handoff session (called by the trusted HTTPS web page opened in system browser)
  app.post('/api/auth/native/complete', async (req, res) => {
    const now = Date.now();
    const ip = getClientIp(req);
    if (!checkRateLimit(`complete:${ip}`, 40, 15 * 60 * 1000, now)) {
      res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment.' });
      return;
    }

    cleanupSessions(now);

    const bodyCheck = validateStrictObject<{
      state: string;
      provider: NativeOAuthProvider;
      firebaseIdToken: string;
      idToken?: string;
      accessToken?: string;
    }>(req.body, {
      state: { type: 'string', required: true, pattern: STATE_RE },
      provider: { type: 'string', required: true, enum: ['google', 'apple'] },
      firebaseIdToken: { type: 'string', required: true, minLength: 40, maxLength: 8192 },
      idToken: { type: 'string', required: false, maxLength: 8192 },
      accessToken: { type: 'string', required: false, maxLength: 8192 },
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({ ok: false, error: bodyCheck.error, fields: bodyCheck.fields });
      return;
    }

    const state = bodyCheck.value.state.toLowerCase();
    const providerRaw = bodyCheck.value.provider;
    const firebaseIdToken = bodyCheck.value.firebaseIdToken;
    const idToken = bodyCheck.value.idToken || '';
    const accessToken = bodyCheck.value.accessToken || '';
    const sess = SESSIONS.get(state);
    if (!sess || now >= sess.expiresAtMs) {
      res.status(404).json({ ok: false, error: 'Sign-in session expired. Return to the app and try again.' });
      return;
    }
    if (sess.status !== 'pending') {
      res.status(409).json({ ok: false, error: 'This sign-in session has already been used.' });
      return;
    }
    if (providerRaw !== sess.provider) {
      res.status(400).json({ ok: false, error: 'Provider mismatch for this sign-in session.' });
      return;
    }
    if (!idToken && !accessToken) {
      res.status(400).json({ ok: false, error: 'Missing OAuth credential from browser sign-in.' });
      return;
    }
    if (idToken.length > 8192 || accessToken.length > 8192) {
      res.status(400).json({ ok: false, error: 'Invalid OAuth credential length.' });
      return;
    }

    const verified = await verifyFirebaseIdTokenViaRest(firebaseIdToken, sess.provider);
    if (!verified.ok) {
      res.status(401).json({ ok: false, error: verified.error });
      return;
    }

    sess.status = 'completed';
    sess.idToken = idToken || undefined;
    sess.accessToken = accessToken || undefined;
    sess.expiresAtMs = now + COMPLETED_TTL_MS;

    res.status(200).json({ ok: true, platform: sess.platform });
  });

  // 3. Single-use poll by the native APK / EXE using its private pollToken header
  app.get('/api/auth/native/poll', (req, res) => {
    const now = Date.now();
    const ip = getClientIp(req);
    if (!checkRateLimit(`poll:${ip}`, 300, 5 * 60 * 1000, now)) {
      res.status(429).json({ ok: false, status: 'rate_limited', error: 'Polling too fast.' });
      return;
    }

    cleanupSessions(now);

    const state = String(req.query?.state || '').trim().toLowerCase();
    const pollToken = extractBearerToken(req).toLowerCase();

    if (!STATE_RE.test(state) || !POLL_TOKEN_RE.test(pollToken)) {
      res.status(400).json({ ok: false, status: 'invalid', error: 'Invalid poll credentials.' });
      return;
    }

    const sess = SESSIONS.get(state);
    if (!sess || now >= sess.expiresAtMs) {
      res.status(404).json({ ok: false, status: 'expired', error: 'Sign-in session expired.' });
      return;
    }

    if (!timingSafeHexEquals(sess.pollTokenHash, sha256Hex(pollToken))) {
      res.status(403).json({ ok: false, status: 'forbidden', error: 'Unauthorized poll token.' });
      return;
    }

    if (sess.status === 'pending') {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ ok: true, status: 'pending' });
      return;
    }

    // Consume immediately so credentials are single-use and wiped from RAM right away
    SESSIONS.delete(state);

    res.setHeader('Cache-Control', 'no-store');
    if (sess.status === 'failed') {
      res.status(200).json({
        ok: false,
        status: 'failed',
        error: sess.errorMessage || 'Sign-in failed in browser.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      status: 'completed',
      provider: sess.provider,
      idToken: sess.idToken || null,
      accessToken: sess.accessToken || null,
    });
  });

  // 4. Cancel a pending handoff session
  app.post('/api/auth/native/cancel', (req, res) => {
    const now = Date.now();
    const ip = getClientIp(req);
    if (!checkRateLimit(`cancel:${ip}`, 40, 15 * 60 * 1000, now)) {
      res.status(429).json({ ok: false });
      return;
    }

    const bodyCheck = validateStrictObject<{ state: string }>(req.body, {
      state: { type: 'string', required: true, pattern: STATE_RE },
    });
    const pollToken = extractBearerToken(req).toLowerCase();
    if (!bodyCheck.ok || !POLL_TOKEN_RE.test(pollToken)) {
      res.status(400).json({ ok: false, error: bodyCheck.ok ? 'Invalid poll credentials.' : bodyCheck.error });
      return;
    }
    const state = bodyCheck.value.state.toLowerCase();
    const sess = SESSIONS.get(state);
    if (sess && timingSafeHexEquals(sess.pollTokenHash, sha256Hex(pollToken))) {
      SESSIONS.delete(state);
    }
    res.status(200).json({ ok: true });
  });
}
