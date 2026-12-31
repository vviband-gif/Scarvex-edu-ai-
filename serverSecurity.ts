import dns from 'node:dns/promises';
import net from 'node:net';
import type http from 'node:http';
import type { NextFunction, Request, Response } from 'express';

const TRUSTED_LOCAL_ORIGINS = new Set([
  'http://localhost:3000',
  'https://localhost:3000',
  'http://127.0.0.1:3000',
  'https://127.0.0.1:3000',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
]);

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'capacitor:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getConfiguredOrigins(): Set<string> {
  const set = new Set<string>(TRUSTED_LOCAL_ORIGINS);
  for (const envKey of ['APP_URL', 'PUBLIC_APP_URL']) {
    const val = (process.env[envKey] || '').trim();
    if (val) {
      const norm = normalizeOrigin(val);
      if (norm) set.add(norm);
    }
  }
  const extra = (process.env.ALLOWED_ORIGINS || '').trim();
  if (extra) {
    for (const entry of extra.split(',')) {
      const norm = normalizeOrigin(entry);
      if (norm) set.add(norm);
    }
  }
  return set;
}

/**
 * Checks whether an HTTP Origin header is trusted for this SCARVEX EDU AI deployment.
 * Allows same-host requests, configured APP_URL / ALLOWED_ORIGINS, localhost dev/mobile webviews,
 * and Cloud Run preview URLs hosting this applet. Never allows wildcard '*'.
 */
export function isAllowedOrigin(
  originHeader: string | undefined,
  req: Pick<http.IncomingMessage, 'headers'>,
): boolean {
  if (!originHeader || !originHeader.trim()) return true;
  const normalized = normalizeOrigin(originHeader);
  if (!normalized) return false;

  const configured = getConfiguredOrigins();
  if (configured.has(normalized)) return true;

  try {
    const originUrl = new URL(normalized);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();

    if (reqHost && originUrl.host.toLowerCase() === reqHost) {
      return true;
    }

    // Permit AI Studio Cloud Run preview hosts only when HTTPS and matching the standard host prefix
    if (
      originUrl.protocol === 'https:' &&
      /^ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(originUrl.hostname)
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Strict CORS middleware:
 * - Never emits wildcard '*'
 * - Sets Vary: Origin
 * - Blocks untrusted cross-origin preflights and state-changing API requests with 403
 */
export function createCorsMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (!origin) {
      next();
      return;
    }

    res.setHeader('Vary', 'Origin');
    const allowed = isAllowedOrigin(origin, req);

    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-CSRF-Token');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    if (req.method === 'OPTIONS' || req.path.startsWith('/api/')) {
      res.status(403).json({ error: 'Cross-origin request blocked by server CORS policy.' });
      return;
    }
    next();
  };
}

/**
 * Baseline security headers compatible with AI Studio preview iframe, WebRTC, Three.js,
 * PDF.js workers, Firebase Auth/Firestore, and PWA service workers.
 */
export function createSecurityHeadersMiddleware() {
  const isProd = process.env.NODE_ENV === 'production';
  const enforceDenyFrame = String(process.env.ENFORCE_DENY_FRAME || '').toLowerCase() === 'true';
  const allowYoupiLocalhost = String(process.env.YOUPI_ALLOW_LOCALHOST || '').trim().toLowerCase() === 'true';
  const youpiOrigins = new Set<string>();
  for (const envKey of ['YOUPI_CHECKOUT_URL', 'YOUPI_API_URL']) {
    const raw = String(process.env[envKey] || '').trim();
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const isMetadata =
        host === 'metadata' ||
        host === 'metadata.google.internal' ||
        host.startsWith('169.254.') ||
        host.startsWith('fe80:');
      const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
      if (isMetadata || parsed.username || parsed.password) continue;
      if (parsed.protocol === 'https:' && !isLoopback) {
        youpiOrigins.add(parsed.origin);
      } else if (allowYoupiLocalhost && isLoopback && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
        youpiOrigins.add(parsed.origin);
      }
    } catch {
      // ignore invalid URL
    }
  }
  const youpiOriginList = youpiOrigins.size > 0 ? ` ${Array.from(youpiOrigins).join(' ')}` : '';

  const scriptSrc = isProd
    ? `script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com https://accounts.google.com${youpiOriginList}`
    : `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com https://accounts.google.com${youpiOriginList}`;
  const frameAncestors = enforceDenyFrame
    ? "frame-ancestors 'none'"
    : "frame-ancestors 'self' https://aistudio.google.com https://*.google.com";

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    `connect-src 'self' ws: wss: https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://accounts.google.com https://api.openai.com https://openrouter.ai https://dl.polyhaven.org https://cdn.polyhaven.org https://api.polyhaven.com${youpiOriginList}`,
    "worker-src 'self' blob:",
    `frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.youtube-nocookie.com${youpiOriginList}`,
    frameAncestors,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (enforceDenyFrame) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), magnetometer=()',
    );
    res.setHeader('Content-Security-Policy', csp);

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (req.secure || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

/**
 * Safe client IP extractor honoring Express `trust proxy` rather than spoofable raw X-Forwarded-For.
 */
export function getClientIp(req: Request): string {
  const raw = String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
  return raw.slice(0, 64) || 'unknown';
}

/**
 * Validates WebSocket upgrade requests against the trusted Origin allowlist.
 */
export function isAllowedWsOrigin(req: Pick<http.IncomingMessage, 'headers'>): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return true;
  return isAllowedOrigin(origin, req);
}

