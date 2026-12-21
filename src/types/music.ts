export type MusicGenre =
  | 'Rap'
  | 'Hip-Hop'
  | 'Pop'
  | 'Lo-fi'
  | 'Classical'
  | 'Electronic'
  | 'Acoustic'
  | 'Rock'
  | 'Folk'
  | 'Cinematic';

export type SongMode =
  | 'concept'
  | 'exam_memory'
  | 'qa_song'
  | 'vocabulary'
  | 'revision'
  | 'hard_concept';

export type SongSourceType = 'topic' | 'note' | 'pdf' | 'chapter';

export type SongDurationTarget = 'short' | 'medium' | 'full';

export type VocalPreference =
  | 'female'
  | 'male'
  | 'duet'
  | 'spoken_rhythmic'
  | 'instrumental_focus';

export type SongDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type SongAudioStatus =
  | 'ready'
  | 'lyrics_only'
  | 'provider_unconfigured'
  | 'error';

export type MusicProviderId = 'gemini_vocal' | 'external_music_api';

export interface MusicProviderInfo {
  id: MusicProviderId;
  name: string;
  kind: 'vocal_performance' | 'full_track_music';
  connected: boolean;
  description: string;
  outputFormat: string;
  note?: string;
}

export interface SongSection {
  id: string;
  label:
    | 'Intro'
    | 'Verse 1'
    | 'Chorus'
    | 'Verse 2'
    | 'Bridge'
    | 'Final Chorus'
    | 'Outro'
    | string;
  lines: string[];
  startSec: number;
  endSec: number;
  speaker?: 'Lead' | 'Echo' | 'Both';
}

export interface MusicalBlueprint {
  bpm: number;
  musicalKey: string;
  mood: string;
  instruments: string[];
  arrangementNotes: string;
  learningObjectives: string[];
}

export interface StudySongRecord {
  id: string;
  ownerId: string;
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
  audioStatus: SongAudioStatus;
  audioMimeType: string;
  durationSec: number;
  favorite: boolean;
  playCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MusicStudioLaunchSeed {
  sourceType: SongSourceType;
  topic: string;
  subject?: string;
  sourceTitle?: string;
  sourceText?: string;
  noteId?: string;
  pdfId?: string;
}
