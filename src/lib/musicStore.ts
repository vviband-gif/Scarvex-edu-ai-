import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  MusicGenre,
  MusicProviderId,
  MusicProviderInfo,
  MusicalBlueprint,
  SongAudioStatus,
  SongDifficulty,
  SongDurationTarget,
  SongMode,
  SongSection,
  SongSourceType,
  StudySongRecord,
  VocalPreference,
} from '../types/music';

const GUEST_SONGS_KEY = 'scarvex_music_songs_v1';
const AUDIO_DB_NAME = 'scarvex_music_audio_v1';
const AUDIO_STORE_NAME = 'song_audio_blobs';

// ── IndexedDB Audio Blob Persistence (keeps Firestore docs lightweight) ──

function openAudioDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(AUDIO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          database.createObjectStore(AUDIO_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export async function saveSongAudioBlob(songId: string, blob: Blob): Promise<void> {
  const database = await openAudioDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put(blob, songId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadSongAudioBlob(songId: string): Promise<Blob | null> {
  const database = await openAudioDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).get(songId);
      req.onsuccess = () => {
        const result = req.result;
        resolve(result instanceof Blob ? result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSongVocalStemBlob(songId: string, blob: Blob): Promise<void> {
  return saveSongAudioBlob(`vocal:${songId}`, blob);
}

export async function loadSongVocalStemBlob(songId: string): Promise<Blob | null> {
  return loadSongAudioBlob(`vocal:${songId}`);
}

export async function deleteSongAudioBlob(songId: string): Promise<void> {
  const database = await openAudioDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(AUDIO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUDIO_STORE_NAME);
      store.delete(songId);
      store.delete(`vocal:${songId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ── Backend Music Studio API Calls ──

export async function fetchMusicProviders(): Promise<MusicProviderInfo[]> {
  try {
    const res = await fetch('/api/music/providers');
    if (!res.ok) return [];
    const data = (await res.json()) as { providers?: MusicProviderInfo[] };
    return Array.isArray(data.providers) ? data.providers : [];
  } catch {
    return [];
  }
}

export interface GenerateLyricsPayload {
  topic: string;
  subject: string;
  classLevel: string;
  language: string;
  genre: MusicGenre;
  songMode: SongMode;
  sourceType: SongSourceType;
  sourceTitle?: string;
  sourceText?: string;
  durationTarget: SongDurationTarget;
  vocalPreference: VocalPreference;
  difficulty: SongDifficulty;
  pdfFile?: { mimeType: string; data: string };
}

export interface GeneratedLyricsResponse {
  title: string;
  topic: string;
  subject: string;
  classLevel: string;
  language: string;
  genre: MusicGenre;
  songMode: SongMode;
  sourceType: SongSourceType;
  sourceTitle: string;
  durationTarget: SongDurationTarget;
  vocalPreference: VocalPreference;
  difficulty: SongDifficulty;
  keyConcepts: string[];
  musicalBlueprint: MusicalBlueprint;
  sections: SongSection[];
  plainLyrics: string;
  estimatedDurationSec: number;
}

export async function generateSongLyrics(
  payload: GenerateLyricsPayload,
): Promise<GeneratedLyricsResponse> {
  const res = await fetch('/api/music/generate-lyrics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as GeneratedLyricsResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Lyrics generation failed (HTTP ${res.status}).`);
  }
  return data;
}

export interface GenerateAudioPayload {
  providerId: MusicProviderId;
  title: string;
  genre: MusicGenre;
  language: string;
  vocalPreference: VocalPreference;
  songMode: SongMode;
  mood: string;
  bpm: number;
  musicalKey?: string;
  durationTarget: SongDurationTarget;
  sections: SongSection[];
  plainLyrics: string;
}

export interface GeneratedAudioResponse {
  audioBase64: string;
  mimeType: string;
  providerId: string;
  providerName: string;
}

export class MusicProviderError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function generateSongAudio(
  payload: GenerateAudioPayload,
): Promise<GeneratedAudioResponse> {
  const res = await fetch('/api/music/generate-audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as GeneratedAudioResponse & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    throw new MusicProviderError(
      data.error || `Audio generation failed (HTTP ${res.status}).`,
      data.code,
    );
  }
  return data;
}

// ── Firestore + Guest LocalStorage Persistence ──

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

function readGuestSongs(): StudySongRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_SONGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudySongRecord[]) : [];
  } catch {
    return [];
  }
}

function writeGuestSongs(songs: StudySongRecord[]): void {
  try {
    localStorage.setItem(GUEST_SONGS_KEY, JSON.stringify(songs.slice(0, 60)));
  } catch {
    // ignore storage quota overflow
  }
}

function clampStr(val: string | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, max);
}