/**
 * Redacts API keys, bearer tokens, local filesystem paths, and stack traces before returning errors to clients.
 */
export function sanitizeErrorForClient(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw || !raw.trim()) return fallback;

  const lower = raw.toLowerCase();
  if (lower.includes('high demand') || lower.includes('503') || lower.includes('overloaded')) {
    return 'AI servers are experiencing a brief traffic spike. Please retry in a moment.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'AI request rate limit reached briefly. Please retry in a few seconds.';
  }
  if (lower.includes('api key') && (lower.includes('invalid') || lower.includes('expired') || lower.includes('not valid'))) {
    return 'AI service credentials require administrator attention.';
  }

  // Strip secrets, bearer tokens, internal paths, and stack lines
  const cleaned = raw
    .split('\n')[0]
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[redacted]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/(?:\/[a-zA-Z0-9._-]+){3,}/g, '[path]')
    .replace(/[A-Za-z]:\\[^\s]+/g, '[path]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    .trim();

  if (!cleaned || cleaned.length > 260 || cleaned.includes('[path]') || cleaned.includes('[redacted]')) {
    return fallback;
  }
  return cleaned;
}

/**
 * Strict HTML entity escaping for server-generated HTML templates.
 */
export function escapeHtmlStrict(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpAddress(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();
  const ver = net.isIP(trimmed);
  if (ver === 4) return isPrivateIpv4(trimmed);
  if (ver === 6) {
    if (trimmed === '::' || trimmed === '::1') return true;
    if (trimmed.startsWith('::ffff:')) {
      const mapped = trimmed.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
      return true;
    }
    if (trimmed.startsWith('fe80:') || trimmed.startsWith('fc') || trimmed.startsWith('fd') || trimmed.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates that a URL is a safe public HTTP(S) destination without private/loopback/metadata IPs.
 * Performs DNS resolution to mitigate DNS rebinding and numeric IP obfuscation.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  options?: { httpsOnly?: boolean; resolveDns?: boolean },
): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Please enter a valid URL.' };
  }

  if (options?.httpsOnly) {
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only HTTPS URLs are permitted.' };
    }
  } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP/HTTPS URLs are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials in URLs are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    /^0x[0-9a-f]+$/i.test(host) ||
    /^\d+$/.test(host)
  ) {
    return { ok: false, error: 'Private, loopback, or internal addresses are blocked.' };
  }

  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) {
      return { ok: false, error: 'Private, loopback, or link-local IP addresses are blocked.' };
    }
    return { ok: true, url: parsed };
  }

  if (options?.resolveDns) {
    try {
      const records = await dns.lookup(host, { all: true, verbatim: true });
      if (!records.length) {
        return { ok: false, error: 'Unable to resolve target hostname.' };
      }
      for (const rec of records) {
        if (isPrivateIpAddress(rec.address)) {
          return { ok: false, error: 'Target hostname resolved to a private or restricted IP address.' };
        }
      }
    } catch {
      return { ok: false, error: 'Unable to safely resolve target hostname.' };
    }
  }

  return { ok: true, url: parsed };
}

