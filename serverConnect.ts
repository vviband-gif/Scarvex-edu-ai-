import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { isAllowedWsOrigin, sanitizeWsAvatarUrl, sanitizeWsDisplayName } from './serverSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveWritableUploadDir(): string {
  const preferred = path.resolve(__dirname, '.scarvex_uploads');
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'scarvex_uploads');
    try {
      if (!fs.existsSync(fallback)) {
        fs.mkdirSync(fallback, { recursive: true });
      }
    } catch {
      // non-fatal
    }
    return fallback;
  }
}

const UPLOAD_DIR = resolveWritableUploadDir();

// Read Firebase project ID & database ID from firebase-applet-config.json for cryptographic JWT verification
let FIREBASE_PROJECT_ID = 'earnest-strength-0smzh';
let FIRESTORE_DATABASE_ID = 'ai-studio-0517969f-c4c9-43e6-967d-0287a99280eb';
try {
  const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const parsed = JSON.parse(cfgRaw) as { projectId?: string; firestoreDatabaseId?: string };
  if (parsed?.projectId) FIREBASE_PROJECT_ID = parsed.projectId;
  if (parsed?.firestoreDatabaseId) FIRESTORE_DATABASE_ID = parsed.firestoreDatabaseId;
} catch {
  // fallback to defaults
}

const ADMIN_EMAIL = 'vviband@gmail.com';

// ============================================================================
// 1. CRYPTOGRAPHIC FIREBASE ID TOKEN VERIFICATION (No IAM/Admin SDK required)
// ============================================================================
interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  isAdmin: boolean;
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAtMs && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase verification certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]) || 3600, 21600) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAtMs = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec - 30) return null;

    const certs = await fetchGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = base64UrlDecode(parts[2]);
    if (!verifier.verify(cert, signature)) return null;

    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    const emailVerified = Boolean(payload.email_verified);
    return {
      uid: payload.sub,
      email,
      emailVerified,
      name: typeof payload.name === 'string' ? payload.name.slice(0, 100) : email.split('@')[0] || 'Scholar',
      isAdmin: emailVerified && email === ADMIN_EMAIL,
    };
  } catch {
    return null;
  }
}

function getBearerTokenFromReq(req: express.Request): string {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

async function fetchFirestoreDocWithToken(
  docPath: string,
  idToken: string,
): Promise<Record<string, { stringValue?: string; booleanValue?: boolean; arrayValue?: { values?: Array<{ stringValue?: string }> } }> | null> {
  if (!idToken) return null;
  try {
    const cleanPath = docPath.split('/').map((seg) => encodeURIComponent(seg)).join('/');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${cleanPath}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { fields?: Record<string, { stringValue?: string; booleanValue?: boolean; arrayValue?: { values?: Array<{ stringValue?: string }> } }> };
    return json.fields ?? null;
  } catch {
    return null;
  }
}

export async function checkFirestoreVerifiedTeacher(uid: string, idToken: string): Promise<boolean> {
  if (!uid || !idToken) return false;
  const fields = await fetchFirestoreDocWithToken(`user_permissions/${uid}`, idToken);
  if (!fields) return false;
  const role = fields.role?.stringValue || '';
  const verifiedTeacher = Boolean(fields.verifiedTeacher?.booleanValue);
  return verifiedTeacher && (role === 'teacher' || role === 'admin');
}

export async function getFirestoreMeetingHost(
  meetingId: string,
  idToken: string,
): Promise<{ hostId: string; coHostIds: string[] } | null> {
  if (!meetingId || !idToken) return null;
  const fields = await fetchFirestoreDocWithToken(`live_meetings/${meetingId}`, idToken);
  if (!fields) return null;
  const hostId = fields.hostId?.stringValue || '';
  const coHostIds = (fields.coHostIds?.arrayValue?.values || [])
    .map((v) => v.stringValue || '')
    .filter(Boolean);
  return hostId ? { hostId, coHostIds } : null;
}

async function requireConnectAuth(
  req: express.Request,
  res: express.Response,
): Promise<VerifiedAuthUser | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required. Please sign in to SCARVEX EDU AI.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(match[1].trim());
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
  return verified;
}

