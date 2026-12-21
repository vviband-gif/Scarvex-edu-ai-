import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  AiNotebook,
  CollaborationCommentItem,
  NotebookArtifactRecord,
  NotebookArtifactType,
  NotebookShareRecord,
  NotebookSource,
  PresentationPayload,
} from '../types/notebooks';

const GUEST_STORAGE_KEY = 'scarvex_ai_notebooks_v1';
const AUDIO_IDB_NAME = 'scarvex_notebook_audio_db';
const AUDIO_IDB_STORE = 'audio_blobs';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export function makeNotebookId(prefix = 'nb'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeShareToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SCXNB-';
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// ---------- IndexedDB Audio Cache for Notebook Audio Overviews ----------
function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AUDIO_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(AUDIO_IDB_STORE)) {
        database.createObjectStore(AUDIO_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveNotebookAudioBlob(key: string, dataUrl: string): Promise<void> {
  try {
    const database = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(AUDIO_IDB_STORE, 'readwrite');
      tx.objectStore(AUDIO_IDB_STORE).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    database.close();
  } catch {
    // ignore storage quota failure
  }
}

export async function loadNotebookAudioBlob(key: string): Promise<string | null> {
  try {
    const database = await openAudioDb();
    const val = await new Promise<string | null>((resolve, reject) => {
      const tx = database.transaction(AUDIO_IDB_STORE, 'readonly');
      const req = tx.objectStore(AUDIO_IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    database.close();
    return val;
  } catch {
    return null;
  }
}

// ---------- Local Cache Helpers (Guest + Offline Resilience) ----------
interface LocalNotebookState {
  notebooks: AiNotebook[];
  sources: Record<string, NotebookSource[]>;
  artifacts: Record<string, NotebookArtifactRecord[]>;
}

function readLocalState(scopeKey: string): LocalNotebookState {
  try {
    const raw = localStorage.getItem(`${GUEST_STORAGE_KEY}_${scopeKey}`);
    if (!raw) return { notebooks: [], sources: {}, artifacts: {} };
    const parsed = JSON.parse(raw) as Partial<LocalNotebookState>;
    return {
      notebooks: Array.isArray(parsed.notebooks) ? parsed.notebooks : [],
      sources: parsed.sources && typeof parsed.sources === 'object' ? parsed.sources : {},
      artifacts: parsed.artifacts && typeof parsed.artifacts === 'object' ? parsed.artifacts : {},
    };
  } catch {
    return { notebooks: [], sources: {}, artifacts: {} };
  }
}

function writeLocalState(scopeKey: string, state: LocalNotebookState): void {
  try {
    localStorage.setItem(`${GUEST_STORAGE_KEY}_${scopeKey}`, JSON.stringify(state));
  } catch {
    // quota fallback
  }
}

// ---------- Firestore + Local Unified Persistence ----------
export async function fetchUserNotebooks(
  uid: string | null,
  offlineMode: boolean,
): Promise<AiNotebook[]> {
  const scope = uid || 'guest';
  const local = readLocalState(scope).notebooks;
  if (!uid || offlineMode) return local;

  try {
    const q = query(
      collection(db, 'users', uid, 'notebooks'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    const remote: AiNotebook[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        title: String(data.title || 'Untitled Notebook'),
        description: String(data.description || ''),
        icon: String(data.icon || 'book'),
        coverTheme: String(data.coverTheme || 'obsidian_violet'),
        category: typeof data.category === 'string' ? data.category : 'General',
        tags: Array.isArray(data.tags) ? data.tags.map(String).slice(0, 12) : [],
        linkedNotebookIds: Array.isArray(data.linkedNotebookIds) ? data.linkedNotebookIds.map(String).slice(0, 20) : [],
        customInstructions: typeof data.customInstructions === 'string' ? data.customInstructions : '',
        favorite: Boolean(data.favorite),
        archived: Boolean(data.archived),
        deletedAtMs: Number(data.deletedAtMs) || 0,
        lastOpenedAtMs: Number(data.lastOpenedAtMs) || Date.now(),
        sourceCount: Number(data.sourceCount) || 0,
        noteCount: Number(data.noteCount) || 0,
        shareId: typeof data.shareId === 'string' ? data.shareId : '',
        shareRole:
          data.shareRole === 'viewer' || data.shareRole === 'editor' ? data.shareRole : 'private',
        activityLog: Array.isArray(data.activityLog) ? data.activityLog : [],
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
    const state = readLocalState(scope);
    writeLocalState(scope, { ...state, notebooks: remote });
    return remote;
  } catch {
    return local;
  }
}

export async function persistNotebook(
  uid: string | null,
  offlineMode: boolean,
  nb: AiNotebook,
  isNew: boolean,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  const existingIdx = state.notebooks.findIndex((x) => x.id === nb.id);
  const nextList =
    existingIdx >= 0
      ? state.notebooks.map((x) => (x.id === nb.id ? nb : x))
      : [nb, ...state.notebooks];
  writeLocalState(scope, { ...state, notebooks: nextList });

  if (!uid || offlineMode) return;
  try {
    const ref = doc(db, 'users', uid, 'notebooks', nb.id);
    const base = {
      ownerId: uid,
      title: nb.title.slice(0, 180) || 'Untitled Notebook',
      description: (nb.description || '').slice(0, 600),
      icon: (nb.icon || 'book').slice(0, 32),
      coverTheme: (nb.coverTheme || 'obsidian_violet').slice(0, 32),
      category: (nb.category || 'General').slice(0, 64),
      tags: (nb.tags || []).map((t) => String(t).slice(0, 40)).filter(Boolean).slice(0, 12),
      linkedNotebookIds: (nb.linkedNotebookIds || []).map((id) => String(id).slice(0, 80)).filter(Boolean).slice(0, 20),
      customInstructions: (nb.customInstructions || '').slice(0, 1500),
      favorite: Boolean(nb.favorite),
      archived: Boolean(nb.archived),
      deletedAtMs: Math.max(0, Math.round(nb.deletedAtMs || 0)),
      lastOpenedAtMs: Math.max(0, Math.round(nb.lastOpenedAtMs || Date.now())),
      sourceCount: Math.max(0, Math.min(500, Math.round(nb.sourceCount || 0))),
      noteCount: Math.max(0, Math.min(1000, Math.round(nb.noteCount || 0))),
      shareId: (nb.shareId || '').slice(0, 48),
      shareRole: nb.shareRole || 'private',
      activityLog: (nb.activityLog || []).slice(0, 35),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, base, { merge: true });
    }
  } catch (err) {
    console.warn('[NotebookSync] persistNotebook fallback to local:', err);
  }
}

export async function permanentlyDeleteNotebook(
  uid: string | null,
  offlineMode: boolean,
  notebookId: string,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  delete state.sources[notebookId];
  delete state.artifacts[notebookId];
  writeLocalState(scope, {
    ...state,
    notebooks: state.notebooks.filter((n) => n.id !== notebookId),
  });
  if (!uid || offlineMode) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notebooks', notebookId));
  } catch {
    // ignore
  }
}

export async function fetchNotebookContents(
  uid: string | null,
  offlineMode: boolean,
  notebookId: string,
): Promise<{ sources: NotebookSource[]; artifacts: NotebookArtifactRecord[] }> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  const localSources = state.sources[notebookId] ?? [];
  const localArtifacts = state.artifacts[notebookId] ?? [];
  if (!uid || offlineMode) {
    return { sources: localSources, artifacts: localArtifacts };
  }

  try {
    const [srcSnap, artSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'users', uid, 'notebooks', notebookId, 'sources'),
          where('ownerId', '==', uid),
          limit(100),
        ),
      ),
      getDocs(
        query(
          collection(db, 'users', uid, 'notebooks', notebookId, 'artifacts'),
          where('ownerId', '==', uid),
          limit(150),
        ),
      ),
    ]);

    const sources: NotebookSource[] = srcSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        notebookId,
        title: String(data.title || 'Source'),
        sourceType: (data.sourceType || 'text') as NotebookSource['sourceType'],
        status: (data.status || 'ready') as NotebookSource['status'],
        selected: data.selected !== false,
        language: String(data.language || 'English'),
        wordCount: Number(data.wordCount) || 0,
        url: typeof data.url === 'string' ? data.url : '',
        summary: String(data.summary || ''),
        keyTopics: Array.isArray(data.keyTopics) ? data.keyTopics : [],
        extractedText: String(data.extractedText || ''),
        chunks: Array.isArray(data.chunks) ? data.chunks : [],
        errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : '',
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });

    const artifacts: NotebookArtifactRecord[] = artSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        notebookId,
        artifactType: (data.artifactType || 'note') as NotebookArtifactType,
        title: String(data.title || 'Artifact'),
        folder: typeof data.folder === 'string' ? data.folder : '',
        pinned: Boolean(data.pinned),
        payloadJson: String(data.payloadJson || '{}'),
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });

    const nextState = readLocalState(scope);
    nextState.sources[notebookId] = sources;
    nextState.artifacts[notebookId] = artifacts;
    writeLocalState(scope, nextState);
    return { sources, artifacts };
  } catch {
    return { sources: localSources, artifacts: localArtifacts };
  }
}