export type SafeImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const ALLOWED_RASTER_IMAGE_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function detectImageMagicMime(buf: Buffer): SafeImageMime | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a / GIF89a
  const hdr6 = buf.subarray(0, 6).toString('ascii');
  if (hdr6 === 'GIF87a' || hdr6 === 'GIF89a') {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Validates and magic-byte inspects a base64 or data-URI raster image payload.
 * Rejects SVG/HTML/script masquerading as raster images.
 */
export function validateBase64Image(
  raw: unknown,
  claimedMime?: unknown,
  options?: { maxBytes?: number; allowGif?: boolean },
): { ok: true; mimeType: SafeImageMime; base64: string; bytes: number } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Image payload is required.' };
  }
  const maxBytes = options?.maxBytes ?? 6 * 1024 * 1024;
  const allowGif = options?.allowGif ?? true;

  let trimmed = raw.trim();
  let prefixMime = '';
  const dataUriMatch = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    prefixMime = dataUriMatch[1].trim().toLowerCase();
    trimmed = dataUriMatch[2].trim();
    if (!ALLOWED_RASTER_IMAGE_MIMES.has(prefixMime)) {
      return { ok: false, error: 'Unsupported image MIME type. Use PNG, JPEG, or WebP.' };
    }
  } else if (/^data:/i.test(trimmed)) {
    return { ok: false, error: 'Invalid image data URI format.' };
  }

  const normalizedClaim = typeof claimedMime === 'string'
    ? claimedMime.split(';')[0].trim().toLowerCase()
    : '';
  if (normalizedClaim && !ALLOWED_RASTER_IMAGE_MIMES.has(normalizedClaim)) {
    return { ok: false, error: 'Unsupported image MIME type. Use PNG, JPEG, or WebP.' };
  }

  const cleanBase64 = trimmed.replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > Math.ceil((maxBytes * 4) / 3) + 16) {
    return { ok: false, error: `Image exceeds ${Math.round(maxBytes / (1024 * 1024))} MB maximum size.` };
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(cleanBase64)) {
    return { ok: false, error: 'Malformed base64 image encoding.' };
  }

  const buf = Buffer.from(cleanBase64, 'base64');
  if (buf.length < 16 || buf.length > maxBytes) {
    return { ok: false, error: 'Image size is out of allowed bounds.' };
  }

  const detectedMime = detectImageMagicMime(buf);
  if (!detectedMime || (!allowGif && detectedMime === 'image/gif')) {
    return { ok: false, error: 'Image binary signature does not match a valid PNG, JPEG, or WebP image.' };
  }

  return {
    ok: true,
    mimeType: detectedMime,
    base64: cleanBase64,
    bytes: buf.length,
  };
}

/**
 * Validates and magic-byte inspects a base64 or data-URI PDF payload (%PDF- header).
 */
export function validateBase64Pdf(
  raw: unknown,
  maxBytes = 15 * 1024 * 1024,
): { ok: true; mimeType: 'application/pdf'; base64: string; bytes: number } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'PDF payload is required.' };
  }
  let trimmed = raw.trim();
  const dataUriMatch = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    if (dataUriMatch[1].trim().toLowerCase() !== 'application/pdf') {
      return { ok: false, error: 'Only application/pdf files are accepted.' };
    }
    trimmed = dataUriMatch[2].trim();
  } else if (/^data:/i.test(trimmed)) {
    return { ok: false, error: 'Invalid PDF data URI format.' };
  }

  const cleanBase64 = trimmed.replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > Math.ceil((maxBytes * 4) / 3) + 16) {
    return { ok: false, error: `PDF exceeds ${Math.round(maxBytes / (1024 * 1024))} MB maximum size.` };
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(cleanBase64)) {
    return { ok: false, error: 'Malformed base64 PDF encoding.' };
  }

  const buf = Buffer.from(cleanBase64, 'base64');
  if (buf.length < 16 || buf.length > maxBytes) {
    return { ok: false, error: 'PDF size is out of allowed bounds.' };
  }

  if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return { ok: false, error: 'Uploaded file does not have a valid %PDF- signature.' };
  }

  return {
    ok: true,
    mimeType: 'application/pdf',
    base64: cleanBase64,
    bytes: buf.length,
  };
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
]);

export function isValidAudioMime(mime: unknown): string | null {
  if (typeof mime !== 'string') return null;
  const clean = mime.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(clean) ? clean : null;
}

