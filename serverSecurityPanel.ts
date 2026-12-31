/**
 * SCARVEX LABS / SCARVEX EDU AI — Strictly Admin-Only Security & Command Panel Engine
 *
 * Security guarantees:
 * - Zero hardcoded passwords, secrets, or tokens in source code.
 * - Server-side allowlist verification loaded strictly from env vars:
 *     INITIAL_ADMIN_EMAIL, ADMIN_ALLOWLIST_EMAILS, ADMIN_ALLOWLIST_UIDS
 * - Non-obvious configurable base path via ADMIN_BASE_PATH (never /admin).
 * - Scrypt password hashing + RFC 6238 TOTP MFA + recovery codes.
 * - Short-lived HttpOnly; Secure; SameSite=Strict session cookies (SHA-256 hashed in store).
 * - Automatic 15-minute idle timeout, 2-hour absolute max, and failed-login lockout.
 * - CSRF token validation (session-bound X-CSRF-Token) on all state-changing endpoints.
 * - Generic 404 responses on unauthorized requests (zero route/schema enumeration).
 * - Immutable append-only JSONL audit log with SHA-256 hash chain.
 * - WAF probe-blocking middleware covering all 10 attack vector categories.
 * - XSS-safe string & header sanitization + formula-safe CSV export.
 * - Real telemetry only — ZERO fabricated metrics or fake attacker records.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { getClientIp, isAllowedOrigin } from './serverSecurity.ts';

// ---------------------------------------------------------------------------
// Types & Constants
// ---------------------------------------------------------------------------

export type ProbeCategoryId =
  | 'env_files'
  | 'wordpress_cms'
  | 'shells_backdoors'
  | 'git_ci'
  | 'debug_server_info'
  | 'backups_config'
  | 'cloud_ssh_creds'
  | 'admin_routes'
  | 'encoded_traversal'
  | 'other_suspicious';

export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface ProbeCategoryMeta {
  id: ProbeCategoryId;
  label: string;
  severity: SecuritySeverity;
  samplePattern: string;
}

export const PROBE_CATEGORIES: readonly ProbeCategoryMeta[] = [
  {
    id: 'env_files',
    label: 'Environment files',
    severity: 'critical',
    samplePattern: '/.env, /.env.local, /.env.production',
  },
  {
    id: 'wordpress_cms',
    label: 'WordPress & CMS probes',
    severity: 'medium',
    samplePattern: '/wp-admin, /wp-login.php, /xmlrpc.php',
  },
  {
    id: 'shells_backdoors',
    label: 'Shells & backdoor candidates',
    severity: 'critical',
    samplePattern: '/shell.php, webshell, eval(',
  },
  {
    id: 'git_ci',
    label: 'Git & CI metadata',
    severity: 'high',
    samplePattern: '/.git/, /.github/, /.gitlab-ci.yml',
  },
  {
    id: 'debug_server_info',
    label: 'Debug & server info',
    severity: 'high',
    samplePattern: '/phpinfo, /server-status, /actuator, /debug',
  },
  {
    id: 'backups_config',
    label: 'Backups & configuration',
    severity: 'high',
    samplePattern: '/backup.zip, /config.bak, .sql, dump',
  },
  {
    id: 'cloud_ssh_creds',
    label: 'Cloud & SSH credentials',
    severity: 'critical',
    samplePattern: '/.aws/, id_rsa, credentials.json',
  },
  {
    id: 'admin_routes',
    label: 'Admin & management routes',
    severity: 'high',
    samplePattern: '/admin, /phpmyadmin, /manager, /console',
  },
  {
    id: 'encoded_traversal',
    label: 'Encoded & traversal-like paths',
    severity: 'critical',
    samplePattern: '../, %2e%2e, %00 null-byte injection',
  },
  {
    id: 'other_suspicious',
    label: 'Other suspicious paths',
    severity: 'low',
    samplePattern: '/cgi-bin/, /etc/passwd, .php/.asp scanners',
  },
] as const;

export interface ProbeClassification {
  category: ProbeCategoryId;
  severity: SecuritySeverity;
  matchedPattern: string;
}

export interface SecurityEventRecord {
  id: string;
  timestamp: string;
  ip: string;
  method: string;
  path: string;
  category: ProbeCategoryId | 'blocked_ip' | 'rate_limit' | 'failed_admin_login';
  severity: SecuritySeverity;
  actionTaken: 'monitored' | 'rate_limited' | 'blocked';
  statusCode: number;
  userAgent: string;
  headers: Record<string, string>;
  matchedPattern: string;
}

export interface BlockedIpRecord {
  ip: string;
  reason: string;
  blockedBy: string;
  blockedAt: string;
  expiresAt: string | null;
}

export interface ManagedUserRecord {
  id: string;
  email: string;
  name: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  status: 'active' | 'suspended' | 'banned';
  lastSeenAt: string;
  moderationNote: string;
  updatedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'students' | 'teachers';
  severity: 'info' | 'warning';
  createdBy: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  adminId: string;
  adminEmail: string;
  ip: string;
  action: string;
  targetResource: string;
  outcome: 'success' | 'denied' | 'failed';
  details: Record<string, string | number | boolean>;
  prevHash: string;
  entryHash: string;
}

interface AdminCredentialState {
  email: string;
  uid: string;
  passwordHash: string;
  totpSecret: string;
  totpEnabled: boolean;
  recoveryCodeHashes: string[];
  claimedAt: string;
}

interface AdminSessionRecord {
  tokenHash: string;
  email: string;
  uid: string;
  csrfToken: string;
  mfaVerified: boolean;
  ip: string;
  userAgent: string;
  createdAt: number;
  lastActivityAt: number;
  expiresAt: number;
}

interface LoginAttemptRecord {
  count: number;
  lastFailedAt: number;
  lockedUntil: number;
}

interface DailyTrafficBucket {
  requests: number;
  errors5xx: number;
  blockedProbes: number;
  pageViews: number;
  devices: {
    desktop: number;
    mobile: number;
    tablet: number;
    bot: number;
  };
}

interface PanelSettings {
  idleTimeoutMinutes: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  rateLimitPerMin: number;
  wafBlockEnabled: boolean;
  autoBlockThreshold: number;
  trustedWafHeaders: boolean;
}

interface PersistedSecurityState {
  version: 1;
  seededAdminEmail: string;
  seededAdminUid: string;
  adminCredentials: AdminCredentialState | null;
  sessions: AdminSessionRecord[];
  loginAttempts: Record<string, LoginAttemptRecord>;
  securityEvents: SecurityEventRecord[];
  blockedIps: Record<string, BlockedIpRecord>;
  users: Record<string, ManagedUserRecord>;
  announcements: AnnouncementRecord[];
  trafficDaily: Record<string, DailyTrafficBucket>;
  settings: PanelSettings;
  meta: {
    failedAdminLogins: number[];
    lastBootAt: string;
    zapLastScan: string | null;
    mobsfLastScan: string | null;
  };
}

export interface SecurityPanelDeps {
  getModuleCatalogStats?: () => {
    totalLessons: number;
    total3dModels: number;
    totalPdfModules: number;
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data', 'security-panel');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_logs.jsonl');
const SESSION_COOKIE_NAME = 'sx_cmd_sess';
const MAX_SECURITY_EVENTS = 15_000;
const ABSOLUTE_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MFA_PENDING_TTL_MS = 5 * 60 * 1000; // 5 minutes
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

const DEFAULT_BASE_PATH = '/_sx_cmd';
const FORBIDDEN_BASE_PATHS = new Set([
  '/',
  '/admin',
  '/administrator',
  '/login',
  '/wp-admin',
  '/api',
  '/dashboard',
  '/settings',
  '/verify',
  '/console',
]);

// ---------------------------------------------------------------------------
// Configuration & Base Path Validation
// ---------------------------------------------------------------------------

export function normalizeAdminBasePath(raw?: string): string {
  const candidate = String(raw ?? '').trim().replace(/\/+$/g, '');
  if (!candidate) return DEFAULT_BASE_PATH;
  const withSlash = candidate.startsWith('/') ? candidate : `/${candidate}`;
  if (!/^\/[a-zA-Z0-9_-]{5,64}$/.test(withSlash)) {
    return DEFAULT_BASE_PATH;
  }
  if (FORBIDDEN_BASE_PATHS.has(withSlash.toLowerCase())) {
    return DEFAULT_BASE_PATH;
  }
  return withSlash;
}

export function getAdminBasePath(): string {
  return normalizeAdminBasePath(process.env.ADMIN_BASE_PATH);
}

export function getAdminAllowlist(): { emails: string[]; uids: string[] } {
  const emails = new Set<string>();
  const rawInitial = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  if (rawInitial) emails.add(rawInitial);
  const rawEmails = (process.env.ADMIN_ALLOWLIST_EMAILS || '').trim();
  if (rawEmails) {
    for (const part of rawEmails.split(',')) {
      const e = part.trim().toLowerCase();
      if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) emails.add(e);
    }
  }
  const uids = new Set<string>();
  const rawUids = (process.env.ADMIN_ALLOWLIST_UIDS || '').trim();
  if (rawUids) {
    for (const part of rawUids.split(',')) {
      const u = part.trim();
      if (u) uids.add(u);
    }
  }
  if (stateCache?.seededAdminEmail) emails.add(stateCache.seededAdminEmail.toLowerCase());
  if (stateCache?.seededAdminUid) uids.add(stateCache.seededAdminUid);
  return { emails: Array.from(emails), uids: Array.from(uids) };
}

function getSessionSecret(): string {
  const envSecret = (process.env.ADMIN_SESSION_SECRET || '').trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_SESSION_SECRET;
}

function clampEnvInt(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

// ---------------------------------------------------------------------------
// Sanitizers & Safe Export Helpers
// ---------------------------------------------------------------------------

/**
 * Strips control characters, null bytes, and excessive length so logged request strings
 * cannot inject log lines or corrupt terminals. React text bindings further guarantee XSS safety.
 */