export async function persistNotebookSource(
  uid: string | null,
  offlineMode: boolean,
  source: NotebookSource,
  isNew: boolean,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  const list = state.sources[source.notebookId] ?? [];
  const idx = list.findIndex((s) => s.id === source.id);
  state.sources[source.notebookId] =
    idx >= 0 ? list.map((s) => (s.id === source.id ? source : s)) : [source, ...list];
  writeLocalState(scope, state);

  if (!uid || offlineMode) return;
  try {
    const ref = doc(db, 'users', uid, 'notebooks', source.notebookId, 'sources', source.id);
    const payload = {
      ownerId: uid,
      notebookId: source.notebookId,
      title: source.title.slice(0, 200) || 'Untitled Source',
      sourceType: source.sourceType,
      status: source.status,
      selected: Boolean(source.selected),
      language: (source.language || 'English').slice(0, 40),
      wordCount: Math.max(0, Math.min(500000, Math.round(source.wordCount || 0))),
      url: (source.url || '').slice(0, 600),
      summary: (source.summary || '').slice(0, 1500),
      keyTopics: (source.keyTopics || []).slice(0, 10),
      extractedText: (source.extractedText || '').slice(0, 120000),
      chunks: (source.chunks || []).slice(0, 48),
      errorMessage: (source.errorMessage || '').slice(0, 400),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, payload, { merge: true });
    }
  } catch (err) {
    console.warn('[NotebookSync] persistSource fallback:', err);
  }
}

