import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type express from 'express';
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  maskPhoneNumber,
  validateAndNormalizePhone,
} from './serverPhoneCountries.ts';
import { assertSafePublicUrl, getClientIp } from './serverSecurity.ts';
import { validateStrictObject } from './serverAuthSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type SmsProviderKind =
  | 'twilio_verify'
  | 'twilio_sms'
  | 'http_gateway'
  | 'firebase_phone'
  | 'none';

export type OtpPurpose = 'signup' | 'login' | 'link';

export interface PhoneAuthProviderConfig {
  configured: boolean;
  comingSoon: boolean;
  activeProvider: SmsProviderKind;
  requirePhoneVerificationOnSignup: boolean;
  otpLength: number;
  expiresInSec: number;
  resendCooldownSec: number;
  maxVerifyAttempts: number;
  providers: {
    firebasePhone: boolean;
    twilioVerify: boolean;
    twilioSms: boolean;
    customGateway: boolean;
  };
}

export interface PhoneAuthChallenge {
  challengeId: string;
  phoneE164: string;
  phoneHash: string;
  countryIso: string;
  maskedPhone: string;
  purpose: OtpPurpose;
  provider: Exclude<SmsProviderKind, 'none' | 'firebase_phone'>;
  salt: string;
  codeHash: string;
  createdAtMs: number;
  expiresAtMs: number;
  attempts: number;
  maxAttempts: number;
  consumed: boolean;
  consumedAtMs: number | null;
  callerUid: string | null;
}

export interface VerifiedPhoneRecord {
  uid: string;
  phoneHash: string;
  maskedPhone: string;
  countryIso: string;
  provider: SmsProviderKind;
  verifiedAtMs: number;
}

export interface PhoneAuthEngineOptions {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  signingSecret?: string;
  persistenceFilePath?: string | null;
  otpExpiresInMs?: number;
  resendCooldownMs?: number;
  maxVerifyAttempts?: number;
  maxSendsPerWindow?: number;
  sendWindowMs?: number;
  maxVerifyPerIpWindow?: number;
}

export interface VerifiedProofPayload {
  proofId: string;
  phoneHash: string;
  phoneE164: string;
  countryIso: string;
  maskedPhone: string;
  purpose: OtpPurpose;
  uid: string | null;
  provider: SmsProviderKind;
  verifiedAtMs: number;
  expMs: number;
}

const DEFAULT_EXPIRES_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_COOLDOWN_MS = 45 * 1000; // 45 seconds
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_SEND_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_MAX_SENDS_PER_PHONE = 5;
const DEFAULT_MAX_SENDS_PER_IP = 15;
const DEFAULT_MAX_VERIFY_PER_IP = 30;
const PROOF_TTL_MS = 15 * 60 * 1000; // 15 minutes

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function isNonPlaceholder(val: string | undefined): string {
  const trimmed = String(val || '').trim();
  if (!trimmed) return '';
  if (/^(MY_|YOUR_|CHANGE_ME|REPLACE_|PLACEHOLDER|EXAMPLE)/i.test(trimmed)) return '';
  return trimmed;
}

function normalizeProviderSelector(raw: string | undefined): string {
  return String(raw || 'auto').trim().toLowerCase();
}