export function sanitizeLogString(value: unknown, maxLen = 280): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/[<>]/g, (ch) => (ch === '<' ? '&lt;' : '&gt;'))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const SAFE_HEADER_ALLOWLIST = new Set([
  'host',
  'user-agent',
  'accept',
  'accept-language',
  'content-type',
  'content-length',
  'referer',
  'origin',
  'x-forwarded-for',
  'x-forwarded-proto',
  'x-real-ip',
  'cf-connecting-ip',
  'cf-ray',
  'x-safeline-real-ip',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-dest',
]);

export function sanitizeRequestHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers || {})) {
    const key = rawKey.toLowerCase();
    // Explicitly skip cookies, authorization, API keys, and CSRF tokens
    if (!SAFE_HEADER_ALLOWLIST.has(key)) continue;
    const joined = Array.isArray(rawVal) ? rawVal.join(', ') : rawVal;
    if (typeof joined === 'string' && joined.trim()) {
      out[key] = sanitizeLogString(joined, 220);
    }
  }
  return out;
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) when exporting CSV.
 */
export function csvCellSafe(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function getEffectiveClientIp(
  req: express.Request,
  trustedWafHeaders: boolean,
): string {
  if (trustedWafHeaders) {
    const candidate =
      (req.headers['x-safeline-real-ip'] as string | undefined) ||
      (req.headers['cf-connecting-ip'] as string | undefined) ||
      (req.headers['x-real-ip'] as string | undefined);
    if (candidate && candidate.trim()) {
      const first = candidate.split(',')[0].trim();
      if (/^[0-9a-fA-F:.]{3,45}$/.test(first)) return first;
    }
  }
  return getClientIp(req).replace(/^::ffff:/, '');
}

// ---------------------------------------------------------------------------
// Exact 10-Vector Probe Classifier
// ---------------------------------------------------------------------------

interface ProbeRule {
  category: ProbeCategoryId;
  severity: SecuritySeverity;
  pattern: RegExp;
  label: string;
}

const PROBE_RULES: ProbeRule[] = [
  // 9. Encoded & traversal-like paths (checked early so traversal targeting .env/etc is caught)
  {
    category: 'encoded_traversal',
    severity: 'critical',
    pattern: /(?:\.\.\/|\.\.\\|%2e%2e|%252e%252e|%00|\\0|\/etc\/passwd|\/proc\/self\/environ)/i,
    label: 'path traversal / null-byte',
  },
  // 1. Environment files
  {
    category: 'env_files',
    severity: 'critical',
    pattern: /(?:^|\/)\.env(?:\.[a-z0-9_-]+)?(?:$|\/|\?)/i,
    label: '.env exposure probe',
  },
  // 3. Shells & backdoor candidates
  {
    category: 'shells_backdoors',
    severity: 'critical',
    pattern: /(?:shell\.php|webshell|c99\.php|r57\.php|cmd\.php|b374k|alfa\.php|wso\.php|eval\s*\(|base64_decode\s*\(|php:\/\/input)/i,
    label: 'webshell / backdoor probe',
  },
  // 7. Cloud & SSH credentials
  {
    category: 'cloud_ssh_creds',
    severity: 'critical',
    pattern: /(?:\/\.aws(?:\/|$)|id_rsa|id_ed25519|credentials\.json|\/\.ssh(?:\/|$)|service[-_]?account.*\.json|\/\.gcloud(?:\/|$)|\.npmrc$|\.pypirc$)/i,
    label: 'cloud/SSH credential probe',
  },
  // 4. Git & CI metadata
  {
    category: 'git_ci',
    severity: 'high',
    pattern: /(?:\/\.git(?:\/|$)|\/\.github(?:\/|$)|\.gitlab-ci\.yml|\/\.svn(?:\/|$)|\/\.hg(?:\/|$)|\/\.DS_Store$)/i,
    label: 'git/CI metadata probe',
  },
  // 5. Debug & server info
  {
    category: 'debug_server_info',
    severity: 'high',
    pattern: /(?:\/phpinfo(?:\.php)?|\/server-status|\/server-info|\/actuator(?:\/|$)|\/__debug__|\/debug\/vars|\/_profiler|\/trace\.axd|\/metrics$)/i,
    label: 'debug/server-info probe',
  },
  // 6. Backups & configuration
  {
    category: 'backups_config',
    severity: 'high',
    pattern: /(?:backup\.(?:zip|tar|gz|sql|bak)|config\.bak|wp-config\.php|database\.sql|dump\.sql|\.(?:sql|bak|old|swp|orig|tar\.gz|tgz)$)/i,
    label: 'backup/config file probe',
  },
  // 2. WordPress & CMS probes
  {
    category: 'wordpress_cms',
    severity: 'medium',
    pattern: /(?:^\/wp-admin(?:\/|$)|^\/wp-login\.php|^\/xmlrpc\.php|^\/wp-content(?:\/|$)|^\/wp-includes(?:\/|$)|\/wlwmanifest\.xml|^\/joomla|^\/drupal|^\/magento)/i,
    label: 'WordPress/CMS probe',
  },
  // 8. Admin & management routes (never matches /api/admin/ authenticated API!)
  {
    category: 'admin_routes',
    severity: 'high',
    pattern: /(?:^\/admin(?:\/|$)|^\/administrator(?:\/|$)|^\/phpmyadmin|^\/pma(?:\/|$)|^\/adminer|^\/manager(?:\/|$)|^\/console(?:\/|$)|^\/solr(?:\/|$)|^\/jenkins)/i,
    label: 'admin/management route probe',
  },
  // 10. Other suspicious scanner paths
  {
    category: 'other_suspicious',
    severity: 'low',
    pattern: /(?:\.(?:php\d?|asp|aspx|jsp|cgi)(?:$|\?)|^\/cgi-bin(?:\/|$)|^\/vendor\/phpunit|^\/boaform|^\/HNAP1|^\/evox\/about)/i,
    label: 'generic scanner probe',
  },
];

export function classifyProbeRequest(
  rawPath: string,
  rawQuery = '',
  userAgent = '',
): ProbeClassification | null {
  const pathPart = String(rawPath || '').split('?')[0];
  let decodedPath = pathPart;
  let decodedQuery = rawQuery;
  try {
    decodedPath = decodeURIComponent(pathPart);
  } catch {
    // keep raw path — malformed encoding itself is suspicious
    return {
      category: 'encoded_traversal',
      severity: 'high',
      matchedPattern: 'malformed URL encoding',
    };
  }
  try {
    decodedQuery = decodeURIComponent(rawQuery);
  } catch {
    decodedQuery = rawQuery;
  }

  // Test raw first so %2e%2e and %00 are caught even before decoding
  const combinedRaw = `${pathPart}${rawQuery ? `?${rawQuery}` : ''}`;
  const combinedDecoded = `${decodedPath}${decodedQuery ? `?${decodedQuery}` : ''}`;

  for (const rule of PROBE_RULES) {
    if (rule.pattern.test(combinedRaw) || rule.pattern.test(combinedDecoded)) {
      return {
        category: rule.category,
        severity: rule.severity,
        matchedPattern: rule.label,
      };
    }
  }

  // Flag known exploit-scanner User-Agents as low-severity suspicious if hitting non-API root paths
  if (
    userAgent &&
    /(sqlmap|nikto|nessus|nuclei|masscan|acunetix|dirbuster|gobuster|wpscan)/i.test(userAgent)
  ) {
    return {
      category: 'other_suspicious',
      severity: 'medium',
      matchedPattern: 'scanner user-agent',
    };
  }
  return null;
}

function classifyDevice(ua: string): keyof DailyTrafficBucket['devices'] {
  const lower = (ua || '').toLowerCase();
  if (/(bot|crawler|spider|slurp|curl|wget|python-requests|go-http-client|headless)/i.test(lower)) {
    return 'bot';
  }
  if (/(ipad|tablet|playbook|silk)/i.test(lower)) return 'tablet';
  if (/(mobile|iphone|ipod|android.*mobile|windows phone)/i.test(lower)) return 'mobile';
  return 'desktop';
}

// ---------------------------------------------------------------------------
// Cryptography: scrypt Passwords + RFC 6238 TOTP MFA + Recovery Codes
// ---------------------------------------------------------------------------

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex || keyHex.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(bytes = 20): string {
  return base32Encode(crypto.randomBytes(bytes));
}

export function buildOtpAuthUri(params: {
  secret: string;
  accountEmail: string;
  issuer?: string;
}): string {
  const issuer = params.issuer || 'SCARVEX Security';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.accountEmail)}`;
  return `otpauth://totp/${label}?secret=${encodeURIComponent(params.secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secret: string, timeMs = Date.now(), stepSec = 30): string {
  const key = base32Decode(secret);
  const counter = Math.floor(timeMs / 1000 / stepSec);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: string,
  code: string,
  windowSteps = 1,
  timeMs = Date.now(),
): boolean {
  const normalized = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized) || !secret) return false;
  const inputBuf = Buffer.from(normalized, 'utf8');
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const candidate = generateTotpCode(secret, timeMs + delta * 30_000);
    const candBuf = Buffer.from(candidate, 'utf8');
    if (candBuf.length === inputBuf.length && crypto.timingSafeEqual(candBuf, inputBuf)) {
      return true;
    }
  }
  return false;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashSessionToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