export async function removeNotebookSource(
  uid: string | null,
  offlineMode: boolean,
  notebookId: string,
  sourceId: string,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  state.sources[notebookId] = (state.sources[notebookId] ?? []).filter((s) => s.id !== sourceId);
  writeLocalState(scope, state);
  if (!uid || offlineMode) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notebooks', notebookId, 'sources', sourceId));
  } catch {
    // ignore
  }
}

export async function persistNotebookArtifact(
  uid: string | null,
  offlineMode: boolean,
  artifact: NotebookArtifactRecord,
  isNew: boolean,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  const list = state.artifacts[artifact.notebookId] ?? [];
  const idx = list.findIndex((a) => a.id === artifact.id);
  state.artifacts[artifact.notebookId] =
    idx >= 0 ? list.map((a) => (a.id === artifact.id ? artifact : a)) : [artifact, ...list];
  writeLocalState(scope, state);

  if (!uid || offlineMode) return;
  try {
    const ref = doc(db, 'users', uid, 'notebooks', artifact.notebookId, 'artifacts', artifact.id);
    const payload = {
      ownerId: uid,
      notebookId: artifact.notebookId,
      artifactType: artifact.artifactType,
      title: artifact.title.slice(0, 200) || 'Study Item',
      folder: (artifact.folder || '').slice(0, 80),
      pinned: Boolean(artifact.pinned),
      payloadJson: artifact.payloadJson.slice(0, 235000),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, payload, { merge: true });
    }
  } catch (err) {
    console.warn('[NotebookSync] persistArtifact fallback:', err);
  }
}

export async function removeNotebookArtifact(
  uid: string | null,
  offlineMode: boolean,
  notebookId: string,
  artifactId: string,
): Promise<void> {
  const scope = uid || 'guest';
  const state = readLocalState(scope);
  state.artifacts[notebookId] = (state.artifacts[notebookId] ?? []).filter((a) => a.id !== artifactId);
  writeLocalState(scope, state);
  if (!uid || offlineMode) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notebooks', notebookId, 'artifacts', artifactId));
  } catch {
    // ignore
  }
}

// ---------- Notebook Sharing (Private by default, Revocable Link, Viewer/Editor) ----------
export async function upsertNotebookShare(
  uid: string,
  share: Omit<NotebookShareRecord, 'updatedAtMs'>,
  isNew: boolean,
): Promise<void> {
  const ref = doc(db, 'notebook_shares', share.shareId);
  const payload = {
    ownerId: uid,
    notebookId: share.notebookId,
    shareId: share.shareId,
    title: share.title.slice(0, 180),
    ownerName: share.ownerName.slice(0, 100) || 'SCARVEX Learner',
    role: share.role,
    active: share.active,
    sharedSnapshotJson: share.sharedSnapshotJson.slice(0, 235000),
    updatedAt: serverTimestamp(),
  };
  if (isNew) {
    await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
  } else {
    await setDoc(ref, payload, { merge: true });
  }
}

