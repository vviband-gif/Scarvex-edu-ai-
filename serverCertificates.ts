import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Express, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { sanitizeErrorForClient } from './serverSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseConfig: FirebaseAppletConfig = {
  projectId: process.env.FIREBASE_PROJECT_ID || '',
  apiKey: process.env.FIREBASE_API_KEY || '',
  firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || '(default)',
};
try {
  if (fs.existsSync(configPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  }
} catch (err) {
  console.warn('[serverCertificates] Could not load firebase-applet-config.json:', err);
}

const LOGO_ASSET_PATH = path.resolve(
  __dirname,
  'public/assets/aistudio/file_00000000ed6082089c5c3ccbf49bbd4f_cd6da171.png',
);

// Canonical 19 badges required for 100% Master Achievement Certificate completion
export const REQUIRED_BADGE_IDS: readonly string[] = [
  'first_steps',
  'knowledge_seeker',
  'dedicated_learner',
  'master_learner',
  'learning_legend',
  'first_victory',
  'quiz_champion',
  'quiz_expert',
  'quiz_master',
  'quiz_legend',
  'getting_started',
  'consistency_pro',
  'dedicated_mind',
  'unstoppable',
  'early_adopter',
  'perfect_score',
  'explorer',
  'bookworm',
  'ai_explorer',
];

const MASTER_MILESTONE_KEY = 'master_all_badges';
const CERT_ID_REGEX = /^SCX-[0-9]{4}-[A-Z0-9]{5,12}$/;
const CERT_TITLE = 'CERTIFICATE OF ACHIEVEMENT';
const CERT_ACHIEVEMENT_STATEMENT =
  'This certificate is proudly awarded for successfully earning all available achievement badges on SCARVEX EDU AI.';

const PLACEHOLDER_NAMES = new Set([
  '',
  'scholar',
  'guest',
  'guest scholar',
  'student',
  'student name',
  'user',
  'anonymous',
  'unknown',
  'learner',
]);

// Ephemeral fallback secret if CERT_SIGNING_SECRET is not set in env
const SIGNING_SECRET = process.env.CERT_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeValue(v: FirestoreValue | undefined): unknown {
  if (!v) return undefined;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.timestampValue !== undefined) return Date.parse(v.timestampValue);
  if (v.nullValue !== undefined) return null;
  if (v.arrayValue !== undefined) {
    return (v.arrayValue.values ?? []).map(decodeValue);
  }
  if (v.mapValue !== undefined) {
    return decodeFields(v.mapValue.fields);
  }
  return undefined;
}

function decodeFields(fields?: Record<string, FirestoreValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeValue(v);
  }
  return out;
}

function encodeString(val: string): FirestoreValue {
  return { stringValue: val };
}

function encodeInt(val: number): FirestoreValue {
  return { integerValue: String(Math.round(val)) };
}

function encodeBool(val: boolean): FirestoreValue {
  return { booleanValue: val };
}

function getFirestoreBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId,
  )}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;
}

function getDocFullName(relPath: string): string {
  return `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${relPath}`;
}

async function firestoreRestGet(
  relPath: string,
  idToken?: string,
): Promise<Record<string, unknown> | null> {
  const url = `${getFirestoreBaseUrl()}/${relPath}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch(url, { headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore read failed (${res.status}): ${errText.slice(0, 220)}`);
  }
  const doc = (await res.json()) as FirestoreDocument;
  return decodeFields(doc.fields);
}

async function firestoreRestListUserBadges(
  uid: string,
  idToken: string,
): Promise<Set<string>> {
  const url = `${getFirestoreBaseUrl()}/users/${encodeURIComponent(uid)}:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'user_badges' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'ownerId' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: 100,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Unable to verify user badges (${res.status}): ${errText.slice(0, 220)}`);
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
  const badgeIds = new Set<string>();
  for (const row of rows) {
    if (!row.document?.fields) continue;
    const decoded = decodeFields(row.document.fields);
    if (typeof decoded.badgeId === 'string' && decoded.badgeId) {
      badgeIds.add(decoded.badgeId);
    }
  }
  return badgeIds;
}

async function firestoreRestCommit(writes: unknown[], idToken: string): Promise<void> {
  const url = `${getFirestoreBaseUrl()}:commit`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore commit failed (${res.status}): ${errText.slice(0, 280)}`);
  }
}

interface VerifiedCaller {
  uid: string;
  emailVerified: boolean;
  authDisplayName: string;
  idToken: string;
}

async function verifyCaller(req: Request): Promise<VerifiedCaller> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    throw Object.assign(new Error('Authentication required. Please sign in to continue.'), { status: 401 });
  }
  const idToken = match[1].trim();
  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
    firebaseConfig.apiKey,
  )}`;
  const res = await fetch(lookupUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!res.ok) {
    throw Object.assign(new Error('Invalid or expired session token. Please sign in again.'), { status: 401 });
  }

  const data = (await res.json()) as {
    users?: Array<{ localId?: string; emailVerified?: boolean; displayName?: string }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) {
    throw Object.assign(new Error('Unable to verify authenticated student account.'), { status: 401 });
  }

  return {
    uid: user.localId,
    emailVerified: Boolean(user.emailVerified),
    authDisplayName: typeof user.displayName === 'string' ? user.displayName.trim() : '',
    idToken,
  };
}

function isValidRealFullName(name: string): boolean {
  const cleaned = name.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 100) return false;
  if (PLACEHOLDER_NAMES.has(cleaned.toLowerCase())) return false;
  return true;
}