function generateRecoveryCodes(count = 6): { plain: string[]; hashes: string[] } {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plain.push(formatted);
    hashes.push(sha256Hex(formatted));
  }
  return { plain, hashes };
}

// ---------------------------------------------------------------------------
// Durable Atomic Store + Append-Only Hash-Chained Audit Log
// ---------------------------------------------------------------------------

function createDefaultState(): PersistedSecurityState {
  return {
    version: 1,
    seededAdminEmail: '',
    seededAdminUid: '',
    adminCredentials: null,
    sessions: [],
    loginAttempts: {},
    securityEvents: [],
    blockedIps: {},
    users: {},
    announcements: [],
    trafficDaily: {},
    settings: {
      idleTimeoutMinutes: clampEnvInt('ADMIN_IDLE_TIMEOUT_MINUTES', 15, 5, 60),
      maxFailedLogins: clampEnvInt('ADMIN_MAX_FAILED_LOGINS', 5, 3, 15),
      lockoutMinutes: clampEnvInt('ADMIN_LOCKOUT_MINUTES', 15, 5, 120),
      rateLimitPerMin: 120,
      wafBlockEnabled: true,
      autoBlockThreshold: 0,
      trustedWafHeaders: String(process.env.WAF_TRUSTED_HEADERS || '').toLowerCase() === 'true',
    },
    meta: {
      failedAdminLogins: [],
      lastBootAt: new Date().toISOString(),
      zapLastScan: null,
      mobsfLastScan: null,
    },
  };
}

let stateCache: PersistedSecurityState | null = null;
let lastAuditHash = 'GENESIS';
let persistTimer: NodeJS.Timeout | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function loadState(): PersistedSecurityState {
  if (stateCache) return stateCache;
  ensureDataDir();
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as PersistedSecurityState;
      if (parsed && parsed.version === 1) {
        stateCache = {
          ...createDefaultState(),
          ...parsed,
          settings: {
            ...createDefaultState().settings,
            ...(parsed.settings || {}),
          },
          meta: {
            ...createDefaultState().meta,
            ...(parsed.meta || {}),
            lastBootAt: new Date().toISOString(),
          },
        };
      }
    } catch {
      stateCache = createDefaultState();
    }
  }
  if (!stateCache) {
    stateCache = createDefaultState();
  }
  // Load last audit hash from append-only file
  if (fs.existsSync(AUDIT_LOG_FILE)) {
    try {
      const content = fs.readFileSync(AUDIT_LOG_FILE, 'utf8').trim();
      if (content) {
        const lines = content.split('\n');
        const last = JSON.parse(lines[lines.length - 1]) as AuditLogRecord;
        if (last?.entryHash) lastAuditHash = last.entryHash;
      }
    } catch {
      lastAuditHash = 'GENESIS';
    }
  }
  return stateCache;
}

function persistStateNow(): void {
  const st = loadState();
  ensureDataDir();
  const tmpFile = `${STATE_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(st), { mode: 0o600 });
  fs.renameSync(tmpFile, STATE_FILE);
}

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      persistStateNow();
    } catch {
      // swallow disk flush warnings in constrained preview sandboxes
    }
  }, 350);
  if (typeof persistTimer.unref === 'function') persistTimer.unref();
}

export function appendAuditLog(params: {
  adminId: string;
  adminEmail: string;
  ip: string;
  action: string;
  targetResource: string;
  outcome: 'success' | 'denied' | 'failed';
  details?: Record<string, string | number | boolean>;
}): AuditLogRecord {
  loadState();
  ensureDataDir();
  const sanitizedDetails: Record<string, string | number | boolean> = {};
  if (params.details) {
    for (const [k, v] of Object.entries(params.details)) {
      const safeKey = sanitizeLogString(k, 40);
      if (typeof v === 'string') sanitizedDetails[safeKey] = sanitizeLogString(v, 220);
      else sanitizedDetails[safeKey] = v;
    }
  }
  const timestamp = new Date().toISOString();
  const id = crypto.randomUUID();
  const baseRecord = {
    id,
    timestamp,
    adminId: sanitizeLogString(params.adminId, 96) || 'anonymous',
    adminEmail: sanitizeLogString(params.adminEmail, 140),
    ip: sanitizeLogString(params.ip, 64) || 'unknown',
    action: sanitizeLogString(params.action, 64),
    targetResource: sanitizeLogString(params.targetResource, 160),
    outcome: params.outcome,
    details: sanitizedDetails,
    prevHash: lastAuditHash,
  };
  const entryHash = sha256Hex(JSON.stringify(baseRecord));
  const fullRecord: AuditLogRecord = { ...baseRecord, entryHash };
  fs.appendFileSync(AUDIT_LOG_FILE, `${JSON.stringify(fullRecord)}\n`, { mode: 0o600 });
  lastAuditHash = entryHash;
  return fullRecord;
}

export function readAuditLogs(options?: {
  search?: string;
  action?: string;
  outcome?: string;
  limit?: number;
}): { entries: AuditLogRecord[]; total: number; chainValid: boolean } {
  ensureDataDir();
  if (!fs.existsSync(AUDIT_LOG_FILE)) {
    return { entries: [], total: 0, chainValid: true };
  }
  const lines = fs
    .readFileSync(AUDIT_LOG_FILE, 'utf8')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  const parsed: AuditLogRecord[] = [];
  let expectedPrev = 'GENESIS';
  let chainValid = true;
  for (const line of lines) {
    try {
      const rec = JSON.parse(line) as AuditLogRecord;
      if (rec.prevHash !== expectedPrev) chainValid = false;
      const { entryHash, ...rest } = rec;
      const recomputed = sha256Hex(JSON.stringify(rest));
      if (recomputed !== entryHash) chainValid = false;
      expectedPrev = entryHash;
      parsed.push(rec);
    } catch {
      chainValid = false;
    }
  }
  parsed.reverse(); // newest first
  const search = (options?.search || '').trim().toLowerCase();
  const action = (options?.action || '').trim().toLowerCase();
  const outcome = (options?.outcome || '').trim().toLowerCase();

  const filtered = parsed.filter((row) => {
    if (action && row.action.toLowerCase() !== action) return false;
    if (outcome && row.outcome.toLowerCase() !== outcome) return false;
    if (search) {
      const hay = `${row.adminEmail} ${row.adminId} ${row.ip} ${row.action} ${row.targetResource}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const limit = Math.max(1, Math.min(500, options?.limit ?? 150));
  return {
    entries: filtered.slice(0, limit),
    total: filtered.length,
    chainValid,
  };
}

export function seedInitialAdminRecord(params: {
  email: string;
  uid?: string;
}): { status: 'seeded' | 'updated'; email: string; credentialsInitialized: boolean } {
  const st = loadState();
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUid = (params.uid || '').trim();
  const wasSeeded = st.seededAdminEmail === cleanEmail;
  st.seededAdminEmail = cleanEmail;
  if (cleanUid) st.seededAdminUid = cleanUid;
  const userKey = cleanEmail;
  const now = new Date().toISOString();
  st.users[userKey] = {
    id: st.users[userKey]?.id || crypto.randomUUID(),
    email: cleanEmail,
    name: st.users[userKey]?.name || 'Primary Administrator',
    role: 'ADMIN',
    status: 'active',
    lastSeenAt: st.users[userKey]?.lastSeenAt || now,
    moderationNote: st.users[userKey]?.moderationNote || 'Seeded via INITIAL_ADMIN_EMAIL',
    updatedAt: now,
  };
  persistStateNow();
  appendAuditLog({
    adminId: cleanUid || cleanEmail,
    adminEmail: cleanEmail,
    ip: 'localhost-cli',
    action: 'ADMIN_SEED',
    targetResource: cleanEmail,
    outcome: 'success',
    details: { mode: 'cli_seed' },
  });
  return {
    status: wasSeeded ? 'updated' : 'seeded',
    email: cleanEmail,
    credentialsInitialized: isAdminInitialized(),
  };
}