export async function fetchSharedNotebookByToken(shareId: string): Promise<NotebookShareRecord | null> {
  if (!/^SCXNB-[A-Z0-9]{8,24}$/.test(shareId)) return null;
  try {
    const snap = await getDoc(doc(db, 'notebook_shares', shareId));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (d.active !== true) return null;
    return {
      shareId: String(d.shareId || shareId),
      ownerId: String(d.ownerId || ''),
      notebookId: String(d.notebookId || ''),
      title: String(d.title || 'Shared Notebook'),
      ownerName: String(d.ownerName || 'SCARVEX Learner'),
      role: d.role === 'editor' ? 'editor' : 'viewer',
      active: true,
      sharedSnapshotJson: String(d.sharedSnapshotJson || '{}'),
      updatedAtMs: tsToMs(d.updatedAt),
    };
  } catch {
    return null;
  }
}

// ---------- Client-side DOCX & PPTX ZIP XML Text Extractor (Zero External Dependencies!) ----------
async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser decompression unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy);
  void writer.close();
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export async function extractTextFromOfficeZip(
  buffer: ArrayBuffer,
  kind: 'docx' | 'pptx',
): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const extractedParts: Array<{ name: string; text: string }> = [];

  // Scan ZIP local file headers (0x04034b50) or Central Directory (0x02014b50)
  // Find End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return '';

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let e = 0; e < cdEntries && cdOffset + 46 <= bytes.length; e++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compression = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const isWanted =
      kind === 'docx'
        ? name === 'word/document.xml'
        : /^ppt\/slides\/slide\d+\.xml$/i.test(name);
    if (!isWanted) continue;

    if (localOffset + 30 > bytes.length) continue;
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    let xmlBytes: Uint8Array;
    if (compression === 0) {
      xmlBytes = rawSlice;
    } else if (compression === 8) {
      try {
        xmlBytes = await inflateRawBytes(rawSlice);
      } catch {
        continue;
      }
    } else {
      continue;
    }

    const xml = decoder.decode(xmlBytes);
    const tagRegex = kind === 'docx' ? /<w:t[^>]*>([\s\S]*?)<\/w:t>/g : /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
    const runs: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = tagRegex.exec(xml)) !== null) {
      const clean = m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      if (clean.trim()) runs.push(clean);
    }
    if (runs.length > 0) {
      extractedParts.push({ name, text: runs.join(' ') });
    }
  }

  extractedParts.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (kind === 'pptx') {
    return extractedParts
      .map((p, idx) => `--- Page ${idx + 1} ---\n${p.text}`)
      .join('\n\n');
  }
  return extractedParts.map((p) => p.text).join('\n\n');
}

// ---------- Real Stored-ZIP PPTX Presentation Exporter ----------
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files: Array<{ name: string; content: string }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const dataBytes = enc.encode(f.content);
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, dataBytes);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + dataBytes.length;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  return new Blob(
    [...localParts, ...centralParts, eocd].map((u) => new Uint8Array(u)),
    { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  );
}

function xmlEsc(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportPresentationToPptx(deck: PresentationPayload): void {
  const slides = deck.slides.length > 0 ? deck.slides : [];
  const bgHex = '0A0A0A';
  const titleHex = 'FFFFFF';
  const bodyHex = 'D0D0D0';
  const accentHex = 'FFFFFF';

  const files: Array<{ name: string; content: string }> = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('\n  ')}
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
    },
    {
      name: 'ppt/presentation.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>
    ${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
    },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('\n  ')}
