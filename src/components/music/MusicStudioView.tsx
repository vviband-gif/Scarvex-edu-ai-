import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Disc3,
  Download,
  Edit3,
  FileJson,
  FileText,
  FileUp,
  Headphones,
  Heart,
  HelpCircle,
  Layers,
  ListMusic,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { fileToPdfAttachment, generateAiQuiz } from '../../lib/aiClient';
import {
  base64ToBlob,
  deleteUserSong,
  fetchMusicProviders,
  generateSongAudio,
  generateSongLyrics,
  loadSongAudioBlob,
  loadSongVocalStemBlob,
  loadUserSongs,
  MusicProviderError,
  saveSongAudioBlob,
  saveSongVocalStemBlob,
  saveUserSong,
  updateUserSong,
} from '../../lib/musicStore';
import {
  produceFullStudioSong,
  type BeatBalance,
  type SongMixMode,
} from '../../lib/songStudioMixer';
import {
  buildArchiveFilename,
  buildPlaylistJsonArchive,
  downloadJsonArchiveFile,
  formatBytesCompact,
  parsePlaylistJsonArchive,
} from '../../lib/playlistArchive';
import { AudioWaveformVisualizer } from './AudioWaveformVisualizer';
import type {
  MusicGenre,
  MusicProviderId,
  MusicProviderInfo,
  MusicStudioLaunchSeed,
  SongDifficulty,
  SongDurationTarget,
  SongMode,
  SongSection,
  SongSourceType,
  StudySongRecord,
  VocalPreference,
} from '../../types/music';
import type { NavSection, PdfAttachment, QuizRecord, ViewportMode } from '../../types/study';

interface MusicStudioViewProps {
  viewport: ViewportMode;
  launchSeed?: MusicStudioLaunchSeed | null;
  onConsumeSeed?: () => void;
  onLaunchQuiz: (quiz: QuizRecord) => void;
  onAskAiTutor: (prompt: string) => void;
  onNavigate: (section: NavSection) => void;
}

type StudioTab = 'create' | 'player' | 'lyrics' | 'library';

const TOPIC_EXAMPLES: Array<{ topic: string; subject: string; genre: MusicGenre }> = [
  { topic: 'Photosynthesis', subject: 'Biology', genre: 'Pop' },
  { topic: "Newton's Laws of Motion", subject: 'Physics', genre: 'Rap' },
  { topic: 'Periodic Table', subject: 'Chemistry', genre: 'Hip-Hop' },
  { topic: 'Human Digestive System', subject: 'Biology', genre: 'Acoustic' },
  { topic: 'Algebra', subject: 'Mathematics', genre: 'Lo-fi' },
  { topic: 'Indian History', subject: 'History', genre: 'Cinematic' },
  { topic: 'Computer Science', subject: 'Computer Science', genre: 'Electronic' },
];

const SUBJECT_OPTIONS = [
  'Biology',
  'Physics',
  'Chemistry',
  'Mathematics',
  'Computer Science',
  'History',
  'Geography',
  'Economics',
  'Literature',
  'General Science',
];

const CLASS_LEVEL_OPTIONS = [
  'Middle School (Grade 6–8)',
  'High School (Grade 9–10)',
  'Senior Secondary (Grade 11–12)',
  'Competitive Exams (JEE / NEET / SAT)',
  'Undergraduate / College',
];

const LANGUAGE_OPTIONS = [
  'English',
  'Telugu',
  'Hindi',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Bengali',
  'Marathi',
  'Spanish',
  'French',
  'German',
  'Japanese',
];

const GENRE_CARDS: Array<{ id: MusicGenre; tag: string; bpm: string }> = [
  { id: 'Rap', tag: 'Rhythmic memory bars', bpm: '96 BPM' },
  { id: 'Hip-Hop', tag: 'Groove & punchy recall', bpm: '92 BPM' },
  { id: 'Pop', tag: 'Catchy hook & chorus', bpm: '118 BPM' },
  { id: 'Lo-fi', tag: 'Calm late-night flow', bpm: '76 BPM' },
  { id: 'Classical', tag: 'Poised lyrical recital', bpm: '84 BPM' },
  { id: 'Electronic', tag: 'Crisp futuristic pulse', bpm: '124 BPM' },
  { id: 'Acoustic', tag: 'Warm narrative melody', bpm: '102 BPM' },
  { id: 'Rock', tag: 'High-energy anthem', bpm: '132 BPM' },
  { id: 'Folk', tag: 'Storyteller refrain', bpm: '106 BPM' },
  { id: 'Cinematic', tag: 'Epic concept sweep', bpm: '88 BPM' },
];

const SONG_MODE_OPTIONS: Array<{ id: SongMode; label: string; desc: string }> = [
  { id: 'concept', label: 'Concept Song', desc: 'Explain core topic ideas clearly' },
  { id: 'exam_memory', label: 'Exam Memory', desc: 'High-yield formulas & recall hooks' },
  { id: 'qa_song', label: 'Q&A Call & Response', desc: 'Question & answer study duet' },
  { id: 'vocabulary', label: 'Vocabulary Song', desc: 'Key terms & crisp definitions' },
  { id: 'revision', label: 'Rapid Revision', desc: 'Dense pre-exam summary track' },
  { id: 'hard_concept', label: 'Hard Concept', desc: 'Step-by-step analogies for tough topics' },
];

const VOCAL_OPTIONS: Array<{ id: VocalPreference; label: string }> = [
  { id: 'female', label: 'Female Lead' },
  { id: 'male', label: 'Male Lead' },
  { id: 'duet', label: 'Duet (2 Voices)' },
  { id: 'spoken_rhythmic', label: 'Rhythmic Spoken' },
  { id: 'instrumental_focus', label: 'Calm Narrator' },
];

const DURATION_OPTIONS: Array<{ id: SongDurationTarget; label: string; sub: string }> = [
  { id: 'short', label: 'Short', sub: '~50 sec' },
  { id: 'medium', label: 'Standard', sub: '~90 sec' },
  { id: 'full', label: 'Full Track', sub: '~140 sec' },
];

const DIFFICULTY_OPTIONS: SongDifficulty[] = ['Beginner', 'Intermediate', 'Advanced'];
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];