export function buildSongDocPayload(song: StudySongRecord, ownerId: string) {
  const blueprintJson = JSON.stringify(song.musicalBlueprint).slice(0, 3450);
  const sectionsJson = JSON.stringify(song.sections).slice(0, 23900);
  return {
    ownerId,
    title: clampStr(song.title, 180, 'Study Song'),
    topic: clampStr(song.topic, 200, 'Educational Topic'),
    subject: clampStr(song.subject, 80, 'General Science'),
    classLevel: clampStr(song.classLevel, 80),
    language: clampStr(song.language, 60, 'English'),
    genre: song.genre,
    songMode: song.songMode,
    sourceType: song.sourceType,
    sourceTitle: clampStr(song.sourceTitle, 200),
    durationTarget: song.durationTarget,
    vocalPreference: song.vocalPreference,
    difficulty: song.difficulty,
    keyConcepts: song.keyConcepts.slice(0, 16).map((c) => clampStr(c, 160)).filter(Boolean),
    musicalBlueprintJson: blueprintJson.length >= 2 ? blueprintJson : '{}',
    sectionsJson: sectionsJson.length >= 2 ? sectionsJson : '[]',
    plainLyrics: clampStr(song.plainLyrics, 15900),
    providerId: clampStr(song.providerId, 64),
    providerName: clampStr(song.providerName, 120),
    audioStatus: song.audioStatus as SongAudioStatus,
    audioMimeType: clampStr(song.audioMimeType, 48),
    durationSec: Math.min(1200, Math.max(0, Math.round(song.durationSec || 0))),
    favorite: Boolean(song.favorite),
    playCount: Math.min(100000, Math.max(0, Math.round(song.playCount || 0))),
  };
}

