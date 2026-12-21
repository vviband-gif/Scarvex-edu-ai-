import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Download,
  Headphones,
  Languages,
  ListMusic,
  Loader2,
  Mic,
  RefreshCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioWaveformVisualizer } from '../AudioWaveformVisualizer';
import {
  loadNotebookAudioBlob,
  makeNotebookId,
  saveNotebookAudioBlob,
} from '../../lib/notebookStore';
import type { AudioBookmarkItem, AudioOverviewItem, NotebookSource } from '../../types/notebooks';

interface NotebookAudioOverviewPanelProps {
  notebookTitle: string;
  sources: NotebookSource[];
  history: AudioOverviewItem[];
  defaultLanguage?: string;
  onSaveAudioItem: (item: AudioOverviewItem) => Promise<void>;
  onUpdateAudioItem?: (item: AudioOverviewItem) => Promise<void>;
  onDeleteAudioItem: (id: string) => Promise<void>;
  onAwardXp: () => void;
}

const FORMATS: Array<{ id: AudioOverviewItem['format']; label: string; desc: string }> = [
  { id: 'two_host', label: 'Two-Host Podcast', desc: 'Alex & Maya conversational deep dive' },
  { id: 'single_speaker', label: 'Single Explainer', desc: 'Clear, natural tutor walkthrough' },
  { id: 'lecture', label: 'Mini Lecture', desc: 'Structured university-style audio lesson' },
  { id: 'chapter_wise', label: 'Chapter-Wise Audio', desc: 'Segmented chapter breakdown with markers' },
];

const LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Tamil',
  'Telugu',
  'Bengali',
  'Arabic',
  'Korean',
  'Mandarin',
];

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function NotebookAudioOverviewPanel({
  notebookTitle,
  sources,
  history,
  defaultLanguage = 'English',
  onSaveAudioItem,
  onUpdateAudioItem,
  onDeleteAudioItem,
  onAwardXp,
}: NotebookAudioOverviewPanelProps) {
  const [format, setFormat] = useState<AudioOverviewItem['format']>('two_host');
  const [lengthMode, setLengthMode] = useState<'short' | 'detailed'>('short');
  const [language, setLanguage] = useState(defaultLanguage || 'English');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(history[0]?.id ?? null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);

  // Interactive transcript, speed, bookmarks & playlist state
  const [browserSpeaking, setBrowserSpeaking] = useState(false);
  const [activeLineIdx, setActiveLineIdx] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [playlistMode, setPlaylistMode] = useState<boolean>(false);
  const [bookmarkLabel, setBookmarkLabel] = useState<string>('');
  const [focusTopic, setFocusTopic] = useState<string>('');

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && s.status === 'ready'),
    [sources],
  );

  const activeItem = history.find((h) => h.id === activeId) || history[0] || null;
  const activeHistoryIndex = activeItem ? history.findIndex((h) => h.id === activeItem.id) : -1;

  useEffect(() => {
    let cancelled = false;
    setAudioDataUrl(null);
    setActiveLineIdx(0);
    if (!activeItem?.audioBlobKey) return;
    void loadNotebookAudioBlob(activeItem.audioBlobKey).then((val) => {
      if (!cancelled && val) setAudioDataUrl(val);
    });
    return () => {
      cancelled = true;
    };
  }, [activeItem?.id, activeItem?.audioBlobKey]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const derivedChapters = useMemo(() => {
    if (!activeItem) return [];
    if (Array.isArray(activeItem.chapters) && activeItem.chapters.length > 0) {
      return activeItem.chapters;
    }
    const found: Array<{ title: string; startLine: number }> = [];
    let lastChapter = '';
    activeItem.lines.forEach((line, idx) => {
      if (line.chapter && line.chapter !== lastChapter) {
        lastChapter = line.chapter;
        found.push({ title: line.chapter, startLine: idx });
      }
    });
    if (found.length === 0 && activeItem.lines.length >= 6) {
      const step = Math.max(2, Math.floor(activeItem.lines.length / 3));
      found.push({ title: 'Part 1: Introduction', startLine: 0 });
      found.push({ title: 'Part 2: Core Analysis', startLine: step });
      found.push({ title: 'Part 3: Key Takeaways', startLine: Math.min(activeItem.lines.length - 1, step * 2) });
    }
    return found;
  }, [activeItem]);

  const handleGenerate = async (overrideLanguage?: string) => {
    if (selectedSources.length === 0 || generating) return;
    const targetLang = overrideLanguage || language;
    setGenerating(true);
    setError(null);
    try {
      const chunks = selectedSources.flatMap((s) => s.chunks || []);
      const resp = await fetch('/api/notebooks/audio-overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notebookTitle,
          format,
          lengthMode,
          language: targetLang,
          focusTopic: focusTopic.trim() || undefined,
          chunks,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Audio overview generation failed.');
      }

      const id = makeNotebookId('aud');
      let audioBlobKey: string | undefined;
      if (typeof json.audioBase64 === 'string' && json.audioBase64.length > 100) {
        const dataUrl = `data:${json.mimeType || 'audio/wav'};base64,${json.audioBase64}`;
        audioBlobKey = `nb_audio_${id}`;
        await saveNotebookAudioBlob(audioBlobKey, dataUrl);
        setAudioDataUrl(dataUrl);
      }

      const item: AudioOverviewItem = {
        id,
        title: String(json.title || `${notebookTitle} Audio Overview`),
        summary: String(json.summary || ''),
        format,
        lengthMode,
        language: targetLang,
        lines: Array.isArray(json.lines) ? json.lines : [],
        chapters: Array.isArray(json.chapters) ? json.chapters : undefined,
        bookmarks: [],
        ttsEngine: String(json.ttsEngine || 'gemini-tts'),
        createdAtMs: Date.now(),
        audioBlobKey,
      };
      await onSaveAudioItem(item);
      setActiveId(id);
      setActiveLineIdx(0);
      onAwardXp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate Audio Overview.');
    } finally {
      setGenerating(false);
    }
  };

  const speakFromLine = (startIndex: number, itemOverride?: AudioOverviewItem) => {
    const target = itemOverride || activeItem;
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !target || target.lines.length === 0) {
      return;
    }
    window.speechSynthesis.cancel();
    setBrowserSpeaking(true);

    const queue = target.lines.slice(startIndex);
    let offset = 0;

    const speakNext = () => {
      if (offset >= queue.length) {
        setBrowserSpeaking(false);
        if (playlistMode && history.length > 1) {
          const curIdx = history.findIndex((h) => h.id === target.id);
          const nextEp = history[(curIdx + 1) % history.length];
          if (nextEp && nextEp.id !== target.id) {
            setActiveId(nextEp.id);
            setTimeout(() => speakFromLine(0, nextEp), 350);
          }
        }
        return;
      }
      const lineIdx = startIndex + offset;
      const line = queue[offset];
      setActiveLineIdx(lineIdx);
      const utt = new SpeechSynthesisUtterance(line.text);
      utt.rate = playbackRate;
      const isMaya = line.speaker.toLowerCase().includes('maya');
      utt.pitch = isMaya ? 1.12 : 0.94;
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 1) {
        const langPrefix = language.toLowerCase().slice(0, 2);
        const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix === 'en' ? 'en' : langPrefix));
        const pool = matching.length >= 2 ? matching : voices;
        utt.voice = isMaya ? pool[1 % pool.length] : pool[0];
      }
      utt.onend = () => {
        offset += 1;
        speakNext();
      };
      utt.onerror = () => {
        setBrowserSpeaking(false);
      };
      window.speechSynthesis.speak(utt);
    };

    speakNext();
  };

  const handleToggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !activeItem) return;
    if (browserSpeaking) {
      window.speechSynthesis.cancel();
      setBrowserSpeaking(false);
      return;
    }
    speakFromLine(activeLineIdx);
  };

  const handleAddBookmark = async () => {
    if (!activeItem) return;
    const label =
      bookmarkLabel.trim() ||
      `Line ${activeLineIdx + 1} · ${activeItem.lines[activeLineIdx]?.speaker || 'Note'}`;
    const nextBm: AudioBookmarkItem = {
      id: makeNotebookId('abm'),
      label,
      lineIndex: activeLineIdx,
      createdAtMs: Date.now(),
    };
    const updated: AudioOverviewItem = {
      ...activeItem,
      bookmarks: [...(activeItem.bookmarks || []), nextBm],
    };
    setBookmarkLabel('');
    if (onUpdateAudioItem) {
      await onUpdateAudioItem(updated);
    } else {
      await onSaveAudioItem(updated);
    }
  };

  const handleDeleteBookmark = async (bmId: string) => {
    if (!activeItem) return;
    const updated: AudioOverviewItem = {
      ...activeItem,
      bookmarks: (activeItem.bookmarks || []).filter((b) => b.id !== bmId),
    };
    if (onUpdateAudioItem) {
      await onUpdateAudioItem(updated);
    } else {
      await onSaveAudioItem(updated);
    }
  };

  const stepEpisode = (dir: -1 | 1) => {
    if (history.length <= 1 || activeHistoryIndex === -1) return;
    const nextIdx = (activeHistoryIndex + dir + history.length) % history.length;
    setActiveId(history[nextIdx].id);
  };

  const handleExportTranscript = () => {
    if (!activeItem) return;
    const md = [
      `# ${activeItem.title}`,
      '',
      `> ${activeItem.summary}`,
      '',
      `- Format: ${activeItem.format.replace('_', ' ')}`,
      `- Language: ${activeItem.language}`,
      `- Sources: ${selectedSources.map((s) => s.title).join(', ') || notebookTitle}`,
      '',
      '## Dialogue Transcript',
      '',
      ...activeItem.lines.map((l) => `**${l.speaker}**: ${l.text}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeItem.title.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}-transcript.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Studio Controls */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase text-[#D0D0D0]">Advanced AI Audio Studio</p>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Podcasts, lectures, chapter-wise audio &amp; translated episodes
            </h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {activeItem && activeItem.language !== language && (
              <button
                type="button"
                disabled={generating || selectedSources.length === 0}
                onClick={() => void handleGenerate(language)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[#292929] text-xs font-medium text-[#FFFFFF] inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Languages className="w-3.5 h-3.5" />
                Translate to {language}
              </button>
            )}
            <button
              type="button"
              disabled={generating || selectedSources.length === 0}
              onClick={() => void handleGenerate()}
              className="min-h-[40px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-40 shrink-0"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Producing Studio Audio...
                </>
              ) : (
                <>
                  <Headphones className="w-4 h-4" />
                  Generate Audio Overview
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                format === f.id
                  ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <p className="text-xs font-semibold text-[var(--text-primary)]">{f.label}</p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{f.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {(['short', 'detailed'] as const).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => setLengthMode(len)}
                className={`min-h-[30px] px-3 rounded-lg capitalize text-xs ${
                  lengthMode === len ? 'bg-[#FFFFFF] text-[#000000] font-medium' : 'text-[var(--text-secondary)]'
                }`}
              >
                {len === 'short' ? 'Short Summary' : 'Long-Form Deep Dive'}
              </button>
            ))}
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Audio language"
            className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            <span className="text-[10px] font-mono text-[var(--text-muted)] px-1.5">Speed</span>
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setPlaybackRate(sp)}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono ${
                  playbackRate === sp ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>

          <span className="text-[11px] text-[var(--text-muted)] ml-auto">
            Grounded in {selectedSources.length} active source{selectedSources.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            value={focusTopic}
            onChange={(e) => setFocusTopic(e.target.value)}
            placeholder="Optional discussion angle (e.g., debate key tradeoffs, exam-focused breakdown, explain with real-world analogies)..."
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {format === 'two_host' && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] shrink-0">
              <span className="inline-flex items-center gap-1 text-[#FFFFFF] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#FFFFFF]" />
                Alex (Lead)
              </span>
              <span className="text-[var(--text-muted)]">×</span>
              <span className="inline-flex items-center gap-1 text-[#FFFFFF] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#FFFFFF]" />
                Maya (Analyst)
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0]">
            {error}
          </div>
        )}
      </div>

      {/* Active Studio Player + Transcript + Bookmarks + Playlist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-4">
          {!activeItem ? (
            <div className="py-12 text-center space-y-2">
              <Mic className="w-8 h-8 text-[#D0D0D0] mx-auto" />
              <p className="text-sm font-medium text-[var(--text-primary)]">No Audio Overview yet</p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Generate a Two-Host Podcast, Single Explainer, Mini Lecture, or Chapter-Wise Audio episode with interactive transcript tracking, chapters, and bookmarks.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {activeItem.title}
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{activeItem.summary}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleReadAloud}
                    className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    {browserSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {browserSpeaking ? 'Stop Synced Read' : 'Synced Transcript Play'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTranscript}
                    className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Script
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerate()}
                    className="min-h-[34px] px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#D0D0D0]" />
                    Regenerate
                  </button>
                </div>
              </div>

              {audioDataUrl ? (
                <AudioWaveformVisualizer
                  mode="playback"
                  audioUrl={audioDataUrl}
                  showSpeedControl
                  title={activeItem.title}
                  subtitle={`${activeItem.format.replace('_', ' ')} · ${activeItem.language} · Dual-Host Studio WAV`}
                  downloadFileName={`${activeItem.title.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}.wav`}
                />
              ) : (
                <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="text-xs text-[var(--text-secondary)]">
                    <p className="font-medium text-[var(--text-primary)]">Interactive Transcript Playback</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Click any chapter or transcript line below to listen at {playbackRate}x speed, or regenerate to create a downloadable Studio WAV.
                    </p>
                  </div>
                </div>
              )}

              {/* Audio Chapter Markers */}
              {derivedChapters.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-mono uppercase text-[var(--text-muted)]">
                    Chapter Markers ({derivedChapters.length})
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {derivedChapters.map((ch, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setActiveLineIdx(ch.startLine);
                          speakFromLine(ch.startLine);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs text-[var(--text-primary)] transition-colors"
                      >
                        <span className="text-[#D0D0D0] font-mono mr-1.5">#{idx + 1}</span>
                        {ch.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Audio Bookmarks Bar */}
              <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Bookmark className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
                  <input
                    value={bookmarkLabel}
                    onChange={(e) => setBookmarkLabel(e.target.value)}
                    placeholder={`Bookmark line ${activeLineIdx + 1} (e.g. Key formula explanation)...`}
                    className="flex-1 min-w-[180px] min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddBookmark()}
                    className="min-h-[32px] px-3 rounded-lg bg-[#222222] hover:bg-[#E4E4E7] text-[#FFFFFF] hover:text-white text-xs font-medium inline-flex items-center gap-1 transition-colors"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Add Bookmark
                  </button>
                </div>
                {(activeItem.bookmarks || []).length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    {(activeItem.bookmarks || []).map((bm) => (
                      <div
                        key={bm.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[#292929] text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLineIdx(bm.lineIndex);
                            speakFromLine(bm.lineIndex);
                          }}
                          className="text-[#FFFFFF] hover:underline"
                        >
                          L{bm.lineIndex + 1}: {bm.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBookmark(bm.id)}
                          aria-label="Delete bookmark"
                          className="text-[var(--text-muted)] hover:text-[#FFFFFF]"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Conversational Transcript with Active Line Highlighting */}
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-mono uppercase text-[var(--text-muted)]">
                    Interactive Dialogue Transcript (Click any line to play)
                  </p>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    Line {Math.min(activeLineIdx + 1, Math.max(1, activeItem.lines.length))} / {activeItem.lines.length}
                  </span>
                </div>
                {activeItem.lines.map((line, i) => {
                  const isActive = activeLineIdx === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setActiveLineIdx(i);
                        speakFromLine(i);
                      }}
                      className={`w-full text-left p-3 rounded-xl border space-y-1 transition-colors ${
                        isActive
                          ? 'bg-[#181818] border-[#808080]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                            line.speaker.toLowerCase().includes('maya') ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              line.speaker.toLowerCase().includes('maya') ? 'bg-[#FFFFFF]' : 'bg-[#FFFFFF]'
                            }`}
                          />
                          {line.speaker}
                        </span>
                        {line.chapter && (
                          <span className="text-[10px] font-mono text-[var(--text-muted)]">{line.chapter}</span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-primary)] leading-relaxed">{line.text}</p>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Audio Playlist & History */}
        <div className="lg:col-span-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] inline-flex items-center gap-1.5">
              <ListMusic className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Audio Playlist ({history.length})
            </h4>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={history.length < 2}
                onClick={() => stepEpisode(-1)}
                aria-label="Previous episode"
                className="p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] disabled:opacity-30"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={history.length < 2}
                onClick={() => stepEpisode(1)}
                aria-label="Next episode"
                className="p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] disabled:opacity-30"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs cursor-pointer">
            <span className="text-[var(--text-secondary)]">Auto-Advance Playlist</span>
            <input
              type="checkbox"
              checked={playlistMode}
              onChange={(e) => setPlaylistMode(e.target.checked)}
              className="accent-[#FFFFFF]"
            />
          </label>

          {history.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Generated episodes will appear in your playlist here.</p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {history.map((item, idx) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                    activeItem?.id === item.id
                      ? 'bg-[#181818] border-[#808080]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(item.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {idx + 1}. {item.title}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] font-mono mt-0.5">
                      {item.format.replace('_', ' ')} · {item.language} · {(item.bookmarks || []).length} bookmarks
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteAudioItem(item.id)}
                    aria-label="Delete audio overview"
                    className="p-1.5 text-[var(--text-muted)] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            <span>Supports multi-host podcasts, lectures, chapter audio, translation &amp; speed control.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
