import { loadSongAudioBlob } from './musicStore';
import type {
  MusicGenre,
  MusicalBlueprint,
  SongDifficulty,
  SongDurationTarget,
  SongMode,
  SongSection,
  SongSourceType,
  StudySongRecord,
  VocalPreference,
} from '../types/music';

export const PLAYLIST_ARCHIVE_SCHEMA = 'scarvex-music-playlist-archive' as const;
export const PLAYLIST_ARCHIVE_VERSION = '1.0' as const;

export interface ExportedSongAudioPayload {
  mimeType: string;
  encoding: 'base64';
  sizeBytes: number;
  data: string;
}

export interface ExportedStudySong {
  id: string;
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
  providerId: string;
  providerName: string;
  audioStatus: StudySongRecord['audioStatus'];
  audioMimeType: string;
  durationSec: number;
  favorite: boolean;
  playCount: number;
  createdAtIso: string;
  embeddedAudio?: ExportedSongAudioPayload;
}

export interface ScarvexMusicPlaylistArchive {
  schema: typeof PLAYLIST_ARCHIVE_SCHEMA;
  schemaVersion: typeof PLAYLIST_ARCHIVE_VERSION;
  app: 'SCARVEX AI MUSIC STUDIO';
  playlistTitle: string;
  exportedAt: string;
  exportedBy: string;
  filterSummary: string;
  includesAudioBlobs: boolean;
  summary: {
    totalSongs: number;
    totalDurationSec: number;
    subjects: string[];
    genres: string[];
    languages: string[];
    embeddedAudioTracks: number;
  };
  songs: ExportedStudySong[];
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function buildPlaylistJsonArchive(params: {
  songs: StudySongRecord[];
  playlistTitle: string;
  exportedBy: string;
  filterSummary: string;
  includeAudioBlobs: boolean;
}): Promise<ScarvexMusicPlaylistArchive> {
  const { songs, playlistTitle, exportedBy, filterSummary, includeAudioBlobs } = params;

  let embeddedAudioTracks = 0;
  const exportedSongs: ExportedStudySong[] = [];

  for (const song of songs) {
    let embeddedAudio: ExportedSongAudioPayload | undefined;
    if (includeAudioBlobs) {
      const blob = await loadSongAudioBlob(song.id);
      if (blob && blob.size > 0 && blob.size <= 15 * 1024 * 1024) {
        try {
          const data = await blobToBase64(blob);
          embeddedAudio = {
            mimeType: song.audioMimeType || blob.type || 'audio/wav',
            encoding: 'base64',
            sizeBytes: blob.size,
            data,
          };
          embeddedAudioTracks++;
        } catch {
          // Keep song metadata even if one audio blob fails encoding
        }
      }
    }

    // Explicitly omit ownerId so exported playlist archives contain zero private account identifiers
    exportedSongs.push({
      id: song.id,
      title: song.title,
      topic: song.topic,
      subject: song.subject,
      classLevel: song.classLevel,
      language: song.language,
      genre: song.genre,
      songMode: song.songMode,
      sourceType: song.sourceType,
      sourceTitle: song.sourceTitle,
      durationTarget: song.durationTarget,
      vocalPreference: song.vocalPreference,
      difficulty: song.difficulty,
      keyConcepts: song.keyConcepts,
      musicalBlueprint: song.musicalBlueprint,
      sections: song.sections,
      plainLyrics: song.plainLyrics,
      providerId: song.providerId,
      providerName: song.providerName,
      audioStatus: song.audioStatus,
      audioMimeType: song.audioMimeType,
      durationSec: song.durationSec,
      favorite: song.favorite,
      playCount: song.playCount,
      createdAtIso: new Date(song.createdAtMs || Date.now()).toISOString(),
      ...(embeddedAudio ? { embeddedAudio } : {}),
    });
  }

  const subjects = Array.from(new Set(exportedSongs.map((s) => s.subject).filter(Boolean)));
  const genres = Array.from(new Set(exportedSongs.map((s) => s.genre).filter(Boolean)));
  const languages = Array.from(new Set(exportedSongs.map((s) => s.language).filter(Boolean)));
  const totalDurationSec = exportedSongs.reduce((acc, s) => acc + (s.durationSec || 0), 0);

  return {
    schema: PLAYLIST_ARCHIVE_SCHEMA,
    schemaVersion: PLAYLIST_ARCHIVE_VERSION,
    app: 'SCARVEX AI MUSIC STUDIO',
    playlistTitle: playlistTitle.trim() || 'SCARVEX Study Songs Playlist',
    exportedAt: new Date().toISOString(),
    exportedBy: exportedBy.trim() || 'SCARVEX Student',
    filterSummary: filterSummary.trim() || 'All saved songs',
    includesAudioBlobs: includeAudioBlobs && embeddedAudioTracks > 0,
    summary: {
      totalSongs: exportedSongs.length,
      totalDurationSec,
      subjects,
      genres,
      languages,
      embeddedAudioTracks,
    },
    songs: exportedSongs,
  };
}

export function buildArchiveFilename(playlistTitle: string): string {
  const slug =
    playlistTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 44) || 'scarvex-playlist';
  const stamp = new Date().toISOString().slice(0, 10);
  return `${slug}-${stamp}.scarvex-playlist.json`;
}