export function resolvePhoneAuthConfig(env: NodeJS.ProcessEnv = process.env): PhoneAuthProviderConfig {
  const selector = normalizeProviderSelector(env.PHONE_AUTH_PROVIDER);

  const twilioSid = isNonPlaceholder(env.TWILIO_ACCOUNT_SID);
  const twilioToken = isNonPlaceholder(env.TWILIO_AUTH_TOKEN);
  const twilioVerifySid = isNonPlaceholder(env.TWILIO_VERIFY_SERVICE_SID);
  const twilioFrom = isNonPlaceholder(env.TWILIO_FROM_NUMBER);

  const gatewayUrl = isNonPlaceholder(env.SMS_GATEWAY_URL);
  const firebasePhoneEnabled = String(env.ENABLE_FIREBASE_PHONE_AUTH || '').trim().toLowerCase() === 'true';

  const hasTwilioVerify = Boolean(twilioSid && twilioToken && twilioVerifySid);
  const hasTwilioSms = Boolean(twilioSid && twilioToken && twilioFrom);
  const hasGateway = Boolean(gatewayUrl);

  let activeProvider: SmsProviderKind = 'none';

  if (selector === 'disabled' || selector === 'none' || selector === 'off') {
    activeProvider = 'none';
  } else if (selector === 'twilio_verify') {
    activeProvider = hasTwilioVerify ? 'twilio_verify' : 'none';
  } else if (selector === 'twilio_sms') {
    activeProvider = hasTwilioSms ? 'twilio_sms' : 'none';
  } else if (selector === 'http_gateway' || selector === 'custom_gateway') {
    activeProvider = hasGateway ? 'http_gateway' : 'none';
  } else if (selector === 'firebase_phone') {
    activeProvider = firebasePhoneEnabled ? 'firebase_phone' : 'none';
  } else {
    // Auto-detect first fully configured provider
    if (hasTwilioVerify) {
      activeProvider = 'twilio_verify';
    } else if (hasTwilioSms) {
      activeProvider = 'twilio_sms';
    } else if (hasGateway) {
      activeProvider = 'http_gateway';
    } else if (firebasePhoneEnabled) {
      activeProvider = 'firebase_phone';
    } else {
      activeProvider = 'none';
    }
  }

  const configured = activeProvider !== 'none';
  const comingSoon = !configured;
  const requireOnSignupRaw = String(env.REQUIRE_PHONE_VERIFICATION_ON_SIGNUP || '').trim().toLowerCase();
  const requirePhoneVerificationOnSignup = configured
    ? requireOnSignupRaw !== 'false'
    : false;

  const expiresInSec = Math.max(
    60,
    Math.min(900, Math.round(Number(env.PHONE_OTP_EXPIRES_SEC) || DEFAULT_EXPIRES_MS / 1000)),
  );
  const resendCooldownSec = Math.max(
    15,
    Math.min(180, Math.round(Number(env.PHONE_OTP_RESEND_COOLDOWN_SEC) || DEFAULT_COOLDOWN_MS / 1000)),
  );
  const maxVerifyAttempts = Math.max(
    3,
    Math.min(10, Math.round(Number(env.PHONE_OTP_MAX_ATTEMPTS) || DEFAULT_MAX_ATTEMPTS)),
  );

  return {
    configured,
    comingSoon,
    activeProvider,
    requirePhoneVerificationOnSignup,
    otpLength: 6,
    expiresInSec,
    resendCooldownSec,
    maxVerifyAttempts,
    providers: {
      firebasePhone: firebasePhoneEnabled,
      twilioVerify: hasTwilioVerify,
      twilioSms: hasTwilioSms,
      customGateway: hasGateway,
    },
  };
}

export function hashPhoneIdentifier(phoneE164: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`phone:${phoneE164.trim()}`)
    .digest('hex')
    .slice(0, 48);
}

export function generateSecureOtpCode(digits = 6): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