function resolveOrigin(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim().toLowerCase();
  const rawHost =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  const safeHost =
    /^(?:localhost(?::\d{1,5})?|127\.0\.0\.1(?::\d{1,5})?|ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app)$/i.test(
      rawHost,
    )
      ? rawHost
      : 'localhost:3000';
  const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol || 'https';
  return `${proto}://${safeHost}`.replace(/\/+$/, '');
}

function generateUniqueCertId(year: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `SCX-${year}-${suffix}`;
}

function signCertificatePayload(
  certificateId: string,
  uid: string,
  studentName: string,
  totalBadges: number,
  milestoneKey: string,
): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${certificateId}|${uid}|${studentName}|${totalBadges}|${milestoneKey}`)
    .digest('hex');
}

function formatCertificateDate(date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

async function generateQrDataUrl(verificationUrl: string): Promise<string> {
  return QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 240,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

async function generateQrPngBuffer(verificationUrl: string): Promise<Buffer> {
  return QRCode.toBuffer(verificationUrl, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 260,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return cleaned || 'Student';
}

type CertificateHeaderFont =
  | 'classic_serif'
  | 'editorial_display'
  | 'modern_geometric'
  | 'monograph_tech';

type CertificateEmblemStyle =
  | 'laurel_crest'
  | 'royal_shield'
  | 'orbital_star'
  | 'minimal_seal';

const ALLOWED_HEADER_FONTS = new Set<CertificateHeaderFont>([
  'classic_serif',
  'editorial_display',
  'modern_geometric',
  'monograph_tech',
]);

const ALLOWED_EMBLEM_STYLES = new Set<CertificateEmblemStyle>([
  'laurel_crest',
  'royal_shield',
  'orbital_star',
  'minimal_seal',
]);

interface PrintableCertificatePayload {
  certificateId: string;
  studentName: string;
  title: string;
  achievement: string;
  totalBadgesEarned: number;
  totalBadgesAvailable: number;
  completionPercent: number;
  issuedDateFormatted: string;
  verificationUrl: string;
  headerFont?: CertificateHeaderFont;
  emblemStyle?: CertificateEmblemStyle;
}

/**
 * Generates a print-ready high-resolution A4 Landscape PDF (841.89 x 595.28 pt)
 * faithfully recreating the approved SCARVEX EDU AI Master Achievement Certificate.
 */
async function renderCertificatePdfBuffer(cert: PrintableCertificatePayload): Promise<Buffer> {
  const qrBuffer = await generateQrPngBuffer(cert.verificationUrl);
  const hasLogo = fs.existsSync(LOGO_ASSET_PATH);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      info: {
        Title: `SCARVEX EDU AI Certificate - ${cert.studentName}`,
        Author: 'SCARVEX EDU AI',
        Subject: `Master Achievement Certificate (${cert.certificateId})`,
        Creator: 'SCARVEX EDU AI Certification Engine',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = 841.89;
    const H = 595.28;
    const ACCENT_WHITE = '#FFFFFF';
    const ACCENT_LIGHT = '#D0D0D0';
    const SILVER = '#D0D0D0';
    const MUTED = '#808080';

    // 1. Pure black background
    doc.rect(0, 0, W, H).fill('#000000');

    // Subtle monochrome architectural diagonal hairlines
    doc.save();
    doc.opacity(0.14).strokeColor(ACCENT_WHITE).lineWidth(1);
    doc.moveTo(0, 155).lineTo(145, 300).stroke();
    doc.moveTo(0, 175).lineTo(125, 300).stroke();
    doc.moveTo(0, 400).lineTo(195, H).stroke();
    doc.moveTo(0, 425).lineTo(165, H).stroke();
    doc.moveTo(W - 220, 0).lineTo(W - 360, 140).stroke();
    doc.moveTo(W - 200, 0).lineTo(W - 340, 140).stroke();
    doc.restore();

    // 2. Outer geometric angular certificate border frame
    const pad = 16;
    const cut = 26;
    doc.save();
    doc
      .moveTo(pad + cut, pad)
      .lineTo(W - pad - cut, pad)
      .lineTo(W - pad, pad + cut)
      .lineTo(W - pad, H - pad - cut)
      .lineTo(W - pad - cut, H - pad)
      .lineTo(pad + cut, H - pad)
      .lineTo(pad, H - pad - cut)
      .lineTo(pad, pad + cut)
      .closePath()
      .lineWidth(2)
      .strokeColor(ACCENT_WHITE)
      .stroke();

    // Inner hairline border
    const inPad = 24;
    const inCut = 22;
    doc
      .opacity(0.45)
      .moveTo(inPad + inCut, inPad)
      .lineTo(W - inPad - inCut, inPad)
      .lineTo(W - inPad, inPad + inCut)
      .lineTo(W - inPad, H - inPad - inCut)
      .lineTo(W - inPad - inCut, H - inPad)
      .lineTo(inPad + inCut, H - inPad)
      .lineTo(inPad, H - inPad - inCut)
      .lineTo(inPad, inPad + inCut)
      .closePath()
      .lineWidth(0.85)
      .strokeColor(MUTED)
      .stroke();
    doc.restore();

    // Corner monochrome brackets
    doc.save();
    doc.fillColor(ACCENT_WHITE);
    // Top-left bevel accent
    doc.polygon([0, 0], [82, 0], [66, 12], [12, 12], [12, 66], [0, 82]).fill();
    // Top-right bevel accent
    doc.polygon([W, 0], [W - 82, 0], [W - 66, 12], [W - 12, 12], [W - 12, 66], [W, 82]).fill();
    // Bottom-left bevel accent
    doc.polygon([0, H], [82, H], [66, H - 12], [12, H - 12], [12, H - 66], [0, H - 82]).fill();
    // Bottom-right bevel accent
    doc.polygon([W, H], [W - 82, H], [W - 66, H - 12], [W - 12, H - 12], [W - 12, H - 66], [W, H - 82]).fill();
    doc.restore();

    // 3. Top-Left Brand Lockup (SCARVEX EDU AI)
    doc.save();
    doc.roundedRect(46, 38, 72, 72, 12).fill('#0A0A0A').lineWidth(1.5).strokeColor(ACCENT_WHITE).stroke();
    if (hasLogo) {
      try {
        doc.image(LOGO_ASSET_PATH, 51, 43, { fit: [62, 62], align: 'center', valign: 'center' });
      } catch {
        doc.font('Helvetica-Bold').fontSize(26).fillColor('#FFFFFF').text('S', 46, 58, { width: 72, align: 'center' });
      }
    } else {
      doc.font('Helvetica-Bold').fontSize(26).fillColor('#FFFFFF').text('S', 46, 58, { width: 72, align: 'center' });
    }
    // Vertical brand separator
    doc.moveTo(131, 42).lineTo(131, 108).lineWidth(1.2).strokeColor('#D0D0D0').stroke();
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#FFFFFF').text('SCARVEX', 143, 44, { characterSpacing: 1.5 });
    doc.font('Helvetica-Bold').fontSize(21).fillColor(ACCENT_LIGHT).text('EDU AI', 143, 69, { characterSpacing: 1.5 });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(SILVER)
      .text('LEARN  •  PRACTICE  •  GROW', 143, 96, { characterSpacing: 0.8 });
    doc.restore();

    // 4. Top-Center Master Achievement Crest (Customizable Emblem Style)
    const cx = W / 2;
    const emblemY = 78;
    const emblemStyle: CertificateEmblemStyle =
      cert.emblemStyle && ALLOWED_EMBLEM_STYLES.has(cert.emblemStyle)
        ? cert.emblemStyle
        : 'laurel_crest';
    doc.save();
    if (emblemStyle === 'royal_shield') {
      // Twin heraldic wing strokes
      doc.save().strokeColor(ACCENT_WHITE).lineWidth(1.6);
      doc.moveTo(cx - 38, emblemY - 12).lineTo(cx - 66, emblemY - 22).lineTo(cx - 56, emblemY - 4).lineTo(cx - 68, emblemY + 6).lineTo(cx - 42, emblemY + 14).stroke();
      doc.moveTo(cx + 38, emblemY - 12).lineTo(cx + 66, emblemY - 22).lineTo(cx + 56, emblemY - 4).lineTo(cx + 68, emblemY + 6).lineTo(cx + 42, emblemY + 14).stroke();
      doc.restore();
      // Crown accent
      doc.polygon([cx - 16, emblemY - 44], [cx - 8, emblemY - 35], [cx, emblemY - 48], [cx + 8, emblemY - 35], [cx + 16, emblemY - 44], [cx + 13, emblemY - 33], [cx - 13, emblemY - 33]).fill('#FFFFFF');
      // Faceted shield crest
      doc
        .moveTo(cx, emblemY - 38)
        .lineTo(cx + 40, emblemY - 26)
        .lineTo(cx + 35, emblemY + 14)
        .quadraticCurveTo(cx + 28, emblemY + 34, cx, emblemY + 42)
        .quadraticCurveTo(cx - 28, emblemY + 34, cx - 35, emblemY + 14)
        .lineTo(cx - 40, emblemY - 26)
        .closePath()
        .fill('#000000')
        .lineWidth(2)
        .strokeColor('#FFFFFF')
        .stroke();
      doc
        .moveTo(cx, emblemY - 31)
        .lineTo(cx + 33, emblemY - 21)
        .lineTo(cx + 29, emblemY + 12)
        .quadraticCurveTo(cx + 22, emblemY + 28, cx, emblemY + 35)
        .quadraticCurveTo(cx - 22, emblemY + 28, cx - 29, emblemY + 12)
        .lineTo(cx - 33, emblemY - 21)
        .closePath()
        .lineWidth(1.2)
        .strokeColor(MUTED)
        .stroke();
    } else if (emblemStyle === 'orbital_star') {
      // Twin gyro orbital ellipses
      doc.save().translate(cx, emblemY).rotate(-22);
      doc.ellipse(0, 0, 68, 22).lineWidth(1.3).strokeColor(ACCENT_LIGHT).stroke();
      doc.restore();
      doc.save().translate(cx, emblemY).rotate(22);
      doc.ellipse(0, 0, 68, 22).lineWidth(1.3).strokeColor(ACCENT_WHITE).stroke();
      doc.restore();
      // Orbital nodes
      doc.circle(cx - 58, emblemY - 14, 3).fill('#FFFFFF');
      doc.circle(cx + 58, emblemY + 14, 3).fill('#FFFFFF');
      // Core seal circle
      doc.circle(cx, emblemY, 40).fill('#000000').lineWidth(2).strokeColor('#FFFFFF').stroke();
      doc.circle(cx, emblemY, 35).lineWidth(1.2).strokeColor(MUTED).stroke();
    } else if (emblemStyle === 'minimal_seal') {
      // Minimalist hairline architectural seal + cardinal diamonds
      doc.save().opacity(0.6).circle(cx, emblemY, 50).lineWidth(0.9).strokeColor(MUTED).stroke().restore();
      doc.moveTo(cx - 64, emblemY).lineTo(cx - 52, emblemY).lineWidth(1.2).strokeColor('#FFFFFF').stroke();
      doc.moveTo(cx + 52, emblemY).lineTo(cx + 64, emblemY).lineWidth(1.2).strokeColor('#FFFFFF').stroke();
      doc.polygon([cx, emblemY - 54], [cx + 4, emblemY - 50], [cx, emblemY - 46], [cx - 4, emblemY - 50]).fill('#FFFFFF');
      doc.circle(cx, emblemY, 43).fill('#000000').lineWidth(1.8).strokeColor('#FFFFFF').stroke();
      doc.circle(cx, emblemY, 37).lineWidth(1).strokeColor(ACCENT_LIGHT).stroke();
    } else {
      // Default: Laurel Crest
      doc.circle(cx, emblemY, 44).fill('#000000').lineWidth(2).strokeColor('#FFFFFF').stroke();
      doc.circle(cx, emblemY, 39).lineWidth(1.2).strokeColor(MUTED).stroke();

      // Left & Right Laurel Leaves (crisp geometric arcs)
      for (const side of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const angle = (-62 + i * 20) * (Math.PI / 180);
          const rx = cx + side * (51 + Math.cos(angle) * 6);
          const ry = emblemY + Math.sin(angle) * 44;
          doc.save();
          doc.translate(rx, ry).rotate(side * (25 + i * 8));
          doc.ellipse(0, 0, 7, 3.2).fill(i % 2 === 0 ? ACCENT_WHITE : ACCENT_LIGHT);
          doc.restore();
        }
      }
    }

    if (hasLogo) {
      try {
        doc.image(LOGO_ASSET_PATH, cx - 22, emblemY - 26, { fit: [44, 44], align: 'center', valign: 'center' });
      } catch {
        doc.font('Helvetica-Bold').fontSize(18).fillColor('#FFFFFF').text('S', cx - 20, emblemY - 14, { width: 40, align: 'center' });
      }
    }
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#FFFFFF').text('SCARVEX', cx - 32, emblemY + 14, { width: 64, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(5.5).fillColor(ACCENT_LIGHT).text('EDU AI', cx - 32, emblemY + 22, { width: 64, align: 'center' });

    // Monochrome ribbon banner "MASTER ACHIEVEMENT"
    doc.roundedRect(cx - 64, emblemY + 30, 128, 17, 4).fill(ACCENT_WHITE).lineWidth(1).strokeColor('#FFFFFF').stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#000000')
      .text('MASTER ACHIEVEMENT', cx - 64, emblemY + 35, { width: 128, align: 'center', characterSpacing: 0.7 });

    // 3 stars beneath ribbon
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF').text('★   ★   ★', cx - 40, emblemY + 50, { width: 80, align: 'center' });
    doc.restore();

    // 5. Top-Right Tagline
    doc.save();
    doc
      .font('Helvetica-Oblique')
      .fontSize(15)
      .fillColor('#FFFFFF')
      .text('Smarter Learning.', W - 240, 48, { width: 190, align: 'right' });
    doc
      .font('Helvetica-Oblique')
      .fontSize(15)
      .fillColor('#FFFFFF')
      .text('A Brighter Future.', W - 240, 68, { width: 190, align: 'right' });
    // Sweeping monochrome accent arc under tagline
    doc
      .moveTo(W - 210, 96)
      .quadraticCurveTo(W - 125, 86, W - 48, 92)
      .lineWidth(1.5)
      .strokeColor(ACCENT_LIGHT)
      .stroke();
    doc.restore();

    // 6. Left subtle watermark emblem & Right sleek futuristic AI circuit motif
    doc.save();
    if (hasLogo) {
      doc.opacity(0.14);
      try {
        doc.image(LOGO_ASSET_PATH, 44, 275, { fit: [108, 108] });
      } catch {
        // ignore
      }
    }
    doc.restore();

    // Right-side monochrome geometric neural emblem
    doc.save();
    doc.opacity(0.24).strokeColor(ACCENT_WHITE).lineWidth(1.2);
    doc.circle(W - 72, 265, 58).stroke();
    doc.circle(W - 72, 265, 42).stroke();
    doc.circle(W - 72, 265, 16).fill(ACCENT_LIGHT);
    doc.moveTo(W - 130, 265).lineTo(W - 155, 265).stroke();
    doc.moveTo(W - 115, 224).lineTo(W - 148, 200).stroke();
    doc.moveTo(W - 115, 306).lineTo(W - 148, 330).stroke();
    doc.circle(W - 155, 265, 3).fill(ACCENT_WHITE);
    doc.circle(W - 148, 200, 3).fill(ACCENT_WHITE);
    doc.circle(W - 148, 330, 3).fill(ACCENT_WHITE);
    doc.restore();

    // 7. Horizontal hairline separator beneath crest
    doc.save();
    doc.moveTo(110, 152).lineTo(W - 110, 152).lineWidth(1).strokeColor('#303030').stroke();
    doc.circle(cx - 120, 152, 2.5).fill('#FFFFFF');
    doc.circle(cx + 120, 152, 2.5).fill('#FFFFFF');
    doc.restore();

    // 8. Title: CERTIFICATE OF ACHIEVEMENT (Customizable Header Font)
    const headerFont: CertificateHeaderFont =
      cert.headerFont && ALLOWED_HEADER_FONTS.has(cert.headerFont)
        ? cert.headerFont
        : 'classic_serif';
    const pdfHeaderConfig: Record<
      CertificateHeaderFont,
      { titleFont: string; titleSize: number; titleSpacing: number; subFont: string }
    > = {
      classic_serif: { titleFont: 'Times-Bold', titleSize: 48, titleSpacing: 4.2, subFont: 'Times-Bold' },
      editorial_display: { titleFont: 'Times-BoldItalic', titleSize: 48, titleSpacing: 2.6, subFont: 'Times-Bold' },
      modern_geometric: { titleFont: 'Helvetica-Bold', titleSize: 44, titleSpacing: 3.6, subFont: 'Helvetica-Bold' },
      monograph_tech: { titleFont: 'Courier-Bold', titleSize: 42, titleSpacing: 4.4, subFont: 'Courier-Bold' },
    };
    const hf = pdfHeaderConfig[headerFont];

    doc
      .font(hf.titleFont)
      .fontSize(hf.titleSize)
      .fillColor('#FFFFFF')
      .text('CERTIFICATE', 0, 165, { width: W, align: 'center', characterSpacing: hf.titleSpacing });

    // Flanking lines around OF ACHIEVEMENT
    doc.save();
    doc.moveTo(145, 227).lineTo(255, 227).lineWidth(1.2).strokeColor('#808080').stroke();
    doc.moveTo(W - 255, 227).lineTo(W - 145, 227).lineWidth(1.2).strokeColor('#808080').stroke();
    doc.restore();

    doc
      .font(hf.subFont)
      .fontSize(15)
      .fillColor(ACCENT_LIGHT)
      .text('O F   A C H I E V E M E N T', 0, 219, { width: W, align: 'center', characterSpacing: 2.5 });

    // 9. Achievement Statement
    doc
      .font('Helvetica')
      .fontSize(12.5)
      .fillColor('#D0D0D0')
      .text('This certificate is proudly awarded for successfully earning', 90, 250, {
        width: W - 180,
        align: 'center',
      });
    doc
      .font('Helvetica')
      .fontSize(12.5)
      .fillColor('#D0D0D0')
      .text('all available achievement badges on ', 90, 268, {
        width: W - 180,
        align: 'center',
        continued: true,
      })
      .font('Helvetica-Bold')
      .fillColor('#FFFFFF')
      .text('SCARVEX EDU AI.');

    // 10. "Presented to" + Dynamic Student Full Name
    doc.save();
    doc.moveTo(220, 304).lineTo(355, 304).lineWidth(0.9).strokeColor('#808080').stroke();
    doc.moveTo(W - 355, 304).lineTo(W - 220, 304).lineWidth(0.9).strokeColor('#808080').stroke();
    doc.restore();

    doc
      .font('Times-Italic')
      .fontSize(13)
      .fillColor('#D0D0D0')
      .text('Presented to', 0, 296, { width: W, align: 'center' });

    // Dynamically size name to fit long names gracefully
    const nameLen = cert.studentName.length;
    const nameFontSize = nameLen > 34 ? 26 : nameLen > 24 ? 32 : 40;
    doc
      .font('Times-BoldItalic')
      .fontSize(nameFontSize)
      .fillColor('#FFFFFF')
      .text(cert.studentName, 80, 318, { width: W - 160, align: 'center' });

    // Diamond divider below name
    doc.save();
    doc.moveTo(190, 372).lineTo(cx - 12, 372).lineWidth(1.5).strokeColor('#808080').stroke();
    doc.moveTo(cx + 12, 372).lineTo(W - 190, 372).lineWidth(1.5).strokeColor('#808080').stroke();
    doc.polygon([cx, 364], [cx + 8, 372], [cx, 380], [cx - 8, 372]).fill('#FFFFFF');
    doc.restore();

    // 11. Total Badges Earned Banner (Chamfered Hexagonal Frame)
    const pillW = 390;
    const pillH = 34;
    const pillX = cx - pillW / 2;
    const pillY = 390;
    doc.save();
    doc
      .moveTo(pillX + 14, pillY)
      .lineTo(pillX + pillW - 14, pillY)
      .lineTo(pillX + pillW, pillY + pillH / 2)
      .lineTo(pillX + pillW - 14, pillY + pillH)
      .lineTo(pillX + 14, pillY + pillH)
      .lineTo(pillX, pillY + pillH / 2)
      .closePath()
      .fill('#0A0A0A')
      .lineWidth(1.4)
      .strokeColor('#FFFFFF')
      .stroke();

    // Star emblem inside pill
    doc.circle(pillX + 34, pillY + pillH / 2, 10).fill('#FFFFFF');
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#000000').text('★', pillX + 24, pillY + 10, { width: 20, align: 'center' });

    doc
      .font('Helvetica-Bold')
      .fontSize(13.5)
      .fillColor('#FFFFFF')
      .text(`Total Badges Earned: ${cert.totalBadgesEarned}/${cert.totalBadgesAvailable} `, pillX + 46, pillY + 10, {
        width: pillW - 56,
        align: 'center',
        continued: true,
      })
      .fillColor('#D0D0D0')
      .text(`(${cert.completionPercent}%)`);
    doc.restore();

    // 12. Bottom Verification & Signature Strip (4 balanced columns)
    const rowY = 446;

    // Column 1: Completion Date
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Completion Date', 76, rowY + 8);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#FFFFFF').text(cert.issuedDateFormatted, 76, rowY + 23, { width: 150 });

    // Divider 1
    doc.save().moveTo(234, rowY + 4).lineTo(234, rowY + 62).lineWidth(0.8).strokeColor('#303030').stroke().restore();

    // Column 2: Certificate ID
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Certificate ID', 252, rowY + 8);
    doc.font('Courier-Bold').fontSize(11.5).fillColor('#FFFFFF').text(cert.certificateId, 252, rowY + 23, { width: 160 });
    doc.font('Helvetica').fontSize(7).fillColor('#808080').text('Verified Master Credential', 252, rowY + 41);

    // Divider 2
    doc.save().moveTo(426, rowY + 4).lineTo(426, rowY + 62).lineWidth(0.8).strokeColor('#303030').stroke().restore();

    // Column 3: Real Programmatic Verification QR Code
    const qrBoxSize = 62;
    const qrX = 466;
    const qrY = rowY - 2;
    doc.save();
    doc.roundedRect(qrX - 4, qrY - 4, qrBoxSize + 8, qrBoxSize + 8, 6).fill('#FFFFFF').lineWidth(1.5).strokeColor('#FFFFFF').stroke();
    doc.image(qrBuffer, qrX, qrY, { width: qrBoxSize, height: qrBoxSize });
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#D0D0D0').text('SCAN TO VERIFY', qrX - 18, qrY + qrBoxSize + 8, {
      width: qrBoxSize + 36,
      align: 'center',
      characterSpacing: 0.6,
    });
    doc.restore();

    // Divider 3
    doc.save().moveTo(578, rowY + 4).lineTo(578, rowY + 62).lineWidth(0.8).strokeColor('#303030').stroke().restore();

    // Column 4: Authorized Signature (SCARVEX EDU AI)
    doc
      .font('Times-BoldItalic')
      .fontSize(24)
      .fillColor('#FFFFFF')
      .text('Scarvex', 600, rowY - 2, { width: 165, align: 'center' });
    doc.save().moveTo(605, rowY + 30).lineTo(760, rowY + 30).lineWidth(0.9).strokeColor('#D0D0D0').stroke().restore();
    doc.font('Helvetica').fontSize(8.5).fillColor('#D0D0D0').text('Authorized Signature', 600, rowY + 36, { width: 165, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#FFFFFF').text('SCARVEX EDU AI', 600, rowY + 49, { width: 165, align: 'center', characterSpacing: 0.8 });

    // 13. Footer
    doc.save();
    doc.moveTo(150, H - 56).lineTo(258, H - 56).lineWidth(0.8).strokeColor('#303030').stroke();
    doc.moveTo(W - 258, H - 56).lineTo(W - 150, H - 56).lineWidth(0.8).strokeColor('#303030').stroke();
    doc.restore();

    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#D0D0D0')
      .text('LEARN   •   EXPLORE   •   ACHIEVE', 0, H - 62, { width: W, align: 'center', characterSpacing: 1.6 });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(MUTED)
      .text('Powered by SCARVEX EDU AI', 0, H - 44, { width: W, align: 'center' });

    doc.end();
  });
}

export function registerCertificateRoutes(app: Express): void {
  // 1. Automatically verify 100% badge completion & issue (or return existing) Master Certificate
  app.post('/api/certificates/issue', async (req: Request, res: Response) => {
    try {
      const caller = await verifyCaller(req);
      if (!caller.emailVerified) {
        res.status(403).json({
          error: 'Please verify your email address before unlocking an official certificate.',
          code: 'EMAIL_NOT_VERIFIED',
        });
        return;
      }

      const origin = resolveOrigin(req);

      // Check for existing certificate first (strict duplicate prevention)
      const existingCert = await firestoreRestGet(
        `users/${encodeURIComponent(caller.uid)}/certificates/${MASTER_MILESTONE_KEY}`,
        caller.idToken,
      );

      if (existingCert && typeof existingCert.certificateId === 'string') {
        const verificationUrl =
          typeof existingCert.verificationUrl === 'string' && existingCert.verificationUrl.includes('/verify/')
            ? existingCert.verificationUrl
            : `${origin}/verify/${existingCert.certificateId}`;
        const qrDataUrl = await generateQrDataUrl(verificationUrl);
        res.json({
          issued: true,
          alreadyExists: true,
          certificate: {
            id: MASTER_MILESTONE_KEY,
            milestoneKey: MASTER_MILESTONE_KEY,
            ownerId: caller.uid,
            certificateId: existingCert.certificateId,
            studentName: String(existingCert.studentName ?? ''),
            title: String(existingCert.title ?? CERT_TITLE),
            achievement: String(existingCert.achievement ?? CERT_ACHIEVEMENT_STATEMENT),
            totalBadgesEarned: Number(existingCert.totalBadgesEarned ?? REQUIRED_BADGE_IDS.length),
            totalBadgesAvailable: Number(existingCert.totalBadgesAvailable ?? REQUIRED_BADGE_IDS.length),
            completionPercent: Number(existingCert.completionPercent ?? 100),
            issuedAtMs: Number(existingCert.issuedAt ?? Date.now()),
            issuedDateFormatted: String(existingCert.issuedDateFormatted ?? formatCertificateDate()),
            verificationUrl,
            verificationSignature: String(existingCert.verificationSignature ?? ''),
            status: existingCert.status === 'revoked' ? 'revoked' : 'valid',
            qrDataUrl,
          },
        });
        return;
      }

      // Fetch real student profile from Firestore
      const profileDoc = await firestoreRestGet(`users/${encodeURIComponent(caller.uid)}`, caller.idToken);
      const rawName = String(profileDoc?.displayName ?? caller.authDisplayName ?? '').replace(/\s+/g, ' ').trim();

      if (!isValidRealFullName(rawName)) {
        res.status(422).json({
          error:
            'Please add your real full name in your SCARVEX profile before your official Master Achievement Certificate can be generated.',
          code: 'PROFILE_NAME_REQUIRED',
        });
        return;
      }

      // Server-side verification of ALL 19 badges in users/{uid}/user_badges
      const earnedBadgeIds = await firestoreRestListUserBadges(caller.uid, caller.idToken);
      const missingBadgeIds = REQUIRED_BADGE_IDS.filter((id) => !earnedBadgeIds.has(id));

      if (missingBadgeIds.length > 0) {
        res.status(403).json({
          error: `You have earned ${REQUIRED_BADGE_IDS.length - missingBadgeIds.length} of ${REQUIRED_BADGE_IDS.length} required badges. Complete every badge to unlock your Master Certificate.`,
          code: 'INCOMPLETE_BADGES',
          earnedCount: REQUIRED_BADGE_IDS.length - missingBadgeIds.length,
          totalRequired: REQUIRED_BADGE_IDS.length,
          missingBadgeIds,
        });
        return;
      }

      // Mint globally unique certificate ID (check collision in public registry)
      const now = new Date();
      let certificateId = generateUniqueCertId(now.getFullYear());
      for (let attempt = 0; attempt < 5; attempt++) {
        const collision = await firestoreRestGet(`certificate_verifications/${encodeURIComponent(certificateId)}`);
        if (!collision) break;
        certificateId = generateUniqueCertId(now.getFullYear());
      }

      const issuedDateFormatted = formatCertificateDate(now);
      const verificationUrl = `${origin}/verify/${certificateId}`;
      const verificationSignature = signCertificatePayload(
        certificateId,
        caller.uid,
        rawName,
        REQUIRED_BADGE_IDS.length,
        MASTER_MILESTONE_KEY,
      );

      // Atomic multi-document commit: private user certificate + public verification record + notification
      const userCertName = getDocFullName(`users/${caller.uid}/certificates/${MASTER_MILESTONE_KEY}`);
      const verifyDocName = getDocFullName(`certificate_verifications/${certificateId}`);
      const notifDocName = getDocFullName(`users/${caller.uid}/notifications/cert_${MASTER_MILESTONE_KEY}`);

      await firestoreRestCommit(
        [
          {
            currentDocument: { exists: false },
            update: {
              name: userCertName,
              fields: {
                ownerId: encodeString(caller.uid),
                milestoneKey: encodeString(MASTER_MILESTONE_KEY),
                certificateId: encodeString(certificateId),
                studentName: encodeString(rawName),
                title: encodeString(CERT_TITLE),
                achievement: encodeString(CERT_ACHIEVEMENT_STATEMENT),
                totalBadgesEarned: encodeInt(REQUIRED_BADGE_IDS.length),
                totalBadgesAvailable: encodeInt(REQUIRED_BADGE_IDS.length),
                completionPercent: encodeInt(100),
                issuedDateFormatted: encodeString(issuedDateFormatted),
                verificationUrl: encodeString(verificationUrl),
                verificationSignature: encodeString(verificationSignature),
                status: encodeString('valid'),
              },
            },
            updateTransforms: [{ fieldPath: 'issuedAt', setToServerValue: 'REQUEST_TIME' }],
          },
          {
            currentDocument: { exists: false },
            update: {
              name: verifyDocName,
              fields: {
                ownerId: encodeString(caller.uid),
                certificateId: encodeString(certificateId),
                studentName: encodeString(rawName),
                title: encodeString(CERT_TITLE),
                achievement: encodeString(CERT_ACHIEVEMENT_STATEMENT),
                totalBadgesEarned: encodeInt(REQUIRED_BADGE_IDS.length),
                totalBadgesAvailable: encodeInt(REQUIRED_BADGE_IDS.length),
                completionPercent: encodeInt(100),
                issuedDateFormatted: encodeString(issuedDateFormatted),
                verificationSignature: encodeString(verificationSignature),
                status: encodeString('valid'),
              },
            },
            updateTransforms: [{ fieldPath: 'issuedAt', setToServerValue: 'REQUEST_TIME' }],
          },
          {
            update: {
              name: notifDocName,
              fields: {
                ownerId: encodeString(caller.uid),
                type: encodeString('certificate_unlocked'),
                title: encodeString('Master Achievement Certificate Unlocked!'),
                message: encodeString(
                  `Congratulations ${rawName}! You earned all ${REQUIRED_BADGE_IDS.length} badges. Certificate ID: ${certificateId}.`,
                ),
                certificateId: encodeString(certificateId),
                read: encodeBool(false),
              },
            },
            updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
        caller.idToken,
      );

      const qrDataUrl = await generateQrDataUrl(verificationUrl);

      res.status(201).json({
        issued: true,
        alreadyExists: false,
        certificate: {
          id: MASTER_MILESTONE_KEY,
          milestoneKey: MASTER_MILESTONE_KEY,
          ownerId: caller.uid,
          certificateId,
          studentName: rawName,
          title: CERT_TITLE,
          achievement: CERT_ACHIEVEMENT_STATEMENT,
          totalBadgesEarned: REQUIRED_BADGE_IDS.length,
          totalBadgesAvailable: REQUIRED_BADGE_IDS.length,
          completionPercent: 100,
          issuedAtMs: now.getTime(),
          issuedDateFormatted,
          verificationUrl,
          verificationSignature,
          status: 'valid',
          qrDataUrl,
        },
      });
    } catch (err) {
      const rawStatus = (err as { status?: number })?.status ?? 500;
      const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
      const fallback = 'Unable to issue certificate right now.';
      const safeMessage =
        status >= 500 ? fallback : sanitizeErrorForClient(err, fallback);
      console.error('[/api/certificates/issue]', status);
      res.status(status).json({ error: safeMessage });
    }
  });

  // 2. Programmatic QR generation for any valid SCARVEX certificate ID
  app.post('/api/certificates/qr', async (req: Request, res: Response) => {
    try {
      const certificateId = String(req.body?.certificateId ?? '').trim().toUpperCase();
      if (!CERT_ID_REGEX.test(certificateId)) {
        res.status(400).json({ error: 'Invalid certificate ID format.' });
        return;
      }
      const origin = resolveOrigin(req);
      const verificationUrl = `${origin}/verify/${certificateId}`;
      const qrDataUrl = await generateQrDataUrl(verificationUrl);
      res.json({ certificateId, verificationUrl, qrDataUrl });
    } catch (err) {
      console.error('[/api/certificates/qr]', err);
      res.status(500).json({ error: 'Unable to generate verification QR code.' });
    }
  });

  // 3. Public Certificate Verification Lookup (Zero PII — never exposes email, phone, or UID)
  app.get('/api/certificates/verify/:certificateId', async (req: Request, res: Response) => {
    try {
      const certificateId = String(req.params?.certificateId ?? '').trim().toUpperCase();
      if (!CERT_ID_REGEX.test(certificateId)) {
        res.status(400).json({
          found: false,
          verified: false,
          error: 'Invalid SCARVEX Certificate ID format.',
        });
        return;
      }

      const record = await firestoreRestGet(`certificate_verifications/${encodeURIComponent(certificateId)}`);
      if (!record) {
        res.status(404).json({
          found: false,
          verified: false,
          error: 'No SCARVEX EDU AI certificate was found for this ID.',
        });
        return;
      }

      const status = record.status === 'revoked' ? 'revoked' : 'valid';
      const verified = status === 'valid';

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        found: true,
        verified,
        certificate: {
          certificateId: String(record.certificateId ?? certificateId),
          studentName: String(record.studentName ?? ''),
          title: String(record.title ?? CERT_TITLE),
          achievement: String(record.achievement ?? CERT_ACHIEVEMENT_STATEMENT),
          totalBadgesEarned: Number(record.totalBadgesEarned ?? REQUIRED_BADGE_IDS.length),
          totalBadgesAvailable: Number(record.totalBadgesAvailable ?? REQUIRED_BADGE_IDS.length),
          completionPercent: Number(record.completionPercent ?? 100),
          issuedAtMs: Number(record.issuedAt ?? Date.now()),
          issuedDateFormatted: String(record.issuedDateFormatted ?? ''),
          status,
          verified,
        },
      });
    } catch (err) {
      console.error('[/api/certificates/verify]', err);
      res.status(500).json({
        found: false,
        verified: false,
        error: 'Unable to verify certificate right now. Please try again.',
      });
    }
  });

  // 4. Individual High-Resolution Print-Ready A4 Landscape PDF Generation
  app.post('/api/certificates/:certificateId/pdf', async (req: Request, res: Response) => {
    try {
      const caller = await verifyCaller(req);
      const certificateId = String(req.params?.certificateId ?? '').trim().toUpperCase();
      if (!CERT_ID_REGEX.test(certificateId)) {
        res.status(400).json({ error: 'Invalid certificate ID.' });
        return;
      }

      const certDoc = await firestoreRestGet(
        `users/${encodeURIComponent(caller.uid)}/certificates/${MASTER_MILESTONE_KEY}`,
        caller.idToken,
      );

      if (!certDoc || String(certDoc.certificateId ?? '').toUpperCase() !== certificateId) {
        res.status(404).json({ error: 'Certificate not found for your account.' });
        return;
      }

      if (certDoc.status === 'revoked') {
        res.status(403).json({ error: 'This certificate has been revoked and cannot be exported.' });
        return;
      }

      const origin = resolveOrigin(req);
      const studentName = String(certDoc.studentName ?? '').trim();
      const verificationUrl =
        typeof certDoc.verificationUrl === 'string' && certDoc.verificationUrl.includes('/verify/')
          ? certDoc.verificationUrl
          : `${origin}/verify/${certificateId}`;

      const rawHeaderFont = String(req.body?.headerFont ?? '') as CertificateHeaderFont;
      const rawEmblemStyle = String(req.body?.emblemStyle ?? '') as CertificateEmblemStyle;
      const headerFont = ALLOWED_HEADER_FONTS.has(rawHeaderFont) ? rawHeaderFont : 'classic_serif';
      const emblemStyle = ALLOWED_EMBLEM_STYLES.has(rawEmblemStyle) ? rawEmblemStyle : 'laurel_crest';

      const pdfBuffer = await renderCertificatePdfBuffer({
        certificateId,
        studentName,
        title: String(certDoc.title ?? CERT_TITLE),
        achievement: String(certDoc.achievement ?? CERT_ACHIEVEMENT_STATEMENT),
        totalBadgesEarned: Number(certDoc.totalBadgesEarned ?? REQUIRED_BADGE_IDS.length),
        totalBadgesAvailable: Number(certDoc.totalBadgesAvailable ?? REQUIRED_BADGE_IDS.length),
        completionPercent: Number(certDoc.completionPercent ?? 100),
        issuedDateFormatted: String(certDoc.issuedDateFormatted ?? formatCertificateDate()),
        verificationUrl,
        headerFont,
        emblemStyle,
      });

      const safeSlug = sanitizeFileSlug(studentName);
      const filename = `SCARVEX_Certificate_${safeSlug}_${certificateId}.pdf`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.send(pdfBuffer);
    } catch (err) {
      const rawStatus = (err as { status?: number })?.status ?? 500;
      const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
      const fallback = 'PDF generation failed. Please try again.';
      const safeMessage =
        status >= 500 ? fallback : sanitizeErrorForClient(err, fallback);
      console.error('[/api/certificates/:id/pdf]', status);
      res.status(status).json({ error: safeMessage });
    }
  });
}