export function downloadJsonArchiveFile(
  archive: ScarvexMusicPlaylistArchive,
): { fileName: string; byteSize: number; jsonText: string } {
  const jsonText = JSON.stringify(archive, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const fileName = buildArchiveFilename(archive.playlistTitle);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { fileName, byteSize: blob.size, jsonText };
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const VALID_GENRES = new Set<MusicGenre>([
  'Rap',
  'Hip-Hop',
  'Pop',
  'Lo-fi',
  'Classical',
  'Electronic',
  'Acoustic',
  'Rock',
  'Folk',
  'Cinematic',
]);

const VALID_MODES = new Set<SongMode>([
  'concept',
  'exam_memory',
  'qa_song',
  'vocabulary',
  'revision',
  'hard_concept',
]);

const VALID_SOURCES = new Set<SongSourceType>(['topic', 'note', 'pdf', 'chapter']);
const VALID_DURATIONS = new Set<SongDurationTarget>(['short', 'medium', 'full']);
const VALID_VOCALS = new Set<VocalPreference>([
  'female',
  'male',
  'duet',
  'spoken_rhythmic',
  'instrumental_focus',
]);
const VALID_DIFFICULTIES = new Set<SongDifficulty>(['Beginner', 'Intermediate', 'Advanced']);

export interface ParsedImportedSong {
  record: StudySongRecord;
  embeddedAudio?: ExportedSongAudioPayload;
}

export function parsePlaylistJsonArchive(
  rawJson: string,
  ownerId: string,
): { playlistTitle: string; items: ParsedImportedSong[] } {
  const parsed = JSON.parse(rawJson) as Partial<ScarvexMusicPlaylistArchive>;
  if (!parsed || !Array.isArray(parsed.songs) || parsed.songs.length === 0) {
    throw new Error('This JSON file does not contain any SCARVEX educational songs.');
  }

  const now = Date.now();
  const items: ParsedImportedSong[] = parsed.songs.slice(0, 60).map((raw, idx) => {
    const newId = `song_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    const genre: MusicGenre = VALID_GENRES.has(raw.genre as MusicGenre)
      ? (raw.genre as MusicGenre)
      : 'Pop';
    const songMode: SongMode = VALID_MODES.has(raw.songMode as SongMode)
      ? (raw.songMode as SongMode)
      : 'concept';
    const sourceType: SongSourceType = VALID_SOURCES.has(raw.sourceType as SongSourceType)
      ? (raw.sourceType as SongSourceType)
      : 'topic';
    const durationTarget: SongDurationTarget = VALID_DURATIONS.has(
      raw.durationTarget as SongDurationTarget,
    )
      ? (raw.durationTarget as SongDurationTarget)
      : 'medium';
    const vocalPreference: VocalPreference = VALID_VOCALS.has(
      raw.vocalPreference as VocalPreference,
    )
      ? (raw.vocalPreference as VocalPreference)
      : 'female';
    const difficulty: SongDifficulty = VALID_DIFFICULTIES.has(raw.difficulty as SongDifficulty)
      ? (raw.difficulty as SongDifficulty)
      : 'Intermediate';

    const sections: SongSection[] = Array.isArray(raw.sections)
      ? raw.sections.slice(0, 12).map((sec, sIdx) => ({
          id: typeof sec?.id === 'string' && sec.id ? sec.id : `sec_${sIdx + 1}`,
          label: typeof sec?.label === 'string' && sec.label ? sec.label : `Section ${sIdx + 1}`,
          lines: Array.isArray(sec?.lines) ? sec.lines.map(String).filter(Boolean).slice(0, 12) : [],
          startSec: Number.isFinite(Number(sec?.startSec)) ? Math.max(0, Number(sec.startSec)) : sIdx * 12,
          endSec: Number.isFinite(Number(sec?.endSec)) ? Math.max(4, Number(sec.endSec)) : (sIdx + 1) * 12,
          speaker: sec?.speaker === 'Echo' || sec?.speaker === 'Both' ? sec.speaker : 'Lead',
        }))
      : [];

    const plainLyrics =
      typeof raw.plainLyrics === 'string' && raw.plainLyrics.trim()
        ? raw.plainLyrics.trim()
        : sections.map((s) => `[${s.label}]\n${s.lines.join('\n')}`).join('\n\n');

    const embeddedAudio =
      raw.embeddedAudio &&
      typeof raw.embeddedAudio.data === 'string' &&
      raw.embeddedAudio.data.length > 64
        ? raw.embeddedAudio
        : undefined;

    const record: StudySongRecord = {
      id: newId,
      ownerId,
      title: String(raw.title || 'Imported Study Song').slice(0, 180),
      topic: String(raw.topic || raw.title || 'Educational Topic').slice(0, 200),
      subject: String(raw.subject || 'General Science').slice(0, 80),
      classLevel: String(raw.classLevel || '').slice(0, 80),
      language: String(raw.language || 'English').slice(0, 60),
      genre,
      songMode,
      sourceType,
      sourceTitle: String(raw.sourceTitle || raw.topic || 'Imported Archive').slice(0, 200),
      durationTarget,
      vocalPreference,
      difficulty,
      keyConcepts: Array.isArray(raw.keyConcepts)
        ? raw.keyConcepts.map(String).filter(Boolean).slice(0, 16)
        : [],
      musicalBlueprint: {
        bpm: Number.isFinite(Number(raw.musicalBlueprint?.bpm))
          ? Math.max(60, Math.min(180, Math.round(Number(raw.musicalBlueprint?.bpm))))
          : 104,
        musicalKey: String(raw.musicalBlueprint?.musicalKey || 'A minor').slice(0, 40),
        mood: String(raw.musicalBlueprint?.mood || 'Focused').slice(0, 80),
        instruments: Array.isArray(raw.musicalBlueprint?.instruments)
          ? raw.musicalBlueprint.instruments.map(String).slice(0, 6)
          : [],
        arrangementNotes: String(raw.musicalBlueprint?.arrangementNotes || '').slice(0, 500),
        learningObjectives: Array.isArray(raw.musicalBlueprint?.learningObjectives)
          ? raw.musicalBlueprint.learningObjectives.map(String).slice(0, 5)
          : [],
      },
      sections,
      plainLyrics,
      providerId: String(raw.providerId || ''),
      providerName: String(raw.providerName || 'Imported Archive'),
      audioStatus: embeddedAudio ? 'ready' : 'lyrics_only',
      audioMimeType: embeddedAudio ? embeddedAudio.mimeType || 'audio/wav' : '',
      durationSec: Number.isFinite(Number(raw.durationSec))
        ? Math.max(0, Math.min(1200, Math.round(Number(raw.durationSec))))
        : 90,
      favorite: Boolean(raw.favorite),
      playCount: 0,
      createdAtMs: now - idx * 1000,
      updatedAtMs: now,
    };

    return { record, embeddedAudio };
  });

  return {
    playlistTitle: String(parsed.playlistTitle || 'Imported Playlist'),
    items,
  };
}