export function recordPlatformUserSeen(params: {
  uid: string;
  email: string;
  name?: string;
  role?: 'STUDENT' | 'TEACHER' | 'ADMIN';
}): void {
  const cleanEmail = (params.email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  const st = loadState();
  const existing = st.users[cleanEmail];
  const now = new Date().toISOString();
  const allowlist = getAdminAllowlist();
  const resolvedRole =
    allowlist.emails.includes(cleanEmail) || (params.uid && allowlist.uids.includes(params.uid))
      ? 'ADMIN'
      : existing?.role || params.role || 'STUDENT';
  st.users[cleanEmail] = {
    id: existing?.id || params.uid || crypto.randomUUID(),
    email: cleanEmail,
    name: sanitizeLogString(params.name || existing?.name || cleanEmail.split('@')[0], 80),
    role: resolvedRole,
    status: existing?.status || 'active',
    lastSeenAt: now,
    moderationNote: existing?.moderationNote || '',
    updatedAt: existing?.updatedAt || now,
  };
  schedulePersist();
}

function getTodayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getOrCreateDailyBucket(st: PersistedSecurityState, key = getTodayKey()): DailyTrafficBucket {
  if (!st.trafficDaily[key]) {
    st.trafficDaily[key] = {
      requests: 0,
      errors5xx: 0,
      blockedProbes: 0,
      pageViews: 0,
      devices: { desktop: 0, mobile: 0, tablet: 0, bot: 0 },
    };
  }
  return st.trafficDaily[key];
}

function isIpCurrentlyBlocked(st: PersistedSecurityState, ip: string): BlockedIpRecord | null {
  const rec = st.blockedIps[ip];
  if (!rec) return null;
  if (rec.expiresAt && new Date(rec.expiresAt).getTime() <= Date.now()) {
    delete st.blockedIps[ip];
    schedulePersist();
    return null;
  }
  return rec;
}

export function recordSecurityEvent(event: Omit<SecurityEventRecord, 'id' | 'timestamp'>): SecurityEventRecord {
  const st = loadState();
  const record: SecurityEventRecord = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...event,
    ip: sanitizeLogString(event.ip, 64) || 'unknown',
    method: sanitizeLogString(event.method, 12).toUpperCase(),
    path: sanitizeLogString(event.path, 320),
    userAgent: sanitizeLogString(event.userAgent, 220),
    matchedPattern: sanitizeLogString(event.matchedPattern, 120),
  };
  st.securityEvents.unshift(record);
  if (st.securityEvents.length > MAX_SECURITY_EVENTS) {
    st.securityEvents.length = MAX_SECURITY_EVENTS;
  }
  const bucket = getOrCreateDailyBucket(st);
  if (record.actionTaken === 'blocked' || record.actionTaken === 'rate_limited') {
    bucket.blockedProbes += 1;
  }
  // Optional auto-block if threshold enabled (> 0)
  const threshold = st.settings.autoBlockThreshold;
  if (
    threshold > 0 &&
    record.ip !== '127.0.0.1' &&
    record.ip !== '::1' &&
    record.severity !== 'low' &&
    !isIpCurrentlyBlocked(st, record.ip)
  ) {
    const cutoff = Date.now() - TWENTY_FOUR_HOURS_MS;
    const recentCount = st.securityEvents.filter(
      (e) => e.ip === record.ip && new Date(e.timestamp).getTime() >= cutoff,
    ).length;
    if (recentCount >= threshold) {
      st.blockedIps[record.ip] = {
        ip: record.ip,
        reason: `Auto-blocked after ${recentCount} suspicious probes in 24h`,
        blockedBy: 'waf-auto',
        blockedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + TWENTY_FOUR_HOURS_MS).toISOString(),
      };
    }
  }
  schedulePersist();
  return record;
}

function isAdminInitialized(): boolean {
  const st = loadState();
  const envHash = (process.env.ADMIN_PASSCODE_HASH || '').trim();
  if (envHash && envHash.includes(':')) return true;
  return Boolean(st.adminCredentials?.passwordHash && st.adminCredentials?.totpEnabled);
}

function isEmailAllowlisted(email: string): boolean {
  const allow = getAdminAllowlist();
  return allow.emails.includes(email.trim().toLowerCase());
}

function pruneExpiredSessions(st: PersistedSecurityState): void {
  const now = Date.now();
  const idleMs = st.settings.idleTimeoutMinutes * 60_000;
  st.sessions = st.sessions.filter(
    (s) => s.expiresAt > now && now - s.lastActivityAt <= idleMs,
  );
}

function setAdminSessionCookie(
  res: express.Response,
  req: express.Request,
  token: string,
  maxAgeSec: number,
  apiBasePath: string,
): void {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const host = String(req.headers.host || '').toLowerCase();
  const isLocalHttp = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && !req.secure && forwardedProto !== 'https';
  // Always emit HttpOnly + SameSite=Strict, and Secure on HTTPS/production (Chromium treats localhost as secure too).
  const secureFlag = isLocalHttp ? '' : '; Secure';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly${secureFlag}; SameSite=Strict; Path=${apiBasePath}; Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  );
}

function clearAdminSessionCookie(res: express.Response, req: express.Request, apiBasePath: string): void {
  setAdminSessionCookie(res, req, '', 0, apiBasePath);
}

function setNoCacheAdminHeaders(res: express.Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function getSessionFromReq(req: express.Request): {
  session: AdminSessionRecord;
  token: string;
} | null {
  const st = loadState();
  pruneExpiredSessions(st);
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken || rawToken.length < 32) return null;
  const hash = hashSessionToken(rawToken);
  const found = st.sessions.find((s) => {
    try {
      return crypto.timingSafeEqual(Buffer.from(s.tokenHash, 'hex'), Buffer.from(hash, 'hex'));
    } catch {
      return false;
    }
  });
  if (!found) return null;
  return { session: found, token: rawToken };
}

function validateCsrfForSession(req: express.Request, session: AdminSessionRecord): boolean {
  const headerToken = String(req.headers['x-csrf-token'] || '').trim();
  if (!headerToken || headerToken.length !== session.csrfToken.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(headerToken, 'utf8'),
      Buffer.from(session.csrfToken, 'utf8'),
    );
  } catch {
    return false;
  }
}

function validateSameOriginOrAllowed(req: express.Request): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return true;
  return isAllowedOrigin(origin, req);
}

function recordFailedLoginAttempt(key: string, ip: string, email: string, reason: string): {
  locked: boolean;
  retryAfterSec: number;
} {
  const st = loadState();
  const now = Date.now();
  const windowMs = st.settings.lockoutMinutes * 60_000;
  const existing = st.loginAttempts[key];
  let count = 1;
  if (existing && now - existing.lastFailedAt <= windowMs) {
    count = existing.count + 1;
  }
  const lockedUntil = count >= st.settings.maxFailedLogins ? now + windowMs : 0;
  st.loginAttempts[key] = { count, lastFailedAt: now, lockedUntil };
  st.meta.failedAdminLogins.push(now);
  if (st.meta.failedAdminLogins.length > 5000) {
    st.meta.failedAdminLogins.splice(0, st.meta.failedAdminLogins.length - 5000);
  }
  recordSecurityEvent({
    ip,
    method: 'POST',
    path: '/[admin-auth]',
    category: 'failed_admin_login',
    severity: lockedUntil > 0 ? 'high' : 'medium',
    actionTaken: lockedUntil > 0 ? 'rate_limited' : 'monitored',
    statusCode: lockedUntil > 0 ? 429 : 401,
    userAgent: '',
    headers: {},
    matchedPattern: reason,
  });
  appendAuditLog({
    adminId: email || 'anonymous',
    adminEmail: email,
    ip,
    action: lockedUntil > 0 ? 'ADMIN_LOGIN_LOCKOUT' : 'ADMIN_LOGIN_FAILED',
    targetResource: 'admin-auth',
    outcome: 'failed',
    details: { reason, attempts: count },
  });
  schedulePersist();
  return {
    locked: lockedUntil > now,
    retryAfterSec: lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0,
  };
}