export function hashOtpChallengeCode(
  challengeId: string,
  phoneE164: string,
  salt: string,
  code: string,
  secret: string,
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${challengeId}:${phoneE164}:${salt}:${code}`)
    .digest('hex');
}

export function timingSafeHexEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function createPhoneAuthEngine(options: PhoneAuthEngineOptions = {}) {
  const getEnv = () => options.env ?? process.env;
  const fetchFn = options.fetchFn ?? fetch;
  const nowFn = options.nowFn ?? (() => Date.now());
  const resolveDefaultPersistencePath = (): string => {
    const primaryDir = path.resolve(__dirname, '.scarvex_auth');
    try {
      if (!fs.existsSync(primaryDir)) {
        fs.mkdirSync(primaryDir, { recursive: true, mode: 0o700 });
      }
      fs.accessSync(primaryDir, fs.constants.W_OK);
      return path.join(primaryDir, 'phone_registry.json');
    } catch {
      return path.join(os.tmpdir(), 'scarvex_auth', 'phone_registry.json');
    }
  };
  const persistenceFilePath =
    options.persistenceFilePath === undefined
      ? resolveDefaultPersistencePath()
      : options.persistenceFilePath;

  const getSecret = (): string => {
    const env = getEnv();
    return (
      options.signingSecret ||
      isNonPlaceholder(env.OTP_SIGNING_SECRET) ||
      isNonPlaceholder(env.CERT_SIGNING_SECRET) ||
      RUNTIME_FALLBACK_SECRET
    );
  };

  const challenges = new Map<string, PhoneAuthChallenge>();
  const lastSendByPhonePurpose = new Map<string, number>();
  const sendBuckets = new Map<string, number[]>();
  const verifyIpBuckets = new Map<string, number[]>();
  const verifiedByPhoneHash = new Map<string, VerifiedPhoneRecord>();
  const verifiedByUid = new Map<string, VerifiedPhoneRecord>();
  const consumedProofIds = new Set<string>();

  // Hydrate durable phone verification directory (never contains plaintext OTPs)
  if (persistenceFilePath) {
    try {
      if (fs.existsSync(persistenceFilePath)) {
        const raw = fs.readFileSync(persistenceFilePath, 'utf8');
        const parsed = JSON.parse(raw) as { records?: VerifiedPhoneRecord[] };
        if (Array.isArray(parsed?.records)) {
          for (const rec of parsed.records) {
            if (rec?.uid && rec?.phoneHash) {
              verifiedByPhoneHash.set(rec.phoneHash, rec);
              verifiedByUid.set(rec.uid, rec);
            }
          }
        }
      }
    } catch {
      // ignore corrupted local registry cache on startup
    }
  }

  const persistDirectory = () => {
    if (!persistenceFilePath) return;
    try {
      const dir = path.dirname(persistenceFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
      const payload = JSON.stringify({
        updatedAtMs: nowFn(),
        records: Array.from(verifiedByUid.values()),
      });
      const tmpPath = `${persistenceFilePath}.tmp`;
      fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, persistenceFilePath);
    } catch {
      // non-fatal if read-only fs
    }
  };

  const pruneOldState = (now: number) => {
    if (challenges.size > 5000) {
      for (const [id, c] of challenges) {
        if (c.consumed || now > c.expiresAtMs + 60_000) {
          challenges.delete(id);
        }
        if (challenges.size <= 3000) break;
      }
    }
    if (consumedProofIds.size > 10_000) {
      consumedProofIds.clear();
    }
  };

  const checkSlidingWindow = (
    map: Map<string, number[]>,
    key: string,
    maxCount: number,
    windowMs: number,
    now: number,
  ): { allowed: boolean; retryAfterSec: number } => {
    const existing = (map.get(key) || []).filter((ts) => now - ts < windowMs);
    if (existing.length >= maxCount) {
      const oldest = existing[0];
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      map.set(key, existing);
      return { allowed: false, retryAfterSec };
    }
    existing.push(now);
    map.set(key, existing);
    return { allowed: true, retryAfterSec: 0 };
  };

  const signProofToken = (payload: VerifiedProofPayload): string => {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', getSecret())
      .update(`proof:${encoded}`)
      .digest('base64url');
    return `${encoded}.${sig}`;
  };

  const verifyProofTokenSignature = (token: string): VerifiedProofPayload | null => {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', getSecret())
      .update(`proof:${encoded}`)
      .digest('base64url');

    if (!timingSafeHexEquals(sig, expectedSig)) return null;

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as VerifiedProofPayload;
      if (!parsed?.proofId || !parsed?.phoneE164 || !parsed?.phoneHash || !parsed?.expMs) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  async function dispatchSmsProvider(params: {
    provider: Exclude<SmsProviderKind, 'none' | 'firebase_phone'>;
    phoneE164: string;
    otpCode: string;
    expiresInSec: number;
    env: NodeJS.ProcessEnv;
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    const { provider, phoneE164, otpCode, expiresInSec, env } = params;

    if (provider === 'twilio_verify') {
      const sid = isNonPlaceholder(env.TWILIO_ACCOUNT_SID);
      const token = isNonPlaceholder(env.TWILIO_AUTH_TOKEN);
      const serviceSid = isNonPlaceholder(env.TWILIO_VERIFY_SERVICE_SID);
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const form = new URLSearchParams({ To: phoneE164, Channel: 'sms' });

      try {
        const resp = await fetchFn(
          `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!resp.ok) {
          return {
            ok: false,
            error: 'SMS verification provider rejected the request. Please check your number and retry.',
          };
        }
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Unable to reach SMS verification service right now. Please retry shortly.',
        };
      }
    }

    if (provider === 'twilio_sms') {
      const sid = isNonPlaceholder(env.TWILIO_ACCOUNT_SID);
      const token = isNonPlaceholder(env.TWILIO_AUTH_TOKEN);
      const fromNumber = isNonPlaceholder(env.TWILIO_FROM_NUMBER);
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const minutes = Math.max(1, Math.round(expiresInSec / 60));
      const form = new URLSearchParams({
        To: phoneE164,
        From: fromNumber,
        Body: `Your SCARVEX EDU AI verification code is ${otpCode}. It expires in ${minutes} minutes. Do not share this code with anyone.`,
      });

      try {
        const resp = await fetchFn(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!resp.ok) {
          return {
            ok: false,
            error: 'SMS gateway rejected message delivery. Please verify your mobile number.',
          };
        }
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'Network error contacting SMS provider. Please try again.',
        };
      }
    }

    // http_gateway (custom configurable SMS gateway)
    const gatewayUrl = isNonPlaceholder(env.SMS_GATEWAY_URL);
    if (!options.fetchFn) {
      // Enforce SSRF protection for real outbound gateway calls
      const urlCheck = await assertSafePublicUrl(gatewayUrl);
      if (!urlCheck.ok) {
        return {
          ok: false,
          error: 'Configured SMS gateway URL is blocked by server security policy.',
        };
      }
    }

    const gatewayKey = isNonPlaceholder(env.SMS_GATEWAY_API_KEY);
    const senderId = isNonPlaceholder(env.SMS_GATEWAY_SENDER) || 'SCARVEX';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (gatewayKey) {
      const headerName = isNonPlaceholder(env.SMS_GATEWAY_AUTH_HEADER) || 'Authorization';
      headers[headerName] = headerName.toLowerCase() === 'authorization'
        ? `Bearer ${gatewayKey}`
        : gatewayKey;
    }

    const minutes = Math.max(1, Math.round(expiresInSec / 60));
    try {
      const resp = await fetchFn(gatewayUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: phoneE164,
          sender: senderId,
          code: otpCode,
          expiresInSec,
          message: `Your SCARVEX EDU AI verification code is ${otpCode}. Expires in ${minutes} minutes.`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) {
        return {
          ok: false,
          error: 'SMS gateway could not deliver the verification message. Please try again.',
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Unable to reach SMS gateway right now. Please check your connection and retry.',
      };
    }
  }

  async function verifyTwilioVerifyCheck(params: {
    phoneE164: string;
    code: string;
    env: NodeJS.ProcessEnv;
  }): Promise<{ ok: true; valid: boolean } | { ok: false; error: string }> {
    const sid = isNonPlaceholder(params.env.TWILIO_ACCOUNT_SID);
    const token = isNonPlaceholder(params.env.TWILIO_AUTH_TOKEN);
    const serviceSid = isNonPlaceholder(params.env.TWILIO_VERIFY_SERVICE_SID);
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const form = new URLSearchParams({ To: params.phoneE164, Code: params.code });

    try {
      const resp = await fetchFn(
        `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!resp.ok) {
        if (resp.status === 404) {
          return { ok: true, valid: false };
        }
        return {
          ok: false,
          error: 'SMS verification service returned an error while checking the code.',
        };
      }
      const data = (await resp.json()) as { status?: string; valid?: boolean };
      return {
        ok: true,
        valid: data.status === 'approved' && data.valid === true,
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while verifying OTP with SMS provider. Please try again.',
      };
    }
  }

  return {
    getPublicConfig(): PhoneAuthProviderConfig {
      return resolvePhoneAuthConfig(getEnv());
    },

    getVerifiedPhoneForUid(uid: string): VerifiedPhoneRecord | null {
      return verifiedByUid.get(uid) ?? null;
    },

    registerPhoneForUid(params: {
      uid: string;
      phoneE164: string;
      countryIso?: string;
      provider: SmsProviderKind;
    }): { ok: true; record: VerifiedPhoneRecord } | { ok: false; status: number; error: string } {
      const validation = validateAndNormalizePhone(
        params.phoneE164,
        params.countryIso || DEFAULT_PHONE_COUNTRY_ISO,
      );
      if (!validation.valid) {
        return { ok: false, status: 400, error: validation.error };
      }

      const secret = getSecret();
      const phoneHash = hashPhoneIdentifier(validation.e164, secret);
      const existingOwner = verifiedByPhoneHash.get(phoneHash);
      if (existingOwner && existingOwner.uid !== params.uid) {
        return {
          ok: false,
          status: 409,
          error: 'This mobile number is already verified on another SCARVEX account.',
        };
      }

      // If this user previously had a different phone verified, clean old index
      const prevRecord = verifiedByUid.get(params.uid);
      if (prevRecord && prevRecord.phoneHash !== phoneHash) {
        verifiedByPhoneHash.delete(prevRecord.phoneHash);
      }

      const record: VerifiedPhoneRecord = {
        uid: params.uid,
        phoneHash,
        maskedPhone: validation.masked,
        countryIso: validation.country.iso2,
        provider: params.provider,
        verifiedAtMs: nowFn(),
      };
      verifiedByPhoneHash.set(phoneHash, record);
      verifiedByUid.set(params.uid, record);
      persistDirectory();
      return { ok: true, record };
    },

    async sendOtp(params: {
      phoneInput: string;
      countryIso?: string;
      purpose?: OtpPurpose;
      clientIp?: string;
      callerUid?: string | null;
    }): Promise<{ status: number; body: Record<string, unknown> }> {
      const env = getEnv();
      const config = resolvePhoneAuthConfig(env);
      const purpose: OtpPurpose =
        params.purpose === 'signup' || params.purpose === 'link' ? params.purpose : 'login';

      const validated = validateAndNormalizePhone(
        params.phoneInput,
        params.countryIso || DEFAULT_PHONE_COUNTRY_ISO,
      );
      if (!validated.valid) {
        return {
          status: 400,
          body: { ok: false, error: validated.error },
        };
      }

      const activeProvider = config.activeProvider;
      if (!config.configured || activeProvider === 'none') {
        return {
          status: 503,
          body: {
            ok: false,
            configured: false,
            comingSoon: true,
            error:
              'Mobile verification service is not configured yet (Mobile Verification Coming Soon). Please sign in or sign up with Email, Google, or Guest.',
          },
        };
      }

      if (activeProvider === 'firebase_phone') {
        return {
          status: 200,
          body: {
            ok: true,
            mode: 'client_firebase_phone',
            provider: 'firebase_phone',
            phoneE164: validated.e164,
            countryIso: validated.country.iso2,
            maskedPhone: validated.masked,
            cooldownSec: config.resendCooldownSec,
            expiresInSec: config.expiresInSec,
          },
        };
      }

      const now = nowFn();
      pruneOldState(now);
      const secret = getSecret();
      const phoneHash = hashPhoneIdentifier(validated.e164, secret);
      const ipKey = `ip:${String(params.clientIp || 'unknown').slice(0, 64)}`;

      // Duplicate phone protection ONLY on explicit signup/link flows (never leak during login!)
      if (purpose === 'signup' || purpose === 'link') {
        const existingOwner = verifiedByPhoneHash.get(phoneHash);
        if (existingOwner && existingOwner.uid !== params.callerUid) {
          return {
            status: 409,
            body: {
              ok: false,
              error: 'This mobile number is already linked to an existing SCARVEX account.',
            },
          };
        }
      }

      // Resend cooldown check
      const cooldownMs = options.resendCooldownMs ?? config.resendCooldownSec * 1000;
      const cooldownKey = `${phoneHash}:${purpose}`;
      const lastSentAt = lastSendByPhonePurpose.get(cooldownKey) || 0;
      if (lastSentAt > 0 && now - lastSentAt < cooldownMs) {
        const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - (now - lastSentAt)) / 1000));
        return {
          status: 429,
          body: {
            ok: false,
            retryAfterSec,
            error: `Please wait ${retryAfterSec}s before requesting another OTP code.`,
          },
        };
      }

      // Rate limit checks
      const sendWindowMs = options.sendWindowMs ?? DEFAULT_SEND_WINDOW_MS;
      const maxPerPhone = options.maxSendsPerWindow ?? DEFAULT_MAX_SENDS_PER_PHONE;
      const phoneBucket = checkSlidingWindow(
        sendBuckets,
        `phone:${phoneHash}`,
        maxPerPhone,
        sendWindowMs,
        now,
      );
      if (!phoneBucket.allowed) {
        return {
          status: 429,
          body: {
            ok: false,
            retryAfterSec: phoneBucket.retryAfterSec,
            error: 'Too many OTP requests for this number. Please try again later.',
          },
        };
      }

      const ipBucket = checkSlidingWindow(
        sendBuckets,
        ipKey,
        DEFAULT_MAX_SENDS_PER_IP,
        sendWindowMs,
        now,
      );
      if (!ipBucket.allowed) {
        return {
          status: 429,
          body: {
            ok: false,
            retryAfterSec: ipBucket.retryAfterSec,
            error: 'Too many verification requests from this network. Please wait and retry.',
          },
        };
      }

      const challengeId = crypto.randomBytes(18).toString('hex');
      const expiresInMs = options.otpExpiresInMs ?? config.expiresInSec * 1000;
      const expiresAtMs = now + expiresInMs;
      const maxAttempts = options.maxVerifyAttempts ?? config.maxVerifyAttempts;

      const otpCode =
        activeProvider === 'twilio_verify' ? '' : generateSecureOtpCode(6);
      const salt =
        activeProvider === 'twilio_verify'
          ? ''
          : crypto.randomBytes(16).toString('hex');
      const codeHash =
        activeProvider === 'twilio_verify'
          ? ''
          : hashOtpChallengeCode(challengeId, validated.e164, salt, otpCode, secret);

      const dispatch = await dispatchSmsProvider({
        provider: activeProvider,
        phoneE164: validated.e164,
        otpCode,
        expiresInSec: Math.round(expiresInMs / 1000),
        env,
      });

      if (!dispatch.ok) {
        return {
          status: 502,
          body: { ok: false, error: dispatch.error },
        };
      }

      // Invalidate any prior active challenges for this phone + purpose so old OTPs cannot be reused
      for (const [, ch] of challenges) {
        if (ch.phoneHash === phoneHash && ch.purpose === purpose && !ch.consumed) {
          ch.consumed = true;
          ch.consumedAtMs = now;
        }
      }

      const challenge: PhoneAuthChallenge = {
        challengeId,
        phoneE164: validated.e164,
        phoneHash,
        countryIso: validated.country.iso2,
        maskedPhone: validated.masked,
        purpose,
        provider: activeProvider,
        salt,
        codeHash,
        createdAtMs: now,
        expiresAtMs,
        attempts: 0,
        maxAttempts,
        consumed: false,
        consumedAtMs: null,
        callerUid: params.callerUid ?? null,
      };
      challenges.set(challengeId, challenge);
      lastSendByPhonePurpose.set(cooldownKey, now);

      return {
        status: 200,
        body: {
          ok: true,
          challengeId,
          provider: activeProvider,
          phoneE164: validated.e164,
          countryIso: validated.country.iso2,
          maskedPhone: validated.masked,
          expiresAtMs,
          expiresInSec: Math.round(expiresInMs / 1000),
          cooldownSec: Math.round(cooldownMs / 1000),
          maxAttempts,
        },
      };
    },

    async verifyOtp(params: {
      challengeId: string;
      phoneInput: string;
      countryIso?: string;
      code: string;
      clientIp?: string;
      callerUid?: string | null;
    }): Promise<{ status: number; body: Record<string, unknown> }> {
      const env = getEnv();
      const config = resolvePhoneAuthConfig(env);
      if (!config.configured) {
        return {
          status: 503,
          body: {
            ok: false,
            configured: false,
            comingSoon: true,
            error: 'Mobile SMS verification service is not configured yet.',
          },
        };
      }

      const challengeId = String(params.challengeId || '').trim();
      const code = String(params.code || '').replace(/\s+/g, '');
      const validated = validateAndNormalizePhone(
        params.phoneInput,
        params.countryIso || DEFAULT_PHONE_COUNTRY_ISO,
      );

      if (!validated.valid) {
        return { status: 400, body: { ok: false, error: validated.error } };
      }
      if (!challengeId || !/^[a-f0-9]{16,64}$/i.test(challengeId)) {
        return {
          status: 400,
          body: { ok: false, error: 'Invalid verification session. Please request a new OTP.' },
        };
      }
      if (!/^\d{6}$/.test(code)) {
        return {
          status: 400,
          body: { ok: false, error: 'Enter the exact 6-digit verification code.' },
        };
      }

      const now = nowFn();
      const ipCheck = checkSlidingWindow(
        verifyIpBuckets,
        `vip:${String(params.clientIp || 'unknown').slice(0, 64)}`,
        options.maxVerifyPerIpWindow ?? DEFAULT_MAX_VERIFY_PER_IP,
        options.sendWindowMs ?? DEFAULT_SEND_WINDOW_MS,
        now,
      );
      if (!ipCheck.allowed) {
        return {
          status: 429,
          body: {
            ok: false,
            retryAfterSec: ipCheck.retryAfterSec,
            error: 'Too many verification attempts from your network. Please wait and retry.',
          },
        };
      }

      const challenge = challenges.get(challengeId);
      if (!challenge || challenge.phoneE164 !== validated.e164) {
        return {
          status: 400,
          body: { ok: false, error: 'Invalid or expired verification challenge. Request a new OTP.' },
        };
      }

      if (challenge.consumed) {
        return {
          status: 410,
          body: {
            ok: false,
            error: 'This OTP code has already been used or invalidated. Request a new code.',
          },
        };
      }

      if (now > challenge.expiresAtMs) {
        challenge.consumed = true;
        challenge.consumedAtMs = now;
        return {
          status: 410,
          body: { ok: false, expired: true, error: 'This OTP code has expired. Please request a new code.' },
        };
      }

      if (challenge.attempts >= challenge.maxAttempts) {
        challenge.consumed = true;
        challenge.consumedAtMs = now;
        return {
          status: 429,
          body: {
            ok: false,
            locked: true,
            attemptsRemaining: 0,
            error: 'Maximum verification attempts exceeded. Please request a new OTP.',
          },
        };
      }

      if (challenge.callerUid && params.callerUid && challenge.callerUid !== params.callerUid) {
        return {
          status: 403,
          body: { ok: false, error: 'Verification challenge belongs to a different account.' },
        };
      }

      challenge.attempts += 1;

      let matched = false;
      if (challenge.provider === 'twilio_verify') {
        const twilioCheck = await verifyTwilioVerifyCheck({
          phoneE164: challenge.phoneE164,
          code,
          env,
        });
        if (!twilioCheck.ok) {
          return { status: 502, body: { ok: false, error: twilioCheck.error } };
        }
        matched = twilioCheck.valid;
      } else {
        const candidateHash = hashOtpChallengeCode(
          challenge.challengeId,
          challenge.phoneE164,
          challenge.salt,
          code,
          getSecret(),
        );
        matched = timingSafeHexEquals(candidateHash, challenge.codeHash);
      }

      if (!matched) {
        const remaining = Math.max(0, challenge.maxAttempts - challenge.attempts);
        if (remaining <= 0) {
          challenge.consumed = true;
          challenge.consumedAtMs = now;
          return {
            status: 429,
            body: {
              ok: false,
              locked: true,
              attemptsRemaining: 0,
              error: 'Too many failed verification attempts. Please request a new OTP.',
            },
          };
        }
        return {
          status: 400,
          body: {
            ok: false,
            attemptsRemaining: remaining,
            error: `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
          },
        };
      }

      // Success: consume immediately so OTP can NEVER be reused
      challenge.consumed = true;
      challenge.consumedAtMs = now;

      const effectiveUid = params.callerUid ?? challenge.callerUid ?? null;
      if (effectiveUid && (challenge.purpose === 'link' || challenge.purpose === 'signup')) {
        const conflict = verifiedByPhoneHash.get(challenge.phoneHash);
        if (conflict && conflict.uid !== effectiveUid) {
          return {
            status: 409,
            body: {
              ok: false,
              error: 'This mobile number is already registered with another account.',
            },
          };
        }
      }

      const proofPayload: VerifiedProofPayload = {
        proofId: crypto.randomBytes(16).toString('hex'),
        phoneHash: challenge.phoneHash,
        phoneE164: challenge.phoneE164,
        countryIso: challenge.countryIso,
        maskedPhone: challenge.maskedPhone,
        purpose: challenge.purpose,
        uid: effectiveUid,
        provider: challenge.provider,
        verifiedAtMs: now,
        expMs: now + PROOF_TTL_MS,
      };
      const verificationProof = signProofToken(proofPayload);

      if (effectiveUid && challenge.purpose === 'link') {
        const reg = this.registerPhoneForUid({
          uid: effectiveUid,
          phoneE164: challenge.phoneE164,
          countryIso: challenge.countryIso,
          provider: challenge.provider,
        });
        if (!reg.ok) {
          return { status: reg.status, body: { ok: false, error: reg.error } };
        }
      }

      return {
        status: 200,
        body: {
          ok: true,
          verified: true,
          verificationProof,
          phoneE164: challenge.phoneE164,
          countryIso: challenge.countryIso,
          maskedPhone: challenge.maskedPhone,
          purpose: challenge.purpose,
          provider: challenge.provider,
          verifiedAtMs: now,
        },
      };
    },

    consumeVerificationProof(params: {
      verificationProof: string;
      uid: string;
      expectedPhoneE164?: string;
    }): { ok: true; record: VerifiedPhoneRecord; phoneE164: string } | { ok: false; status: number; error: string } {
      const payload = verifyProofTokenSignature(params.verificationProof);
      if (!payload) {
        return { ok: false, status: 400, error: 'Invalid verification proof token.' };
      }
      if (nowFn() > payload.expMs) {
        return { ok: false, status: 410, error: 'Mobile verification session expired. Please verify again.' };
      }
      if (consumedProofIds.has(payload.proofId)) {
        return { ok: false, status: 409, error: 'Verification proof has already been consumed.' };
      }
      if (payload.uid && payload.uid !== params.uid) {
        return { ok: false, status: 403, error: 'Verification token does not match the signed-in user.' };
      }
      if (params.expectedPhoneE164) {
        const check = validateAndNormalizePhone(params.expectedPhoneE164, payload.countryIso);
        if (!check.valid || check.e164 !== payload.phoneE164) {
          return { ok: false, status: 400, error: 'Phone number mismatch against verified proof.' };
        }
      }

      const linked = this.registerPhoneForUid({
        uid: params.uid,
        phoneE164: payload.phoneE164,
        countryIso: payload.countryIso,
        provider: payload.provider,
      });
      if (!linked.ok) {
        return linked;
      }
      consumedProofIds.add(payload.proofId);
      return { ok: true, record: linked.record, phoneE164: payload.phoneE164 };
    },

    // Test-only / internal diagnostics without ever exposing plaintext OTPs
    _getChallengeMetaForTest(challengeId: string) {
      const ch = challenges.get(challengeId);
      if (!ch) return null;
      return {
        challengeId: ch.challengeId,
        phoneHash: ch.phoneHash,
        codeHash: ch.codeHash,
        salt: ch.salt,
        attempts: ch.attempts,
        maxAttempts: ch.maxAttempts,
        consumed: ch.consumed,
        expiresAtMs: ch.expiresAtMs,
      };
    },
  };
}