</Relationships>`,
    },
  ];

  slides.forEach((sl, idx) => {
    const bulletXml = (sl.bullets || [])
      .map(
        (b) =>
          `<a:p><a:r><a:rPr lang="en-US" sz="2000"><a:solidFill><a:srgbClr val="${bodyHex}"/></a:solidFill></a:rPr><a:t>• ${xmlEsc(b)}</a:t></a:r></a:p>`,
      )
      .join('');
    const diagramXml = sl.diagramText
      ? `<a:p><a:r><a:rPr lang="en-US" sz="1800" b="1"><a:solidFill><a:srgbClr val="${accentHex}"/></a:solidFill></a:rPr><a:t>${xmlEsc(sl.diagramText)}</a:t></a:r></a:p>`
      : '';

    files.push({
      name: `ppt/slides/slide${idx + 1}.xml`,
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="548640"/><a:ext cx="10820400" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3600" b="1"><a:solidFill><a:srgbClr val="${titleHex}"/></a:solidFill></a:rPr><a:t>${xmlEsc(sl.title)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="685800" y="1828800"/><a:ext cx="10820400" cy="4343400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bulletXml}${diagramXml}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
    });
  });

  const blob = buildStoredZip(files);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(deck.title || 'scarvex-deck').replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '-')}.pptx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportNotebookContentToPdf(
  title: string,
  subtitle: string,
  content: string,
): Promise<void> {
  const resp = await fetch('/api/notebooks/export-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, subtitle, content }),
  });
  if (!resp.ok) {
    throw new Error('Unable to export PDF right now.');
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(title || 'scarvex-notebook').replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '-')}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- Genuine OOXML .DOCX Word Document Exporter (Module 8 & 14) ----------
export function exportNotebookContentToDocx(
  title: string,
  subtitle: string,
  markdownContent: string,
): void {
  const esc = (s: string) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const lines = String(markdownContent || '').replace(/\r\n/g, '\n').split('\n');
  const paragraphs: string[] = [
    `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>${esc(title)}</w:t></w:r></w:p>`,
  ];
  if (subtitle) {
    paragraphs.push(
      `<w:p><w:pPr><w:spacing w:after="200"/></w:pPr><w:r><w:rPr><w:i/><w:sz w:val="22"/><w:color w:val="808080"/></w:rPr><w:t>${esc(subtitle)}</w:t></w:r></w:p>`,
    );
  }
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      paragraphs.push('<w:p/>');
      continue;
    }
    if (line.startsWith('### ')) {
      paragraphs.push(
        `<w:p><w:pPr><w:spacing w:before="140" w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="24"/></w:rPr><w:t>${esc(line.slice(4))}</w:t></w:r></w:p>`,
      );
    } else if (line.startsWith('## ')) {
      paragraphs.push(
        `<w:p><w:pPr><w:spacing w:before="180" w:after="100"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t>${esc(line.slice(3))}</w:t></w:r></w:p>`,
      );
    } else if (line.startsWith('# ')) {
      paragraphs.push(
        `<w:p><w:pPr><w:spacing w:before="200" w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>${esc(line.slice(2))}</w:t></w:r></w:p>`,
      );
    } else {
      const clean = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1');
      paragraphs.push(
        `<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${esc(clean)}</w:t></w:r></w:p>`,
      );
    }
  }

  const files = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${paragraphs.join('')}<w:sectPr/></w:body>
</w:document>`,
    },
  ];

  const blob = buildStoredZip(files);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(title || 'scarvex-document').replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '-')}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- Shared Notebook Collaboration Comments (Module 10) ----------
export async function fetchShareComments(shareId: string): Promise<CollaborationCommentItem[]> {
  if (!shareId || !/^SCXNB-[A-Z0-9]{8,24}$/.test(shareId)) return [];
  try {
    const q = query(
      collection(db, 'notebook_shares', shareId, 'comments'),
      where('shareId', '==', shareId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          authorId: String(data.authorId || ''),
          authorName: String(data.authorName || 'Learner'),
          body: String(data.body || ''),
          mentions: Array.isArray(data.mentions) ? data.mentions.map(String) : [],
          sectionRef: typeof data.sectionRef === 'string' ? data.sectionRef : '',
          createdAtMs: tsToMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function postShareComment(
  shareId: string,
  comment: CollaborationCommentItem,
): Promise<boolean> {
  if (!shareId || !/^SCXNB-[A-Z0-9]{8,24}$/.test(shareId)) return false;
  try {
    const ref = doc(db, 'notebook_shares', shareId, 'comments', comment.id);
    await setDoc(ref, {
      shareId,
      authorId: comment.authorId,
      authorName: comment.authorName.slice(0, 100),
      body: comment.body.slice(0, 2000),
      mentions: comment.mentions.slice(0, 10),
      sectionRef: (comment.sectionRef || '').slice(0, 80),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteShareComment(shareId: string, commentId: string): Promise<void> {
  if (!shareId || !commentId) return;
  try {
    await deleteDoc(doc(db, 'notebook_shares', shareId, 'comments', commentId));
  } catch {
    // ignore
  }
}

// ---------- Notebook Backup & Restore JSON (Module 9 & 14) ----------
export function downloadNotebookBackupJson(
  notebook: AiNotebook,
  sources: NotebookSource[],
  artifacts: NotebookArtifactRecord[],
): void {
  const payload = {
    format: 'scarvex_ai_notebook_backup_v1',
    exportedAt: new Date().toISOString(),
    notebook,
    sources,
    artifacts,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(notebook.title || 'scarvex-notebook').replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '-')}-backup.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