function isLoginLocked(key: string): number {
  const st = loadState();
  const rec = st.loginAttempts[key];
  if (!rec) return 0;
  const remaining = rec.lockedUntil - Date.now();
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

function clearLoginAttempts(key: string): void {
  const st = loadState();
  if (st.loginAttempts[key]) {
    delete st.loginAttempts[key];
    schedulePersist();
  }
}

// ---------------------------------------------------------------------------
// Early WAF Probe-Blocking & Real Telemetry Middleware
// ---------------------------------------------------------------------------

export function createWafAndTelemetryMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    const st = loadState();
    const adminBase = getAdminBasePath();
    const reqPath = req.path || '/';
    const reqUrl = req.originalUrl || req.url || '/';

    // Skip internal Vite dev assets & health check to avoid false positives or overhead
    if (
      reqPath.startsWith('/@vite') ||
      reqPath.startsWith('/@react-refresh') ||
      reqPath.startsWith('/@fs/') ||
      reqPath.startsWith('/__vite') ||
      reqPath.startsWith('/node_modules/') ||
      reqPath.startsWith('/src/') ||
      reqPath === '/api/health' ||
      reqPath === '/healthz'
    ) {
      next();
      return;
    }

    const ip = getEffectiveClientIp(req, st.settings.trustedWafHeaders);
    const ua = String(req.headers['user-agent'] || '');

    // 1. Track real request & 5xx counters
    const bucket = getOrCreateDailyBucket(st);
    bucket.requests += 1;
    if (
      req.method === 'GET' &&
      !reqPath.startsWith('/api/') &&
      !reqPath.startsWith(adminBase) &&
      !/\.[a-z0-9]{2,8}$/i.test(reqPath)
    ) {
      bucket.pageViews += 1;
      bucket.devices[classifyDevice(ua)] += 1;
    }

    res.on('finish', () => {
      if (res.statusCode >= 500) {
        const b = getOrCreateDailyBucket(st);
        b.errors5xx += 1;
        schedulePersist();
      }
    });

    // 2. Allow the configured secret admin base path & its API routes through WAF probe regex
    const isAdminPanelRoute =
      reqPath === adminBase ||
      reqPath.startsWith(`${adminBase}/`) ||
      reqPath.startsWith(`/api${adminBase}/`);

    if (!isAdminPanelRoute) {
      // 3. Enforce blocked IPs immediately at edge
      const blocked = isIpCurrentlyBlocked(st, ip);
      if (blocked) {
        recordSecurityEvent({
          ip,
          method: req.method,
          path: reqUrl,
          category: 'blocked_ip',
          severity: 'high',
          actionTaken: 'blocked',
          statusCode: 403,
          userAgent: ua,
          headers: sanitizeRequestHeaders(req.headers),
          matchedPattern: blocked.reason,
        });
        setNoCacheAdminHeaders(res);
        res.status(403).type('text/plain').send('Forbidden');
        return;
      }

      // 4. Probe vector detection (all 10 categories)
      const qIdx = reqUrl.indexOf('?');
      const rawQuery = qIdx >= 0 ? reqUrl.slice(qIdx + 1) : '';
      const classification = classifyProbeRequest(reqPath, rawQuery, ua);
      if (classification) {
        const shouldBlock = st.settings.wafBlockEnabled;
        const statusCode = shouldBlock
          ? classification.severity === 'critical' || classification.severity === 'high'
            ? 403
            : 404
          : 200;
        recordSecurityEvent({
          ip,
          method: req.method,
          path: reqUrl,
          category: classification.category,
          severity: classification.severity,
          actionTaken: shouldBlock ? 'blocked' : 'monitored',
          statusCode: shouldBlock ? statusCode : 404,
          userAgent: ua,
          headers: sanitizeRequestHeaders(req.headers),
          matchedPattern: classification.matchedPattern,
        });
        if (shouldBlock) {
          setNoCacheAdminHeaders(res);
          res
            .status(statusCode)
            .type('text/plain')
            .send(statusCode === 403 ? 'Forbidden' : 'Not found');
          return;
        }
      }
    }

    schedulePersist();
    next();
  };
}

// ---------------------------------------------------------------------------
// Zod Request Schemas
// ---------------------------------------------------------------------------

const SetupSchema = z.object({
  email: z.string().email().max(140),
  password: z.string().min(12, 'Password must be at least 12 characters.').max(128),
  confirmTotp: z.string().regex(/^\d{6}$/).optional(),
});

const LoginSchema = z.object({
  email: z.string().email().max(140),
  password: z.string().min(1).max(128),
});

const MfaVerifySchema = z.object({
  code: z.string().trim().min(6).max(20),
});

const BlockIpSchema = z.object({
  ip: z
    .string()
    .trim()
    .min(3)
    .max(45)
    .regex(/^[0-9a-fA-F:.]+$/, 'Invalid IP address format.'),
  reason: z.string().trim().min(3).max(240),
  durationHours: z.number().int().min(0).max(8760).optional(), // 0 = permanent
});

const UnblockIpSchema = z.object({
  ip: z.string().trim().min(3).max(45),
});

const ModerateUserSchema = z.object({
  status: z.enum(['active', 'suspended', 'banned']),
  role: z.enum(['STUDENT', 'TEACHER', 'ADMIN']).optional(),
  note: z.string().trim().max(240).optional(),
});

const AnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(5).max(800),
  audience: z.enum(['all', 'students', 'teachers']).default('all'),
  severity: z.enum(['info', 'warning']).default('info'),
});