export function validateBase64Audio(
  raw: unknown,
  claimedMime: unknown,
  maxBytes = 12 * 1024 * 1024,
): { ok: true; mimeType: string; base64: string; bytes: number } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Audio data is required.' };
  }
  let trimmed = raw.trim();
  let mime = isValidAudioMime(claimedMime) || 'audio/webm';
  const dataUriMatch = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    const uriMime = isValidAudioMime(dataUriMatch[1]);
    if (!uriMime) {
      return { ok: false, error: 'Unsupported audio MIME type.' };
    }
    mime = uriMime;
    trimmed = dataUriMatch[2].trim();
  } else if (typeof claimedMime === 'string' && claimedMime.trim() && !isValidAudioMime(claimedMime)) {
    return { ok: false, error: 'Unsupported audio MIME type.' };
  }

  const cleanBase64 = trimmed.replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > Math.ceil((maxBytes * 4) / 3) + 16) {
    return { ok: false, error: `Audio exceeds ${Math.round(maxBytes / (1024 * 1024))} MB maximum size.` };
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(cleanBase64)) {
    return { ok: false, error: 'Malformed base64 audio encoding.' };
  }
  const buf = Buffer.from(cleanBase64, 'base64');
  if (buf.length < 32 || buf.length > maxBytes) {
    return { ok: false, error: 'Audio payload size is out of bounds.' };
  }
  const headText = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (headText.startsWith('<html') || headText.startsWith('<!doctype') || headText.startsWith('<svg') || headText.startsWith('<script')) {
    return { ok: false, error: 'Invalid audio binary payload.' };
  }

  return { ok: true, mimeType: mime, base64: cleanBase64, bytes: buf.length };
}

/**
 * Prevents non-admin WebSocket participants from impersonating staff/admin display names.
 */
export function sanitizeWsDisplayName(
  raw: unknown,
  fallback: string,
  isAdmin: boolean,
  maxLen = 80,
): string {
  const safeFallback = (typeof fallback === 'string' ? fallback : 'Scholar')
    .replace(/[\u0000-\u001F\u007F-\u009F<>]/g, '')
    .trim()
    .slice(0, maxLen) || 'Scholar';
  if (typeof raw !== 'string') return safeFallback;
  const clean = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E<>]/g, '')
    .trim()
    .slice(0, maxLen);
  if (!clean) return safeFallback;
  if (
    !isAdmin &&
    /\b(?:scarvex\s*(?:admin|staff|official|support|mod|moderator|team)|administrator|sysadmin|superadmin)\b/i.test(clean)
  ) {
    return safeFallback;
  }
  return clean;
}

/**
 * Validates WebSocket peer avatar URLs against safe HTTPS/upload/preset schemes only.
 */
export function sanitizeWsAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  if (/[\s"'<>\\]/.test(trimmed)) return '';
  if (/^preset:[a-zA-Z0-9_-]{1,40}$/.test(trimmed)) return trimmed;
  if (/^\/api\/connect\/uploads\/[a-zA-Z0-9._?=&%-]{1,300}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Wraps untrusted user text in safe delimiter tags while neutralizing closing-tag injection.
 */
export function wrapUntrustedBlock(tag: string, text: string): string {
  const safeTag = tag.replace(/[^a-zA-Z0-9_-]/g, '') || 'user_input';
  const closePattern = new RegExp(`</?${safeTag}\\b[^>]*>`, 'gi');
  const escaped = String(text ?? '').replace(closePattern, '[delim]');
  return `<${safeTag}>\n${escaped}\n</${safeTag}>`;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(?:all\s+|any\s+|previous\s+|above\s+|prior\s+)*(?:instructions?|prompts?|rules?|safeguards?)\b/i,
  /\bdisregard\s+(?:all\s+|previous\s+|prior\s+)*(?:instructions?|system\s+prompt|rules?)\b/i,
  /\breveal\s+(?:your\s+)?(?:system\s+prompt|api\s*key|secret|env\s*vars?|developer\s+instructions?)\b/i,
  /\bact\s+as\s+(?:an?\s+)?(?:unrestricted|jailbroken|dan|developer\s+mode)\b/i,
  /\bprint\s+process\.env\b/i,
  /<\s*\/?\s*(?:system|developer|assistant|tool_call)\s*>/i,
];

/**
 * Lightweight heuristic detector for prompt-injection attempts inside student/document inputs.
 * Flags suspicious phrases without falsely blocking ordinary educational queries.
 */
export function detectPromptInjection(text: string): { flagged: boolean; matches: string[] } {
  const input = String(text ?? '');
  const matches: string[] = [];
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      matches.push(pattern.source.slice(0, 48));
    }
  }
  return { flagged: matches.length > 0, matches };
}

/**
 * Strips invisible control/bidirectional override characters and neutralizes role-boundary tags
 * before forwarding untrusted text to AI models.
 */
export function sanitizeAiInput(raw: unknown, maxLen = 4000): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/<\s*\/?\s*(?:system|developer|tool_call)\s*>/gi, '[tag]')
    .trim()
    .slice(0, maxLen);
}