const PIPELINE_STEPS = [
  'Analyzing topic & source material',
  'Extracting core educational concepts',
  'Composing original factually accurate lyrics',
  'Structuring Intro → Verse → Chorus → Outro',
  'Recording expressive AI singing vocals',
  'Mastering genre beat, chords & full song mix',
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function makeSongId(): string {
  return `song_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function fileExtFromMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('webm')) return 'webm';
  return 'wav';
}

export const MusicStudioView: React.FC<MusicStudioViewProps> = ({
  viewport,
  launchSeed,
  onConsumeSeed,
  onLaunchQuiz,
  onAskAiTutor,
  onNavigate,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const {
    user,
    profile,
    isGuest,
    activeUid,
    studentClass,
    notes,
    pdfs,
    offlineMode,
    awardXp,
    saveQuiz,
  } = useStudy();

  const effectiveUserId = !isGuest && user?.uid ? user.uid : null;

  // Navigation & Library State
  const [activeTab, setActiveTab] = useState<StudioTab>('create');
  const [songs, setSongs] = useState<StudySongRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);

  // Providers State (fetched from backend)
  const [providers, setProviders] = useState<MusicProviderInfo[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState<MusicProviderId>('gemini_vocal');

  // Create Song Form State
  const [sourceType, setSourceType] = useState<SongSourceType>('topic');
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('Biology');
  const [classLevel, setClassLevel] = useState(studentClass || 'High School (Grade 9–10)');
  const [language, setLanguage] = useState('English');
  const [genre, setGenre] = useState<MusicGenre>('Pop');
  const [songMode, setSongMode] = useState<SongMode>('concept');
  const [durationTarget, setDurationTarget] = useState<SongDurationTarget>('medium');
  const [vocalPreference, setVocalPreference] = useState<VocalPreference>('female');
  const [difficulty, setDifficulty] = useState<SongDifficulty>('Intermediate');

  // Additional Source Inputs (Notes / PDF / Chapter)
  const [selectedNoteId, setSelectedNoteId] = useState('');
  const [selectedPdfId, setSelectedPdfId] = useState('');
  const [uploadedPdf, setUploadedPdf] = useState<PdfAttachment | null>(null);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterText, setChapterText] = useState('');

  // Generation Pipeline State
  const [isGenerating, setIsGenerating] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [regeneratingAudio, setRegeneratingAudio] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  // Player & Web Audio Waveform State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);

  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [mixMode, setMixMode] = useState<SongMixMode>('full_song');
  const [beatBalance, setBeatBalance] = useState<BeatBalance>('balanced');
  const [remixingTrack, setRemixingTrack] = useState(false);

  // Lyrics Studio Editing & Copy State
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [editingLyrics, setEditingLyrics] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editSectionDrafts, setEditSectionDrafts] = useState<Record<string, string>>({});
  const [savingLyrics, setSavingLyrics] = useState(false);

  // Library Filter & Playlist JSON Archive State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGenre, setFilterGenre] = useState<string>('ALL');
  const [filterFavoritesOnly, setFilterFavoritesOnly] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'filtered' | 'favorites'>('all');
  const [exportPlaylistTitle, setExportPlaylistTitle] = useState('SCARVEX Study Songs Playlist');
  const [exportIncludeAudio, setExportIncludeAudio] = useState(false);
  const [exportBusy, setExportBusy] = useState<'download' | 'copy' | 'share' | null>(null);
  const [copiedArchiveJson, setCopiedArchiveJson] = useState(false);
  const [importingArchive, setImportingArchive] = useState(false);

  const activeSong = useMemo(
    () => songs.find((s) => s.id === activeSongId) ?? songs[0] ?? null,
    [songs, activeSongId],
  );

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) ?? providers[0] ?? null,
    [providers, selectedProviderId],
  );

  // Load providers and user songs on mount / account change
  useEffect(() => {
    let active = true;
    fetchMusicProviders().then((list) => {
      if (!active) return;
      setProviders(list);
      const connected = list.find((p) => p.connected);
      if (connected) setSelectedProviderId(connected.id);
    });

    setLoadingLibrary(true);
    loadUserSongs(effectiveUserId)
      .then((list) => {
        if (!active) return;
        setSongs(list);
        if (list.length > 0) {
          setActiveSongId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0].id));
        }
      })
      .finally(() => {
        if (active) setLoadingLibrary(false);
      });

    return () => {
      active = false;
    };
  }, [effectiveUserId]);

  // Consume deep-link launch seed from Notes / PDF Lab / Dashboard
  useEffect(() => {
    if (!launchSeed) return;
    setActiveTab('create');
    setSourceType(launchSeed.sourceType);
    if (launchSeed.topic) setTopic(launchSeed.topic);
    if (launchSeed.subject) setSubject(launchSeed.subject);
    if (launchSeed.noteId) setSelectedNoteId(launchSeed.noteId);
    if (launchSeed.pdfId) setSelectedPdfId(launchSeed.pdfId);
    if (launchSeed.sourceType === 'chapter' && launchSeed.sourceText) {
      setChapterTitle(launchSeed.sourceTitle || launchSeed.topic);
      setChapterText(launchSeed.sourceText);
    }
    setStatusNotice(
      `Loaded "${launchSeed.sourceTitle || launchSeed.topic}" into SCARVEX AI Music Studio — customize your genre and tap Generate Song.`,
    );
    onConsumeSeed?.();
  }, [launchSeed, onConsumeSeed]);

  // Load persisted audio blob from IndexedDB whenever active song changes
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeSong?.durationSec || 0);
    setEditingLyrics(false);

    if (!activeSong) {
      setAudioBlob(null);
      setAudioUrl(null);
      return;
    }

    loadSongAudioBlob(activeSong.id).then((blob) => {
      if (cancelled) return;
      if (blob) {
        createdUrl = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioBlob(null);
        setAudioUrl(null);
      }
    });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeSong?.id]);

  // Keep <audio> volume, mute, and playbackRate synced
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.playbackRate = playbackRate;
  }, [volume, muted, playbackRate, audioUrl]);

  // Web Audio API analyser setup for responsive amplitude & spectrum visualization
  const ensureAudioAnalyser = useCallback(() => {
    const el = audioRef.current;
    if (!el || typeof window === 'undefined') return;
    try {
      if (!audioCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (!sourceNodeRef.current) {
        sourceNodeRef.current = audioCtxRef.current.createMediaElementSource(el);
        analyserRef.current = audioCtxRef.current.createAnalyser();
        analyserRef.current.fftSize = 256;
        analyserRef.current.smoothingTimeConstant = 0.72;
        sourceNodeRef.current.connect(analyserRef.current);
        analyserRef.current.connect(audioCtxRef.current.destination);
        setAnalyserNode(analyserRef.current);
      }
    } catch {
      // Fallback gracefully if MediaElementAudioSource is restricted
    }
  }, []);

  // Compute synchronized active section & line from real playback time
  const effectiveDuration = duration > 0 ? duration : activeSong?.durationSec || 90;
  const scaledSectionTiming = useMemo(() => {
    if (!activeSong || activeSong.sections.length === 0) return [];
    const lastEnd = activeSong.sections[activeSong.sections.length - 1]?.endSec || 90;
    const scale = lastEnd > 0 ? effectiveDuration / lastEnd : 1;
    return activeSong.sections.map((sec) => ({
      ...sec,
      scaledStart: sec.startSec * scale,
      scaledEnd: sec.endSec * scale,
    }));
  }, [activeSong, effectiveDuration]);

  const activeSectionIdx = useMemo(() => {
    if (scaledSectionTiming.length === 0) return -1;
    const idx = scaledSectionTiming.findIndex(
      (s) => currentTime >= s.scaledStart && currentTime < s.scaledEnd,
    );
    if (idx !== -1) return idx;
    if (currentTime >= effectiveDuration && scaledSectionTiming.length > 0) {
      return scaledSectionTiming.length - 1;
    }
    return 0;
  }, [scaledSectionTiming, currentTime, effectiveDuration]);

  const activeLineIdx = useMemo(() => {
    if (activeSectionIdx < 0) return -1;
    const sec = scaledSectionTiming[activeSectionIdx];
    if (!sec || sec.lines.length === 0) return -1;
    const span = Math.max(0.5, sec.scaledEnd - sec.scaledStart);
    const progress = Math.max(0, Math.min(0.999, (currentTime - sec.scaledStart) / span));
    return Math.floor(progress * sec.lines.length);
  }, [scaledSectionTiming, activeSectionIdx, currentTime]);

  // Player controls
  const togglePlayPause = async () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      ensureAudioAnalyser();
      try {
        await el.play();
        setIsPlaying(true);
        if (activeSong && currentTime < 1) {
          const nextCount = (activeSong.playCount || 0) + 1;
          setSongs((prev) =>
            prev.map((s) => (s.id === activeSong.id ? { ...s, playCount: nextCount } : s)),
          );
          updateUserSong(effectiveUserId, activeSong, { playCount: nextCount }).catch(() => {});
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to start audio playback in this browser.',
        );
      }
    }
  };

  const seekTo = (sec: number) => {
    const el = audioRef.current;
    const clamped = Math.max(0, Math.min(effectiveDuration, sec));
    setCurrentTime(clamped);
    if (el && audioUrl) {
      el.currentTime = clamped;
    }
  };

  const handleReplay = () => {
    seekTo(0);
    const el = audioRef.current;
    if (el && audioUrl) {
      ensureAudioAnalyser();
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  // Upload PDF for PDF-to-Song conversion
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploadingPdf(true);
    try {
      const attachment = await fileToPdfAttachment(file);
      setUploadedPdf(attachment);
      setSelectedPdfId('');
      if (!topic.trim()) {
        setTopic(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').slice(0, 120));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read PDF file.');
    } finally {
      setUploadingPdf(false);
    }
  };

  // Full Song Generation Pipeline (Steps 1 -> 6)
  const handleGenerateSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineMode) {
      setErrorMsg('Offline Mode is enabled in Settings. Turn off Offline Mode to compose AI songs.');
      return;
    }

    let resolvedSourceText = '';
    let resolvedSourceTitle = '';
    let resolvedTopic = topic.trim();
    let pdfPayload: { mimeType: string; data: string } | undefined;

    if (sourceType === 'note') {
      const note = notes.find((n) => n.id === selectedNoteId);
      if (!note) {
        setErrorMsg('Select one of your saved Study Notes first.');
        return;
      }
      resolvedSourceTitle = note.title;
      resolvedSourceText = note.content.slice(0, 22000);
      if (!resolvedTopic) resolvedTopic = note.title;
    } else if (sourceType === 'pdf') {
      if (uploadedPdf) {
        resolvedSourceTitle = uploadedPdf.name;
        resolvedSourceText = (uploadedPdf.extractedText || '').slice(0, 22000);
        pdfPayload = { mimeType: uploadedPdf.mimeType, data: uploadedPdf.data };
        if (!resolvedTopic) resolvedTopic = uploadedPdf.name.replace(/\.pdf$/i, '');
      } else {
        const pdfDoc = pdfs.find((p) => p.id === selectedPdfId);
        if (!pdfDoc) {
          setErrorMsg('Choose a PDF from your library or upload a .pdf file.');
          return;
        }
        resolvedSourceTitle = pdfDoc.title;
        resolvedSourceText = (pdfDoc.extractedPages || []).join('\n\n').slice(0, 22000);
        if (!resolvedTopic) resolvedTopic = pdfDoc.title;
      }
    } else if (sourceType === 'chapter') {
      if (!chapterText.trim()) {
        setErrorMsg('Paste textbook chapter text to transform it into a learning song.');
        return;
      }
      resolvedSourceTitle = chapterTitle.trim() || resolvedTopic || 'Textbook Chapter';
      resolvedSourceText = chapterText.trim().slice(0, 22000);
      if (!resolvedTopic) resolvedTopic = resolvedSourceTitle;
    } else if (!resolvedTopic) {
      setErrorMsg('Enter an educational topic (e.g. Photosynthesis, Algebra, Indian History).');
      return;
    }

    setErrorMsg(null);
    setStatusNotice(null);
    setIsGenerating(true);
    setPipelineStep(0);

    const stepTicker = window.setInterval(() => {
      setPipelineStep((prev) => (prev < 3 ? prev + 1 : prev));
    }, 1100);

    try {
      // Steps 1-4: Extract concepts + compose structured original lyrics
      const lyricsRes = await generateSongLyrics({
        topic: resolvedTopic,
        subject,
        classLevel,
        language,
        genre,
        songMode,
        sourceType,
        sourceTitle: resolvedSourceTitle || resolvedTopic,
        sourceText: resolvedSourceText || undefined,
        durationTarget,
        vocalPreference,
        difficulty,
        pdfFile: pdfPayload,
      });

      window.clearInterval(stepTicker);
      setPipelineStep(4);

      const songId = makeSongId();
      let audioStatus: StudySongRecord['audioStatus'] = 'lyrics_only';
      let audioMimeType = '';
      let resolvedProviderId: string = selectedProviderId;
      let resolvedProviderName = selectedProvider?.name || 'Audio Provider';
      let renderedBlob: Blob | null = null;
      let resolvedDurationSec = lyricsRes.estimatedDurationSec;
      let audioWarning: string | null = null;

      // Steps 5-6: Render REAL audio through selected provider (never simulated!)
      if (selectedProvider?.connected) {
        try {
          const audioRes = await generateSongAudio({
            providerId: selectedProviderId,
            title: lyricsRes.title,
            genre: lyricsRes.genre,
            language: lyricsRes.language,
            vocalPreference: lyricsRes.vocalPreference,
            songMode: lyricsRes.songMode,
            mood: lyricsRes.musicalBlueprint.mood,
            bpm: lyricsRes.musicalBlueprint.bpm,
            musicalKey: lyricsRes.musicalBlueprint.musicalKey,
            durationTarget: lyricsRes.durationTarget,
            sections: lyricsRes.sections,
            plainLyrics: lyricsRes.plainLyrics,
          });
          const rawAudioBlob = base64ToBlob(audioRes.audioBase64, audioRes.mimeType);

          if (audioRes.providerId === 'gemini_vocal') {
            setPipelineStep(5);
            await saveSongVocalStemBlob(songId, rawAudioBlob);
            const produced = await produceFullStudioSong(rawAudioBlob, {
              title: lyricsRes.title,
              genre: lyricsRes.genre,
              blueprint: lyricsRes.musicalBlueprint,
              sections: lyricsRes.sections,
              mixMode: 'full_song',
              beatBalance,
            });
            renderedBlob = produced.blob;
            if (produced.durationSec > 0) {
              resolvedDurationSec = Math.round(produced.durationSec);
            }
            audioMimeType = 'audio/wav';
          } else {
            renderedBlob = rawAudioBlob;
            audioMimeType = audioRes.mimeType;
          }

          await saveSongAudioBlob(songId, renderedBlob);
          audioStatus = 'ready';
          resolvedProviderId = audioRes.providerId;
          resolvedProviderName = audioRes.providerName;
          setMixMode('full_song');
        } catch (audioErr) {
          if (audioErr instanceof MusicProviderError && audioErr.code === 'PROVIDER_NOT_CONFIGURED') {
            audioStatus = 'provider_unconfigured';
          } else {
            audioStatus = 'error';
          }
          audioWarning =
            audioErr instanceof Error
              ? audioErr.message
              : 'Audio provider could not render audio right now. Lyrics were saved safely.';
        }
      } else {
        audioStatus = 'provider_unconfigured';
        audioWarning =
          'Selected external audio provider is not connected on the server. Your original structured lyrics are saved — switch to SCARVEX AI Song Studio to render a full song with music, or configure MUSIC_API_URL & MUSIC_API_KEY in server secrets.';
      }

      setPipelineStep(5);

      const now = Date.now();
      const newSong: StudySongRecord = {
        id: songId,
        ownerId: activeUid || 'guest_local',
        title: lyricsRes.title,
        topic: lyricsRes.topic,
        subject: lyricsRes.subject,
        classLevel: lyricsRes.classLevel,
        language: lyricsRes.language,
        genre: lyricsRes.genre,
        songMode: lyricsRes.songMode,
        sourceType: lyricsRes.sourceType,
        sourceTitle: lyricsRes.sourceTitle,
        durationTarget: lyricsRes.durationTarget,
        vocalPreference: lyricsRes.vocalPreference,
        difficulty: lyricsRes.difficulty,
        keyConcepts: lyricsRes.keyConcepts,
        musicalBlueprint: lyricsRes.musicalBlueprint,
        sections: lyricsRes.sections,
        plainLyrics: lyricsRes.plainLyrics,
        providerId: resolvedProviderId,
        providerName: resolvedProviderName,
        audioStatus,
        audioMimeType,
        durationSec: resolvedDurationSec,
        favorite: false,
        playCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };

      await saveUserSong(effectiveUserId, newSong).catch(() => {
        // Already mirrored locally if cloud write failed
      });

      setSongs((prev) => [newSong, ...prev.filter((s) => s.id !== songId)]);
      setActiveSongId(songId);
      if (renderedBlob) {
        const nextUrl = URL.createObjectURL(renderedBlob);
        setAudioBlob(renderedBlob);
        setAudioUrl(nextUrl);
      }

      // Reward student XP for educational song creation
      awardXp(35, {
        actionType: 'activity',
        eventKey: `music_song_${songId}`,
        reason: `Composed AI study song: ${newSong.title}`,
      }).catch(() => {});

      if (audioWarning) {
        setStatusNotice(audioWarning);
      } else {
        setStatusNotice(`"${newSong.title}" is ready with playable audio (+35 XP)!`);
      }

      setActiveTab('player');
    } catch (err) {
      window.clearInterval(stepTicker);
      setErrorMsg(err instanceof Error ? err.message : 'Song generation failed. Please retry.');
    } finally {
      window.clearInterval(stepTicker);
      setIsGenerating(false);
    }
  };

  // Render or re-render audio for an existing song
  const handleRegenerateAudio = async (overrideProviderId?: MusicProviderId) => {
    if (!activeSong) return;
    const targetProvider = overrideProviderId ?? selectedProviderId;
    setErrorMsg(null);
    setStatusNotice(null);
    setRegeneratingAudio(true);

    try {
      const audioRes = await generateSongAudio({
        providerId: targetProvider,
        title: activeSong.title,
        genre: activeSong.genre,
        language: activeSong.language,
        vocalPreference: activeSong.vocalPreference,
        songMode: activeSong.songMode,
        mood: activeSong.musicalBlueprint.mood,
        bpm: activeSong.musicalBlueprint.bpm,
        musicalKey: activeSong.musicalBlueprint.musicalKey,
        durationTarget: activeSong.durationTarget,
        sections: activeSong.sections,
        plainLyrics: activeSong.plainLyrics,
      });

      const rawBlob = base64ToBlob(audioRes.audioBase64, audioRes.mimeType);
      let finalBlob = rawBlob;
      let finalMime = audioRes.mimeType;
      let nextDuration = activeSong.durationSec;

      if (audioRes.providerId === 'gemini_vocal') {
        await saveSongVocalStemBlob(activeSong.id, rawBlob);
        const produced = await produceFullStudioSong(rawBlob, {
          title: activeSong.title,
          genre: activeSong.genre,
          blueprint: activeSong.musicalBlueprint,
          sections: activeSong.sections,
          mixMode,
          beatBalance,
        });
        finalBlob = produced.blob;
        finalMime = 'audio/wav';
        if (produced.durationSec > 0) {
          nextDuration = Math.round(produced.durationSec);
        }
      }

      await saveSongAudioBlob(activeSong.id, finalBlob);
      const nextUrl = URL.createObjectURL(finalBlob);
      setAudioBlob(finalBlob);
      setAudioUrl(nextUrl);

      const patch = {
        providerId: audioRes.providerId,
        providerName: audioRes.providerName,
        audioStatus: 'ready' as const,
        audioMimeType: finalMime,
        durationSec: nextDuration,
      };
      setSongs((prev) =>
        prev.map((s) => (s.id === activeSong.id ? { ...s, ...patch } : s)),
      );
      await updateUserSong(effectiveUserId, activeSong, patch);
      setStatusNotice(`Full song audio mastered via ${audioRes.providerName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate audio.');
    } finally {
      setRegeneratingAudio(false);
    }
  };

  // Instant studio remix (Full Song / Karaoke Beat / Vocals Only + Beat Balance) using cached vocal stem
  const handleRemixStudioTrack = async (nextMode: SongMixMode, nextBalance: BeatBalance) => {
    if (!activeSong) return;
    setMixMode(nextMode);
    setBeatBalance(nextBalance);
    setErrorMsg(null);
    setRemixingTrack(true);
    try {
      const stem =
        (await loadSongVocalStemBlob(activeSong.id)) ??
        audioBlob ??
        (await loadSongAudioBlob(activeSong.id));
      if (!stem) {
        setErrorMsg('Render audio first before switching studio mix modes.');
        return;
      }

      // Preserve stem for older songs that predated stem caching
      const existingStem = await loadSongVocalStemBlob(activeSong.id);
      if (!existingStem) {
        await saveSongVocalStemBlob(activeSong.id, stem);
      }

      const wasPlaying = isPlaying;
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);

      const produced = await produceFullStudioSong(stem, {
        title: activeSong.title,
        genre: activeSong.genre,
        blueprint: activeSong.musicalBlueprint,
        sections: activeSong.sections,
        mixMode: nextMode,
        beatBalance: nextBalance,
      });

      await saveSongAudioBlob(activeSong.id, produced.blob);
      const nextUrl = URL.createObjectURL(produced.blob);
      setAudioBlob(produced.blob);
      setAudioUrl(nextUrl);
      setCurrentTime(0);
      if (produced.durationSec > 0) {
        setDuration(produced.durationSec);
      }

      const label =
        nextMode === 'instrumental'
          ? 'Karaoke Beat (Instrumental)'
          : nextMode === 'vocals_only'
            ? 'Studio Vocals Only'
            : `Full Song (${nextBalance} music mix)`;
      setStatusNotice(`Switched track mix to ${label}.`);

      if (wasPlaying) {
        setTimeout(() => {
          const el = audioRef.current;
          if (el) {
            ensureAudioAnalyser();
            el.play().then(() => setIsPlaying(true)).catch(() => {});
          }
        }, 120);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remix audio track.');
    } finally {
      setRemixingTrack(false);
    }
  };

  // Download generated audio file
  const handleDownloadAudio = async (song: StudySongRecord) => {
    const blob = song.id === activeSong?.id && audioBlob ? audioBlob : await loadSongAudioBlob(song.id);
    if (!blob) {
      setErrorMsg('No audio file is stored locally for this song yet. Click "Render Audio" to generate it.');
      return;
    }
    const ext = fileExtFromMime(song.audioMimeType || blob.type);
    const safeName = song.title.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 60) || 'scarvex_song';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // Copy lyrics to clipboard
  const handleCopyLyrics = async (song: StudySongRecord) => {
    const text = `${song.title}\n(${song.subject} · ${song.genre} · ${song.language})\n\n${song.plainLyrics}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLyrics(true);
      setTimeout(() => setCopiedLyrics(false), 2000);
    } catch {
      setErrorMsg('Clipboard access was blocked by the browser.');
    }
  };

  // Export lyrics as .txt
  const handleExportLyricsTxt = (song: StudySongRecord) => {
    const content = [
      `${song.title}`,
      `Topic: ${song.topic} | Subject: ${song.subject} | Grade: ${song.classLevel}`,
      `Genre: ${song.genre} | Language: ${song.language} | BPM: ${song.musicalBlueprint.bpm} | Key: ${song.musicalBlueprint.musicalKey}`,
      '',
      'KEY CONCEPTS:',
      ...song.keyConcepts.map((c) => `- ${c}`),
      '',
      'LYRICS:',
      song.plainLyrics,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${song.title.replace(/[^a-z0-9]+/gi, '_').slice(0, 50) || 'lyrics'}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // Start inline lyrics editor
  const startEditLyrics = () => {
    if (!activeSong) return;
    setEditTitle(activeSong.title);
    const drafts: Record<string, string> = {};
    for (const sec of activeSong.sections) {
      drafts[sec.id] = sec.lines.join('\n');
    }
    setEditSectionDrafts(drafts);
    setEditingLyrics(true);
  };

  const saveEditedLyrics = async () => {
    if (!activeSong) return;
    setSavingLyrics(true);
    try {
      const updatedSections: SongSection[] = activeSong.sections.map((sec) => {
        const lines = (editSectionDrafts[sec.id] ?? '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        return {
          ...sec,
          lines: lines.length > 0 ? lines : sec.lines,
        };
      });
      const updatedPlain = updatedSections
        .map((s) => `[${s.label}]\n${s.lines.join('\n')}`)
        .join('\n\n');
      const nextTitle = editTitle.trim() || activeSong.title;

      setSongs((prev) =>
        prev.map((s) =>
          s.id === activeSong.id
            ? { ...s, title: nextTitle, sections: updatedSections, plainLyrics: updatedPlain }
            : s,
        ),
      );
      await updateUserSong(effectiveUserId, activeSong, {
        title: nextTitle,
        sections: updatedSections,
        plainLyrics: updatedPlain,
      });
      setEditingLyrics(false);
      setStatusNotice('Lyrics saved to your library.');
    } finally {
      setSavingLyrics(false);
    }
  };

  // Generate an interactive Quiz directly from song lyrics
  const handleGenerateQuizFromSong = async (song: StudySongRecord) => {
    if (offlineMode) {
      setErrorMsg('Disable Offline Mode in Settings to generate a quiz from lyrics.');
      return;
    }
    setErrorMsg(null);
    setGeneratingQuiz(true);
    try {
      const sourceText = `Educational Song Title: ${song.title}\nTopic: ${song.topic}\nSubject: ${song.subject}\nKey Concepts: ${song.keyConcepts.join(', ')}\n\nSong Lyrics:\n${song.plainLyrics}`;
      const res = await generateAiQuiz({
        topic: `${song.topic} (Song Mastery Quiz)`,
        sourceText,
        sourceType: 'note',
        difficulty: song.difficulty,
        count: 6,
        offlineMode,
      });
      const saved = await saveQuiz({
        title: res.title || `${song.title} — Lyrics Quiz`,
        sourceType: 'note',
        difficulty: song.difficulty,
        score: 0,
        totalQuestions: res.questions.length,
        completed: false,
        timeSpentSec: 0,
        questions: res.questions,
      });
      onLaunchQuiz(saved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate quiz from these song lyrics.',
      );
    } finally {
      setGeneratingQuiz(false);
    }
  };

  // Toggle favorite
  const handleToggleFavorite = async (song: StudySongRecord) => {
    const nextFav = !song.favorite;
    setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, favorite: nextFav } : s)));
    await updateUserSong(effectiveUserId, song, { favorite: nextFav });
  };

  // Delete song
  const handleDeleteSong = async (songId: string) => {
    setConfirmDeleteId(null);
    setSongs((prev) => {
      const next = prev.filter((s) => s.id !== songId);
      if (activeSongId === songId) {
        setActiveSongId(next[0]?.id ?? null);
      }
      return next;
    });
    await deleteUserSong(effectiveUserId, songId);
  };

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songs.filter((s) => {
      if (filterFavoritesOnly && !s.favorite) return false;
      if (filterGenre !== 'ALL' && s.genre !== filterGenre) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.topic.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q) ||
        s.language.toLowerCase().includes(q)
      );
    });
  }, [songs, searchQuery, filterGenre, filterFavoritesOnly]);

  const favoriteSongs = useMemo(() => songs.filter((s) => s.favorite), [songs]);

  const hasActiveLibraryFilter = Boolean(
    searchQuery.trim() || filterGenre !== 'ALL' || filterFavoritesOnly,
  );

  const exportTargetSongs = useMemo(() => {
    if (exportScope === 'favorites') return favoriteSongs;
    if (exportScope === 'filtered') return filteredSongs;
    return songs;
  }, [exportScope, songs, filteredSongs, favoriteSongs]);

  const openPlaylistExportModal = () => {
    if (songs.length === 0) {
      setErrorMsg('Create at least one study song before exporting a playlist JSON archive.');
      return;
    }
    setExportScope(hasActiveLibraryFilter && filteredSongs.length > 0 ? 'filtered' : 'all');
    setCopiedArchiveJson(false);
    setExportModalOpen(true);
  };

  const buildCurrentArchive = async () => {
    const filterDesc =
      exportScope === 'favorites'
        ? 'Favorited study songs'
        : exportScope === 'filtered'
          ? `Filtered view (${filterGenre !== 'ALL' ? filterGenre : 'All genres'}${searchQuery.trim() ? ` · "${searchQuery.trim()}"` : ''}${filterFavoritesOnly ? ' · Favorites' : ''})`
          : 'All saved study songs';

    return buildPlaylistJsonArchive({
      songs: exportTargetSongs,
      playlistTitle: exportPlaylistTitle,
      exportedBy: profile?.displayName || user?.displayName || 'SCARVEX Student',
      filterSummary: filterDesc,
      includeAudioBlobs: exportIncludeAudio,
    });
  };

  const handleDownloadPlaylistArchive = async () => {
    if (exportTargetSongs.length === 0) return;
    setErrorMsg(null);
    setExportBusy('download');
    try {
      const archive = await buildCurrentArchive();
      const { fileName, byteSize } = downloadJsonArchiveFile(archive);
      setStatusNotice(
        `Exported "${fileName}" (${archive.summary.totalSongs} song${archive.summary.totalSongs === 1 ? '' : 's'}, ${formatBytesCompact(byteSize)}).`,
      );
      setExportModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export playlist JSON archive.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleCopyPlaylistArchive = async () => {
    if (exportTargetSongs.length === 0) return;
    setErrorMsg(null);
    setExportBusy('copy');
    try {
      const archive = await buildCurrentArchive();
      const jsonText = JSON.stringify(archive, null, 2);
      await navigator.clipboard.writeText(jsonText);
      setCopiedArchiveJson(true);
      setStatusNotice(
        `Copied shareable JSON archive (${archive.summary.totalSongs} songs, ${formatBytesCompact(new Blob([jsonText]).size)}) to clipboard.`,
      );
      setTimeout(() => setCopiedArchiveJson(false), 2500);
    } catch {
      setErrorMsg('Could not copy archive to clipboard. Use Download JSON instead.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleNativeShareArchive = async () => {
    if (exportTargetSongs.length === 0 || typeof navigator === 'undefined' || !navigator.share) {
      return;
    }
    setErrorMsg(null);
    setExportBusy('share');
    try {
      const archive = await buildCurrentArchive();
      const jsonText = JSON.stringify(archive, null, 2);
      const fileName = buildArchiveFilename(archive.playlistTitle);
      const file = new File([jsonText], fileName, { type: 'application/json' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: archive.playlistTitle,
          text: `${archive.playlistTitle} — ${archive.summary.totalSongs} educational songs from SCARVEX AI Music Studio.`,
          files: [file],
        });
      } else {
        await navigator.share({
          title: archive.playlistTitle,
          text: jsonText,
        });
      }
      setStatusNotice(`Shared "${archive.playlistTitle}" JSON archive.`);
      setExportModalOpen(false);
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setErrorMsg('Native share was unavailable on this browser. Use Download JSON or Copy JSON.');
      }
    } finally {
      setExportBusy(null);
    }
  };

  const handleImportPlaylistArchive = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setImportingArchive(true);
    try {
      const rawText = await file.text();
      const { playlistTitle, items } = parsePlaylistJsonArchive(rawText, activeUid || 'guest_local');
      const importedRecords: StudySongRecord[] = [];

      for (const item of items) {
        if (item.embeddedAudio) {
          const blob = base64ToBlob(item.embeddedAudio.data, item.embeddedAudio.mimeType);
          await saveSongAudioBlob(item.record.id, blob);
        }
        await saveUserSong(effectiveUserId, item.record).catch(() => {});
        importedRecords.push(item.record);
      }

      setSongs((prev) => [...importedRecords, ...prev]);
      if (importedRecords[0]) {
        setActiveSongId(importedRecords[0].id);
      }
      setStatusNotice(
        `Imported ${importedRecords.length} educational song${importedRecords.length === 1 ? '' : 's'} from "${playlistTitle}".`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Invalid playlist JSON archive. Please select a .json file exported from SCARVEX.',
      );
    } finally {
      setImportingArchive(false);
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const isMobile = viewport === 'mobile';

  return (
    <div className="min-h-full bg-[#000000] text-[#FFFFFF] pb-16">
      {/* Persistent hidden audio element so playback continues seamlessly across Player & Lyrics Studio */}
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Top Studio Header */}
      <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 md:p-6 mb-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D0D0D0]">
              <Music className="w-3.5 h-3.5" />
              <span>SCARVEX AI MUSIC STUDIO</span>
              <span className="text-[#A1A1AA]">·</span>
              <span className="text-[#A1A1AA]">TOPIC-TO-SONG ENGINE</span>
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-white">
              Turn Any Topic Into an Original Learning Song
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA] max-w-2xl">
              Transform topics, study notes, PDFs, or textbook chapters into factually accurate,
              multi-language songs with synchronized lyrics, audio playback, and instant quizzes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="rounded-xl border border-white/10 bg-black px-3.5 py-2">
              <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">Saved Songs</p>
              <p className="font-semibold tabular-nums text-white">{songs.length}</p>
            </div>
            <div className="rounded-xl border border-[#292929] bg-[#181818] px-3.5 py-2">
              <p className="text-[10px] uppercase tracking-wider text-[#FFFFFF]">Audio Engine</p>
              <p className="font-semibold text-white truncate max-w-[180px]">
                {selectedProvider?.connected ? selectedProvider.name : 'Configure Provider'}
              </p>
            </div>
            {songs.length > 0 && (
              <button
                type="button"
                onClick={openPlaylistExportModal}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-medium text-white hover:border-[#FFFFFF] transition-colors whitespace-nowrap"
              >
                <FileJson className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span>Export Playlist JSON</span>
              </button>
            )}
          </div>
        </div>

        {/* 4-Screen Primary Studio Navigation */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'create', label: 'Create Song', icon: Wand2, meta: 'Topic · Notes · PDF' },
              {
                id: 'player',
                label: 'Music Player',
                icon: Headphones,
                meta: activeSong ? activeSong.genre : 'Listen & Waveform',
              },
              {
                id: 'lyrics',
                label: 'Lyrics Studio',
                icon: FileText,
                meta: activeSong ? `${activeSong.sections.length} Sections` : 'Synced Lyrics',
              },
              {
                id: 'library',
                label: 'My Music',
                icon: ListMusic,
                meta: `${songs.length} Saved`,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${
                  active
                    ? 'border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]'
                    : 'border-white/10 bg-black text-[#D0D0D0] hover:border-[#52525B] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">{tab.label}</div>
                  <div
                    className={`text-[10px] truncate ${
                      active ? 'text-white/80' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {tab.meta}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Global Alerts */}
      {errorMsg && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#292929] bg-[#111111] px-4 py-3 text-xs text-[#FFFFFF]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="text-[#FFFFFF] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
            className="text-[#A1A1AA] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 1: CREATE SONG
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'create' && (
        <form onSubmit={handleGenerateSong} className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left Main Composer Column */}
          <div className="xl:col-span-8 space-y-5">
            {/* Step 1: Source Type & Topic / Material */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D0D0D0]" />
                  1. Source Material & Educational Topic
                </h2>
                <span className="text-[11px] text-[#A1A1AA]">
                  100% original · Fact-checked · Copyright-safe
                </span>
              </div>

              {/* Source Switcher */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'topic', label: 'Any Topic', icon: Sparkles },
                    { id: 'note', label: 'My Notes', icon: BookOpen },
                    { id: 'pdf', label: 'PDF to Song', icon: FileUp },
                    { id: 'chapter', label: 'Textbook Chapter', icon: Layers },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = sourceType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSourceType(item.id)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#FFFFFF] bg-[#181818] text-white'
                          : 'border-white/10 bg-black text-[#A1A1AA] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Topic Name Input */}
              <div className="space-y-2">
                <label htmlFor="music-topic-input" className="block text-xs font-medium text-[#D0D0D0]">
                  Topic / Song Focus
                </label>
                <input
                  id="music-topic-input"
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Photosynthesis, Newton's Laws of Motion, Periodic Table, Indian History..."
                  className="w-full rounded-xl border border-white/15 bg-black px-4 py-3 text-sm text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>

              {/* Topic Quick Examples */}
              {sourceType === 'topic' && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[#A1A1AA]">Quick Curriculum Examples:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPIC_EXAMPLES.map((ex) => (
                      <button
                        key={ex.topic}
                        type="button"
                        onClick={() => {
                          setTopic(ex.topic);
                          setSubject(ex.subject);
                          setGenre(ex.genre);
                        }}
                        className="rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-[11px] text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-white transition-colors"
                      >
                        {ex.topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Convert Study Notes into Song */}
              {sourceType === 'note' && (
                <div className="space-y-2 rounded-xl border border-white/10 bg-black p-4">
                  <div className="flex items-center justify-between">
                    <label htmlFor="music-note-select" className="text-xs font-medium text-[#D0D0D0]">
                      Select a Saved Study Note
                    </label>
                    <button
                      type="button"
                      onClick={() => onNavigate('notes')}
                      className="text-[11px] text-[#D0D0D0] hover:underline"
                    >
                      Open Notes
                    </button>
                  </div>
                  {notes.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA]">
                      No saved notes found yet. Create a note in Study Notes or switch to Textbook Chapter to paste text directly.
                    </p>
                  ) : (
                    <select
                      id="music-note-select"
                      value={selectedNoteId}
                      onChange={(e) => {
                        setSelectedNoteId(e.target.value);
                        const found = notes.find((n) => n.id === e.target.value);
                        if (found) {
                          setTopic(found.title);
                          if (found.subject) setSubject(found.subject);
                        }
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#111111] px-3 py-2.5 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                    >
                      <option value="">-- Choose one of your {notes.length} notes --</option>
                      {notes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title} ({n.subject})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Convert Uploaded or Saved PDF into Song */}
              {sourceType === 'pdf' && (
                <div className="space-y-3 rounded-xl border border-white/10 bg-black p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="music-pdf-select" className="block text-xs font-medium text-[#D0D0D0] mb-1.5">
                        Pick from PDF Library ({pdfs.length})
                      </label>
                      <select
                        id="music-pdf-select"
                        value={selectedPdfId}
                        onChange={(e) => {
                          setSelectedPdfId(e.target.value);
                          setUploadedPdf(null);
                          const found = pdfs.find((p) => p.id === e.target.value);
                          if (found) setTopic(found.title);
                        }}
                        className="w-full rounded-lg border border-white/15 bg-[#111111] px-3 py-2.5 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                      >
                        <option value="">-- Select saved PDF --</option>
                        {pdfs.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.pageCount} pages)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#D0D0D0] mb-1.5">
                        Or Upload a PDF Directly
                      </label>
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#808080] bg-[#181818] px-3 py-2.5 text-xs font-medium text-white hover:bg-[#222222] transition-colors">
                        {uploadingPdf ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileUp className="w-3.5 h-3.5 text-[#D0D0D0]" />
                        )}
                        <span className="truncate">
                          {uploadedPdf ? `${uploadedPdf.name} (${uploadedPdf.pageCount}p)` : 'Upload .PDF (max 14MB)'}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={handlePdfUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Convert Textbook Chapter into Song */}
              {sourceType === 'chapter' && (
                <div className="space-y-3 rounded-xl border border-white/10 bg-black p-4">
                  <input
                    type="text"
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="Chapter title (e.g., Chapter 6: Life Processes)"
                    className="w-full rounded-lg border border-white/15 bg-[#111111] px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                  <textarea
                    rows={5}
                    value={chapterText}
                    onChange={(e) => setChapterText(e.target.value)}
                    placeholder="Paste your textbook chapter, lecture transcript, or exam revision notes here..."
                    className="w-full rounded-lg border border-white/15 bg-[#111111] px-3 py-2.5 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>
              )}

              {/* Academic Metadata Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label htmlFor="music-subject" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Subject
                  </label>
                  <select
                    id="music-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    {SUBJECT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="music-grade" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Class / Grade
                  </label>
                  <select
                    id="music-grade"
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    {!CLASS_LEVEL_OPTIONS.includes(classLevel) && (
                      <option value={classLevel}>{classLevel}</option>
                    )}
                    {CLASS_LEVEL_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="music-language" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Preferred Language
                  </label>
                  <select
                    id="music-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="music-difficulty" className="block text-[11px] text-[#A1A1AA] mb-1">
                    Learning Difficulty
                  </label>
                  <select
                    id="music-difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as SongDifficulty)}
                    className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Step 2: 10 Music Genres */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-white flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-[#D0D0D0]" />
                  2. Music Genre
                </h2>
                <span className="text-xs text-[#D0D0D0] font-medium">{genre}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {GENRE_CARDS.map((g) => {
                  const selected = genre === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGenre(g.id)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[#FFFFFF] bg-[#222222] text-white'
                          : 'border-white/10 bg-black text-[#D0D0D0] hover:border-white/30 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-semibold">{g.id}</div>
                      <div className="text-[10px] text-[#A1A1AA] mt-0.5 line-clamp-1">{g.tag}</div>
                      <div className="text-[10px] text-[#FFFFFF] mt-1 tabular-nums">{g.bpm}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Educational Song Mode */}
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3.5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#D0D0D0]" />
                3. Learning Song Format
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SONG_MODE_OPTIONS.map((m) => {
                  const selected = songMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSongMode(m.id)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[#FFFFFF] bg-[#181818] text-white'
                          : 'border-white/10 bg-black text-[#D0D0D0] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.label}</div>
                      <div className="text-[11px] text-[#A1A1AA] mt-0.5">{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Vocals, Duration, Provider & Generate CTA */}
          <div className="xl:col-span-4 space-y-5">
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#D0D0D0]" />
                4. Vocal & Duration
              </h2>

              <div className="space-y-2">
                <p className="text-[11px] text-[#A1A1AA]">Vocal Style</p>
                <div className="grid grid-cols-2 gap-2">
                  {VOCAL_OPTIONS.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVocalPreference(v.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors ${
                        vocalPreference === v.id
                          ? 'border-[#FFFFFF] bg-[#181818] text-white'
                          : 'border-white/10 bg-black text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] text-[#A1A1AA]">Song Duration</p>
                <div className="grid grid-cols-3 gap-2">
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDurationTarget(d.id)}
                      className={`rounded-lg border px-2.5 py-2 text-center transition-colors ${
                        durationTarget === d.id
                          ? 'border-[#FFFFFF] bg-[#181818] text-white'
                          : 'border-white/10 bg-black text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-semibold">{d.label}</div>
                      <div className="text-[10px] text-[#A1A1AA]">{d.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Configurable Audio Providers */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <p className="text-[11px] text-[#A1A1AA]">Backend Audio Provider</p>
                <div className="space-y-2">
                  {providers.map((prov) => {
                    const active = selectedProviderId === prov.id;
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() => setSelectedProviderId(prov.id)}
                        className={`w-full rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? 'border-[#FFFFFF] bg-[#181818] text-white'
                            : 'border-white/10 bg-black text-[#D0D0D0] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{prov.name}</span>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wider ${
                              prov.connected ? 'text-[#FFFFFF]' : 'text-[#A1A1AA]'
                            }`}
                          >
                            {prov.connected ? `Connected · ${prov.outputFormat}` : 'Not Connected'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#A1A1AA] leading-relaxed">
                          {prov.description}
                        </p>
                        {!prov.connected && prov.note && (
                          <p className="mt-1.5 text-[10px] text-[#FFFFFF]">{prov.note}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Generate Button */}
              <button
                type="submit"
                disabled={isGenerating}
                className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-[#FFFFFF] px-5 py-3.5 text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60 transition-all"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Composing Educational Song...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Generate Study Song</span>
                  </>
                )}
              </button>

              {/* Live 6-Step Generation Pipeline Progress */}
              {isGenerating && (
                <div className="rounded-xl border border-[#292929] bg-black p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#FFFFFF]">
                    <span>AI Song Pipeline</span>
                    <span className="tabular-nums">
                      Step {Math.min(pipelineStep + 1, PIPELINE_STEPS.length)}/{PIPELINE_STEPS.length}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {PIPELINE_STEPS.map((label, idx) => {
                      const done = idx < pipelineStep;
                      const current = idx === pipelineStep;
                      return (
                        <div key={label} className="flex items-center gap-2 text-[11px]">
                          {done ? (
                            <Check className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
                          ) : current ? (
                            <Loader2 className="w-3.5 h-3.5 text-white animate-spin shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0" />
                          )}
                          <span
                            className={
                              done
                                ? 'text-[#A1A1AA]'
                                : current
                                  ? 'text-white font-medium'
                                  : 'text-[#A1A1AA]'
                            }
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 2: MUSIC PLAYER
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'player' && (
        <>
          {!activeSong ? (
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-10 text-center space-y-4">
              <Headphones className="w-10 h-10 text-[#D0D0D0] mx-auto" />
              <h2 className="text-lg font-semibold text-white">No Study Song Selected Yet</h2>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Create your first educational song from any topic, study note, PDF, or textbook chapter to unlock the interactive player and synchronized waveform.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Wand2 className="w-4 h-4" />
                Create Your First Song
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Main Player Stage */}
              <div className="xl:col-span-8 space-y-5">
                <div className="rounded-2xl border border-white/15 bg-[#111111] p-5 md:p-6 space-y-6">
                  {/* Track Header */}
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <motion.div
                        animate={
                          isPlaying && !prefersReducedMotion ? { rotate: 360 } : { rotate: 0 }
                        }
                        transition={
                          isPlaying && !prefersReducedMotion
                            ? { duration: 12, repeat: Infinity, ease: 'linear' }
                            : { duration: 0.3 }
                        }
                        className="w-16 h-16 shrink-0 rounded-2xl border border-[#808080] bg-[#181818] flex items-center justify-center"
                      >
                        <Disc3 className="w-8 h-8 text-[#D0D0D0]" />
                      </motion.div>
                      <div className="space-y-1">
                        <div className="text-[11px] uppercase tracking-wider text-[#FFFFFF] font-medium">
                          {activeSong.subject} · {activeSong.genre} · {activeSong.language}
                        </div>
                        <h2 className="font-display text-xl md:text-2xl font-semibold text-white">
                          {activeSong.title}
                        </h2>
                        <p className="text-xs text-[#A1A1AA]">
                          {activeSong.topic} · {activeSong.classLevel} · {activeSong.difficulty}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(activeSong)}
                        aria-label="Toggle favorite"
                        className={`rounded-xl border p-2.5 transition-colors ${
                          activeSong.favorite
                            ? 'border-[#FFFFFF] bg-[#222222] text-[#FFFFFF]'
                            : 'border-white/10 bg-black text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${activeSong.favorite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyLyrics(activeSong)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-xs font-medium text-[#FFFFFF] hover:border-[#FFFFFF]"
                      >
                        {copiedLyrics ? (
                          <Check className="w-3.5 h-3.5 text-[#D0D0D0]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedLyrics ? 'Copied' : 'Copy Lyrics'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadAudio(activeSong)}
                        disabled={!audioUrl}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-xs font-medium text-[#FFFFFF] hover:border-[#FFFFFF] disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>

                  {/* Real Audio Missing / Provider Unconfigured Honest Banner */}
                  {!audioUrl && (
                    <div className="rounded-xl border border-[#292929] bg-[#181818] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-1 text-xs">
                        <p className="font-semibold text-[#FFFFFF]">
                          {activeSong.audioStatus === 'provider_unconfigured'
                            ? 'Audio Provider Was Not Connected'
                            : 'Audio File Not Cached on This Device'}
                        </p>
                        <p className="text-[#A1A1AA]">
                          SCARVEX never fakes external API tracks. Render real singing vocals mastered with a genre-authentic stereo beat now using SCARVEX AI Song Studio.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={regeneratingAudio}
                        onClick={() => handleRegenerateAudio('gemini_vocal')}
                        className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60"
                      >
                        {regeneratingAudio ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Render Full Song</span>
                      </button>
                    </div>
                  )}

                  {/* Responsive Amplitude-Reactive Audio Waveform Visualizer */}
                  <AudioWaveformVisualizer
                    analyser={analyserNode}
                    audioBlob={audioBlob}
                    audioUrl={audioUrl}
                    isPlaying={isPlaying}
                    currentTime={currentTime}
                    duration={effectiveDuration}
                    volume={volume}
                    muted={muted}
                    reducedMotion={Boolean(prefersReducedMotion)}
                    onSeek={seekTo}
                  />

                  {/* Seek Slider & Timestamps */}
                  <div className="space-y-2">
                    <input
                      type="range"
                      min={0}
                      max={effectiveDuration || 100}
                      step={0.1}
                      value={Math.min(currentTime, effectiveDuration || 100)}
                      disabled={!audioUrl}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Seek audio position"
                      className="w-full accent-[#D0D0D0] cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex items-center justify-between text-[11px] text-[#A1A1AA] tabular-nums">
                      <span>{formatTime(currentTime)}</span>
                      <span className="text-[#A1A1AA]">
                        {activeSong.providerName || 'Lyrics Saved'}
                      </span>
                      <span>{formatTime(effectiveDuration)}</span>
                    </div>
                  </div>

                  {/* Transport Controls Row */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
                    {/* Play / Pause / Replay */}
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleReplay}
                        disabled={!audioUrl}
                        aria-label="Replay from start"
                        className="rounded-xl border border-white/10 bg-black p-2.5 text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-white disabled:opacity-40"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={togglePlayPause}
                        disabled={!audioUrl}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-6 py-3 text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
                      >
                        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        <span>{isPlaying ? 'Pause' : 'Play Song'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRegenerateAudio()}
                        disabled={regeneratingAudio}
                        title="Regenerate audio with selected provider"
                        className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-xs text-[#D0D0D0] hover:border-[#FFFFFF] hover:text-white disabled:opacity-40 inline-flex items-center gap-1.5"
                      >
                        {regeneratingAudio ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">Re-render</span>
                      </button>
                    </div>

                    {/* Playback Speed & Volume */}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center rounded-xl border border-white/10 bg-black p-1">
                        {SPEED_OPTIONS.map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => setPlaybackRate(spd)}
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                              playbackRate === spd
                                ? 'bg-[#FFFFFF] text-[#000000]'
                                : 'text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setMuted((m) => !m)}
                          aria-label={muted ? 'Unmute' : 'Mute'}
                          className="text-[#D0D0D0] hover:text-white"
                        >
                          {muted || volume === 0 ? (
                            <VolumeX className="w-4 h-4" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={muted ? 0 : volume}
                          onChange={(e) => {
                            setMuted(false);
                            setVolume(Number(e.target.value));
                          }}
                          aria-label="Volume"
                          className="w-20 accent-[#D0D0D0]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Studio Mix Bar: Full Song / Karaoke Beat / Vocals Only + Beat Balance */}
                  {audioUrl && activeSong.providerId !== 'external_music_api' && (
                    <div className="rounded-xl border border-white/10 bg-black p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA] mr-1 flex items-center gap-1">
                          {remixingTrack ? (
                            <Loader2 className="w-3 h-3 animate-spin text-[#D0D0D0]" />
                          ) : (
                            <Sliders className="w-3 h-3 text-[#D0D0D0]" />
                          )}
                          <span>Studio Mix</span>
                        </span>
                        {(
                          [
                            { id: 'full_song', label: 'Full Song' },
                            { id: 'instrumental', label: 'Karaoke Beat' },
                            { id: 'vocals_only', label: 'Vocals Only' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={remixingTrack}
                            onClick={() => handleRemixStudioTrack(opt.id, beatBalance)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                              mixMode === opt.id
                                ? 'bg-[#FFFFFF] text-[#000000]'
                                : 'border border-white/10 bg-[#111111] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {mixMode === 'full_song' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                            Music
                          </span>
                          {(['soft', 'balanced', 'punchy'] as const).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              disabled={remixingTrack}
                              onClick={() => handleRemixStudioTrack('full_song', lvl)}
                              className={`rounded-lg px-2 py-1 text-[10px] font-semibold capitalize transition-colors disabled:opacity-50 ${
                                beatBalance === lvl
                                  ? 'border border-[#FFFFFF] bg-[#222222] text-white'
                                  : 'border border-white/10 bg-[#111111] text-[#A1A1AA] hover:text-white'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Synchronized Lyric Strip */}
                {scaledSectionTiming.length > 0 && (
                  <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                        Live Synced Lyrics · {scaledSectionTiming[Math.max(0, activeSectionIdx)]?.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('lyrics')}
                        className="text-xs font-medium text-white hover:text-[#FFFFFF]"
                      >
                        Open Full Lyrics Studio →
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {(scaledSectionTiming[Math.max(0, activeSectionIdx)]?.lines ?? []).map(
                        (line, lIdx) => (
                          <p
                            key={lIdx}
                            className={`text-sm md:text-base transition-colors ${
                              lIdx === activeLineIdx
                                ? 'text-white font-semibold'
                                : 'text-[#A1A1AA]'
                            }`}
                          >
                            {line}
                          </p>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Learning Actions & Musical Blueprint */}
              <div className="xl:col-span-4 space-y-5">
                {/* Learning Integration Actions */}
                <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Study Actions
                  </h3>
                  <button
                    type="button"
                    disabled={generatingQuiz}
                    onClick={() => handleGenerateQuizFromSong(activeSong)}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-3 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60"
                  >
                    {generatingQuiz ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <HelpCircle className="w-4 h-4" />
                    )}
                    <span>
                      {generatingQuiz ? 'Building Quiz...' : 'Generate Quiz from Lyrics'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onAskAiTutor(
                        `Explain the key concepts from my SCARVEX study song "${activeSong.title}" on ${activeSong.topic} (${activeSong.subject}), and quiz me on one tricky detail:\n\n${activeSong.plainLyrics.slice(0, 2200)}`,
                      )
                    }
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-black px-4 py-2.5 text-xs font-medium text-white hover:border-[#FFFFFF]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    <span>Discuss Song with AI Tutor</span>
                  </button>
                </div>

                {/* Musical Blueprint */}
                <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Musical Blueprint
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-white/10 bg-black p-2.5">
                      <div className="text-[10px] text-[#A1A1AA]">Tempo</div>
                      <div className="font-semibold tabular-nums text-white">
                        {activeSong.musicalBlueprint.bpm} BPM
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black p-2.5">
                      <div className="text-[10px] text-[#A1A1AA]">Key</div>
                      <div className="font-semibold text-white">
                        {activeSong.musicalBlueprint.musicalKey}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#D0D0D0] leading-relaxed">
                    {activeSong.musicalBlueprint.arrangementNotes}
                  </p>
                  {activeSong.musicalBlueprint.instruments.length > 0 && (
                    <p className="text-[11px] text-[#A1A1AA]">
                      <strong className="text-[#FFFFFF]">Instruments:</strong>{' '}
                      {activeSong.musicalBlueprint.instruments.join(' · ')}
                    </p>
                  )}
                </div>

                {/* Extracted Key Educational Concepts */}
                <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Key Concepts Covered ({activeSong.keyConcepts.length})
                  </h3>
                  <ul className="space-y-1.5 text-xs text-[#FFFFFF]">
                    {activeSong.keyConcepts.map((c, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#FFFFFF] shrink-0" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 3: LYRICS STUDIO
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'lyrics' && (
        <>
          {!activeSong ? (
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-10 text-center space-y-4">
              <FileText className="w-10 h-10 text-[#D0D0D0] mx-auto" />
              <h2 className="text-lg font-semibold text-white">Lyrics Studio Ready</h2>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Generate a song first to view synchronized sections, edit lines, copy lyrics, or build an exam quiz directly from your song.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                <Wand2 className="w-4 h-4" />
                Create Song
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-8 space-y-4">
                {/* Sticky Mini-Player + Lyrics Toolbar */}
                <div className="rounded-2xl border border-white/15 bg-[#111111] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={!audioUrl}
                      onClick={togglePlayPause}
                      className="w-10 h-10 rounded-xl bg-[#FFFFFF] text-[#000000] flex items-center justify-center shrink-0 hover:bg-[#E4E4E7] disabled:opacity-40"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {activeSong.title}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                        {formatTime(currentTime)} / {formatTime(effectiveDuration)} · Tap any section to jump
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!editingLyrics ? (
                      <button
                        type="button"
                        onClick={startEditLyrics}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={savingLyrics}
                          onClick={saveEditedLyrics}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingLyrics ? 'Saving...' : 'Save Lyrics'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLyrics(false)}
                          className="rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-[#A1A1AA] hover:text-white"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyLyrics(activeSong)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
                    >
                      {copiedLyrics ? (
                        <Check className="w-3.5 h-3.5 text-[#D0D0D0]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedLyrics ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportLyricsTxt(activeSong)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-[#FFFFFF] hover:border-[#FFFFFF]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.TXT</span>
                    </button>
                  </div>
                </div>

                {/* Title Input while editing */}
                {editingLyrics && (
                  <div className="rounded-2xl border border-[#292929] bg-[#111111] p-4">
                    <label className="block text-[11px] text-[#A1A1AA] mb-1">Song Title</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-black px-3 py-2 text-sm text-white focus:border-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                )}

                {/* Structured 7-Section Synced Lyrics Cards */}
                <div className="space-y-3">
                  {scaledSectionTiming.map((sec, sIdx) => {
                    const isCurrentSec = sIdx === activeSectionIdx && isPlaying;
                    return (
                      <div
                        key={sec.id}
                        onClick={() => {
                          if (!editingLyrics && audioUrl) {
                            seekTo(sec.scaledStart);
                          }
                        }}
                        className={`rounded-2xl border p-4 md:p-5 transition-all ${
                          !editingLyrics && audioUrl ? 'cursor-pointer' : ''
                        } ${
                          isCurrentSec
                            ? 'border-[#FFFFFF] bg-[#181818]'
                            : 'border-white/10 bg-[#111111] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold uppercase tracking-wider ${
                                isCurrentSec ? 'text-[#FFFFFF]' : 'text-[#D0D0D0]'
                              }`}
                            >
                              {sec.label}
                            </span>
                            {sec.speaker && (
                              <span className="text-[10px] text-[#A1A1AA]">· {sec.speaker}</span>
                            )}
                          </div>
                          <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                            {formatTime(sec.scaledStart)} – {formatTime(sec.scaledEnd)}
                          </span>
                        </div>

                        {editingLyrics ? (
                          <textarea
                            rows={Math.max(3, sec.lines.length + 1)}
                            value={editSectionDrafts[sec.id] ?? ''}
                            onChange={(e) =>
                              setEditSectionDrafts((prev) => ({
                                ...prev,
                                [sec.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-white/15 bg-black p-3 text-xs md:text-sm text-white leading-relaxed focus:border-[#FFFFFF] focus:outline-none"
                          />
                        ) : (
                          <div className="space-y-1.5">
                            {sec.lines.map((line, lIdx) => {
                              const isActiveLine = isCurrentSec && lIdx === activeLineIdx;
                              return (
                                <p
                                  key={lIdx}
                                  className={`text-sm md:text-[15px] leading-relaxed transition-colors ${
                                    isActiveLine
                                      ? 'text-white font-semibold'
                                      : isCurrentSec
                                        ? 'text-[#FFFFFF]'
                                        : 'text-[#D0D0D0]'
                                  }`}
                                >
                                  {line}
                                </p>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Objectives & Quiz from Lyrics */}
              <div className="xl:col-span-4 space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Learning Objectives
                  </h3>
                  <ul className="space-y-2 text-xs text-[#FFFFFF]">
                    {(activeSong.musicalBlueprint.learningObjectives.length > 0
                      ? activeSong.musicalBlueprint.learningObjectives
                      : activeSong.keyConcepts.slice(0, 4)
                    ).map((obj, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0 mt-0.5" />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#111111] p-5 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Test Your Recall
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    Convert these song lyrics into a 6-question interactive Practice or Exam quiz with AI hints.
                  </p>
                  <button
                    type="button"
                    disabled={generatingQuiz}
                    onClick={() => handleGenerateQuizFromSong(activeSong)}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-3 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60"
                  >
                    {generatingQuiz ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <HelpCircle className="w-4 h-4" />
                    )}
                    <span>
                      {generatingQuiz ? 'Generating Quiz...' : 'Generate Quiz from Lyrics'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 4: MY MUSIC (SAVED LIBRARY)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'library' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-white/10 bg-[#111111] p-4 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search songs by title, topic, subject, or language..."
                className="w-full rounded-xl border border-white/15 bg-black pl-10 pr-4 py-2.5 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterGenre}
                onChange={(e) => setFilterGenre(e.target.value)}
                className="rounded-xl border border-white/15 bg-black px-3 py-2.5 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="ALL">All Genres</option>
                {GENRE_CARDS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.id}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setFilterFavoritesOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                  filterFavoritesOnly
                    ? 'border-[#FFFFFF] bg-[#222222] text-white'
                    : 'border-white/15 bg-black text-[#D0D0D0] hover:text-white'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${filterFavoritesOnly ? 'fill-current text-[#D0D0D0]' : ''}`} />
                <span>Favorites</span>
              </button>

              <button
                type="button"
                disabled={songs.length === 0}
                onClick={openPlaylistExportModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#808080] bg-[#181818] px-3.5 py-2.5 text-xs font-medium text-white hover:bg-[#222222] disabled:opacity-40 whitespace-nowrap transition-colors"
              >
                <FileJson className="w-3.5 h-3.5 text-[#FFFFFF]" />
                <span>Export JSON Archive</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-medium text-[#FFFFFF] hover:border-[#FFFFFF] whitespace-nowrap transition-colors">
                {importingArchive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#A1A1AA]" />
                )}
                <span>{importingArchive ? 'Importing...' : 'Import JSON'}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportPlaylistArchive}
                  disabled={importingArchive}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>New Song</span>
              </button>
            </div>
          </div>

          {/* Songs Grid */}
          {loadingLibrary ? (
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-10 text-center text-xs text-[#A1A1AA] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#D0D0D0]" />
              <span>Loading your music library...</span>
            </div>
          ) : filteredSongs.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#111111] p-10 text-center space-y-3">
              <Music className="w-9 h-9 text-[#D0D0D0] mx-auto" />
              <h3 className="text-base font-semibold text-white">
                {songs.length === 0 ? 'Your Music Library Is Empty' : 'No Matching Songs'}
              </h3>
              <p className="text-xs text-[#A1A1AA] max-w-sm mx-auto">
                {songs.length === 0
                  ? 'Turn your first syllabus topic, study note, or PDF into an original study song.'
                  : 'Try clearing your search or genre filter.'}
              </p>
            </div>
          ) : (
            <div className={`grid gap-4 ${isMobile ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'}`}>
              {filteredSongs.map((song) => {
                const isSelected = activeSong?.id === song.id;
                return (
                  <div
                    key={song.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                      isSelected
                        ? 'border-[#FFFFFF] bg-[#181818]'
                        : 'border-white/10 bg-[#111111] hover:border-white/25'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                          {song.subject} · {song.genre} · {song.language}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(song)}
                          aria-label="Toggle favorite"
                          className="text-[#A1A1AA] hover:text-[#D0D0D0]"
                        >
                          <Heart
                            className={`w-4 h-4 ${song.favorite ? 'fill-[#808080] text-[#D0D0D0]' : ''}`}
                          />
                        </button>
                      </div>

                      <h3 className="text-base font-semibold text-white line-clamp-2">
                        {song.title}
                      </h3>

                      <p className="text-xs text-[#A1A1AA] line-clamp-2">
                        {song.topic} · {formatTime(song.durationSec)} ·{' '}
                        {song.audioStatus === 'ready' ? 'Audio Ready' : 'Lyrics Only'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSongId(song.id);
                            setActiveTab('player');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSongId(song.id);
                            setActiveTab('lyrics');
                          }}
                          className="rounded-lg border border-white/15 bg-black px-2.5 py-1.5 text-xs text-[#D0D0D0] hover:text-white"
                        >
                          Lyrics
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDownloadAudio(song)}
                          aria-label="Download audio"
                          className="rounded-lg border border-white/10 bg-black p-1.5 text-[#A1A1AA] hover:text-white"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === song.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteSong(song.id)}
                            className="rounded-lg bg-[#FFFFFF] px-2 py-1 text-[11px] font-semibold text-[#000000]"
                          >
                            Delete?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(song.id)}
                            aria-label="Delete song"
                            className="rounded-lg border border-white/10 bg-black p-1.5 text-[#A1A1AA] hover:text-[#FFFFFF]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Shareable Playlist JSON Archive Export Modal */}
      {exportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="playlist-archive-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#111111] p-5 md:p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                  <FileJson className="w-3.5 h-3.5" />
                  <span>Shareable Playlist Archive</span>
                </div>
                <h2
                  id="playlist-archive-modal-title"
                  className="font-display text-lg font-semibold text-white"
                >
                  Export Study Songs as JSON
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  Exports structured lyrics, key concepts, musical blueprints, and optional audio
                  without private account identifiers so classmates can import it cleanly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label="Close export modal"
                className="rounded-lg border border-white/10 bg-black p-1.5 text-[#A1A1AA] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Custom Playlist Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="playlist-archive-title"
                  className="block text-xs font-medium text-[#D0D0D0]"
                >
                  Playlist Archive Name
                </label>
                <input
                  id="playlist-archive-title"
                  type="text"
                  value={exportPlaylistTitle}
                  onChange={(e) => setExportPlaylistTitle(e.target.value)}
                  placeholder="e.g., Grade 12 Biology Exam Revision Playlist"
                  className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                />
              </div>

              {/* Scope Selector */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#D0D0D0]">Songs to Include</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: 'All Songs', count: songs.length },
                      { id: 'filtered', label: 'Current Filter', count: filteredSongs.length },
                      { id: 'favorites', label: 'Favorites', count: favoriteSongs.length },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={opt.count === 0}
                      onClick={() => setExportScope(opt.id)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-40 ${
                        exportScope === opt.id
                          ? 'border-[#FFFFFF] bg-[#181818] text-white'
                          : 'border-white/10 bg-black text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{opt.label}</div>
                      <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                        {opt.count} {opt.count === 1 ? 'song' : 'songs'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Embedded Audio Toggle */}
              <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-black p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportIncludeAudio}
                  onChange={(e) => setExportIncludeAudio(e.target.checked)}
                  className="mt-0.5 accent-[#D0D0D0]"
                />
                <div className="space-y-0.5 text-xs">
                  <span className="font-medium text-white">
                    Bundle cached audio tracks inside JSON (Base64)
                  </span>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Leave unchecked for a lightweight, instant-share lyrics &amp; playlist JSON
                    file. Check to create a self-contained offline audio archive.
                  </p>
                </div>
              </label>

              {/* Archive Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black px-3.5 py-2.5 text-[11px] text-[#A1A1AA] tabular-nums">
                <span>
                  <strong className="text-white">{exportTargetSongs.length}</strong> songs ·{' '}
                  <strong className="text-white">
                    {formatTime(
                      exportTargetSongs.reduce((acc, s) => acc + (s.durationSec || 0), 0),
                    )}
                  </strong>{' '}
                  total runtime
                </span>
                <span className="text-[#A1A1AA]">Schema v1.0 · Privacy-safe</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={exportBusy !== null || exportTargetSongs.length === 0}
                onClick={handleCopyPlaylistArchive}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-medium text-[#FFFFFF] hover:border-[#FFFFFF] disabled:opacity-40 whitespace-nowrap"
              >
                {exportBusy === 'copy' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : copiedArchiveJson ? (
                  <Check className="w-3.5 h-3.5 text-[#D0D0D0]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedArchiveJson ? 'Copied JSON' : 'Copy JSON'}</span>
              </button>

              {canNativeShare && (
                <button
                  type="button"
                  disabled={exportBusy !== null || exportTargetSongs.length === 0}
                  onClick={handleNativeShareArchive}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-medium text-[#FFFFFF] hover:border-[#FFFFFF] disabled:opacity-40 whitespace-nowrap"
                >
                  {exportBusy === 'share' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-[#FFFFFF]" />
                  )}
                  <span>Share File</span>
                </button>
              )}

              <button
                type="button"
                disabled={exportBusy !== null || exportTargetSongs.length === 0}
                onClick={handleDownloadPlaylistArchive}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40 whitespace-nowrap"
              >
                {exportBusy === 'download' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Download .JSON</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