let FIREBASE_WEB_API_KEY = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
  FIREBASE_WEB_API_KEY = String(parsed?.apiKey || '').trim();
} catch {
  // optional
}

async function lookupFirebaseTokenPhoneNumber(idToken: string): Promise<string | null> {
  if (!FIREBASE_WEB_API_KEY || !idToken) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!resp.ok) return null;
    const json = (await resp.json()) as { users?: Array<{ phoneNumber?: string }> };
    const phone = json?.users?.[0]?.phoneNumber;
    return typeof phone === 'string' && phone.startsWith('+') ? phone : null;
  } catch {
    return null;
  }
}

export function registerPhoneAuthRoutes(app: express.Express) {
  const engine = createPhoneAuthEngine();

  app.get('/api/auth/phone/config', (_req, res) => {
    res.json(engine.getPublicConfig());
  });

  app.get('/api/auth/phone/status', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch?.[1]) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
    const verified = await verifyFirebaseIdToken(bearerMatch[1].trim());
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }

    const record = engine.getVerifiedPhoneForUid(verified.uid);
    const firebasePhone = await lookupFirebaseTokenPhoneNumber(bearerMatch[1].trim());
    const effectivePhoneVerified = Boolean(record || firebasePhone);

    res.json({
      uid: verified.uid,
      emailVerified: verified.emailVerified,
      phoneVerified: effectivePhoneVerified,
      maskedPhone: record?.maskedPhone || (firebasePhone ? maskPhoneNumber(firebasePhone) : ''),
      countryIso: record?.countryIso || '',
      verifiedAtMs: record?.verifiedAtMs || null,
      provider: record?.provider || (firebasePhone ? 'firebase_phone' : 'none'),
      comingSoon: engine.getPublicConfig().comingSoon,
    });
  });

  app.post('/api/auth/phone/send-otp', async (req, res) => {
    const validated = validateStrictObject<{
      phone: string;
      countryIso?: string;
      purpose?: OtpPurpose;
    }>(req.body, {
      phone: { type: 'string', required: true, minLength: 4, maxLength: 32 },
      countryIso: { type: 'string', required: false, minLength: 2, maxLength: 8, pattern: /^[A-Za-z]{2,8}$/ },
      purpose: { type: 'string', required: false, enum: ['login', 'signup', 'link'] },
    });
    if (!validated.ok) {
      res.status(validated.status).json({ ok: false, error: validated.error, fields: validated.fields });
      return;
    }

    const phoneInput = validated.value.phone;
    const countryIso = validated.value.countryIso || DEFAULT_PHONE_COUNTRY_ISO;
    const purpose: OtpPurpose = validated.value.purpose || 'login';

    let callerUid: string | null = null;
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (bearerMatch?.[1]) {
      const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
      const verified = await verifyFirebaseIdToken(bearerMatch[1].trim());
      if (verified) callerUid = verified.uid;
    }

    if (purpose === 'link' && !callerUid) {
      res.status(401).json({ ok: false, error: 'Sign in required before linking a mobile number.' });
      return;
    }

    const result = await engine.sendOtp({
      phoneInput,
      countryIso,
      purpose,
      clientIp: getClientIp(req),
      callerUid,
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/phone/verify-otp', async (req, res) => {
    const validated = validateStrictObject<{
      challengeId: string;
      phone: string;
      countryIso?: string;
      code: string;
    }>(req.body, {
      challengeId: { type: 'string', required: true, minLength: 4, maxLength: 80 },
      phone: { type: 'string', required: true, minLength: 4, maxLength: 32 },
      countryIso: { type: 'string', required: false, minLength: 2, maxLength: 8, pattern: /^[A-Za-z]{2,8}$/ },
      code: { type: 'string', required: true, minLength: 4, maxLength: 12, pattern: /^\d{4,8}$/ },
    });
    if (!validated.ok) {
      res.status(validated.status).json({ ok: false, error: validated.error, fields: validated.fields });
      return;
    }

    const challengeId = validated.value.challengeId;
    const phoneInput = validated.value.phone;
    const countryIso = validated.value.countryIso || DEFAULT_PHONE_COUNTRY_ISO;
    const code = validated.value.code;

    let callerUid: string | null = null;
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (bearerMatch?.[1]) {
      const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
      const verified = await verifyFirebaseIdToken(bearerMatch[1].trim());
      if (verified) callerUid = verified.uid;
    }

    const result = await engine.verifyOtp({
      challengeId,
      phoneInput,
      countryIso,
      code,
      clientIp: getClientIp(req),
      callerUid,
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/phone/link-account', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch?.[1]) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
    const verified = await verifyFirebaseIdToken(bearerMatch[1].trim());
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid or expired authentication token.' });
      return;
    }

    const validated = validateStrictObject<{
      verificationProof: string;
      phoneE164?: string;
    }>(req.body, {
      verificationProof: { type: 'string', required: true, minLength: 10, maxLength: 1024 },
      phoneE164: { type: 'string', required: false, minLength: 6, maxLength: 32 },
    });
    if (!validated.ok) {
      res.status(validated.status).json({ ok: false, error: validated.error, fields: validated.fields });
      return;
    }

    const verificationProof = validated.value.verificationProof;
    const expectedPhoneE164 = validated.value.phoneE164;

    const result = engine.consumeVerificationProof({
      verificationProof,
      uid: verified.uid,
      expectedPhoneE164,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      phoneVerified: true,
      maskedPhone: result.record.maskedPhone,
      countryIso: result.record.countryIso,
      verifiedAtMs: result.record.verifiedAtMs,
      provider: result.record.provider,
    });
  });

  app.post('/api/auth/phone/complete-firebase', async (req, res) => {
    const config = engine.getPublicConfig();
    if (!config.configured || config.activeProvider !== 'firebase_phone') {
      res.status(503).json({
        ok: false,
        comingSoon: config.comingSoon,
        error: 'Firebase Phone Authentication is not enabled on this server.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch?.[1]) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const token = bearerMatch[1].trim();
    const { verifyFirebaseIdToken } = await import('./serverConnect.ts');
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid or expired authentication token.' });
      return;
    }

    const firebasePhone = await lookupFirebaseTokenPhoneNumber(token);
    if (!firebasePhone) {
      res.status(400).json({
        ok: false,
        error: 'Firebase account does not have a verified phone credential yet.',
      });
      return;
    }

    const validated = validateStrictObject<{ countryIso?: string }>(req.body ?? {}, {
      countryIso: { type: 'string', required: false, minLength: 2, maxLength: 8, pattern: /^[A-Za-z]{2,8}$/ },
    });
    if (!validated.ok) {
      res.status(validated.status).json({ ok: false, error: validated.error, fields: validated.fields });
      return;
    }
    const countryIso = validated.value.countryIso || DEFAULT_PHONE_COUNTRY_ISO;

    const reg = engine.registerPhoneForUid({
      uid: verified.uid,
      phoneE164: firebasePhone,
      countryIso,
      provider: 'firebase_phone',
    });

    if (!reg.ok) {
      res.status(reg.status).json({ ok: false, error: reg.error });
      return;
    }

    res.json({
      ok: true,
      phoneVerified: true,
      maskedPhone: reg.record.maskedPhone,
      countryIso: reg.record.countryIso,
      verifiedAtMs: reg.record.verifiedAtMs,
      provider: 'firebase_phone',
    });
  });
}