export async function loadUserSongs(userId: string | null): Promise<StudySongRecord[]> {
  if (!userId) {
    return readGuestSongs().sort((a, b) => b.createdAtMs - a.createdAtMs);
  }
  const colPath = `users/${userId}/songs`;
  try {
    const q = query(collection(db, 'users', userId, 'songs'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || userId),
        title: String(data.title || 'Study Song'),
        topic: String(data.topic || ''),
        subject: String(data.subject || 'General'),
        classLevel: String(data.classLevel || ''),
        language: String(data.language || 'English'),
        genre: (data.genre as MusicGenre) || 'Pop',
        songMode: (data.songMode as SongMode) || 'concept',
        sourceType: (data.sourceType as SongSourceType) || 'topic',
        sourceTitle: String(data.sourceTitle || ''),
        durationTarget: (data.durationTarget as SongDurationTarget) || 'medium',
        vocalPreference: (data.vocalPreference as VocalPreference) || 'female',
        difficulty: (data.difficulty as SongDifficulty) || 'Intermediate',
        keyConcepts: Array.isArray(data.keyConcepts) ? data.keyConcepts.map(String) : [],
        musicalBlueprint: safeJsonParse<MusicalBlueprint>(data.musicalBlueprintJson, {
          bpm: 104,
          musicalKey: 'A minor',
          mood: 'Focused',
          instruments: [],
          arrangementNotes: '',
          learningObjectives: [],
        }),
        sections: safeJsonParse<SongSection[]>(data.sectionsJson, []),
        plainLyrics: String(data.plainLyrics || ''),
        providerId: String(data.providerId || ''),
        providerName: String(data.providerName || ''),
        audioStatus: (data.audioStatus as SongAudioStatus) || 'lyrics_only',
        audioMimeType: String(data.audioMimeType || ''),
        durationSec: Number(data.durationSec || 0),
        favorite: Boolean(data.favorite),
        playCount: Number(data.playCount || 0),
        createdAtMs: toMs(data.createdAt),
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (err) {
    console.warn('loadUserSongs fallback to local cache:', err);
    return readGuestSongs().sort((a, b) => b.createdAtMs - a.createdAtMs);
  }
}

export async function saveUserSong(
  userId: string | null,
  song: StudySongRecord,
): Promise<void> {
  if (!userId) {
    const existing = readGuestSongs().filter((s) => s.id !== song.id);
    writeGuestSongs([song, ...existing]);
    return;
  }
  const path = `users/${userId}/songs/${song.id}`;
  try {
    const payload = buildSongDocPayload(song, userId);
    await setDoc(doc(db, 'users', userId, 'songs', song.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Also mirror locally so student never loses their newly composed song
    const existing = readGuestSongs().filter((s) => s.id !== song.id);
    writeGuestSongs([song, ...existing]);
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateUserSong(
  userId: string | null,
  song: StudySongRecord,
  patch: Partial<
    Pick<
      StudySongRecord,
      | 'title'
      | 'sections'
      | 'plainLyrics'
      | 'providerId'
      | 'providerName'
      | 'audioStatus'
      | 'audioMimeType'
      | 'durationSec'
      | 'favorite'
      | 'playCount'
    >
  >,
): Promise<void> {
  const merged: StudySongRecord = {
    ...song,
    ...patch,
    updatedAtMs: Date.now(),
  };

  if (!userId) {
    const existing = readGuestSongs().map((s) => (s.id === song.id ? merged : s));
    writeGuestSongs(existing);
    return;
  }

  const updateFields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) updateFields.title = clampStr(patch.title, 180, 'Study Song');
  if (patch.sections !== undefined) {
    const json = JSON.stringify(patch.sections).slice(0, 23900);
    updateFields.sectionsJson = json.length >= 2 ? json : '[]';
  }
  if (patch.plainLyrics !== undefined) {
    updateFields.plainLyrics = clampStr(patch.plainLyrics, 15900);
  }
  if (patch.providerId !== undefined) updateFields.providerId = clampStr(patch.providerId, 64);
  if (patch.providerName !== undefined) updateFields.providerName = clampStr(patch.providerName, 120);
  if (patch.audioStatus !== undefined) updateFields.audioStatus = patch.audioStatus;
  if (patch.audioMimeType !== undefined) updateFields.audioMimeType = clampStr(patch.audioMimeType, 48);
  if (patch.durationSec !== undefined) {
    updateFields.durationSec = Math.min(1200, Math.max(0, Math.round(patch.durationSec)));
  }
  if (patch.favorite !== undefined) updateFields.favorite = Boolean(patch.favorite);
  if (patch.playCount !== undefined) {
    updateFields.playCount = Math.min(100000, Math.max(0, Math.round(patch.playCount)));
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'songs', song.id), updateFields);
  } catch (err) {
    console.warn('updateUserSong error:', err);
  }
}

export async function deleteUserSong(userId: string | null, songId: string): Promise<void> {
  await deleteSongAudioBlob(songId);
  if (!userId) {
    writeGuestSongs(readGuestSongs().filter((s) => s.id !== songId));
    return;
  }
  try {
    await deleteDoc(doc(db, 'users', userId, 'songs', songId));
  } catch (err) {
    console.warn('deleteUserSong error:', err);
  }
}
