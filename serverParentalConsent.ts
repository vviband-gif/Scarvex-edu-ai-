/**
 * SCARVEX EDU AI — Parent & Guardian Consent Management Backend
 * DPDP Act, 2023 (Section 9) & DPDP Rules, 2025 (Rule 10) engineering implementation.
 *
 * Security & privacy invariants:
 * - Age is ALWAYS calculated on the server from submitted Date of Birth (never trusts client ageGroup/isMinor).
 * - Full DOB is discarded after calculation; only birthYear, birthMonth, ageBand, isMinor, and HMAC digest are kept.
 * - Invitation tokens are CSPRNG 32-byte hex values, single-use, 72h expiring, stored ONLY as SHA-256 hashes.
 * - Simple email OTP, codes, or self-declaration NEVER qualify as verifiable proof of parent identity.
 * - No Aadhaar numbers, identity documents, facial recognition data, or biometric templates are collected/stored.
 * - Camera age screening frames exist transiently in RAM only and are immediately discarded.
 * - When external KYC/DigiLocker or transactional email providers are unconfigured, endpoints respond honestly
 *   with `PROVIDER_NOT_CONFIGURED` / `provider_not_configured` — never faking approval or email delivery.
 * - Legal disclaimer: Does NOT claim official legal certification; qualified Indian legal review is required.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { recordServerEvent } from './serverAdmin.ts';
import { getClientIp } from './serverSecurity.ts';

export const DPDP_NOTICE_VERSION = '2025-11-dpdp-v2';
export const INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours
export const CONSENT_PURPOSES = [
  'core_educational_workspace',
  'cloud_study_sync',
  'ai_tutoring_assistance',
  'safety_and_abuse_prevention',
] as const;

export const PROHIBITED_MINOR_PURPOSES = [
  'targeted_advertising',
  'behavioral_monitoring_for_profiling',
  'third_party_ad_tracking',
] as const;

export type ConsentStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'EXPIRED';

export type AgeBand = 'under_13' | '13_to_17' | '18_plus';

export type VerificationOutcome =
  | 'NOT_STARTED'
  | 'PENDING_PROVIDER'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'VERIFIED_ADULT_GUARDIAN'
  | 'FAILED';

export type ScreeningStatus =
  | 'not_started'
  | 'completed_likely_minor'
  | 'completed_uncertain'
  | 'completed_likely_adult'
  | 'skipped_to_dob'
  | 'camera_unavailable'
  | 'provider_unavailable';

export interface ConsentEligibilityRecord {
  userId: string;
  birthYear: number;
  birthMonth: number;
  ageBand: AgeBand;
  isMinor: boolean;
  dobDigest: string;
  consentStatus: ConsentStatus;
  dpdpNoticeVersion: string;
  screeningStatus: ScreeningStatus;
  screeningEstimate?: string;
  screeningCompletedAt?: string;
  restrictedReason?: string;
  deletionWorkflowStatus?: 'none' | 'requested_on_withdrawal';
  createdAt: string;
  updatedAt: string;
}

export interface GuardianInvitationRecord {
  inviteId: string;
  requestId: string;
  studentUid: string;
  studentDisplayName: string;
  guardianEmailMasked: string;
  guardianEmailHash: string;
  guardianNameHint: string;
  relationship: 'Parent' | 'Legal Guardian';
  tokenHash: string;
  status: 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED';
  emailDeliveryStatus: 'sent' | 'provider_not_configured' | 'failed';
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  resentCount: number;
  updatedAt: string;
}

export interface GuardianLinkRecord {
  linkId: string;
  guardianUid: string;
  studentUid: string;
  studentDisplayName: string;
  relationship: 'Parent' | 'Legal Guardian';
  status: 'active' | 'revoked';
  createdAt: string;
  updatedAt: string;
}

export interface ConsentRequestRecord {
  requestId: string;
  studentUid: string;
  studentDisplayName: string;
  guardianUid?: string;
  guardianEmailMasked?: string;
  relationship?: 'Parent' | 'Legal Guardian';
  status: ConsentStatus;
  purposes: string[];
  noticeVersion: string;
  verificationMethod: string;
  verificationOutcome: VerificationOutcome;
  verificationProvider?: string;
  verificationRef?: string;
  verificationNote?: string;
  decisionAt?: string;
  withdrawnAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsentHistoryRecord {
  recordId: string;
  requestId: string;
  studentUid: string;
  guardianUid?: string;
  action: ConsentStatus | 'INVITE_SENT' | 'INVITE_RESENT' | 'VERIFICATION_ATTEMPTED' | 'DELETION_REQUESTED';
  verificationMethod: string;
  verificationOutcome: VerificationOutcome;
  noticeVersion: string;
  timestamp: string;
  note: string;
}

export interface ConsentAuditLogRecord {
  logId: string;
  timestamp: string;
  eventType:
    | 'AGE_ELIGIBILITY_EVALUATED'
    | 'INVITATION_CREATED'
    | 'INVITATION_RESENT'
    | 'INVITATION_VALIDATED'
    | 'INVITATION_EXPIRED'
    | 'GUARDIAN_LINKED'
    | 'GUARDIAN_VERIFICATION_ATTEMPTED'
    | 'CONSENT_APPROVED'
    | 'CONSENT_REJECTED'
    | 'CONSENT_WITHDRAWN'
    | 'CONSENT_ACCESS_BLOCKED'
    | 'CAMERA_SCREENING_RECORDED'
    | 'UNAUTHORIZED_ACCESS_DENIED';
  actorUidHash: string;
  actorRole: 'student' | 'guardian' | 'admin' | 'system';
  subjectUidHash?: string;
  requestId?: string;
  outcome: 'success' | 'blocked' | 'provider_not_configured' | 'failed';
  detail: string;
}

interface ConsentStoreState {
  version: number;
  eligibilities: Record<string, ConsentEligibilityRecord>;
  invitations: Record<string, GuardianInvitationRecord>;
  guardianLinks: Record<string, GuardianLinkRecord>;
  requests: Record<string, ConsentRequestRecord>;
  records: ConsentHistoryRecord[];
  auditLogs: ConsentAuditLogRecord[];
}

export interface VerifiedActor {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  isAdmin: boolean;
}

export interface ParentalConsentOptions {
  storeFilePath?: string;
  verifyToken?: (idToken: string) => Promise<VerifiedActor | null>;
  hmacSecret?: string;
  now?: () => number;
  externalKycVerify?: (payload: {
    guardianUid: string;
    guardianEmail: string;
    relationship: string;
    providerAssertion?: string;
  }) => Promise<{
    configured: boolean;
    verified: boolean;
    provider: string;
    referenceId?: string;
    note: string;
  }>;
  sendInviteEmail?: (payload: {
    to: string;
    studentDisplayName: string;
    guardianName: string;
    portalUrl: string;
    expiresAt: string;
  }) => Promise<'sent' | 'provider_not_configured' | 'failed'>;
  cameraAnalyzeFn?: (imageBase64: string, mimeType: string) => Promise<{
    estimate: 'likely_under_18' | 'uncertain_range' | 'likely_18_plus';
    confidenceNote: string;
    lightingOk: boolean;
    providerUsed: string;
  }>;
}

const ADMIN_EMAILS = new Set(['vviband@gmail.com']);
const MAX_HISTORY_RECORDS = 5000;
const MAX_AUDIT_LOGS = 5000;

function createEmptyStore(): ConsentStoreState {
  return {
    version: 1,
    eligibilities: {},
    invitations: {},
    guardianLinks: {},
    requests: {},
    records: [],
    auditLogs: [],
  };
}

function safeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email) && email.length <= 200;
}

export function maskEmail(email: string): string {
  const parts = email.toLowerCase().trim().split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visibleLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local[0]}***${local[local.length - 1]}`;
  return `${visibleLocal}@${domain}`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmacDigest(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function calculateServerAge(dobIso: string, nowMs = Date.now()): {
  valid: boolean;
  error?: string;
  exactAge?: number;
  birthYear?: number;
  birthMonth?: number;
  ageBand?: AgeBand;
  isMinor?: boolean;
} {
  const cleaned = safeString(dobIso, 20);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!match) {
    return { valid: false, error: 'Please provide a valid date of birth in YYYY-MM-DD format.' };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: 'Date of birth contains an invalid month or day.' };
  }

  const dobDate = new Date(Date.UTC(year, month - 1, day));
  if (
    dobDate.getUTCFullYear() !== year ||
    dobDate.getUTCMonth() !== month - 1 ||
    dobDate.getUTCDate() !== day
  ) {
    return { valid: false, error: 'Date of birth is not a real calendar date.' };
  }

  const now = new Date(nowMs);
  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth() + 1;
  const curDay = now.getUTCDate();

  if (dobDate.getTime() > nowMs) {
    return { valid: false, error: 'Date of birth cannot be in the future.' };
  }

  let age = curYear - year;
  if (curMonth < month || (curMonth === month && curDay < day)) {
    age -= 1;
  }

  if (age < 3 || age > 120) {
    return { valid: false, error: 'Please enter a valid learner date of birth.' };
  }

  const ageBand: AgeBand = age < 13 ? 'under_13' : age < 18 ? '13_to_17' : '18_plus';
  return {
    valid: true,
    exactAge: age,
    birthYear: year,
    birthMonth: month,
    ageBand,
    isMinor: age < 18,
  };
}

function getAllowedOrigins(): Set<string> {
  const set = new Set<string>([
    'https://scarvexeduai.ai.studio',
    'https://scarvexeduai-514589309606.asia-east1.run.app',
  ]);
  const envAppUrl = safeString(process.env.APP_URL, 300);
  if (envAppUrl) {
    try {
      set.add(new URL(envAppUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  const extra = safeString(process.env.ALLOWED_ORIGINS, 1000);
  for (const raw of extra.split(',')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      set.add(new URL(trimmed).origin);
    } catch {
      // ignore
    }
  }
  return set;
}

function resolvePortalBaseUrl(req: express.Request): string {
  const envAppUrl = safeString(process.env.APP_URL, 300);
  if (envAppUrl) {
    try {
      const u = new URL(envAppUrl);
      if (u.protocol === 'https:' && !/localhost|127\.0\.0\.1|ais-dev-|ais-pre-/i.test(u.host)) {
        return u.origin;
      }
    } catch {
      // fallback below
    }
  }
  const host = safeString(req.get('x-forwarded-host') || req.get('host'), 200).toLowerCase();
  if (host && !/localhost|127\.0\.0\.1|ais-dev-|ais-pre-/i.test(host)) {
    const proto = safeString(req.get('x-forwarded-proto'), 10).toLowerCase() === 'http' ? 'http' : 'https';
    return `${proto}://${host}`;
  }
  return 'https://scarvexeduai.ai.studio';
}

function isSameOriginOrAllowed(req: express.Request): boolean {
  const origin = safeString(req.get('origin'), 300);
  if (!origin) return true; // Non-browser API clients / mobile native bridges using Bearer token
  if (origin === 'capacitor://localhost' || origin === 'http://localhost' || origin === 'https://localhost') {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    const reqHost = safeString(req.get('x-forwarded-host') || req.get('host'), 200).toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) return true;
    if (parsed.hostname.endsWith('.run.app') || parsed.hostname.endsWith('.ai.studio')) return true;
    return getAllowedOrigins().has(parsed.origin);
  } catch {
    return false;
  }
}

async function defaultVerifyActor(idToken: string): Promise<VerifiedActor | null> {
  const decoded = await verifyFirebaseIdToken(idToken);
  if (!decoded || !decoded.uid) return null;
  const email = (decoded.email || '').toLowerCase();
  return {
    uid: decoded.uid,
    email,
    emailVerified: Boolean(decoded.emailVerified),
    displayName: decoded.name || undefined,
    isAdmin: Boolean(decoded.emailVerified && ADMIN_EMAILS.has(email)),
  };
}

async function defaultExternalKycVerify(payload: {
  guardianUid: string;
  guardianEmail: string;
  relationship: string;
  providerAssertion?: string;
}): Promise<{
  configured: boolean;
  verified: boolean;
  provider: string;
  referenceId?: string;
  note: string;
}> {
  const provider = safeString(process.env.GUARDIAN_KYC_PROVIDER, 80);
  const apiUrl = safeString(process.env.GUARDIAN_KYC_API_URL, 300);
  const apiKey = safeString(process.env.GUARDIAN_KYC_API_KEY, 300);

  if (!provider || !apiUrl || !apiKey) {
    return {
      configured: false,
      verified: false,
      provider: provider || 'unconfigured',
      note: 'No approved verifiable parental consent / KYC / DigiLocker provider is configured on the server. Simple email OTP or self-declaration is NOT accepted as proof of parent identity. Status remains PENDING until an approved provider is connected.',
    };
  }

  try {
    const parsedUrl = new URL(apiUrl);
    if (parsedUrl.protocol !== 'https:') {
      return {
        configured: false,
        verified: false,
        provider,
        note: 'Configured verification provider endpoint must use HTTPS.',
      };
    }

    const resp = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        guardianRef: sha256Hex(payload.guardianUid),
        guardianEmailMasked: maskEmail(payload.guardianEmail),
        relationship: payload.relationship,
        assertionToken: safeString(payload.providerAssertion, 1024) || undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      verified?: boolean;
      adultConfirmed?: boolean;
      referenceId?: string;
      message?: string;
    };

    const verified = Boolean(resp.ok && data.verified === true && data.adultConfirmed !== false);
    return {
      configured: true,
      verified,
      provider,
      referenceId: safeString(data.referenceId, 120) || undefined,
      note: verified
        ? `Adult guardian verified by ${provider}.`
        : safeString(data.message, 300) || `Verification was not confirmed by ${provider}.`,
    };
  } catch {
    return {
      configured: true,
      verified: false,
      provider,
      note: `Unable to reach verification provider (${provider}). Please try again later.`,
    };
  }
}

async function defaultSendInviteEmail(payload: {
  to: string;
  studentDisplayName: string;
  guardianName: string;
  portalUrl: string;
  expiresAt: string;
}): Promise<'sent' | 'provider_not_configured' | 'failed'> {
  const provider = safeString(process.env.TRANSACTIONAL_EMAIL_PROVIDER, 40).toLowerCase();
  const apiUrl = safeString(process.env.EMAIL_API_URL, 300);
  const apiKey = safeString(process.env.EMAIL_API_KEY, 300);
  const from = safeString(process.env.EMAIL_FROM_ADDRESS, 160);

  if (!provider || !apiUrl || !apiKey || !from) {
    return 'provider_not_configured';
  }

  try {
    const parsedUrl = new URL(apiUrl);
    if (parsedUrl.protocol !== 'https:') return 'failed';

    const subject = `SCARVEX EDU AI: Parent/Guardian Consent Request for ${payload.studentDisplayName}`;
    const text = [
      `Hello ${payload.guardianName || 'Parent / Guardian'},`,
      '',
      `${payload.studentDisplayName} has listed you as their parent or legal guardian on SCARVEX EDU AI.`,
      'Before full account processing can be enabled for a learner under 18, please review the privacy notice and complete verification in the Guardian Portal:',
      payload.portalUrl,
      '',
      `This single-use link expires at ${payload.expiresAt}.`,
      'If you did not expect this request, you may ignore or reject it.',
    ].join('\n');

    const resp = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(8_000),
    });

    return resp.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

async function defaultCameraAnalyze(
  imageBase64: string,
  mimeType: string,
): Promise<{
  estimate: 'likely_under_18' | 'uncertain_range' | 'likely_18_plus';
  confidenceNote: string;
  lightingOk: boolean;
  providerUsed: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('PROVIDER_UNAVAILABLE');
  }

  // Frame stays strictly in memory for this single inference request; never persisted to disk, logs, or DB.
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          {
            text: [
              'Perform a non-biometric, coarse, UNCERTAIN age-range screening only.',
              'DO NOT identify the person. DO NOT perform facial recognition. DO NOT estimate an exact age number.',
              'Output ONLY a JSON object with:',
              '- lightingOk: boolean (false if face is too dark, blurry, missing, or heavily occluded)',
              '- estimate: one of "likely_under_18", "uncertain_range", or "likely_18_plus"',
              'Default to "uncertain_range" whenever unsure, dimly lit, or borderline (e.g., mid-teens to early-20s).',
            ].join(' '),
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          lightingOk: { type: Type.BOOLEAN },
          estimate: { type: Type.STRING },
        },
        required: ['lightingOk', 'estimate'],
      },
    },
  });

  const raw = response.text || '{}';
  let parsed: { lightingOk?: boolean; estimate?: string } = {};
  try {
    parsed = JSON.parse(raw) as { lightingOk?: boolean; estimate?: string };
  } catch {
    parsed = {};
  }

  const lightingOk = Boolean(parsed.lightingOk);
  const estimate =
    lightingOk && parsed.estimate === 'likely_under_18'
      ? 'likely_under_18'
      : lightingOk && parsed.estimate === 'likely_18_plus'
        ? 'likely_18_plus'
        : 'uncertain_range';

  return {
    estimate,
    lightingOk,
    confidenceNote:
      estimate === 'uncertain_range'
        ? 'Camera screening is uncertain and is never treated as verified age. Please confirm your date of birth.'
        : estimate === 'likely_under_18'
          ? 'Coarse screening suggests you may be under 18. This is not verified age — please confirm your date of birth so guardian consent can be arranged if needed.'
          : 'Coarse screening is only an approximate signal, never verified age. Please confirm your date of birth to finalize account eligibility.',
    providerUsed: 'gemini-ephemeral-screening',
  };
}

export function createParentalConsentService(options: ParentalConsentOptions = {}) {
  const storePath =
    options.storeFilePath ?? path.resolve(process.cwd(), '.data', 'parental_consent_store.json');
  const hmacSecret =
    options.hmacSecret ||
    safeString(process.env.CONSENT_HMAC_SECRET, 256) ||
    crypto.randomBytes(32).toString('hex');
  const nowFn = options.now ?? (() => Date.now());
  const verifyToken = options.verifyToken ?? defaultVerifyActor;
  const externalKycVerify = options.externalKycVerify ?? defaultExternalKycVerify;
  const sendInviteEmail = options.sendInviteEmail ?? defaultSendInviteEmail;
  const cameraAnalyzeFn = options.cameraAnalyzeFn ?? defaultCameraAnalyze;

  const rateBuckets = new Map<string, number[]>();

  function loadStore(): ConsentStoreState {
    try {
      if (fs.existsSync(storePath)) {
        const raw = fs.readFileSync(storePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ConsentStoreState>;
        return {
          version: 1,
          eligibilities: parsed.eligibilities || {},
          invitations: parsed.invitations || {},
          guardianLinks: parsed.guardianLinks || {},
          requests: parsed.requests || {},
          records: Array.isArray(parsed.records) ? parsed.records : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        };
      }
    } catch {
      // Fallback to fresh store if corrupted/unreadable
    }
    return createEmptyStore();
  }

  let store: ConsentStoreState = loadStore();

  function persistStore(): void {
    try {
      const dir = path.dirname(storePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, storePath);
    } catch {
      // Read-only filesystem fallback: store continues in memory
    }
  }

  function actorHash(uid: string): string {
    return hmacDigest(hmacSecret, `uid:${uid}`).slice(0, 24);
  }

  function nowIso(): string {
    return new Date(nowFn()).toISOString();
  }

  function checkRateLimit(bucketKey: string, limit: number, windowMs = 60_000): boolean {
    const now = nowFn();
    const recent = (rateBuckets.get(bucketKey) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= limit) {
      rateBuckets.set(bucketKey, recent);
      return false;
    }
    recent.push(now);
    rateBuckets.set(bucketKey, recent);
    if (rateBuckets.size > 5000) {
      for (const [k, vals] of rateBuckets) {
        if (vals.length === 0 || now - vals[vals.length - 1] > windowMs * 2) rateBuckets.delete(k);
        if (rateBuckets.size <= 3500) break;
      }
    }
    return true;
  }

  function appendAudit(entry: Omit<ConsentAuditLogRecord, 'logId' | 'timestamp'>): void {
    const record: ConsentAuditLogRecord = {
      logId: `cal_${crypto.randomBytes(6).toString('hex')}`,
      timestamp: nowIso(),
      ...entry,
    };
    store.auditLogs.push(record);
    if (store.auditLogs.length > MAX_AUDIT_LOGS) {
      store.auditLogs = store.auditLogs.slice(-MAX_AUDIT_LOGS);
    }
  }

  function appendHistory(entry: Omit<ConsentHistoryRecord, 'recordId' | 'timestamp'>): void {
    const record: ConsentHistoryRecord = {
      recordId: `crec_${crypto.randomBytes(6).toString('hex')}`,
      timestamp: nowIso(),
      ...entry,
    };
    store.records.push(record);
    if (store.records.length > MAX_HISTORY_RECORDS) {
      store.records = store.records.slice(-MAX_HISTORY_RECORDS);
    }
  }

  function expireStaleInvitations(): boolean {
    const now = nowFn();
    let changed = false;
    for (const inv of Object.values(store.invitations)) {
      if (inv.status === 'PENDING' && Date.parse(inv.expiresAt) <= now) {
        inv.status = 'EXPIRED';
        inv.updatedAt = new Date(now).toISOString();
        const reqRec = store.requests[inv.requestId];
        if (reqRec && reqRec.status === 'PENDING') {
          reqRec.status = 'EXPIRED';
          reqRec.updatedAt = inv.updatedAt;
          const elig = store.eligibilities[inv.studentUid];
          if (elig && elig.consentStatus === 'PENDING') {
            elig.consentStatus = 'EXPIRED';
            elig.updatedAt = inv.updatedAt;
          }
          appendHistory({
            requestId: reqRec.requestId,
            studentUid: reqRec.studentUid,
            guardianUid: reqRec.guardianUid,
            action: 'EXPIRED',
            verificationMethod: reqRec.verificationMethod,
            verificationOutcome: reqRec.verificationOutcome,
            noticeVersion: reqRec.noticeVersion,
            note: 'Guardian invitation expired without completed verification and approval.',
          });
        }
        appendAudit({
          eventType: 'INVITATION_EXPIRED',
          actorUidHash: 'system',
          actorRole: 'system',
          subjectUidHash: actorHash(inv.studentUid),
          requestId: inv.requestId,
          outcome: 'success',
          detail: 'Invitation TTL elapsed; access remains restricted.',
        });
        changed = true;
      }
    }
    return changed;
  }

  async function extractBearerActor(req: express.Request): Promise<VerifiedActor | null> {
    const authHeader = safeString(req.get('authorization'), 4096);
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    try {
      return await verifyToken(token);
    } catch {
      return null;
    }
  }

  function findLatestRequestForStudent(studentUid: string): ConsentRequestRecord | null {
    const matches = Object.values(store.requests)
      .filter((r) => r.studentUid === studentUid)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return matches[0] || null;
  }

  function findLatestInviteForStudent(studentUid: string): GuardianInvitationRecord | null {
    const matches = Object.values(store.invitations)
      .filter((i) => i.studentUid === studentUid)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return matches[0] || null;
  }

  function isStudentRestricted(studentUid: string): {
    restricted: boolean;
    status: ConsentStatus | 'UNVERIFIED';
    message?: string;
  } {
    expireStaleInvitations();
    const elig = store.eligibilities[studentUid];
    if (!elig || !elig.birthYear || elig.birthYear <= 0) {
      return { restricted: false, status: 'UNVERIFIED' };
    }
    if (!elig.isMinor || elig.consentStatus === 'NOT_REQUIRED') {
      return { restricted: false, status: 'NOT_REQUIRED' };
    }
    if (elig.consentStatus === 'APPROVED') {
      return { restricted: false, status: 'APPROVED' };
    }
    const messages: Record<ConsentStatus, string> = {
      NOT_REQUIRED: '',
      PENDING:
        'Restricted processing paused: verifiable parent or legal guardian consent is pending.',
      REJECTED:
        'Restricted processing paused: the parent or legal guardian rejected consent for this minor account.',
      WITHDRAWN:
        'Restricted processing paused: parent or legal guardian consent was withdrawn and data deletion review has been initiated.',
      EXPIRED:
        'Restricted processing paused: the guardian consent invitation expired. Please send a new invitation.',
      APPROVED: '',
    };
    return {
      restricted: true,
      status: elig.consentStatus,
      message: messages[elig.consentStatus],
    };
  }

  function buildStudentStatusPayload(studentUid: string) {
    expireStaleInvitations();
    const eligibility = store.eligibilities[studentUid] || null;
    const activeRequest = findLatestRequestForStudent(studentUid);
    const latestInvite = findLatestInviteForStudent(studentUid);
    const history = store.records
      .filter((r) => r.studentUid === studentUid)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 30);

    const kycConfigured = Boolean(
      safeString(process.env.GUARDIAN_KYC_PROVIDER, 80) &&
        safeString(process.env.GUARDIAN_KYC_API_URL, 300) &&
        safeString(process.env.GUARDIAN_KYC_API_KEY, 300),
    );
    const emailConfigured = Boolean(
      safeString(process.env.TRANSACTIONAL_EMAIL_PROVIDER, 40) &&
        safeString(process.env.EMAIL_API_URL, 300) &&
        safeString(process.env.EMAIL_API_KEY, 300) &&
        safeString(process.env.EMAIL_FROM_ADDRESS, 160),
    );

    const restriction = isStudentRestricted(studentUid);

    return {
      dpdpNoticeVersion: DPDP_NOTICE_VERSION,
      dpdpCommencementNotice:
        'Designed around India’s DPDP Act, 2023 (Section 9) and DPDP Rules, 2025 (Rule 10; primary child-consent obligations scheduled for commencement by 13 May 2027). Legal review by qualified Indian counsel is required before claiming formal compliance.',
      eligibility,
      consentStatus: eligibility ? eligibility.consentStatus : 'UNVERIFIED',
      isRestricted: restriction.restricted,
      restrictedReason: restriction.message || null,
      activeRequest,
      latestInvite: latestInvite
        ? {
            inviteId: latestInvite.inviteId,
            requestId: latestInvite.requestId,
            guardianEmailMasked: latestInvite.guardianEmailMasked,
            guardianNameHint: latestInvite.guardianNameHint,
            relationship: latestInvite.relationship,
            status: latestInvite.status,
            emailDeliveryStatus: latestInvite.emailDeliveryStatus,
            expiresAt: latestInvite.expiresAt,
            createdAt: latestInvite.createdAt,
            resentCount: latestInvite.resentCount,
          }
        : null,
      history,
      providers: {
        guardianKycConfigured: kycConfigured,
        guardianKycProvider: kycConfigured ? safeString(process.env.GUARDIAN_KYC_PROVIDER, 80) : null,
        emailDeliveryConfigured: emailConfigured,
      },
      prohibitedMinorPurposes: PROHIBITED_MINOR_PURPOSES,
      permittedCorePurposes: CONSENT_PURPOSES,
    };
  }

  /**
   * Backend enforcement middleware mounted on `/api/ai/*`.
   * - Allows guests / unauthenticated calls / adults / approved minors.
   * - Blocks authenticated minor accounts whose consent status is PENDING, REJECTED, WITHDRAWN, or EXPIRED.
   */
  const enforceConsentAccess: express.RequestHandler = async (req, res, next) => {
    try {
      const authHeader = safeString(req.get('authorization'), 4096);
      if (!authHeader.startsWith('Bearer ')) {
        next();
        return;
      }
      const actor = await extractBearerActor(req);
      if (!actor) {
        next();
        return;
      }
      const check = isStudentRestricted(actor.uid);
      if (check.restricted) {
        appendAudit({
          eventType: 'CONSENT_ACCESS_BLOCKED',
          actorUidHash: actorHash(actor.uid),
          actorRole: 'student',
          subjectUidHash: actorHash(actor.uid),
          outcome: 'blocked',
          detail: `Blocked ${req.method} ${req.originalUrl.split('?')[0]} due to consent status ${check.status}.`,
        });
        persistStore();
        res.status(403).json({
          code: 'PARENTAL_CONSENT_REQUIRED',
          status: check.status,
          error:
            check.message ||
            'Restricted AI processing is paused until verifiable parent or legal guardian consent is approved.',
        });
        return;
      }
      next();
    } catch {
      next();
    }
  };

  function registerRoutes(app: express.Express): void {
    // Protect state-changing consent endpoints against cross-origin CSRF
    app.use('/api/consent', (req, res, next) => {
      if (req.method === 'POST' && !isSameOriginOrAllowed(req)) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      next();
    });

    // 1. Current user consent & eligibility status
    app.get('/api/consent/status', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      res.json(buildStudentStatusPayload(actor.uid));
    });

    // 2. Server-side age eligibility evaluation (DOB minimized immediately)
    app.post('/api/consent/check-age-eligibility', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`age:${actor.uid}`, 12, 60_000)) {
        res.status(429).json({ error: 'Too many age eligibility attempts. Please wait a minute.' });
        return;
      }

      const dobRaw = safeString(req.body?.dateOfBirth, 20);
      const calc = calculateServerAge(dobRaw, nowFn());
      if (!calc.valid || !calc.birthYear || !calc.birthMonth || !calc.ageBand) {
        res.status(400).json({ error: calc.error || 'Invalid date of birth.' });
        return;
      }

      const ts = nowIso();
      const existing = store.eligibilities[actor.uid];
      const nextConsentStatus: ConsentStatus = !calc.isMinor
        ? 'NOT_REQUIRED'
        : existing && existing.isMinor && existing.consentStatus === 'APPROVED'
          ? 'APPROVED'
          : existing && existing.isMinor && existing.consentStatus === 'WITHDRAWN'
            ? 'WITHDRAWN'
            : 'PENDING';

      const elig: ConsentEligibilityRecord = {
        userId: actor.uid,
        birthYear: calc.birthYear,
        birthMonth: calc.birthMonth,
        ageBand: calc.ageBand,
        isMinor: Boolean(calc.isMinor),
        dobDigest: hmacDigest(hmacSecret, `dob:${actor.uid}:${dobRaw}`),
        consentStatus: nextConsentStatus,
        dpdpNoticeVersion: DPDP_NOTICE_VERSION,
        screeningStatus: existing?.screeningStatus || 'not_started',
        screeningEstimate: existing?.screeningEstimate,
        screeningCompletedAt: existing?.screeningCompletedAt,
        restrictedReason: calc.isMinor
          ? nextConsentStatus === 'APPROVED'
            ? undefined
            : 'Verifiable parent or legal guardian consent is required for users under 18.'
          : undefined,
        deletionWorkflowStatus: existing?.deletionWorkflowStatus || 'none',
        createdAt: existing?.createdAt || ts,
        updatedAt: ts,
      };
      store.eligibilities[actor.uid] = elig;

      if (calc.isMinor && !findLatestRequestForStudent(actor.uid)) {
        const requestId = `creq_${crypto.randomBytes(8).toString('hex')}`;
        const reqRecord: ConsentRequestRecord = {
          requestId,
          studentUid: actor.uid,
          studentDisplayName: safeString(req.body?.studentDisplayName || actor.displayName || 'Student', 80),
          status: 'PENDING',
          purposes: [...CONSENT_PURPOSES],
          noticeVersion: DPDP_NOTICE_VERSION,
          verificationMethod: 'pending_external_provider',
          verificationOutcome: 'NOT_STARTED',
          createdAt: ts,
          updatedAt: ts,
        };
        store.requests[requestId] = reqRecord;
        appendHistory({
          requestId,
          studentUid: actor.uid,
          action: 'PENDING',
          verificationMethod: 'pending_external_provider',
          verificationOutcome: 'NOT_STARTED',
          noticeVersion: DPDP_NOTICE_VERSION,
          note: 'Server identified learner as under 18 from Date of Birth. Restricted processing paused pending verifiable guardian consent.',
        });
      }

      appendAudit({
        eventType: 'AGE_ELIGIBILITY_EVALUATED',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'student',
        subjectUidHash: actorHash(actor.uid),
        outcome: 'success',
        detail: `Server evaluated age band ${calc.ageBand}; consentStatus=${nextConsentStatus}. Full DOB discarded.`,
      });
      persistStore();

      res.json({
        eligibility: elig,
        exactAge: calc.exactAge,
        consentStatus: nextConsentStatus,
        isMinor: Boolean(calc.isMinor),
        status: buildStudentStatusPayload(actor.uid),
      });
    });

    // 3. Create secure single-use expiring guardian invitation
    app.post('/api/consent/invitations', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const ip = getClientIp(req);
      if (!checkRateLimit(`inv:${actor.uid}`, 10, 60_000) || !checkRateLimit(`invip:${ip}`, 20, 60_000)) {
        res.status(429).json({ error: 'Too many invitation requests. Please wait a minute.' });
        return;
      }

      const elig = store.eligibilities[actor.uid];
      if (!elig) {
        res.status(400).json({
          error: 'Please submit your Date of Birth for server-side age verification before inviting a guardian.',
        });
        return;
      }
      if (!elig.isMinor) {
        res.status(400).json({ error: 'Guardian consent is not required for adult (18+) accounts.' });
        return;
      }

      const guardianEmail = safeString(req.body?.guardianEmail, 200).toLowerCase();
      const guardianName = safeString(req.body?.guardianName, 100);
      const relationship: 'Parent' | 'Legal Guardian' =
        req.body?.relationship === 'Legal Guardian' ? 'Legal Guardian' : 'Parent';
      const studentDisplayName = safeString(req.body?.studentDisplayName || actor.displayName || 'Student', 80);

      if (!isValidEmail(guardianEmail)) {
        res.status(400).json({ error: 'Please enter a valid parent or legal guardian email address.' });
        return;
      }
      if (actor.email && guardianEmail === actor.email.toLowerCase()) {
        res.status(400).json({
          error: 'Guardian email must be different from the student account email.',
        });
        return;
      }

      expireStaleInvitations();
      const ts = nowIso();
      const expiresAt = new Date(nowFn() + INVITE_TTL_MS).toISOString();

      // Revoke any prior pending invitations for this student
      for (const old of Object.values(store.invitations)) {
        if (old.studentUid === actor.uid && old.status === 'PENDING') {
          old.status = 'REVOKED';
          old.updatedAt = ts;
        }
      }

      let activeReq = findLatestRequestForStudent(actor.uid);
      if (!activeReq || activeReq.status === 'REJECTED' || activeReq.status === 'WITHDRAWN' || activeReq.status === 'EXPIRED') {
        const requestId = `creq_${crypto.randomBytes(8).toString('hex')}`;
        activeReq = {
          requestId,
          studentUid: actor.uid,
          studentDisplayName,
          guardianEmailMasked: maskEmail(guardianEmail),
          relationship,
          status: 'PENDING',
          purposes: [...CONSENT_PURPOSES],
          noticeVersion: DPDP_NOTICE_VERSION,
          verificationMethod: 'pending_external_provider',
          verificationOutcome: 'NOT_STARTED',
          createdAt: ts,
          updatedAt: ts,
        };
        store.requests[requestId] = activeReq;
      } else {
        activeReq.guardianEmailMasked = maskEmail(guardianEmail);
        activeReq.relationship = relationship;
        activeReq.studentDisplayName = studentDisplayName;
        activeReq.updatedAt = ts;
      }

      // IMPORTANT: Sending an invite NEVER grants access or sets APPROVED!
      elig.consentStatus = activeReq.status === 'APPROVED' ? 'APPROVED' : 'PENDING';
      elig.updatedAt = ts;

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256Hex(rawToken);
      const inviteId = `ginv_${crypto.randomBytes(8).toString('hex')}`;
      const portalUrl = `${resolvePortalBaseUrl(req)}/?guardian_portal=1&token=${rawToken}`;

      const emailDeliveryStatus = await sendInviteEmail({
        to: guardianEmail,
        studentDisplayName,
        guardianName,
        portalUrl,
        expiresAt,
      });

      const inviteRecord: GuardianInvitationRecord = {
        inviteId,
        requestId: activeReq.requestId,
        studentUid: actor.uid,
        studentDisplayName,
        guardianEmailMasked: maskEmail(guardianEmail),
        guardianEmailHash: hmacDigest(hmacSecret, `gemail:${guardianEmail}`),
        guardianNameHint: guardianName || relationship,
        relationship,
        tokenHash,
        status: 'PENDING',
        emailDeliveryStatus,
        createdAt: ts,
        expiresAt,
        resentCount: 0,
        updatedAt: ts,
      };
      store.invitations[inviteId] = inviteRecord;

      appendHistory({
        requestId: activeReq.requestId,
        studentUid: actor.uid,
        action: 'INVITE_SENT',
        verificationMethod: 'invite_link_only_not_identity_proof',
        verificationOutcome: 'NOT_STARTED',
        noticeVersion: DPDP_NOTICE_VERSION,
        note:
          emailDeliveryStatus === 'sent'
            ? `Guardian invitation email sent to ${maskEmail(guardianEmail)}. Access remains restricted until verification and approval.`
            : `Invitation link created for ${maskEmail(guardianEmail)} (email delivery provider not configured — share link directly). Access remains restricted.`,
      });

      appendAudit({
        eventType: 'INVITATION_CREATED',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'student',
        subjectUidHash: actorHash(actor.uid),
        requestId: activeReq.requestId,
        outcome: emailDeliveryStatus === 'sent' ? 'success' : 'provider_not_configured',
        detail: `Invitation created (email=${emailDeliveryStatus}); consent stays PENDING.`,
      });
      persistStore();

      res.status(201).json({
        inviteId,
        requestId: activeReq.requestId,
        portalUrl, // Returned once only to the authenticated student so they can copy/share if email provider is unconfigured
        expiresAt,
        guardianEmailMasked: inviteRecord.guardianEmailMasked,
        emailDeliveryStatus,
        message:
          emailDeliveryStatus === 'sent'
            ? `Invitation sent to ${inviteRecord.guardianEmailMasked}. Restricted processing remains paused until verified approval.`
            : 'Email provider is not configured on this server, so no email was sent automatically. Copy and share this secure expiring link directly with your parent or legal guardian.',
        status: buildStudentStatusPayload(actor.uid),
      });
    });

    // 4. Resend / rotate expired or pending invitation (single-use fresh token)
    app.post('/api/consent/invitations/resend', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`resend:${actor.uid}`, 6, 60_000)) {
        res.status(429).json({ error: 'Too many resend requests. Please wait a minute.' });
        return;
      }

      const inviteId = safeString(req.body?.inviteId, 80);
      const oldInvite = store.invitations[inviteId];
      if (!oldInvite || oldInvite.studentUid !== actor.uid) {
        appendAudit({
          eventType: 'UNAUTHORIZED_ACCESS_DENIED',
          actorUidHash: actorHash(actor.uid),
          actorRole: 'student',
          outcome: 'blocked',
          detail: 'Attempted to resend missing or unauthorized invitation.',
        });
        persistStore();
        res.status(404).json({ error: 'Invitation not found.' });
        return;
      }

      const guardianEmail = safeString(req.body?.guardianEmail, 200).toLowerCase();
      if (!isValidEmail(guardianEmail)) {
        res.status(400).json({ error: 'Please re-enter the guardian email address to rotate the invitation securely.' });
        return;
      }

      const ts = nowIso();
      oldInvite.status = 'REVOKED';
      oldInvite.updatedAt = ts;

      const rawToken = crypto.randomBytes(32).toString('hex');
      const newInviteId = `ginv_${crypto.randomBytes(8).toString('hex')}`;
      const expiresAt = new Date(nowFn() + INVITE_TTL_MS).toISOString();
      const portalUrl = `${resolvePortalBaseUrl(req)}/?guardian_portal=1&token=${rawToken}`;

      const emailDeliveryStatus = await sendInviteEmail({
        to: guardianEmail,
        studentDisplayName: oldInvite.studentDisplayName,
        guardianName: oldInvite.guardianNameHint,
        portalUrl,
        expiresAt,
      });

      const nextInvite: GuardianInvitationRecord = {
        ...oldInvite,
        inviteId: newInviteId,
        tokenHash: sha256Hex(rawToken),
        guardianEmailMasked: maskEmail(guardianEmail),
        guardianEmailHash: hmacDigest(hmacSecret, `gemail:${guardianEmail}`),
        status: 'PENDING',
        emailDeliveryStatus,
        createdAt: ts,
        expiresAt,
        usedAt: undefined,
        resentCount: oldInvite.resentCount + 1,
        updatedAt: ts,
      };
      store.invitations[newInviteId] = nextInvite;

      const reqRec = store.requests[oldInvite.requestId];
      if (reqRec && reqRec.status === 'EXPIRED') {
        reqRec.status = 'PENDING';
        reqRec.updatedAt = ts;
        const elig = store.eligibilities[actor.uid];
        if (elig) {
          elig.consentStatus = 'PENDING';
          elig.updatedAt = ts;
        }
      }

      appendHistory({
        requestId: oldInvite.requestId,
        studentUid: actor.uid,
        action: 'INVITE_RESENT',
        verificationMethod: 'invite_link_only_not_identity_proof',
        verificationOutcome: 'NOT_STARTED',
        noticeVersion: DPDP_NOTICE_VERSION,
        note: `Invitation token rotated and renewed (email=${emailDeliveryStatus}).`,
      });
      appendAudit({
        eventType: 'INVITATION_RESENT',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'student',
        subjectUidHash: actorHash(actor.uid),
        requestId: oldInvite.requestId,
        outcome: emailDeliveryStatus === 'sent' ? 'success' : 'provider_not_configured',
        detail: `Invitation rotated (#${nextInvite.resentCount}).`,
      });
      persistStore();

      res.json({
        inviteId: newInviteId,
        portalUrl,
        expiresAt,
        emailDeliveryStatus,
        status: buildStudentStatusPayload(actor.uid),
      });
    });

    // 5. Validate invitation token (public preview — zero sensitive PII returned)
    app.get('/api/consent/invitations/validate', (req, res) => {
      const ip = getClientIp(req);
      if (!checkRateLimit(`val:${ip}`, 30, 60_000)) {
        res.status(429).json({ error: 'Too many validation requests. Please wait a minute.' });
        return;
      }
      expireStaleInvitations();
      const rawToken = safeString(req.query.token, 128);
      if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
        res.status(400).json({ valid: false, status: 'INVALID', error: 'Invalid invitation link format.' });
        return;
      }

      const tokenHash = sha256Hex(rawToken);
      const match = Object.values(store.invitations).find((inv) =>
        timingSafeHexEqual(inv.tokenHash, tokenHash),
      );
      if (!match) {
        res.status(404).json({ valid: false, status: 'NOT_FOUND', error: 'Invitation link not found or no longer valid.' });
        return;
      }

      if (match.status === 'EXPIRED' || Date.parse(match.expiresAt) <= nowFn()) {
        res.status(410).json({ valid: false, status: 'EXPIRED', error: 'This invitation link has expired. Ask the student to resend a fresh link.' });
        return;
      }
      if (match.status === 'REVOKED' || match.status === 'USED') {
        res.status(409).json({ valid: false, status: match.status, error: 'This single-use invitation link has already been used or replaced.' });
        return;
      }

      const reqRec = store.requests[match.requestId];
      appendAudit({
        eventType: 'INVITATION_VALIDATED',
        actorUidHash: 'anonymous_preview',
        actorRole: 'guardian',
        subjectUidHash: actorHash(match.studentUid),
        requestId: match.requestId,
        outcome: 'success',
        detail: 'Invitation preview validated.',
      });
      persistStore();

      res.json({
        valid: true,
        inviteId: match.inviteId,
        requestId: match.requestId,
        studentDisplayName: match.studentDisplayName,
        relationship: match.relationship,
        guardianEmailMasked: match.guardianEmailMasked,
        expiresAt: match.expiresAt,
        noticeVersion: DPDP_NOTICE_VERSION,
        purposes: reqRec?.purposes || [...CONSENT_PURPOSES],
        prohibitedMinorPurposes: PROHIBITED_MINOR_PURPOSES,
        verificationOutcome: reqRec?.verificationOutcome || 'NOT_STARTED',
      });
    });

    // 6. Claim invitation link & fetch Guardian Portal (supports multiple students linked to one guardian!)
    app.get('/api/consent/guardian/portal', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Please sign in as the parent or legal guardian to open the portal.' });
        return;
      }

      expireStaleInvitations();
      const rawToken = safeString(req.query.token, 128);
      let newlyLinkedMessage: string | null = null;

      if (rawToken) {
        if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
          res.status(400).json({ error: 'Invalid invitation link format.' });
          return;
        }
        const tokenHash = sha256Hex(rawToken);
        const inv = Object.values(store.invitations).find((i) =>
          timingSafeHexEqual(i.tokenHash, tokenHash),
        );
        if (!inv) {
          res.status(404).json({ error: 'Invitation link not found.' });
          return;
        }
        if (inv.studentUid === actor.uid) {
          res.status(403).json({
            error: 'A student account cannot link as its own parent or legal guardian.',
          });
          return;
        }
        if (inv.status === 'EXPIRED' || Date.parse(inv.expiresAt) <= nowFn()) {
          res.status(410).json({ error: 'This invitation link has expired. Ask the student to resend a new link.' });
          return;
        }
        if (inv.status === 'REVOKED') {
          res.status(409).json({ error: 'This invitation link was replaced by a newer invitation.' });
          return;
        }

        const linkKey = `${actor.uid}__${inv.studentUid}`;
        if (!store.guardianLinks[linkKey]) {
          if (inv.status === 'USED') {
            res.status(409).json({ error: 'This single-use invitation link has already been claimed by another account.' });
            return;
          }
          const ts = nowIso();
          store.guardianLinks[linkKey] = {
            linkId: linkKey,
            guardianUid: actor.uid,
            studentUid: inv.studentUid,
            studentDisplayName: inv.studentDisplayName,
            relationship: inv.relationship,
            status: 'active',
            createdAt: ts,
            updatedAt: ts,
          };
          inv.status = 'USED';
          inv.usedAt = ts;
          inv.updatedAt = ts;

          const reqRec = store.requests[inv.requestId];
          if (reqRec) {
            reqRec.guardianUid = actor.uid;
            reqRec.updatedAt = ts;
          }
          newlyLinkedMessage = `Linked to student ${inv.studentDisplayName}. Identity verification is required before approval can be finalized.`;
          appendAudit({
            eventType: 'GUARDIAN_LINKED',
            actorUidHash: actorHash(actor.uid),
            actorRole: 'guardian',
            subjectUidHash: actorHash(inv.studentUid),
            requestId: inv.requestId,
            outcome: 'success',
            detail: 'Single-use invitation consumed; guardian linked to student.',
          });
          persistStore();
        }
      }

      const links = Object.values(store.guardianLinks).filter(
        (l) => l.guardianUid === actor.uid && l.status === 'active',
      );

      const students = links.map((link) => {
        const elig = store.eligibilities[link.studentUid] || null;
        const activeRequest = findLatestRequestForStudent(link.studentUid);
        const history = store.records
          .filter((r) => r.studentUid === link.studentUid)
          .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
          .slice(0, 25);

        return {
          studentUid: link.studentUid,
          studentDisplayName: link.studentDisplayName,
          relationship: link.relationship,
          linkedAt: link.createdAt,
          ageBand: elig?.ageBand || 'unknown',
          consentStatus: elig?.consentStatus || 'PENDING',
          activeRequest,
          history,
        };
      });

      const kycConfigured = Boolean(
        safeString(process.env.GUARDIAN_KYC_PROVIDER, 80) &&
          safeString(process.env.GUARDIAN_KYC_API_URL, 300) &&
          safeString(process.env.GUARDIAN_KYC_API_KEY, 300),
      );

      res.json({
        guardianUid: actor.uid,
        guardianEmailMasked: actor.email ? maskEmail(actor.email) : 'signed-in-account',
        newlyLinkedMessage,
        dpdpNoticeVersion: DPDP_NOTICE_VERSION,
        kycProviderConfigured: kycConfigured,
        kycProviderName: kycConfigured ? safeString(process.env.GUARDIAN_KYC_PROVIDER, 80) : null,
        dataPurposes: CONSENT_PURPOSES,
        prohibitedMinorPurposes: PROHIBITED_MINOR_PURPOSES,
        students,
      });
    });

    // 7. Guardian identity & age verification (honestly reports PROVIDER_NOT_CONFIGURED — never fakes proof!)
    app.post('/api/consent/guardian/verify', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`gver:${actor.uid}`, 10, 60_000)) {
        res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
        return;
      }

      const requestId = safeString(req.body?.requestId, 80);
      const reqRec = store.requests[requestId];
      if (!reqRec) {
        res.status(404).json({ error: 'Consent request not found.' });
        return;
      }
      const link = store.guardianLinks[`${actor.uid}__${reqRec.studentUid}`];
      if (!link || link.status !== 'active') {
        appendAudit({
          eventType: 'UNAUTHORIZED_ACCESS_DENIED',
          actorUidHash: actorHash(actor.uid),
          actorRole: 'guardian',
          subjectUidHash: actorHash(reqRec.studentUid),
          requestId,
          outcome: 'blocked',
          detail: 'Unlinked account attempted guardian verification.',
        });
        persistStore();
        res.status(403).json({ error: 'You are not linked as a guardian for this student account.' });
        return;
      }

      const providerAssertion = safeString(req.body?.providerAssertion, 1024) || undefined;
      const result = await externalKycVerify({
        guardianUid: actor.uid,
        guardianEmail: actor.email || 'unknown',
        relationship: link.relationship,
        providerAssertion,
      });

      const ts = nowIso();
      reqRec.guardianUid = actor.uid;
      reqRec.verificationProvider = result.provider;
      reqRec.verificationRef = result.referenceId;
      reqRec.verificationNote = result.note;
      reqRec.verificationMethod = result.configured
        ? `external_provider:${result.provider}`
        : 'provider_not_configured';
      reqRec.verificationOutcome = !result.configured
        ? 'PROVIDER_NOT_CONFIGURED'
        : result.verified
          ? 'VERIFIED_ADULT_GUARDIAN'
          : 'FAILED';
      reqRec.updatedAt = ts;

      appendHistory({
        requestId,
        studentUid: reqRec.studentUid,
        guardianUid: actor.uid,
        action: 'VERIFICATION_ATTEMPTED',
        verificationMethod: reqRec.verificationMethod,
        verificationOutcome: reqRec.verificationOutcome,
        noticeVersion: DPDP_NOTICE_VERSION,
        note: result.note,
      });
      appendAudit({
        eventType: 'GUARDIAN_VERIFICATION_ATTEMPTED',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'guardian',
        subjectUidHash: actorHash(reqRec.studentUid),
        requestId,
        outcome: !result.configured
          ? 'provider_not_configured'
          : result.verified
            ? 'success'
            : 'failed',
        detail: `Verification outcome: ${reqRec.verificationOutcome}.`,
      });
      persistStore();

      res.json({
        configured: result.configured,
        verified: result.verified,
        verificationOutcome: reqRec.verificationOutcome,
        provider: result.provider,
        note: result.note,
        request: reqRec,
      });
    });

    // 8. Guardian consent decision (APPROVED strictly requires VERIFIED_ADULT_GUARDIAN!)
    app.post('/api/consent/guardian/decision', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const requestId = safeString(req.body?.requestId, 80);
      const decision = safeString(req.body?.decision, 20).toUpperCase();
      const reason = safeString(req.body?.reason, 400);

      if (decision !== 'APPROVED' && decision !== 'REJECTED') {
        res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
        return;
      }

      const reqRec = store.requests[requestId];
      if (!reqRec) {
        res.status(404).json({ error: 'Consent request not found.' });
        return;
      }
      const link = store.guardianLinks[`${actor.uid}__${reqRec.studentUid}`];
      if (!link || link.status !== 'active') {
        appendAudit({
          eventType: 'UNAUTHORIZED_ACCESS_DENIED',
          actorUidHash: actorHash(actor.uid),
          actorRole: 'guardian',
          subjectUidHash: actorHash(reqRec.studentUid),
          requestId,
          outcome: 'blocked',
          detail: 'Unlinked account attempted to submit guardian decision.',
        });
        persistStore();
        res.status(403).json({ error: 'You are not authorized to act on this consent request.' });
        return;
      }

      if (decision === 'APPROVED' && reqRec.verificationOutcome !== 'VERIFIED_ADULT_GUARDIAN') {
        appendAudit({
          eventType: 'UNAUTHORIZED_ACCESS_DENIED',
          actorUidHash: actorHash(actor.uid),
          actorRole: 'guardian',
          subjectUidHash: actorHash(reqRec.studentUid),
          requestId,
          outcome: 'blocked',
          detail: `Approval blocked because verificationOutcome is ${reqRec.verificationOutcome}.`,
        });
        persistStore();
        res.status(403).json({
          code: 'GUARDIAN_VERIFICATION_REQUIRED',
          verificationOutcome: reqRec.verificationOutcome,
          error:
            'Consent cannot be approved until an approved verifiable parent identity and adult age provider confirms verification. Email OTP or self-declaration is not sufficient proof. Consent remains PENDING.',
        });
        return;
      }

      const ts = nowIso();
      reqRec.status = decision;
      reqRec.guardianUid = actor.uid;
      reqRec.decisionAt = ts;
      reqRec.updatedAt = ts;
      if (decision === 'REJECTED' && reason) {
        reqRec.rejectionReason = reason;
      }

      const elig = store.eligibilities[reqRec.studentUid];
      if (elig) {
        elig.consentStatus = decision;
        elig.restrictedReason =
          decision === 'APPROVED'
            ? undefined
            : 'Parent or legal guardian declined consent for this minor account.';
        elig.updatedAt = ts;
      }

      appendHistory({
        requestId,
        studentUid: reqRec.studentUid,
        guardianUid: actor.uid,
        action: decision,
        verificationMethod: reqRec.verificationMethod,
        verificationOutcome: reqRec.verificationOutcome,
        noticeVersion: DPDP_NOTICE_VERSION,
        note:
          decision === 'APPROVED'
            ? 'Verifiable parent/guardian consent approved.'
            : reason || 'Parent/guardian rejected consent request. Access remains restricted.',
      });
      appendAudit({
        eventType: decision === 'APPROVED' ? 'CONSENT_APPROVED' : 'CONSENT_REJECTED',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'guardian',
        subjectUidHash: actorHash(reqRec.studentUid),
        requestId,
        outcome: 'success',
        detail: `Guardian set consent status to ${decision}.`,
      });
      persistStore();

      res.json({ ok: true, status: decision, request: reqRec });
    });

    // 9. Immediate consent withdrawal & deletion workflow trigger
    app.post('/api/consent/guardian/withdraw', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const requestId = safeString(req.body?.requestId, 80);
      const reason = safeString(req.body?.reason, 400) || 'Consent withdrawn by parent or legal guardian.';
      const reqRec = store.requests[requestId];
      if (!reqRec) {
        res.status(404).json({ error: 'Consent request not found.' });
        return;
      }

      const link = store.guardianLinks[`${actor.uid}__${reqRec.studentUid}`];
      const isStudentOwner = reqRec.studentUid === actor.uid;
      if (!isStudentOwner && (!link || link.status !== 'active')) {
        res.status(403).json({ error: 'Not authorized to withdraw this consent record.' });
        return;
      }

      const ts = nowIso();
      reqRec.status = 'WITHDRAWN';
      reqRec.withdrawnAt = ts;
      reqRec.updatedAt = ts;

      const elig = store.eligibilities[reqRec.studentUid];
      if (elig) {
        elig.consentStatus = 'WITHDRAWN';
        elig.deletionWorkflowStatus = 'requested_on_withdrawal';
        elig.restrictedReason =
          'Consent was withdrawn. Restricted processing stopped immediately and data deletion review has been initiated.';
        elig.updatedAt = ts;
      }

      appendHistory({
        requestId,
        studentUid: reqRec.studentUid,
        guardianUid: isStudentOwner ? reqRec.guardianUid : actor.uid,
        action: 'WITHDRAWN',
        verificationMethod: reqRec.verificationMethod,
        verificationOutcome: reqRec.verificationOutcome,
        noticeVersion: DPDP_NOTICE_VERSION,
        note: `${reason} Restricted processing halted immediately.`,
      });
      appendHistory({
        requestId,
        studentUid: reqRec.studentUid,
        guardianUid: isStudentOwner ? reqRec.guardianUid : actor.uid,
        action: 'DELETION_REQUESTED',
        verificationMethod: 'system_withdrawal_workflow',
        verificationOutcome: reqRec.verificationOutcome,
        noticeVersion: DPDP_NOTICE_VERSION,
        note: 'Retention & deletion workflow triggered automatically upon consent withdrawal.',
      });
      appendAudit({
        eventType: 'CONSENT_WITHDRAWN',
        actorUidHash: actorHash(actor.uid),
        actorRole: isStudentOwner ? 'student' : 'guardian',
        subjectUidHash: actorHash(reqRec.studentUid),
        requestId,
        outcome: 'success',
        detail: 'Consent withdrawn; processing immediately restricted and deletion workflow flagged.',
      });
      persistStore();

      res.json({
        ok: true,
        status: 'WITHDRAWN',
        deletionWorkflowStatus: 'requested_on_withdrawal',
        request: reqRec,
      });
    });

    // 10. Admin overview (strictly admin-gated; ZERO guardian ID docs or unnecessary PII!)
    app.get('/api/consent/admin/overview', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor || !actor.isAdmin) {
        if (actor) {
          appendAudit({
            eventType: 'UNAUTHORIZED_ACCESS_DENIED',
            actorUidHash: actorHash(actor.uid),
            actorRole: 'student',
            outcome: 'blocked',
            detail: 'Non-admin attempted to read consent admin overview.',
          });
          persistStore();
        }
        res.status(403).json({ error: 'Administrator privileges required.' });
        return;
      }

      expireStaleInvitations();
      const requestsList = Object.values(store.requests);
      const eligList = Object.values(store.eligibilities);
      const counts = {
        totalRequests: requestsList.length,
        pendingVerification: requestsList.filter(
          (r) =>
            r.status === 'PENDING' &&
            r.verificationOutcome !== 'VERIFIED_ADULT_GUARDIAN',
        ).length,
        pendingConsent: requestsList.filter((r) => r.status === 'PENDING').length,
        approved: requestsList.filter((r) => r.status === 'APPROVED').length,
        rejected: requestsList.filter((r) => r.status === 'REJECTED').length,
        withdrawn: requestsList.filter((r) => r.status === 'WITHDRAWN').length,
        expired: requestsList.filter((r) => r.status === 'EXPIRED').length,
        notRequiredAdults: eligList.filter((e) => e.consentStatus === 'NOT_REQUIRED').length,
        withdrawalDeletionsQueued: eligList.filter(
          (e) => e.deletionWorkflowStatus === 'requested_on_withdrawal',
        ).length,
      };

      const minimizedAuditLogs = store.auditLogs
        .slice(-100)
        .reverse()
        .map((log) => ({
          logId: log.logId,
          timestamp: log.timestamp,
          eventType: log.eventType,
          actorRole: log.actorRole,
          outcome: log.outcome,
          detail: log.detail,
        }));

      res.json({
        generatedAt: nowIso(),
        dpdpNoticeVersion: DPDP_NOTICE_VERSION,
        counts,
        auditLogs: minimizedAuditLogs,
        privacyGuarantee:
          'No guardian emails, identity documents, Aadhaar numbers, raw DOBs, or biometric frames are exposed in this dashboard.',
      });
    });

    // 11. Ephemeral AI Camera Age Screening (RAM only — NEVER stores images or biometrics!)
    app.post('/api/consent/camera-screening/analyze', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!checkRateLimit(`cam:${actor.uid}`, 8, 60_000)) {
        res.status(429).json({ error: 'Too many screening attempts. Please retry shortly or use Date of Birth.' });
        return;
      }

      const rawImage = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const mimeType = safeString(req.body?.mimeType, 40) || 'image/jpeg';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        res.status(400).json({ error: 'Unsupported frame format. Use JPEG, PNG, or WebP.' });
        return;
      }
      const cleanBase64 = rawImage.replace(/^data:image\/(?:jpeg|png|webp);base64,/i, '');
      if (!cleanBase64 || cleanBase64.length > 2_000_000) {
        res.status(400).json({ error: 'Frame size is invalid or exceeds limit.' });
        return;
      }

      try {
        const result = await cameraAnalyzeFn(cleanBase64, mimeType);
        res.json({
          estimate: result.estimate,
          lightingOk: result.lightingOk,
          confidenceNote: result.confidenceNote,
          isVerifiedAge: false,
          biometricDataRetained: false,
          frameDiscardedImmediately: true,
          providerUsed: result.providerUsed,
        });
      } catch {
        res.status(200).json({
          estimate: 'uncertain_range',
          lightingOk: true,
          confidenceNote:
            'Optional camera screening service is unavailable right now. No image was stored. Continue by entering your Date of Birth.',
          isVerifiedAge: false,
          biometricDataRetained: false,
          frameDiscardedImmediately: true,
          providerUsed: 'unavailable',
        });
      }
    });

    // 12. Record that camera screening was completed / skipped so returning users are NOT repeatedly prompted
    app.post('/api/consent/camera-screening/record', async (req, res) => {
      const actor = await extractBearerActor(req);
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const allowed: ScreeningStatus[] = [
        'completed_likely_minor',
        'completed_uncertain',
        'completed_likely_adult',
        'skipped_to_dob',
        'camera_unavailable',
        'provider_unavailable',
      ];
      const status = safeString(req.body?.screeningStatus, 40) as ScreeningStatus;
      if (!allowed.includes(status)) {
        res.status(400).json({ error: 'Invalid screening status.' });
        return;
      }
      const ts = nowIso();
      const existing = store.eligibilities[actor.uid];
      if (existing) {
        existing.screeningStatus = status;
        existing.screeningCompletedAt = ts;
        existing.screeningEstimate = safeString(req.body?.estimate, 40) || undefined;
        existing.updatedAt = ts;
      } else {
        // Minimal placeholder until DOB is confirmed — does NOT mark adult/approved!
        store.eligibilities[actor.uid] = {
          userId: actor.uid,
          birthYear: 0,
          birthMonth: 0,
          ageBand: 'under_13', // conservative default until DOB verified on server
          isMinor: true,
          dobDigest: '',
          consentStatus: 'PENDING',
          dpdpNoticeVersion: DPDP_NOTICE_VERSION,
          screeningStatus: status,
          screeningEstimate: safeString(req.body?.estimate, 40) || undefined,
          screeningCompletedAt: ts,
          restrictedReason: 'Date of birth confirmation pending.',
          deletionWorkflowStatus: 'none',
          createdAt: ts,
          updatedAt: ts,
        };
      }
      appendAudit({
        eventType: 'CAMERA_SCREENING_RECORDED',
        actorUidHash: actorHash(actor.uid),
        actorRole: 'student',
        subjectUidHash: actorHash(actor.uid),
        outcome: 'success',
        detail: `Screening step recorded (${status}). Zero image or biometric data retained.`,
      });
      persistStore();

      res.json({ ok: true, screeningStatus: status, completedAt: ts });
    });
  }

  return {
    registerRoutes,
    enforceConsentAccess,
    isStudentRestricted,
    buildStudentStatusPayload,
  };
}

let defaultService: ReturnType<typeof createParentalConsentService> | null = null;

export function getParentalConsentService() {
  if (!defaultService) {
    defaultService = createParentalConsentService();
  }
  return defaultService;
}

let routesMounted = false;

export function registerParentalConsentRoutes(app: express.Express): void {
  if (routesMounted) return;
  routesMounted = true;
  const service = getParentalConsentService();
  service.registerRoutes(app);
  recordServerEvent('info', 'consent_boot', 'Parent & Guardian Consent Management routes mounted.');
}