const UpdateSettingsSchema = z.object({
  totpCode: z.string().trim().min(6).max(12),
  idleTimeoutMinutes: z.number().int().min(5).max(60).optional(),
  maxFailedLogins: z.number().int().min(3).max(15).optional(),
  lockoutMinutes: z.number().int().min(5).max(120).optional(),
  rateLimitPerMin: z.number().int().min(20).max(1000).optional(),
  wafBlockEnabled: z.boolean().optional(),
  autoBlockThreshold: z.number().int().min(0).max(500).optional(),
  trustedWafHeaders: z.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Pending Setup TOTP State (in-memory only, 10-minute TTL)
// ---------------------------------------------------------------------------

interface PendingSetup {
  email: string;
  passwordHash: string;
  totpSecret: string;
  expiresAt: number;
}

let pendingSetup: PendingSetup | null = null;

// ---------------------------------------------------------------------------
// Express Route Registration (strictly under /api${ADMIN_BASE_PATH})
// ---------------------------------------------------------------------------

export function registerSecurityPanelRoutes(
  app: express.Express,
  deps: SecurityPanelDeps = {},
): void {
  const basePath = getAdminBasePath();
  const apiBase = `/api${basePath}`;

  // Always enforce no-store & noindex on every admin API route
  app.use(apiBase, (_req, res, next) => {
    setNoCacheAdminHeaders(res);
    next();
  });

  /**
   * Strict RBAC guard: returns generic 404 (not 401/403) to avoid confirming route existence
   * to unauthenticated or unauthorized visitors.
   */
  const requireFullAdmin = (
    req: express.Request,
    res: express.Response,
    opts?: { requireCsrf?: boolean },
  ): AdminSessionRecord | null => {
    const found = getSessionFromReq(req);
    if (!found || !found.session.mfaVerified) {
      res.status(404).json({ error: 'Not found' });
      return null;
    }
    if (!isEmailAllowlisted(found.session.email)) {
      clearAdminSessionCookie(res, req, apiBase);
      res.status(404).json({ error: 'Not found' });
      return null;
    }
    if (opts?.requireCsrf) {
      if (!validateSameOriginOrAllowed(req) || !validateCsrfForSession(req, found.session)) {
        appendAuditLog({
          adminId: found.session.uid,
          adminEmail: found.session.email,
          ip: getEffectiveClientIp(req, loadState().settings.trustedWafHeaders),
          action: 'CSRF_VALIDATION_FAILED',
          targetResource: req.path,
          outcome: 'denied',
        });
        res.status(403).json({ error: 'Request verification token invalid.' });
        return null;
      }
    }
    // Slide idle timeout window
    found.session.lastActivityAt = Date.now();
    schedulePersist();
    return found.session;
  };

  // --- Auth Status (minimal non-sensitive booleans only) ---
  app.get(`${apiBase}/auth/status`, (req, res) => {
    const st = loadState();
    const allowlist = getAdminAllowlist();
    const initialized = isAdminInitialized();
    const found = getSessionFromReq(req);
    const authenticated = Boolean(
      found && found.session.mfaVerified && isEmailAllowlisted(found.session.email),
    );
    const mfaPending = Boolean(
      found && !found.session.mfaVerified && isEmailAllowlisted(found.session.email),
    );
    res.json({
      initialized,
      allowlistConfigured: allowlist.emails.length > 0,
      authenticated,
      mfaPending,
      idleTimeoutMinutes: st.settings.idleTimeoutMinutes,
      ...(authenticated && found
        ? {
            admin: {
              email: found.session.email,
              uid: found.session.uid,
              csrfToken: found.session.csrfToken,
              expiresAt: found.session.expiresAt,
            },
          }
        : {}),
    });
  });

  // --- One-Time First-Run Claim + TOTP Enrollment ---
  app.post(`${apiBase}/auth/setup`, async (req, res) => {
    if (!validateSameOriginOrAllowed(req)) {
      res.status(403).json({ error: 'Invalid origin.' });
      return;
    }
    if (isAdminInitialized()) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const allowlist = getAdminAllowlist();
    if (allowlist.emails.length === 0) {
      res.status(403).json({
        error: 'Server allowlist not configured. Set INITIAL_ADMIN_EMAIL or ADMIN_ALLOWLIST_EMAILS in environment.',
      });
      return;
    }
    const parsed = SetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
      return;
    }
    const ip = getEffectiveClientIp(req, loadState().settings.trustedWafHeaders);
    const email = parsed.data.email.trim().toLowerCase();
    if (!isEmailAllowlisted(email)) {
      recordFailedLoginAttempt(`setup:${ip}`, ip, email, 'non-allowlisted setup attempt');
      res.status(403).json({ error: 'Account is not authorized for administrator setup.' });
      return;
    }

    // Step 1: Generate pending TOTP secret + QR code for enrollment
    if (!parsed.data.confirmTotp) {
      const totpSecret = generateTotpSecret();
      const passwordHash = hashPasswordScrypt(parsed.data.password);
      pendingSetup = {
        email,
        passwordHash,
        totpSecret,
        expiresAt: Date.now() + 10 * 60_000,
      };
      const otpAuthUri = buildOtpAuthUri({ secret: totpSecret, accountEmail: email });
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri, {
        width: 220,
        margin: 1,
        color: { dark: '#0B0D12', light: '#FFFFFF' },
      });
      res.json({
        stage: 'enroll_totp',
        totpSecret,
        qrDataUrl,
        otpAuthUri,
      });
      return;
    }

    // Step 2: Confirm TOTP code and finalize credential claim
    if (!pendingSetup || pendingSetup.expiresAt < Date.now() || pendingSetup.email !== email) {
      res.status(400).json({ error: 'Setup session expired. Please restart enrollment.' });
      return;
    }
    if (!verifyTotpCode(pendingSetup.totpSecret, parsed.data.confirmTotp)) {
      res.status(400).json({ error: 'Invalid authenticator code. Please try again.' });
      return;
    }

    const recovery = generateRecoveryCodes(6);
    const st = loadState();
    const uid = st.seededAdminUid || crypto.randomUUID();
    st.adminCredentials = {
      email,
      uid,
      passwordHash: pendingSetup.passwordHash,
      totpSecret: pendingSetup.totpSecret,
      totpEnabled: true,
      recoveryCodeHashes: recovery.hashes,
      claimedAt: new Date().toISOString(),
    };
    const nowIso = new Date().toISOString();
    st.users[email] = {
      id: uid,
      email,
      name: 'Primary Administrator',
      role: 'ADMIN',
      status: 'active',
      lastSeenAt: nowIso,
      moderationNote: 'MFA enrolled & initialized',
      updatedAt: nowIso,
    };
    pendingSetup = null;

    // Issue authenticated session immediately after verified enrollment
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    st.sessions.push({
      tokenHash: hashSessionToken(token),
      email,
      uid,
      csrfToken,
      mfaVerified: true,
      ip,
      userAgent: sanitizeLogString(req.headers['user-agent'], 180),
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + ABSOLUTE_SESSION_TTL_MS,
    });
    persistStateNow();

    appendAuditLog({
      adminId: uid,
      adminEmail: email,
      ip,
      action: 'ADMIN_MFA_ENROLLED',
      targetResource: email,
      outcome: 'success',
    });

    setAdminSessionCookie(res, req, token, ABSOLUTE_SESSION_TTL_MS / 1000, apiBase);
    res.json({
      stage: 'complete',
      recoveryCodes: recovery.plain,
      admin: {
        email,
        uid,
        csrfToken,
        expiresAt: now + ABSOLUTE_SESSION_TTL_MS,
      },
    });
  });

  // --- Step 1 Login: Email + Password (scrypt) ---
  app.post(`${apiBase}/auth/login`, (req, res) => {
    if (!validateSameOriginOrAllowed(req)) {
      res.status(403).json({ error: 'Invalid origin.' });
      return;
    }
    const st = loadState();
    const ip = getEffectiveClientIp(req, st.settings.trustedWafHeaders);
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const attemptKey = `${ip}|${email}`;
    const lockRemaining = isLoginLocked(attemptKey);
    if (lockRemaining > 0) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(lockRemaining / 60)} minute(s).`,
        retryAfterSec: lockRemaining,
      });
      return;
    }

    const envHash = (process.env.ADMIN_PASSCODE_HASH || '').trim();
    const storedHash = envHash || st.adminCredentials?.passwordHash || '';
    const emailOk = isEmailAllowlisted(email);
    const passwordMatches = storedHash ? verifyPasswordScrypt(parsed.data.password, storedHash) : false;

    if (!emailOk || !passwordMatches) {
      const result = recordFailedLoginAttempt(attemptKey, ip, email, 'invalid credentials');
      res.status(result.locked ? 429 : 401).json({
        error: result.locked
          ? `Account temporarily locked. Try again in ${Math.ceil(result.retryAfterSec / 60)} minute(s).`
          : 'Invalid credentials.',
      });
      return;
    }

    // Credentials match -> issue short-lived MFA-pending session cookie (5 min)
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const uid = st.adminCredentials?.uid || st.seededAdminUid || email;
    const now = Date.now();
    st.sessions.push({
      tokenHash: hashSessionToken(token),
      email,
      uid,
      csrfToken,
      mfaVerified: false,
      ip,
      userAgent: sanitizeLogString(req.headers['user-agent'], 180),
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + MFA_PENDING_TTL_MS,
    });
    schedulePersist();

    setAdminSessionCookie(res, req, token, MFA_PENDING_TTL_MS / 1000, apiBase);
    res.json({ mfaRequired: true });
  });

  // --- Step 2 Login: TOTP / Recovery Code Verification ---
  app.post(`${apiBase}/auth/mfa/verify`, (req, res) => {
    if (!validateSameOriginOrAllowed(req)) {
      res.status(403).json({ error: 'Invalid origin.' });
      return;
    }
    const found = getSessionFromReq(req);
    if (!found || !isEmailAllowlisted(found.session.email)) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const st = loadState();
    const ip = getEffectiveClientIp(req, st.settings.trustedWafHeaders);
    const attemptKey = `${ip}|${found.session.email}`;
    const lockRemaining = isLoginLocked(attemptKey);
    if (lockRemaining > 0) {
      res.status(429).json({
        error: `Account temporarily locked. Try again in ${Math.ceil(lockRemaining / 60)} minute(s).`,
      });
      return;
    }

    const parsed = MfaVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid 6-digit authenticator code or recovery code.' });
      return;
    }
    const code = parsed.data.code.trim().toUpperCase();
    const secret = (process.env.ADMIN_TOTP_SECRET || '').trim() || st.adminCredentials?.totpSecret || '';
    let verified = secret ? verifyTotpCode(secret, code) : false;
    let usedRecovery = false;

    if (!verified && st.adminCredentials?.recoveryCodeHashes?.length) {
      const candidateHash = sha256Hex(code);
      const idx = st.adminCredentials.recoveryCodeHashes.findIndex((h) => {
        try {
          return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(candidateHash, 'hex'));
        } catch {
          return false;
        }
      });
      if (idx >= 0) {
        verified = true;
        usedRecovery = true;
        st.adminCredentials.recoveryCodeHashes.splice(idx, 1);
      }
    }

    if (!verified) {
      const result = recordFailedLoginAttempt(attemptKey, ip, found.session.email, 'invalid MFA code');
      res.status(result.locked ? 429 : 401).json({
        error: result.locked
          ? `Too many invalid codes. Locked for ${Math.ceil(result.retryAfterSec / 60)} minute(s).`
          : 'Invalid verification code.',
      });
      return;
    }

    clearLoginAttempts(attemptKey);
    // Rotate token upon privilege elevation (mitigates session fixation)
    st.sessions = st.sessions.filter((s) => s.tokenHash !== found.session.tokenHash);
    const newToken = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    st.sessions.push({
      tokenHash: hashSessionToken(newToken),
      email: found.session.email,
      uid: found.session.uid,
      csrfToken,
      mfaVerified: true,
      ip,
      userAgent: sanitizeLogString(req.headers['user-agent'], 180),
      createdAt: now,
      lastActivityAt: now,
      expiresAt: now + ABSOLUTE_SESSION_TTL_MS,
    });
    if (st.users[found.session.email]) {
      st.users[found.session.email].lastSeenAt = new Date().toISOString();
    }
    persistStateNow();

    appendAuditLog({
      adminId: found.session.uid,
      adminEmail: found.session.email,
      ip,
      action: usedRecovery ? 'ADMIN_LOGIN_RECOVERY_CODE' : 'ADMIN_LOGIN_SUCCESS',
      targetResource: 'admin-panel',
      outcome: 'success',
    });

    setAdminSessionCookie(res, req, newToken, ABSOLUTE_SESSION_TTL_MS / 1000, apiBase);
    res.json({
      authenticated: true,
      usedRecovery,
      admin: {
        email: found.session.email,
        uid: found.session.uid,
        csrfToken,
        expiresAt: now + ABSOLUTE_SESSION_TTL_MS,
      },
    });
  });

  // --- Logout ---
  app.post(`${apiBase}/auth/logout`, (req, res) => {
    const found = getSessionFromReq(req);
    const st = loadState();
    const ip = getEffectiveClientIp(req, st.settings.trustedWafHeaders);
    if (found) {
      st.sessions = st.sessions.filter((s) => s.tokenHash !== found.session.tokenHash);
      persistStateNow();
      appendAuditLog({
        adminId: found.session.uid,
        adminEmail: found.session.email,
        ip,
        action: 'ADMIN_LOGOUT',
        targetResource: 'admin-panel',
        outcome: 'success',
      });
    }
    clearAdminSessionCookie(res, req, apiBase);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 1. OVERVIEW (KPIs + System Health + Recent Alerts)
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/overview`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const now = Date.now();
    const cutoff30d = now - THIRTY_DAYS_MS;
    const cutoff24h = now - TWENTY_FOUR_HOURS_MS;
    const todayKey = getTodayKey();
    const yesterdayKey = getTodayKey(new Date(now - TWENTY_FOUR_HOURS_MS));

    let totalRequests30d = 0;
    let totalRequests24h = 0;
    let errors5xx30d = 0;
    let errors5xx24h = 0;
    for (const [day, bucket] of Object.entries(st.trafficDaily)) {
      const dayMs = Date.parse(`${day}T00:00:00.000Z`);
      if (Number.isNaN(dayMs) || dayMs < cutoff30d - TWENTY_FOUR_HOURS_MS) continue;
      totalRequests30d += bucket.requests;
      errors5xx30d += bucket.errors5xx;
      if (day === todayKey || day === yesterdayKey) {
        totalRequests24h += bucket.requests;
        errors5xx24h += bucket.errors5xx;
      }
    }

    const events30d = st.securityEvents.filter((e) => Date.parse(e.timestamp) >= cutoff30d);
    const events24h = events30d.filter((e) => Date.parse(e.timestamp) >= cutoff24h);
    const blockedProbes30d = events30d.filter(
      (e) => e.category !== 'failed_admin_login' && (e.actionTaken === 'blocked' || e.actionTaken === 'rate_limited'),
    ).length;
    const blockedProbes24h = events24h.filter(
      (e) => e.category !== 'failed_admin_login' && (e.actionTaken === 'blocked' || e.actionTaken === 'rate_limited'),
    ).length;

    const uniqueIps30d = new Set(
      events30d.filter((e) => e.category !== 'failed_admin_login').map((e) => e.ip),
    ).size;
    const uniqueIps24h = new Set(
      events24h.filter((e) => e.category !== 'failed_admin_login').map((e) => e.ip),
    ).size;

    const failedLogins30d = st.meta.failedAdminLogins.filter((t) => t >= cutoff30d).length;
    const failedLogins24h = st.meta.failedAdminLogins.filter((t) => t >= cutoff24h).length;

    const allUsers = Object.values(st.users);
    const activeUsers30d = allUsers.filter(
      (u) => u.status === 'active' && Date.parse(u.lastSeenAt) >= cutoff30d,
    ).length;
    const activeUsers24h = allUsers.filter(
      (u) => u.status === 'active' && Date.parse(u.lastSeenAt) >= cutoff24h,
    ).length;

    const mem = process.memoryUsage();
    const recentAlerts = st.securityEvents
      .filter((e) => e.severity === 'critical' || e.severity === 'high')
      .slice(0, 8);

    res.json({
      kpis: {
        totalRequests: { total30d: totalRequests30d, last24h: totalRequests24h },
        blockedProbes: { total30d: blockedProbes30d, last24h: blockedProbes24h },
        uniqueAttackingIps: { total30d: uniqueIps30d, last24h: uniqueIps24h },
        failedAdminLogins: { total30d: failedLogins30d, last24h: failedLogins24h },
        activeUsers: { total30d: activeUsers30d, last24h: activeUsers24h },
        liveErrors5xx: { total30d: errors5xx30d, last24h: errors5xx24h },
      },
      health: {
        uptimeSec: Math.floor(process.uptime()),
        memoryRssMb: Math.round(mem.rss / 1024 / 1024),
        memoryHeapMb: Math.round(mem.heapUsed / 1024 / 1024),
        nodeVersion: process.version,
        lastBootAt: st.meta.lastBootAt,
        wafActive: st.settings.wafBlockEnabled,
        activeAdminSessions: st.sessions.filter((s) => s.mfaVerified).length,
        blockedIpCount: Object.keys(st.blockedIps).length,
      },
      recentAlerts,
    });
  });

  // -------------------------------------------------------------------------
  // 2. SECURITY & THREATS (Attacking IPs + 10 Probe Categories + Block/Unblock)
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/threats/ips`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const cutoff30d = Date.now() - THIRTY_DAYS_MS;
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
    const sortBy = String(req.query.sort || 'count').trim().toLowerCase();
    const sortDir = String(req.query.dir || 'desc').trim().toLowerCase() === 'asc' ? 1 : -1;

    const ipMap = new Map<
      string,
      {
        ip: string;
        requestCount: number;
        pathCounts: Record<string, number>;
        categoryCounts: Record<string, number>;
        lastSeen: string;
        severity: SecuritySeverity;
        status: 'Monitored' | 'Rate-Limited' | 'Blocked';
      }
    >();

    const sevRank: Record<SecuritySeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };

    for (const ev of st.securityEvents) {
      if (Date.parse(ev.timestamp) < cutoff30d) continue;
      if (ev.category === 'failed_admin_login') continue;
      let agg = ipMap.get(ev.ip);
      if (!agg) {
        const isBlocked = Boolean(isIpCurrentlyBlocked(st, ev.ip));
        agg = {
          ip: ev.ip,
          requestCount: 0,
          pathCounts: {},
          categoryCounts: {},
          lastSeen: ev.timestamp,
          severity: ev.severity,
          status: isBlocked ? 'Blocked' : ev.actionTaken === 'rate_limited' ? 'Rate-Limited' : 'Monitored',
        };
        ipMap.set(ev.ip, agg);
      }
      agg.requestCount += 1;
      const pKey = ev.path.split('?')[0] || '/';
      agg.pathCounts[pKey] = (agg.pathCounts[pKey] || 0) + 1;
      agg.categoryCounts[ev.category] = (agg.categoryCounts[ev.category] || 0) + 1;
      if (ev.timestamp > agg.lastSeen) agg.lastSeen = ev.timestamp;
      if (sevRank[ev.severity] > sevRank[agg.severity]) agg.severity = ev.severity;
      if (!isIpCurrentlyBlocked(st, ev.ip) && ev.actionTaken === 'rate_limited') {
        agg.status = 'Rate-Limited';
      }
    }

    let rows = Array.from(ipMap.values()).map((agg) => {
      const topPath =
        Object.entries(agg.pathCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '/';
      const topCat =
        Object.entries(agg.categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'other_suspicious';
      return {
        ip: agg.ip,
        requestCount: agg.requestCount,
        topTargetedPath: topPath,
        threatCategory: topCat,
        lastSeen: agg.lastSeen,
        severity: agg.severity,
        status: agg.status,
      };
    });

    // Also include manually blocked IPs with 0 recent events so admins can unblock them
    for (const blk of Object.values(st.blockedIps)) {
      if (!isIpCurrentlyBlocked(st, blk.ip)) continue;
      if (!ipMap.has(blk.ip)) {
        rows.push({
          ip: blk.ip,
          requestCount: 0,
          topTargetedPath: '(manual block)',
          threatCategory: 'blocked_ip',
          lastSeen: blk.blockedAt,
          severity: 'high',
          status: 'Blocked',
        });
      }
    }

    if (statusFilter !== 'all') {
      rows = rows.filter((r) => r.status.toLowerCase() === statusFilter);
    }
    if (search) {
      rows = rows.filter((r) =>
        `${r.ip} ${r.topTargetedPath} ${r.threatCategory} ${r.status}`.toLowerCase().includes(search),
      );
    }

    rows.sort((a, b) => {
      if (sortBy === 'ip') return a.ip.localeCompare(b.ip) * sortDir;
      if (sortBy === 'lastseen') return a.lastSeen.localeCompare(b.lastSeen) * sortDir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * sortDir;
      return (a.requestCount - b.requestCount) * sortDir;
    });

    res.json({ rows, total: rows.length });
  });

  app.get(`${apiBase}/threats/ips/:ip/logs`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const ip = String(req.params.ip || '').trim();
    if (!/^[0-9a-fA-F:.]{3,45}$/.test(ip)) {
      res.status(400).json({ error: 'Invalid IP address.' });
      return;
    }
    const st = loadState();
    const events = st.securityEvents.filter((e) => e.ip === ip).slice(0, 80);
    res.json({
      ip,
      blocked: isIpCurrentlyBlocked(st, ip),
      events,
    });
  });

  app.post(`${apiBase}/threats/ips/block`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const parsed = BlockIpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid IP block payload.' });
      return;
    }
    const st = loadState();
    const { ip, reason, durationHours } = parsed.data;
    const blockedAt = new Date().toISOString();
    const expiresAt =
      durationHours && durationHours > 0
        ? new Date(Date.now() + durationHours * 3600_000).toISOString()
        : null;
    st.blockedIps[ip] = {
      ip,
      reason: sanitizeLogString(reason, 220),
      blockedBy: session.email,
      blockedAt,
      expiresAt,
    };
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'IP_BLOCKED',
      targetResource: ip,
      outcome: 'success',
      details: { reason: sanitizeLogString(reason, 180), durationHours: durationHours ?? 0 },
    });
    res.json({ ok: true, blocked: st.blockedIps[ip] });
  });

  app.post(`${apiBase}/threats/ips/unblock`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const parsed = UnblockIpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid IP address.' });
      return;
    }
    const st = loadState();
    const existed = Boolean(st.blockedIps[parsed.data.ip]);
    delete st.blockedIps[parsed.data.ip];
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'IP_UNBLOCKED',
      targetResource: parsed.data.ip,
      outcome: existed ? 'success' : 'failed',
    });
    res.json({ ok: true, removed: existed });
  });

  app.get(`${apiBase}/threats/categories`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const cutoff30d = Date.now() - THIRTY_DAYS_MS;
    const counts: Record<string, number> = {};
    let total = 0;
    for (const ev of st.securityEvents) {
      if (Date.parse(ev.timestamp) < cutoff30d) continue;
      if (!PROBE_CATEGORIES.some((c) => c.id === ev.category)) continue;
      counts[ev.category] = (counts[ev.category] || 0) + 1;
      total += 1;
    }
    const categories = PROBE_CATEGORIES.map((meta) => {
      const recorded = counts[meta.id] || 0;
      return {
        id: meta.id,
        category: meta.label,
        recordedEvents: recorded,
        sharePercent: total > 0 ? Number(((recorded / total) * 100).toFixed(1)) : 0,
        severity: meta.severity,
        samplePattern: meta.samplePattern,
      };
    });
    res.json({ total, categories });
  });

  // -------------------------------------------------------------------------
  // 3. USERS & ROLES
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/users`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const search = String(req.query.search || '').trim().toLowerCase();
    const roleFilter = String(req.query.role || 'all').trim().toUpperCase();
    let users = Object.values(st.users);
    if (roleFilter !== 'ALL') {
      users = users.filter((u) => u.role === roleFilter);
    }
    if (search) {
      users = users.filter((u) =>
        `${u.email} ${u.name} ${u.role} ${u.status}`.toLowerCase().includes(search),
      );
    }
    users.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
    res.json({ users, total: users.length });
  });

  app.post(`${apiBase}/users/:email/moderate`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const targetEmail = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    const st = loadState();
    const user = st.users[targetEmail];
    if (!user) {
      res.status(404).json({ error: 'User record not found.' });
      return;
    }
    if (targetEmail === session.email && req.body?.status && req.body.status !== 'active') {
      res.status(400).json({ error: 'Administrators cannot suspend or ban their own active account.' });
      return;
    }
    const parsed = ModerateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid moderation request.' });
      return;
    }
    user.status = parsed.data.status;
    if (parsed.data.role && !isEmailAllowlisted(targetEmail)) {
      user.role = parsed.data.role === 'ADMIN' ? user.role : parsed.data.role;
    }
    if (parsed.data.note !== undefined) {
      user.moderationNote = sanitizeLogString(parsed.data.note, 220);
    }
    user.updatedAt = new Date().toISOString();
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: `USER_${parsed.data.status.toUpperCase()}`,
      targetResource: targetEmail,
      outcome: 'success',
      details: { role: user.role, note: user.moderationNote },
    });
    res.json({ ok: true, user });
  });

  // -------------------------------------------------------------------------
  // 4. CONTENT & MODULES
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/content`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const catalog = deps.getModuleCatalogStats?.() ?? {
      totalLessons: 0,
      total3dModels: 0,
      totalPdfModules: 0,
    };
    res.json({
      catalog,
      announcements: st.announcements,
    });
  });

  app.post(`${apiBase}/content/announcements`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const parsed = AnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
      return;
    }
    const st = loadState();
    const item: AnnouncementRecord = {
      id: crypto.randomUUID(),
      title: sanitizeLogString(parsed.data.title, 120),
      body: sanitizeLogString(parsed.data.body, 800),
      audience: parsed.data.audience,
      severity: parsed.data.severity,
      createdBy: session.email,
      createdAt: new Date().toISOString(),
    };
    st.announcements.unshift(item);
    if (st.announcements.length > 50) st.announcements.length = 50;
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'ANNOUNCEMENT_CREATED',
      targetResource: item.title,
      outcome: 'success',
      details: { audience: item.audience, severity: item.severity },
    });
    res.status(201).json({ ok: true, announcement: item });
  });

  app.delete(`${apiBase}/content/announcements/:id`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const id = String(req.params.id || '');
    const st = loadState();
    const before = st.announcements.length;
    st.announcements = st.announcements.filter((a) => a.id !== id);
    if (st.announcements.length === before) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'ANNOUNCEMENT_DELETED',
      targetResource: id,
      outcome: 'success',
    });
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // 5. TRAFFIC & ANALYTICS
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/analytics`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    pruneExpiredSessions(st);
    const days: Array<{
      date: string;
      requests: number;
      errors5xx: number;
      blockedProbes: number;
      pageViews: number;
    }> = [];
    const deviceTotals = { desktop: 0, mobile: 0, tablet: 0, bot: 0 };
    const now = Date.now();
    for (let i = 13; i >= 0; i -= 1) {
      const key = getTodayKey(new Date(now - i * TWENTY_FOUR_HOURS_MS));
      const b = st.trafficDaily[key];
      days.push({
        date: key,
        requests: b?.requests || 0,
        errors5xx: b?.errors5xx || 0,
        blockedProbes: b?.blockedProbes || 0,
        pageViews: b?.pageViews || 0,
      });
      if (b) {
        deviceTotals.desktop += b.devices.desktop;
        deviceTotals.mobile += b.devices.mobile;
        deviceTotals.tablet += b.devices.tablet;
        deviceTotals.bot += b.devices.bot;
      }
    }
    res.json({
      activeAdminSessions: st.sessions.filter((s) => s.mfaVerified).length,
      days,
      devices: deviceTotals,
    });
  });

  // -------------------------------------------------------------------------
  // 6. AUDIT LOGS (Immutable Append-Only + Safe CSV Export)
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/audit-logs`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const search = String(req.query.search || '').trim();
    const action = String(req.query.action || '').trim();
    const outcome = String(req.query.outcome || '').trim();
    const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 150));
    const result = readAuditLogs({ search, action, outcome, limit });
    res.json(result);
  });

  app.get(`${apiBase}/audit-logs/export`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const { entries } = readAuditLogs({ limit: 500 });
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'AUDIT_LOG_EXPORTED',
      targetResource: 'audit_logs.csv',
      outcome: 'success',
      details: { rows: entries.length },
    });
    const header = ['Timestamp', 'Admin Email', 'Admin ID', 'IP', 'Action', 'Target Resource', 'Outcome', 'Hash'];
    const lines = [
      header.map(csvCellSafe).join(','),
      ...entries.map((r) =>
        [r.timestamp, r.adminEmail, r.adminId, r.ip, r.action, r.targetResource, r.outcome, r.entryHash]
          .map(csvCellSafe)
          .join(','),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="scarvex-audit-logs.csv"');
    res.status(200).send(lines.join('\n'));
  });

  // -------------------------------------------------------------------------
  // 7. SETTINGS & SECURITY CHECKS (Step-Up TOTP Required on Save)
  // -------------------------------------------------------------------------
  app.get(`${apiBase}/settings`, (req, res) => {
    const session = requireFullAdmin(req, res);
    if (!session) return;
    const st = loadState();
    const allow = getAdminAllowlist();
    res.json({
      settings: st.settings,
      adminBasePathConfigured: Boolean((process.env.ADMIN_BASE_PATH || '').trim()),
      allowlist: {
        emails: allow.emails,
        uidCount: allow.uids.length,
      },
      securityChecks: {
        cspEnabled: true,
        csrfEnabled: true,
        mfaRequired: true,
        hashChainedAuditLog: true,
        owaspZapHook: {
          command: 'docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t "$APP_URL"',
          lastScan: st.meta.zapLastScan,
        },
        mobsfHook: {
          command: 'docker run --rm -p 8000:8000 opensecurity/mobile-security-framework-mobsf:latest',
          lastScan: st.meta.mobsfLastScan,
        },
      },
    });
  });

  app.post(`${apiBase}/settings`, (req, res) => {
    const session = requireFullAdmin(req, res, { requireCsrf: true });
    if (!session) return;
    const parsed = UpdateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload.' });
      return;
    }
    const st = loadState();
    const secret = (process.env.ADMIN_TOTP_SECRET || '').trim() || st.adminCredentials?.totpSecret || '';
    if (!secret || !verifyTotpCode(secret, parsed.data.totpCode)) {
      appendAuditLog({
        adminId: session.uid,
        adminEmail: session.email,
        ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
        action: 'SETTINGS_STEPUP_DENIED',
        targetResource: 'security-settings',
        outcome: 'denied',
      });
      res.status(401).json({ error: 'Step-up authenticator code invalid.' });
      return;
    }
    const { totpCode: _ignored, ...updates } = parsed.data;
    st.settings = { ...st.settings, ...updates };
    persistStateNow();
    appendAuditLog({
      adminId: session.uid,
      adminEmail: session.email,
      ip: getEffectiveClientIp(req, st.settings.trustedWafHeaders),
      action: 'SETTINGS_UPDATED',
      targetResource: 'security-settings',
      outcome: 'success',
      details: updates,
    });
    res.json({ ok: true, settings: st.settings });
  });

  // Catch-all generic 404 inside admin API namespace so nothing leaks
  app.all(`${apiBase}/*`, (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
}

/**
 * Injects the non-public admin gate metadata ONLY when serving the exact secret ADMIN_BASE_PATH.
 * Public pages (/, /features, /robots.txt, etc.) NEVER receive ADMIN_BASE_PATH in HTML or JS.
 */
export function injectAdminGateMetaIfMatched(html: string, reqPath: string): string {
  const basePath = getAdminBasePath();
  if (reqPath !== basePath && reqPath !== `${basePath}/`) {
    return html;
  }
  const metaTag = `<meta name="sx-cmd-base" content="${basePath}" /><meta name="robots" content="noindex,nofollow,noarchive" />`;
  return html.replace('</head>', `${metaTag}</head>`);
}