// ============================================================================
// 2. RATE LIMITER & MESSAGE SAFETY / ABUSE DETECTION
// ============================================================================
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxRequests) return false;
  list.push(now);
  rateBuckets.set(key, list);
  if (rateBuckets.size > 10_000) {
    for (const [k, vals] of rateBuckets) {
      if (vals.length === 0 || now - vals[vals.length - 1] > 300_000) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

const ABUSIVE_PATTERNS = [
  /\b(kill\s+yourself|kys|suicide|bomb\s+threat|shoot\s+up)\b/i,
  /\b(nude|nudes|send\s+pics|explicit\s+sex|porn|xxx)\b/i,
  /\b(f+u+c+k+|sh+i+t+|b+i+t+c+h+|sl+u+t+|wh+o+r+e+|bastard|retard)\b/i,
  /\b(free\s+crypto|whatsapp\s+me|telegram\s+@|click\s+this\s+link\s+to\s+win)\b/i,
];

const MINOR_PII_PATTERNS = [
  /\b(?:\+?\d{1,3}[\s\-]?)?(?:\(?\d{3}\)?[\s\-]?)\d{3}[\s\-]?\d{4}\b/, // phone numbers
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, // personal emails
  /\b\d{1,5}\s+[A-Za-z0-9\s]{3,25}\s+(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd)\b/i,
];

interface SafetyEvaluation {
  allowed: boolean;
  flagged: boolean;
  reason?: string;
  sanitizedText: string;
}

function evaluateMessageSafety(text: string, isMinor: boolean): SafetyEvaluation {
  const clean = String(text || '').trim().slice(0, 4000);
  if (!clean) return { allowed: true, flagged: false, sanitizedText: '' };

  for (const rx of ABUSIVE_PATTERNS) {
    if (rx.test(clean)) {
      return {
        allowed: false,
        flagged: true,
        reason: 'Message blocked by SCARVEX Student Safety filter (inappropriate or unsafe language).',
        sanitizedText: '',
      };
    }
  }

  // Repeated character spam detection (e.g., 25+ identical characters)
  if (/(.)\1{24,}/.test(clean)) {
    return {
      allowed: false,
      flagged: true,
      reason: 'Spam pattern detected. Please keep messages clear and constructive.',
      sanitizedText: '',
    };
  }

  if (isMinor) {
    for (const rx of MINOR_PII_PATTERNS) {
      if (rx.test(clean)) {
        return {
          allowed: false,
          flagged: true,
          reason:
            'Student Safety Guard: Sharing personal phone numbers, email addresses, or home addresses is restricted for under-18 accounts.',
          sanitizedText: '',
        };
      }
    }
  }

  return { allowed: true, flagged: false, sanitizedText: clean };
}

// ============================================================================
// 3. SECURE UPLOAD REGISTRY (Strict MIME, Magic-Byte & Path Traversal Guards)
// ============================================================================
interface UploadedFileMeta {
  fileId: string;
  storedName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  ownerId: string;
  category: 'avatar' | 'cover' | 'attachment' | 'voice' | 'resource';
  createdAtMs: number;
}

const uploadRegistry = new Map<string, UploadedFileMeta>();
const REGISTRY_INDEX_PATH = path.join(UPLOAD_DIR, '_index.json');
const UPLOAD_SIGNING_KEY =
  (process.env.UPLOAD_SIGNING_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

function signUploadAccessQuery(fileId: string, ttlSec = 60 * 60 * 24 * 30): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto
    .createHmac('sha256', UPLOAD_SIGNING_KEY)
    .update(`${fileId}:${exp}`)
    .digest('base64url');
  return `?exp=${exp}&sig=${sig}`;
}

function verifyUploadAccessQuery(fileId: string, expRaw: unknown, sigRaw: unknown): boolean {
  const exp = Number(expRaw);
  const sig = typeof sigRaw === 'string' ? sigRaw.trim() : '';
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !sig) return false;
  const expected = crypto
    .createHmac('sha256', UPLOAD_SIGNING_KEY)
    .update(`${fileId}:${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function loadUploadRegistry() {
  try {
    if (fs.existsSync(REGISTRY_INDEX_PATH)) {
      const items = JSON.parse(fs.readFileSync(REGISTRY_INDEX_PATH, 'utf8')) as UploadedFileMeta[];
      for (const item of items) {
        if (item?.fileId && item?.storedName) {
          uploadRegistry.set(item.fileId, item);
        }
      }
    }
  } catch {
    // start fresh
  }
}

function saveUploadRegistry() {
  try {
    const items = Array.from(uploadRegistry.values()).slice(-2000);
    fs.writeFileSync(REGISTRY_INDEX_PATH, JSON.stringify(items), 'utf8');
  } catch {
    // ignore
  }
}

loadUploadRegistry();

const ALLOWED_UPLOAD_MIMES: Record<string, { ext: string; maxBytes: number }> = {
  'image/jpeg': { ext: 'jpg', maxBytes: 5 * 1024 * 1024 },
  'image/png': { ext: 'png', maxBytes: 5 * 1024 * 1024 },
  'image/webp': { ext: 'webp', maxBytes: 5 * 1024 * 1024 },
  'application/pdf': { ext: 'pdf', maxBytes: 10 * 1024 * 1024 },
  'audio/webm': { ext: 'webm', maxBytes: 5 * 1024 * 1024 },
  'audio/ogg': { ext: 'ogg', maxBytes: 5 * 1024 * 1024 },
  'audio/mp4': { ext: 'm4a', maxBytes: 5 * 1024 * 1024 },
  'audio/mpeg': { ext: 'mp3', maxBytes: 5 * 1024 * 1024 },
  'audio/wav': { ext: 'wav', maxBytes: 5 * 1024 * 1024 },
  'text/plain': { ext: 'txt', maxBytes: 2 * 1024 * 1024 },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    ext: 'docx',
    maxBytes: 10 * 1024 * 1024,
  },
};

function verifyMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return buf[0] === 0x50 && buf[1] === 0x4b; // ZIP/OOXML
  }
  if (mimeType === 'audio/wav') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE';
  }
  if (mimeType === 'audio/ogg') {
    return buf.subarray(0, 4).toString('ascii') === 'OggS';
  }
  if (mimeType === 'audio/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (mimeType === 'audio/mpeg') {
    const isId3 = buf.subarray(0, 3).toString('ascii') === 'ID3';
    const isMpegFrame = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    return isId3 || isMpegFrame;
  }
  if (mimeType === 'audio/mp4') {
    return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (mimeType === 'text/plain') {
    // Reject binary null bytes and disguised HTML/SVG active markup
    const sample = buf.subarray(0, Math.min(buf.length, 4096));
    if (sample.includes(0x00)) return false;
    const headStr = sample.toString('utf8').trimStart().toLowerCase();
    if (headStr.startsWith('<!doctype html') || headStr.startsWith('<html') || headStr.startsWith('<svg') || headStr.startsWith('<script')) {
      return false;
    }
    return true;
  }
  return false;
}

// ============================================================================
// 4. REAL-TIME CLASSROOM & PRESENCE ROOM STATE (Server-Authoritative)
// ============================================================================
interface RoomPeer {
  ws: WebSocket;
  userId: string;
  displayName: string;
  avatarUrl: string;
  role: 'host' | 'co_host' | 'participant';
  status: 'waiting' | 'admitted';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  breakoutRoomId: string;
  joinedAtMs: number;
}

interface AttendanceEntry {
  userId: string;
  displayName: string;
  joinedAtMs: number;
  leftAtMs: number;
  totalSec: number;
  handRaises: number;
  chatCount: number;
}

interface RoomState {
  meetingId: string;
  title: string;
  hostId: string;
  waitingRoomEnabled: boolean;
  recordingActive: boolean;
  recordingConsentByUser: Record<string, boolean>;
  peers: Map<string, RoomPeer>;
  whiteboardStrokes: Array<{
    id: string;
    authorId: string;
    color: string;
    width: number;
    tool: 'pen' | 'highlighter' | 'eraser';
    points: { x: number; y: number }[];
  }>;
  polls: Array<{
    id: string;
    question: string;
    options: { id: string; text: string; votes: string[] }[];
    createdBy: string;
    createdByName: string;
    closed: boolean;
    createdAtMs: number;
  }>;
  qaItems: Array<{
    id: string;
    authorId: string;
    authorName: string;
    question: string;
    upvotes: string[];
    answered: boolean;
    answerText?: string;
    createdAtMs: number;
  }>;
  chatHistory: Array<{
    id: string;
    senderId: string;
    senderName: string;
    senderAvatarUrl: string;
    text: string;
    breakoutRoomId: string;
    isAnnouncement: boolean;
    createdAtMs: number;
  }>;
  breakoutRooms: Array<{
    id: string;
    name: string;
    topic: string;
    participantIds: string[];
    isOpen: boolean;
  }>;
  presentation: {
    active: boolean;
    presenterId: string;
    presenterName: string;
    title: string;
    slides: string[];
    currentSlide: number;
  };
  attendance: Map<string, AttendanceEntry>;
  startedAtMs: number;
  endedAtMs: number | null;
}

const activeRooms = new Map<string, RoomState>();
const meetingReports = new Map<string, Record<string, unknown>>();
const onlineSocketsByUser = new Map<string, Set<WebSocket>>();

export function getConnectRuntimeStats() {
  let activeClassroomPeers = 0;
  for (const room of activeRooms.values()) {
    activeClassroomPeers += room.peers.size;
  }
  let uploadedTotalBytes = 0;
  for (const meta of uploadRegistry.values()) {
    uploadedTotalBytes += Number(meta.sizeBytes) || 0;
  }
  return {
    activeRooms: activeRooms.size,
    activeClassroomPeers,
    onlineUsers: onlineSocketsByUser.size,
    uploadedFilesCount: uploadRegistry.size,
    uploadedTotalBytes,
  };
}

function getOrCreateRoom(meetingId: string, hostId: string, title: string, waitingRoomEnabled: boolean): RoomState {
  let room = activeRooms.get(meetingId);
  if (!room) {
    room = {
      meetingId,
      title,
      hostId,
      waitingRoomEnabled,
      recordingActive: false,
      recordingConsentByUser: {},
      peers: new Map(),
      whiteboardStrokes: [],
      polls: [],
      qaItems: [],
      chatHistory: [],
      breakoutRooms: [],
      presentation: {
        active: false,
        presenterId: '',
        presenterName: '',
        title: '',
        slides: [],
        currentSlide: 0,
      },
      attendance: new Map(),
      startedAtMs: Date.now(),
      endedAtMs: null,
    };
    activeRooms.set(meetingId, room);
  }
  return room;
}

function serializePeer(p: RoomPeer) {
  return {
    userId: p.userId,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl,
    role: p.role,
    status: p.status,
    audioEnabled: p.audioEnabled,
    videoEnabled: p.videoEnabled,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    breakoutRoomId: p.breakoutRoomId,
    joinedAtMs: p.joinedAtMs,
  };
}

function safeSendWs(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket
    }
  }
}

function broadcastRoom(room: RoomState, payload: unknown, opts?: { onlyAdmitted?: boolean; excludeUid?: string }) {
  for (const peer of room.peers.values()) {
    if (opts?.excludeUid && peer.userId === opts.excludeUid) continue;
    if (opts?.onlyAdmitted && peer.status !== 'admitted') continue;
    safeSendWs(peer.ws, payload);
  }
}

function buildMeetingReport(room: RoomState) {
  const now = Date.now();
  const attendees = Array.from(room.attendance.values()).map((a) => {
    const activePeer = room.peers.get(a.userId);
    const extraSec = activePeer ? Math.max(0, Math.round((now - a.joinedAtMs) / 1000)) : 0;
    const totalSec = a.leftAtMs > a.joinedAtMs ? a.totalSec : Math.max(a.totalSec, extraSec);
    return {
      userId: a.userId,
      displayName: a.displayName,
      joinedAtMs: a.joinedAtMs,
      leftAtMs: a.leftAtMs || now,
      durationSec: totalSec,
      handRaises: a.handRaises,
      chatCount: a.chatCount,
      status: totalSec >= 60 ? 'present' : 'left_early',
    };
  });
  return {
    meetingId: room.meetingId,
    title: room.title,
    startedAtMs: room.startedAtMs,
    endedAtMs: room.endedAtMs || now,
    durationSec: Math.max(1, Math.round(((room.endedAtMs || now) - room.startedAtMs) / 1000)),
    totalParticipants: attendees.length,
    totalChatMessages: room.chatHistory.length,
    totalPolls: room.polls.length,
    totalQuestions: room.qaItems.length,
    attendees,
  };
}

// ============================================================================
// 5. REGISTER EXPRESS ROUTES FOR SCARVEX CONNECT
// ============================================================================
export function registerConnectRoutes(app: express.Express) {
  // 5A. Verify current user's server-trusted auth & admin status
  app.get('/api/connect/auth/whoami', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    res.json({
      uid: user.uid,
      name: user.name,
      emailVerified: user.emailVerified,
      isAdmin: user.isAdmin,
      teacherCodeConfigured: Boolean(process.env.TEACHER_VERIFICATION_CODE?.trim()),
    });
  });

  // 5B. WebRTC STUN/TURN & SFU Configuration
  app.get('/api/connect/webrtc/config', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;

    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
    ];
    if (process.env.TURN_URL?.trim()) {
      const turnSecret = process.env.TURN_SECRET?.trim();
      if (turnSecret) {
        const expiryEpoch = Math.floor(Date.now() / 1000) + 12 * 3600;
        const ephemeralUsername = `${expiryEpoch}:${user.uid.slice(0, 32)}`;
        const ephemeralCredential = crypto
          .createHmac('sha1', turnSecret)
          .update(ephemeralUsername)
          .digest('base64');
        iceServers.push({
          urls: process.env.TURN_URL.trim(),
          username: ephemeralUsername,
          credential: ephemeralCredential,
        });
      } else {
        iceServers.push({
          urls: process.env.TURN_URL.trim(),
          username: process.env.TURN_USERNAME?.trim() || undefined,
          credential: process.env.TURN_CREDENTIAL?.trim() || undefined,
        });
      }
    }

    res.json({
      iceServers,
      sfuProvider: process.env.LIVEKIT_URL?.trim() ? 'livekit' : 'webrtc-mesh-signaling',
      livekitUrl: process.env.LIVEKIT_URL?.trim() || null,
      wsPath: '/ws/connect',
    });
  });

  // 5C. Server-Side Teacher Institutional Code Verification (Timing-Safe)
  app.post('/api/connect/teacher/verify-code', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    if (!checkRateLimit(`teacher_code:${user.uid}`, 5, 600_000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please try again in 10 minutes.' });
      return;
    }

    const configuredCode = (process.env.TEACHER_VERIFICATION_CODE || '').trim();
    const submittedCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (user.isAdmin) {
      res.json({ verified: true, role: 'admin', message: 'Platform administrator verified.' });
      return;
    }

    if (!configuredCode) {
      res.status(400).json({
        verified: false,
        error:
          'Institutional teacher verification code is not configured yet. Please submit a Teacher Verification Request for Admin approval.',
      });
      return;
    }

    const a = Buffer.from(submittedCode, 'utf8');
    const b = Buffer.from(configuredCode, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ verified: false, error: 'Invalid institutional verification code.' });
      return;
    }

    res.json({
      verified: true,
      role: 'teacher',
      message: 'Teacher institutional verification code accepted.',
    });
  });

  // 5D. Safety & Message Abuse Check Endpoint
  app.post('/api/connect/safety/check', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    if (!checkRateLimit(`safety:${user.uid}`, 60, 60_000)) {
      res.status(429).json({ allowed: false, error: 'Slow down! You are sending messages too quickly.' });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const isMinor = Boolean(req.body?.isMinor);
    const result = evaluateMessageSafety(text, isMinor);
    res.json(result);
  });

  // 5E. Secure Authenticated File / Image / Voice Upload (JSON Base64 payload, Magic-Byte Verified)
  app.post('/api/connect/uploads', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    if (!checkRateLimit(`upload:${user.uid}`, 20, 60_000)) {
      res.status(429).json({ error: 'Upload rate limit reached. Please wait a minute.' });
      return;
    }

    try {
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase().split(';')[0].trim() : '';
      const rawData = typeof req.body?.base64 === 'string' ? req.body.base64.replace(/^data:[^;]+;base64,/, '').trim() : '';
      const originalName =
        typeof req.body?.fileName === 'string'
          ? req.body.fileName.replace(/[^a-zA-Z0-9._\-\s]/g, '_').slice(0, 140) || 'upload'
          : 'upload';
      const categoryRaw = typeof req.body?.category === 'string' ? req.body.category : 'attachment';
      const category: UploadedFileMeta['category'] = ['avatar', 'cover', 'attachment', 'voice', 'resource'].includes(
        categoryRaw,
      )
        ? (categoryRaw as UploadedFileMeta['category'])
        : 'attachment';

      const rule = ALLOWED_UPLOAD_MIMES[mimeType];
      if (!rule) {
        res.status(400).json({
          error: `Unsupported file type (${mimeType || 'unknown'}). Allowed: JPG, PNG, WEBP, PDF, DOCX, TXT, and audio clips.`,
        });
        return;
      }

      if ((category === 'avatar' || category === 'cover') && !mimeType.startsWith('image/')) {
        res.status(400).json({ error: 'Profile and cover images must be JPG, PNG, or WEBP.' });
        return;
      }

      const cleanBase64 = rawData.replace(/\s+/g, '');
      if (!cleanBase64) {
        res.status(400).json({ error: 'Empty file payload.' });
        return;
      }
      if (cleanBase64.length > Math.ceil((rule.maxBytes * 4) / 3) + 16) {
        res.status(413).json({
          error: `File exceeds maximum allowed size (${Math.round(rule.maxBytes / (1024 * 1024))} MB).`,
        });
        return;
      }
      if (!/^[A-Za-z0-9+/]+=*$/.test(cleanBase64)) {
        res.status(400).json({ error: 'Malformed base64 file encoding.' });
        return;
      }

      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length === 0 || buffer.length > rule.maxBytes) {
        res.status(413).json({
          error: `File exceeds maximum allowed size (${Math.round(rule.maxBytes / (1024 * 1024))} MB).`,
        });
        return;
      }

      if (!verifyMagicBytes(mimeType, buffer)) {
        res.status(400).json({ error: 'File contents do not match the declared file format.' });
        return;
      }

      const fileId = crypto.randomUUID();
      const storedName = `${fileId}.${rule.ext}`;
      const targetPath = path.resolve(UPLOAD_DIR, storedName);
      if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      const meta: UploadedFileMeta = {
        fileId,
        storedName,
        originalName,
        mimeType,
        sizeBytes: buffer.length,
        ownerId: user.uid,
        category,
        createdAtMs: Date.now(),
      };
      uploadRegistry.set(fileId, meta);
      saveUploadRegistry();

      const isPublicProfileImage = category === 'avatar' || category === 'cover';
      const signedSuffix = isPublicProfileImage ? '' : signUploadAccessQuery(fileId);

      res.status(201).json({
        fileId,
        url: `/api/connect/uploads/${fileId}${signedSuffix}`,
        fileName: originalName,
        mimeType,
        sizeBytes: buffer.length,
      });
    } catch (err) {
      console.error('[/api/connect/uploads]', err);
      res.status(500).json({ error: 'Failed to store uploaded file.' });
    }
  });

  // 5F. Secure File Retrieval (No path traversal, nosniff, auth/signed-URL guard for non-profile files)
  app.get('/api/connect/uploads/:fileId', async (req, res) => {
    const fileId = String(req.params.fileId || '').trim();
    if (!/^[a-f0-9\-]{16,64}$/i.test(fileId)) {
      res.status(400).json({ error: 'Invalid file ID.' });
      return;
    }

    const meta = uploadRegistry.get(fileId);
    if (!meta) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const isPublicProfileImage = meta.category === 'avatar' || meta.category === 'cover';
    if (!isPublicProfileImage) {
      const hasValidSig = verifyUploadAccessQuery(fileId, req.query.exp, req.query.sig);
      if (!hasValidSig) {
        const authHeader = req.headers.authorization || '';
        const match = authHeader.match(/^Bearer\s+(.+)$/i);
        const token = match ? match[1].trim() : '';
        const verified = token ? await verifyFirebaseIdToken(token) : null;
        if (!verified) {
          res.status(401).json({ error: 'Authentication or valid signed file token required.' });
          return;
        }
        if (verified.uid !== meta.ownerId && !verified.isAdmin) {
          res.status(403).json({ error: 'Not authorized to access this private file.' });
          return;
        }
      }
    }

    const resolved = path.resolve(UPLOAD_DIR, meta.storedName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found on disk.' });
      return;
    }

    const safeFileName = meta.originalName.replace(/[\r\n"\\\/]/g, '_').slice(0, 120) || 'download';
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    const inlineSafe = meta.mimeType.startsWith('image/') || meta.mimeType.startsWith('audio/') || meta.mimeType === 'application/pdf';
    res.setHeader(
      'Content-Disposition',
      `${inlineSafe ? 'inline' : 'attachment'}; filename="${safeFileName}"`,
    );
    fs.createReadStream(resolved).pipe(res);
  });

  // 5G. Delete/Replace Uploaded File (Owner or Admin only)
  app.delete('/api/connect/uploads/:fileId', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    const fileId = String(req.params.fileId || '').trim();
    const meta = uploadRegistry.get(fileId);
    if (!meta) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    if (meta.ownerId !== user.uid && !user.isAdmin) {
      res.status(403).json({ error: 'Not authorized to delete this file.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, meta.storedName);
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // ignore
      }
    }
    uploadRegistry.delete(fileId);
    saveUploadRegistry();
    res.json({ deleted: true, fileId });
  });

  // 5H. Meeting Report Retrieval (Host, Co-Host, Participant, or Admin only)
  app.get('/api/connect/meetings/:meetingId/report', async (req, res) => {
    const user = await requireConnectAuth(req, res);
    if (!user) return;
    const meetingId = String(req.params.meetingId || '').trim().toUpperCase();
    const callerToken = getBearerTokenFromReq(req);

    const active = activeRooms.get(meetingId);
    if (active) {
      let authorized =
        user.isAdmin ||
        active.hostId === user.uid ||
        active.peers.has(user.uid) ||
        active.attendance.has(user.uid);
      if (!authorized) {
        const fsMeta = await getFirestoreMeetingHost(meetingId, callerToken);
        if (fsMeta && (fsMeta.hostId === user.uid || fsMeta.coHostIds.includes(user.uid))) {
          authorized = true;
        }
      }
      if (!authorized) {
        res.status(403).json({ error: 'Only meeting hosts and participants can view this report.' });
        return;
      }
      res.json({ report: buildMeetingReport(active) });
      return;
    }

    const stored = meetingReports.get(meetingId);
    if (stored) {
      let authorized =
        user.isAdmin ||
        stored.hostId === user.uid ||
        (Array.isArray(stored.attendees) &&
          stored.attendees.some(
            (att: unknown) =>
              typeof att === 'object' && att !== null && (att as { userId?: unknown }).userId === user.uid,
          ));
      if (!authorized) {
        const fsMeta = await getFirestoreMeetingHost(meetingId, callerToken);
        if (fsMeta && (fsMeta.hostId === user.uid || fsMeta.coHostIds.includes(user.uid))) {
          authorized = true;
        }
      }
      if (!authorized) {
        res.status(403).json({ error: 'Only meeting hosts and participants can view this report.' });
        return;
      }
      res.json({ report: stored });
      return;
    }

    res.status(404).json({ error: 'No live report found for this meeting yet.' });
  });
}

// ============================================================================
// 6. REAL-TIME WEBSOCKET SERVER (/ws/connect) — WEBRTC SIGNALING + CLASSROOM + PRESENCE
// ============================================================================
export function attachConnectWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/ws/connect') {
      // Allow other upgrade handlers (if any) to process
      return;
    }
    if (!isAllowedWsOrigin(request)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  function broadcastPresenceList() {
    const onlineUserIds = Array.from(onlineSocketsByUser.keys());
    const payload = JSON.stringify({ type: 'presence:list', onlineUserIds });
    for (const sockets of onlineSocketsByUser.values()) {
      for (const s of sockets) {
        if (s.readyState === WebSocket.OPEN) {
          try {
            s.send(payload);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  wss.on('connection', (ws) => {
    let authedUser: VerifiedAuthUser | null = null;
    let authedToken = '';
    let currentRoomId: string | null = null;
    let isMinorSession = false;

    const leaveCurrentRoom = () => {
      if (!currentRoomId || !authedUser) return;
      const room = activeRooms.get(currentRoomId);
      if (!room) {
        currentRoomId = null;
        return;
      }
      const peer = room.peers.get(authedUser.uid);
      if (peer) {
        const att = room.attendance.get(authedUser.uid);
        if (att) {
          const now = Date.now();
          att.leftAtMs = now;
          att.totalSec += Math.max(0, Math.round((now - peer.joinedAtMs) / 1000));
        }
        room.peers.delete(authedUser.uid);
        broadcastRoom(room, {
          type: 'room:peer_left',
          userId: authedUser.uid,
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
      }
      if (room.peers.size === 0 && room.endedAtMs) {
        meetingReports.set(room.meetingId, buildMeetingReport(room));
        activeRooms.delete(room.meetingId);
      }
      currentRoomId = null;
    };

    let msgWindowStart = Date.now();
    let msgWindowCount = 0;

    ws.on('message', async (raw) => {
      const nowMs = Date.now();
      if (nowMs - msgWindowStart > 10_000) {
        msgWindowStart = nowMs;
        msgWindowCount = 0;
      }
      msgWindowCount += 1;
      if (msgWindowCount > 120) {
        safeSendWs(ws, { type: 'error', error: 'WebSocket rate limit exceeded. Please slow down.' });
        return;
      }
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      // 1. Handshake Authentication
      if (type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const verified = await verifyFirebaseIdToken(token);
        if (!verified) {
          safeSendWs(ws, { type: 'auth:error', error: 'Invalid authentication token.' });
          ws.close(4001, 'Unauthorized');
          return;
        }
        authedUser = verified;
        authedToken = token;
        isMinorSession = Boolean(msg.isMinor);
        if (!onlineSocketsByUser.has(verified.uid)) {
          onlineSocketsByUser.set(verified.uid, new Set());
        }
        onlineSocketsByUser.get(verified.uid)!.add(ws);
        safeSendWs(ws, {
          type: 'auth:ok',
          uid: verified.uid,
          onlineUserIds: Array.from(onlineSocketsByUser.keys()),
        });
        broadcastPresenceList();
        return;
      }

      if (!authedUser) {
        safeSendWs(ws, { type: 'error', error: 'Authenticate first.' });
        return;
      }

      // 2. Network RTT Ping
      if (type === 'net:ping') {
        safeSendWs(ws, { type: 'net:pong', clientSentMs: Number(msg.clientSentMs) || Date.now(), serverMs: Date.now() });
        return;
      }

      // 3. Real-Time Messaging Typing Indicator Broadcast
      if (type === 'chat:typing') {
        const conversationId = String(msg.conversationId || '').slice(0, 128);
        const recipientIds = Array.isArray(msg.recipientIds) ? (msg.recipientIds as string[]).slice(0, 50) : [];
        const isTyping = Boolean(msg.isTyping);
        const displayName = sanitizeWsDisplayName(msg.displayName, authedUser.name, authedUser.isAdmin, 80);
        for (const targetUid of recipientIds) {
          if (targetUid === authedUser.uid) continue;
          const sockets = onlineSocketsByUser.get(targetUid);
          if (sockets) {
            for (const s of sockets) {
              safeSendWs(s, {
                type: 'chat:typing',
                conversationId,
                userId: authedUser.uid,
                displayName,
                isTyping,
              });
            }
          }
        }
        return;
      }

      // 4. Join Live Classroom Room
      if (type === 'room:join') {
        const meetingId = String(msg.meetingId || '').trim().toUpperCase();
        if (!/^SCX-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(meetingId)) {
          safeSendWs(ws, { type: 'error', error: 'Invalid Meeting ID.' });
          return;
        }
        leaveCurrentRoom();

        const title = String(msg.title || 'Live Classroom').slice(0, 160);
        const existingRoom = activeRooms.get(meetingId);
        const waitingRoomEnabled = Boolean(msg.waitingRoomEnabled);
        const displayName = sanitizeWsDisplayName(msg.displayName, authedUser.name, authedUser.isAdmin, 100);
        const avatarUrl = sanitizeWsAvatarUrl(msg.avatarUrl);

        // Security: Verify host identity against Firestore when cold-booting a room; never trust msg.isHost alone.
        let fsMeeting: { hostId: string; coHostIds: string[] } | null = null;
        if (!existingRoom && authedToken) {
          fsMeeting = await getFirestoreMeetingHost(meetingId, authedToken);
        }
        const rawClaimedHostId = String(msg.hostId || '').trim().slice(0, 128);
        const initialHostId = existingRoom
          ? existingRoom.hostId
          : fsMeeting
            ? fsMeeting.hostId
            : /^[a-zA-Z0-9_-]{4,128}$/.test(rawClaimedHostId)
              ? rawClaimedHostId
              : authedUser.uid;
        const room = getOrCreateRoom(meetingId, initialHostId, title, waitingRoomEnabled);

        const actualIsHost = room.hostId === authedUser.uid || authedUser.isAdmin;
        const actualIsCoHost = Boolean(fsMeeting?.coHostIds.includes(authedUser.uid));
        const status: 'waiting' | 'admitted' =
          actualIsHost || actualIsCoHost || !room.waitingRoomEnabled ? 'admitted' : 'waiting';

        const peer: RoomPeer = {
          ws,
          userId: authedUser.uid,
          displayName,
          avatarUrl,
          role: actualIsHost ? 'host' : actualIsCoHost ? 'co_host' : 'participant',
          status,
          audioEnabled: Boolean(msg.audioEnabled ?? true),
          videoEnabled: Boolean(msg.videoEnabled ?? true),
          screenSharing: Boolean(msg.screenSharing ?? false),
          handRaised: false,
          breakoutRoomId: 'main',
          joinedAtMs: Date.now(),
        };

        room.peers.set(authedUser.uid, peer);
        currentRoomId = meetingId;

        if (status === 'admitted') {
          const existingAtt = room.attendance.get(authedUser.uid);
          if (!existingAtt) {
            room.attendance.set(authedUser.uid, {
              userId: authedUser.uid,
              displayName,
              joinedAtMs: peer.joinedAtMs,
              leftAtMs: 0,
              totalSec: 0,
              handRaises: 0,
              chatCount: 0,
            });
          }
        }

        // Send room state only after admission; waiting-room peers receive minimal redacted state until admitted
        if (status === 'admitted') {
          safeSendWs(ws, {
            type: 'room:state',
            meetingId,
            title: room.title,
            hostId: room.hostId,
            waitingRoomEnabled: room.waitingRoomEnabled,
            recordingActive: room.recordingActive,
            selfStatus: status,
            selfRole: peer.role,
            peers: Array.from(room.peers.values()).map(serializePeer),
            whiteboardStrokes: room.whiteboardStrokes,
            polls: room.polls,
            qaItems: room.qaItems,
            chatHistory: room.chatHistory.slice(-100),
            breakoutRooms: room.breakoutRooms,
            presentation: room.presentation,
            startedAtMs: room.startedAtMs,
          });
        } else {
          safeSendWs(ws, {
            type: 'room:state',
            meetingId,
            title: room.title,
            hostId: room.hostId,
            waitingRoomEnabled: room.waitingRoomEnabled,
            recordingActive: false,
            selfStatus: status,
            selfRole: peer.role,
            peers: [serializePeer(peer)],
            whiteboardStrokes: [],
            polls: [],
            qaItems: [],
            chatHistory: [],
            breakoutRooms: [],
            presentation: { active: false, presenterId: '', presenterName: '', title: '', slides: [], currentSlide: 0 },
            startedAtMs: room.startedAtMs,
          });
        }

        broadcastRoom(
          room,
          {
            type: 'room:peer_joined',
            peer: serializePeer(peer),
            peers: Array.from(room.peers.values()).map(serializePeer),
          },
          { excludeUid: authedUser.uid, onlyAdmitted: true },
        );
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      // All subsequent actions require being inside a live room
      if (!currentRoomId) return;
      const room = activeRooms.get(currentRoomId);
      if (!room) return;
      const selfPeer = room.peers.get(authedUser.uid);
      if (!selfPeer) return;
      const isHostOrCoHost = selfPeer.role === 'host' || selfPeer.role === 'co_host' || authedUser.isAdmin;

      // 5. WebRTC Signaling Relay (Offer, Answer, ICE Candidate)
      if (type === 'webrtc:offer' || type === 'webrtc:answer' || type === 'webrtc:ice-candidate') {
        if (selfPeer.status !== 'admitted') return;
        const targetUserId = String(msg.targetUserId || '');
        const targetPeer = room.peers.get(targetUserId);
        if (!targetPeer || targetPeer.status !== 'admitted') return;
        safeSendWs(targetPeer.ws, {
          type,
          fromUserId: authedUser.uid,
          payload: msg.payload,
        });
        return;
      }

      // 6. Waiting Room Admission / Denial / Kick / Co-host / Mute Enforcement
      if (type === 'room:admit' && isHostOrCoHost) {
        const target = room.peers.get(String(msg.targetUserId || ''));
        if (target && target.status === 'waiting') {
          target.status = 'admitted';
          target.joinedAtMs = Date.now();
          if (!room.attendance.has(target.userId)) {
            room.attendance.set(target.userId, {
              userId: target.userId,
              displayName: target.displayName,
              joinedAtMs: target.joinedAtMs,
              leftAtMs: 0,
              totalSec: 0,
              handRaises: 0,
              chatCount: 0,
            });
          }
          safeSendWs(target.ws, {
            type: 'room:admitted',
            peers: Array.from(room.peers.values()).map(serializePeer),
            whiteboardStrokes: room.whiteboardStrokes,
            polls: room.polls,
            qaItems: room.qaItems,
            chatHistory: room.chatHistory.slice(-100),
            breakoutRooms: room.breakoutRooms,
            presentation: room.presentation,
          });
          broadcastRoom(room, {
            type: 'room:peers_updated',
            peers: Array.from(room.peers.values()).map(serializePeer),
          });
        }
        return;
      }

      if (type === 'room:kick' && isHostOrCoHost) {
        const targetUid = String(msg.targetUserId || '');
        const target = room.peers.get(targetUid);
        if (target && target.userId !== room.hostId) {
          safeSendWs(target.ws, { type: 'room:removed', reason: 'Removed by classroom host.' });
          room.peers.delete(targetUid);
          broadcastRoom(room, {
            type: 'room:peers_updated',
            peers: Array.from(room.peers.values()).map(serializePeer),
          });
        }
        return;
      }

      if (type === 'room:promote_cohost' && (selfPeer.role === 'host' || authedUser.isAdmin)) {
        const target = room.peers.get(String(msg.targetUserId || ''));
        if (target && target.userId !== room.hostId) {
          target.role = target.role === 'co_host' ? 'participant' : 'co_host';
          broadcastRoom(room, {
            type: 'room:peers_updated',
            peers: Array.from(room.peers.values()).map(serializePeer),
          });
        }
        return;
      }

      if (type === 'room:mute_peer' && isHostOrCoHost) {
        const target = room.peers.get(String(msg.targetUserId || ''));
        if (target) {
          target.audioEnabled = false;
          safeSendWs(target.ws, { type: 'room:force_mute', byName: selfPeer.displayName });
          broadcastRoom(room, {
            type: 'room:peers_updated',
            peers: Array.from(room.peers.values()).map(serializePeer),
          });
        }
        return;
      }

      if (type === 'room:mute_all' && isHostOrCoHost) {
        for (const p of room.peers.values()) {
          if (p.role === 'participant') {
            p.audioEnabled = false;
            safeSendWs(p.ws, { type: 'room:force_mute', byName: selfPeer.displayName });
          }
        }
        broadcastRoom(room, {
          type: 'room:peers_updated',
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
        return;
      }

      // 7. Media State, Hand Raise & Reactions
      if (type === 'media:state' && selfPeer.status === 'admitted') {
        if (typeof msg.audioEnabled === 'boolean') selfPeer.audioEnabled = msg.audioEnabled;
        if (typeof msg.videoEnabled === 'boolean') selfPeer.videoEnabled = msg.videoEnabled;
        if (typeof msg.screenSharing === 'boolean') selfPeer.screenSharing = msg.screenSharing;
        broadcastRoom(room, {
          type: 'room:peers_updated',
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
        return;
      }

      if (type === 'room:hand' && selfPeer.status === 'admitted') {
        selfPeer.handRaised = Boolean(msg.raised);
        if (selfPeer.handRaised) {
          const att = room.attendance.get(authedUser.uid);
          if (att) att.handRaises += 1;
        }
        broadcastRoom(room, {
          type: 'room:peers_updated',
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
        return;
      }

      if (type === 'room:reaction' && selfPeer.status === 'admitted') {
        const emoji = String(msg.emoji || '👍').slice(0, 8);
        broadcastRoom(
          room,
          {
            type: 'room:reaction',
            id: crypto.randomUUID(),
            userId: authedUser.uid,
            displayName: selfPeer.displayName,
            emoji,
            createdAtMs: Date.now(),
          },
          { onlyAdmitted: true },
        );
        return;
      }

      // 8. Live Classroom Chat & Teacher Announcements
      if (type === 'room:chat' && selfPeer.status === 'admitted') {
        const rawText = String(msg.text || '');
        const safety = evaluateMessageSafety(rawText, isMinorSession);
        if (!safety.allowed) {
          safeSendWs(ws, { type: 'room:safety_warning', reason: safety.reason });
          return;
        }
        if (!safety.sanitizedText) return;
        const isAnnouncement = Boolean(msg.isAnnouncement) && isHostOrCoHost;
        const item = {
          id: crypto.randomUUID(),
          senderId: authedUser.uid,
          senderName: selfPeer.displayName,
          senderAvatarUrl: selfPeer.avatarUrl,
          text: safety.sanitizedText.slice(0, 1200),
          breakoutRoomId: isAnnouncement ? 'all' : selfPeer.breakoutRoomId,
          isAnnouncement,
          createdAtMs: Date.now(),
        };
        room.chatHistory.push(item);
        if (room.chatHistory.length > 200) room.chatHistory.shift();
        const att = room.attendance.get(authedUser.uid);
        if (att) att.chatCount += 1;
        broadcastRoom(room, { type: 'room:chat', item }, { onlyAdmitted: true });
        return;
      }

      // 9. Interactive Synced Whiteboard (Idempotent by stroke id)
      if (type === 'whiteboard:stroke' && selfPeer.status === 'admitted') {
        const stroke = msg.stroke as RoomState['whiteboardStrokes'][number] | undefined;
        if (!stroke || !stroke.id || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
        if (room.whiteboardStrokes.some((s) => s.id === stroke.id)) return;
        const cleanStroke = {
          id: String(stroke.id).slice(0, 64),
          authorId: authedUser.uid,
          color: String(stroke.color || '#FFFFFF').slice(0, 24),
          width: Math.max(1, Math.min(24, Number(stroke.width) || 3)),
          tool: (['pen', 'highlighter', 'eraser'].includes(stroke.tool) ? stroke.tool : 'pen') as
            | 'pen'
            | 'highlighter'
            | 'eraser',
          points: stroke.points.slice(0, 500).map((pt) => ({
            x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
            y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
          })),
        };
        room.whiteboardStrokes.push(cleanStroke);
        if (room.whiteboardStrokes.length > 350) room.whiteboardStrokes.shift();
        broadcastRoom(room, { type: 'whiteboard:stroke', stroke: cleanStroke }, { onlyAdmitted: true, excludeUid: authedUser.uid });
        return;
      }

      if (type === 'whiteboard:clear' && isHostOrCoHost) {
        room.whiteboardStrokes = [];
        broadcastRoom(room, { type: 'whiteboard:cleared' }, { onlyAdmitted: true });
        return;
      }

      if (type === 'whiteboard:undo' && selfPeer.status === 'admitted') {
        const idx = [...room.whiteboardStrokes].reverse().findIndex((s) => s.authorId === authedUser!.uid || isHostOrCoHost);
        if (idx !== -1) {
          const actualIdx = room.whiteboardStrokes.length - 1 - idx;
          room.whiteboardStrokes.splice(actualIdx, 1);
          broadcastRoom(room, { type: 'whiteboard:sync', strokes: room.whiteboardStrokes }, { onlyAdmitted: true });
        }
        return;
      }

      // 10. Presentation Slide Sharing
      if (type === 'presentation:update' && selfPeer.status === 'admitted') {
        const active = Boolean(msg.active);
        const slides = Array.isArray(msg.slides)
          ? (msg.slides as string[]).slice(0, 40).map((s) => String(s).slice(0, 2500))
          : room.presentation.slides;
        room.presentation = {
          active,
          presenterId: active ? authedUser.uid : '',
          presenterName: active ? selfPeer.displayName : '',
          title: String(msg.title || room.presentation.title || 'Class Presentation').slice(0, 140),
          slides,
          currentSlide: Math.max(0, Math.min(Math.max(0, slides.length - 1), Number(msg.currentSlide) || 0)),
        };
        broadcastRoom(room, { type: 'presentation:sync', presentation: room.presentation }, { onlyAdmitted: true });
        return;
      }

      // 11. Live Polls & Q&A
      if (type === 'poll:create' && isHostOrCoHost) {
        const question = String(msg.question || '').trim().slice(0, 240);
        const rawOptions = Array.isArray(msg.options) ? (msg.options as string[]) : [];
        const options = rawOptions
          .map((o) => String(o || '').trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 6)
          .map((text, idx) => ({ id: `opt_${idx}_${Date.now().toString(36)}`, text, votes: [] as string[] }));
        if (!question || options.length < 2) return;
        room.polls.unshift({
          id: crypto.randomUUID(),
          question,
          options,
          createdBy: authedUser.uid,
          createdByName: selfPeer.displayName,
          closed: false,
          createdAtMs: Date.now(),
        });
        broadcastRoom(room, { type: 'polls:sync', polls: room.polls }, { onlyAdmitted: true });
        return;
      }

      if (type === 'poll:vote' && selfPeer.status === 'admitted') {
        const poll = room.polls.find((p) => p.id === String(msg.pollId || ''));
        if (!poll || poll.closed) return;
        const optId = String(msg.optionId || '');
        for (const opt of poll.options) {
          opt.votes = opt.votes.filter((u) => u !== authedUser!.uid);
          if (opt.id === optId) opt.votes.push(authedUser.uid);
        }
        broadcastRoom(room, { type: 'polls:sync', polls: room.polls }, { onlyAdmitted: true });
        return;
      }

      if (type === 'poll:close' && isHostOrCoHost) {
        const poll = room.polls.find((p) => p.id === String(msg.pollId || ''));
        if (poll) {
          poll.closed = true;
          broadcastRoom(room, { type: 'polls:sync', polls: room.polls }, { onlyAdmitted: true });
        }
        return;
      }

      if (type === 'qa:ask' && selfPeer.status === 'admitted') {
        const question = String(msg.question || '').trim().slice(0, 400);
        if (!question) return;
        const safety = evaluateMessageSafety(question, isMinorSession);
        if (!safety.allowed) {
          safeSendWs(ws, { type: 'room:safety_warning', reason: safety.reason });
          return;
        }
        room.qaItems.unshift({
          id: crypto.randomUUID(),
          authorId: authedUser.uid,
          authorName: selfPeer.displayName,
          question: safety.sanitizedText,
          upvotes: [authedUser.uid],
          answered: false,
          createdAtMs: Date.now(),
        });
        broadcastRoom(room, { type: 'qa:sync', qaItems: room.qaItems }, { onlyAdmitted: true });
        return;
      }

      if (type === 'qa:upvote' && selfPeer.status === 'admitted') {
        const item = room.qaItems.find((q) => q.id === String(msg.qaId || ''));
        if (item) {
          if (item.upvotes.includes(authedUser.uid)) {
            item.upvotes = item.upvotes.filter((u) => u !== authedUser!.uid);
          } else {
            item.upvotes.push(authedUser.uid);
          }
          broadcastRoom(room, { type: 'qa:sync', qaItems: room.qaItems }, { onlyAdmitted: true });
        }
        return;
      }

      if (type === 'qa:answer' && isHostOrCoHost) {
        const item = room.qaItems.find((q) => q.id === String(msg.qaId || ''));
        if (item) {
          item.answered = true;
          item.answerText = String(msg.answerText || '').trim().slice(0, 800);
          broadcastRoom(room, { type: 'qa:sync', qaItems: room.qaItems }, { onlyAdmitted: true });
        }
        return;
      }

      // 12. Breakout Rooms with Teacher Supervision
      if (type === 'breakout:create' && isHostOrCoHost) {
        const name = String(msg.name || `Room ${room.breakoutRooms.length + 1}`).slice(0, 60);
        const topic = String(msg.topic || 'Group Discussion').slice(0, 140);
        if (room.breakoutRooms.length < 12) {
          room.breakoutRooms.push({
            id: `br_${Date.now().toString(36)}_${room.breakoutRooms.length + 1}`,
            name,
            topic,
            participantIds: [],
            isOpen: true,
          });
          broadcastRoom(room, { type: 'breakout:sync', breakoutRooms: room.breakoutRooms }, { onlyAdmitted: true });
        }
        return;
      }

      if (type === 'breakout:switch' && selfPeer.status === 'admitted') {
        const targetRoomId = String(msg.breakoutRoomId || 'main');
        const targetUserId = isHostOrCoHost && msg.targetUserId ? String(msg.targetUserId) : authedUser.uid;
        const peerToMove = room.peers.get(targetUserId);
        if (!peerToMove) return;
        peerToMove.breakoutRoomId = targetRoomId;
        for (const br of room.breakoutRooms) {
          br.participantIds = br.participantIds.filter((id) => id !== peerToMove.userId);
          if (br.id === targetRoomId) br.participantIds.push(peerToMove.userId);
        }
        broadcastRoom(room, {
          type: 'breakout:sync',
          breakoutRooms: room.breakoutRooms,
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
        return;
      }

      if (type === 'breakout:close_all' && isHostOrCoHost) {
        for (const p of room.peers.values()) {
          p.breakoutRoomId = 'main';
        }
        room.breakoutRooms = [];
        broadcastRoom(room, {
          type: 'breakout:sync',
          breakoutRooms: [],
          peers: Array.from(room.peers.values()).map(serializePeer),
        });
        return;
      }

      // 13. Explicit Consent-Gated Recording Notice (NEVER on by default)
      if (type === 'recording:toggle' && isHostOrCoHost) {
        const enable = Boolean(msg.enable);
        room.recordingActive = enable;
        broadcastRoom(
          room,
          {
            type: 'recording:status',
            active: enable,
            byName: selfPeer.displayName,
            notice: enable
              ? 'Recording requested by host. Explicit participant consent is required; you may leave or mute camera/mic at any time.'
              : 'Recording stopped by host.',
          },
          { onlyAdmitted: true },
        );
        return;
      }

      if (type === 'recording:consent' && selfPeer.status === 'admitted') {
        room.recordingConsentByUser[authedUser.uid] = Boolean(msg.consented);
        return;
      }

      // 14. End Meeting for All & Generate Attendance Report
      if (type === 'room:end' && isHostOrCoHost) {
        room.endedAtMs = Date.now();
        const report = buildMeetingReport(room);
        meetingReports.set(room.meetingId, report);
        broadcastRoom(room, { type: 'room:ended', byName: selfPeer.displayName, report });
        activeRooms.delete(room.meetingId);
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
      if (authedUser) {
        const set = onlineSocketsByUser.get(authedUser.uid);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            onlineSocketsByUser.delete(authedUser.uid);
          }
        }
        broadcastPresenceList();
      }
    });
  });

  console.log('SCARVEX CONNECT real-time WebSocket signaling server attached at /ws/connect');
}
