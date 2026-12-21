import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  FileText,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { generatePodcastEpisode, type PodcastEpisode } from '../../lib/nextGenClient';
import { recordVerifiedProgressEvent } from '../../lib/progressTracker';

const SAVED_PODCASTS_KEY = 'scarvex_saved_podcasts_v1';

interface PodcastStudioViewProps {
  initialSeed?: { title: string; text: string } | null;
  onConsumeSeed?: () => void;
}

export function PodcastStudioView({ initialSeed, onConsumeSeed }: PodcastStudioViewProps) {
  const { activeUid, pdfs, profile, saveEcosystemRecord, awardXp } = useStudy();

  const [sourceMode, setSourceMode] = useState<'topic' | 'pdf' | 'notes'>('topic');
  const [topic, setTopic] = useState('');
  const [selectedPdfId, setSelectedPdfId] = useState('');
  const [notesText, setNotesText] = useState('');
  const [format, setFormat] = useState<'single_host' | 'multi_speaker' | 'interview' | 'revision' | 'qa'>('multi_speaker');
  const [language, setLanguage] = useState(profile?.preferredLanguage || 'English');

  const [episode, setEpisode] = useState<PodcastEpisode | null>(null);
  const [savedEpisodes, setSavedEpisodes] = useState<PodcastEpisode[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_PODCASTS_KEY);
      return raw ? (JSON.parse(raw) as PodcastEpisode[]) : [];
    } catch {
      return [];
    }
  });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Audio Playback State (Web Speech multi-speaker engine)
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeLineIdx, setActiveLineIdx] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const playingRef = useRef(false);
  const rateRef = useRef(1.0);
  rateRef.current = playbackRate;

  useEffect(() => {
    if (initialSeed) {
      setSourceMode('notes');
      setTopic(initialSeed.title);
      setNotesText(initialSeed.text.slice(0, 12000));
      onConsumeSeed?.();
    }
  }, [initialSeed, onConsumeSeed]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeech = () => {
    playingRef.current = false;
    setIsPlaying(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const speakFromIndex = (ep: PodcastEpisode, startIdx: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setError('Speech synthesis is not supported in this browser. You can still read and download the synchronized transcript.');
      return;
    }
    window.speechSynthesis.cancel();
    playingRef.current = true;
    setIsPlaying(true);

    const voices = window.speechSynthesis.getVoices();
    const speakerVoices = new Map<string, { voice: SpeechSynthesisVoice | null; pitch: number }>();
    const uniqueSpeakers = Array.from(new Set(ep.script.map((s) => s.speaker)));
    uniqueSpeakers.forEach((sp, i) => {
      speakerVoices.set(sp, {
        voice: voices.length > 0 ? voices[i % voices.length] : null,
        pitch: i % 2 === 0 ? 1.05 : 0.92,
      });
    });

    const playNext = (idx: number) => {
      if (!playingRef.current) return;
      if (idx >= ep.script.length) {
        playingRef.current = false;
        setIsPlaying(false);
        if (activeUid) {
          recordVerifiedProgressEvent(activeUid, {
            category: 'podcast',
            title: `Listened: ${ep.title}`,
            subject: 'Audio Study',
            durationSeconds: ep.estimatedDurationSec || ep.script.length * 12,
            completed: true,
          });
        }
        void awardXp(15, { lessonCompleted: true, reason: `Podcast completed: ${ep.title}` });
        return;
      }

      setActiveLineIdx(idx);
      const line = ep.script[idx];
      const utter = new SpeechSynthesisUtterance(line.text);
      utter.rate = rateRef.current;
      const cfg = speakerVoices.get(line.speaker);
      if (cfg?.voice) utter.voice = cfg.voice;
      if (cfg) utter.pitch = cfg.pitch;
      utter.onend = () => {
        if (playingRef.current) playNext(idx + 1);
      };
      utter.onerror = () => {
        if (playingRef.current) playNext(idx + 1);
      };
      window.speechSynthesis.speak(utter);
    };

    playNext(Math.max(0, Math.min(ep.script.length - 1, startIdx)));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    stopSpeech();
    setError(null);
    setNotice(null);

    let sourceText = '';
    let resolvedTopic = topic.trim();
    if (sourceMode === 'pdf') {
      const pdf = pdfs.find((p) => p.id === selectedPdfId);
      if (!pdf) {
        setError('Select an uploaded PDF from your library.');
        return;
      }
      sourceText = pdf.extractedPages.join('\n\n') || pdf.studyPack?.fullSummary || pdf.title;
      if (!resolvedTopic) resolvedTopic = pdf.title;
    } else if (sourceMode === 'notes') {
      if (!notesText.trim()) {
        setError('Paste study notes or chapter text first.');
        return;
      }
      sourceText = notesText.trim();
    } else if (!resolvedTopic) {
      setError('Enter a topic or chapter name to generate a podcast.');
      return;
    }

    setGenerating(true);
    try {
      const res = await generatePodcastEpisode({
        topic: resolvedTopic || 'Study Podcast',
        sourceText: sourceText || undefined,
        format,
        language,
      });
      const ep: PodcastEpisode = { ...res.podcast, id: `pod_${Date.now()}`, createdAt: Date.now() };
      setEpisode(ep);
      setActiveLineIdx(0);
      setNotice(`Generated "${ep.title}" (${ep.script.length} dialogue lines · ${res.meta.model}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate podcast.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEpisode = async () => {
    if (!episode) return;
    const next = [episode, ...savedEpisodes.filter((e) => e.id !== episode.id)].slice(0, 20);
    setSavedEpisodes(next);
    try {
      localStorage.setItem(SAVED_PODCASTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    await saveEcosystemRecord({
      category: 'project',
      title: `Podcast: ${episode.title}`,
      summary: `${episode.format} · ${episode.language} · ${episode.script.length} segments`,
      status: 'podcast_episode',
      score: episode.script.length,
    });
    setNotice('Podcast episode saved to your library.');
  };

  const handleDownloadTranscript = () => {
    if (!episode) return;
    const md = [
      `# ${episode.title}`,
      episode.subtitle ? `> ${episode.subtitle}` : '',
      `Format: ${episode.format} | Language: ${episode.language}`,
      '',
      ...episode.script.map(
        (l, i) => `**${i + 1}. ${l.speaker}${l.pageRef ? ` [${l.pageRef}]` : ''}:** ${l.text}`,
      ),
    ].join('\n\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${episode.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_podcast.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progressPct = useMemo(() => {
    if (!episode || episode.script.length === 0) return 0;
    return Math.round(((activeLineIdx + 1) / episode.script.length) * 100);
  }, [episode, activeLineIdx]);

  return (
    <div className="space-y-5 pb-10">
      <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#FFFFFF] flex items-center gap-2">
            <Headphones className="w-5 h-5" />
            AI Podcast Generator
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Convert uploaded PDFs, topics, chapters, or study notes into structured single-host or multi-speaker audio episodes with synchronized transcripts.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[#181818] border border-[#292929] text-[11px] font-mono text-[#E4E4E7]">
          Audio Engine: Browser Multi-Voice Speech Synthesis
        </span>
      </div>

      {/* Generator Form */}
      <form onSubmit={handleGenerate} className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'topic', label: 'Topic / Chapter' },
              { id: 'pdf', label: 'Uploaded PDF' },
              { id: 'notes', label: 'Pasted Notes' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSourceMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                sourceMode === m.id
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[#181818] text-[#A1A1AA] border-[#292929] hover:text-[#FFFFFF]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Episode topic or chapter title (e.g. Newton's Laws of Motion)"
            className="md:col-span-1 rounded-xl bg-[#000000] border border-[#292929] px-3.5 py-2.5 text-xs text-[#FFFFFF]"
          />
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as typeof format)}
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            <option value="multi_speaker">Multi-Speaker Study Dialogue</option>
            <option value="single_host">Single-Host Explainer</option>
            <option value="interview">Academic Interview</option>
            <option value="revision">Exam Revision Sprint</option>
            <option value="qa">Q&amp;A Study Podcast</option>
          </select>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            {['English', 'Hindi', 'Spanish', 'French', 'German', 'Arabic', 'Japanese'].map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        {sourceMode === 'pdf' && (
          <select
            value={selectedPdfId}
            onChange={(e) => setSelectedPdfId(e.target.value)}
            className="w-full rounded-xl bg-[#000000] border border-[#292929] px-3 py-2.5 text-xs text-[#FFFFFF]"
          >
            <option value="">Choose an uploaded PDF...</option>
            {pdfs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.pageCount} pages)
              </option>
            ))}
          </select>
        )}

        {sourceMode === 'notes' && (
          <textarea
            rows={4}
            value={notesText}
            onChange={(e) => setNotesText(e.target.value)}
            placeholder="Paste textbook paragraphs, lecture transcript, or study notes..."
            className="w-full rounded-xl bg-[#000000] border border-[#292929] p-3 text-xs text-[#FFFFFF]"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            disabled={generating}
            className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] text-[#000000] text-xs font-bold inline-flex items-center gap-2 hover:bg-[#E4E4E7] disabled:opacity-50"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating ? 'Producing Podcast Episode...' : 'Generate AI Podcast'}
          </button>
          {notice && <span className="text-xs text-[#E4E4E7]">{notice}</span>}
        </div>
        {error && (
          <div className="rounded-xl bg-[#181818] border border-[#52525B] px-3.5 py-2 text-xs text-[#FFFFFF]">
            {error}
          </div>
        )}
      </form>

      {/* Active Episode Player & Synchronized Transcript */}
      {episode && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-4">
            <div>
              <span className="text-[10px] font-mono uppercase text-[#A1A1AA]">
                {episode.format.replace('_', ' ')} · {episode.language}
              </span>
              <h2 className="text-lg font-bold text-[#FFFFFF] mt-0.5">{episode.title}</h2>
              {episode.subtitle && <p className="text-xs text-[#A1A1AA] mt-1">{episode.subtitle}</p>}
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-[#222222] overflow-hidden">
                <div className="h-full bg-[#FFFFFF] transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-[#A1A1AA]">
                <span>
                  Segment {activeLineIdx + 1} / {episode.script.length}
                </span>
                <span>{progressPct}%</span>
              </div>
            </div>

            {/* Player Controls */}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(0, activeLineIdx - 1);
                  setActiveLineIdx(next);
                  if (isPlaying) speakFromIndex(episode, next);
                }}
                className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-[#FFFFFF] hover:border-[#FFFFFF]"
                title="Previous segment (-15s)"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => (isPlaying ? stopSpeech() : speakFromIndex(episode, activeLineIdx))}
                className="px-6 py-3 rounded-2xl bg-[#FFFFFF] text-[#000000] font-bold text-xs inline-flex items-center gap-2 hover:bg-[#E4E4E7]"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {isPlaying ? 'Pause' : 'Play Episode'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(episode.script.length - 1, activeLineIdx + 1);
                  setActiveLineIdx(next);
                  if (isPlaying) speakFromIndex(episode, next);
                }}
                className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-[#FFFFFF] hover:border-[#FFFFFF]"
                title="Next segment (+15s)"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            {/* Speed Selector */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#292929]">
              <span className="text-xs text-[#A1A1AA] inline-flex items-center gap-1">
                <Volume2 className="w-3.5 h-3.5" /> Speed
              </span>
              <div className="flex gap-1">
                {[0.75, 1.0, 1.25, 1.5, 2.0].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPlaybackRate(r)}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono border ${
                      playbackRate === r
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#181818] text-[#A1A1AA] border-[#292929]'
                    }`}
                  >
                    {r}x
                  </button>
                ))}
              </div>
            </div>

            {/* Chapter Markers */}
            {episode.chapters && episode.chapters.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#292929]">
                <p className="text-[10px] font-mono uppercase text-[#A1A1AA] flex items-center gap-1">
                  <Bookmark className="w-3 h-3" /> Chapters
                </p>
                {episode.chapters.map((ch, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveLineIdx(ch.startLineIndex);
                      speakFromIndex(episode, ch.startLineIndex);
                    }}
                    className="w-full text-left px-3 py-1.5 rounded-lg bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs text-[#E4E4E7] flex justify-between"
                  >
                    <span>{ch.title}</span>
                    <span className="font-mono text-[10px] text-[#71717A]">#{ch.startLineIndex + 1}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Save & Download */}
            <div className="flex gap-2 pt-2 border-t border-[#292929]">
              <button
                type="button"
                onClick={() => void handleSaveEpisode()}
                className="flex-1 py-2 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs font-semibold text-[#FFFFFF] inline-flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> Save to Library
              </button>
              <button
                type="button"
                onClick={handleDownloadTranscript}
                className="flex-1 py-2 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-xs font-semibold text-[#FFFFFF] inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Transcript (.md)
              </button>
            </div>
          </div>

          {/* Synchronized Transcript */}
          <div className="lg:col-span-7 rounded-2xl bg-[#111111] border border-[#292929] p-5 flex flex-col max-h-[600px]">
            <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA] mb-3 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Synchronized Transcript (Click any line to jump)
            </h3>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {episode.script.map((line, idx) => {
                const active = idx === activeLineIdx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveLineIdx(idx);
                      speakFromIndex(episode, idx);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                        : 'bg-[#181818] text-[#E4E4E7] border-[#292929] hover:border-[#71717A]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`text-[11px] font-bold uppercase ${active ? 'text-[#000000]' : 'text-[#FFFFFF]'}`}>
                        {line.speaker}
                      </span>
                      {line.pageRef && (
                        <span className={`text-[10px] font-mono ${active ? 'text-[#27272A]' : 'text-[#A1A1AA]'}`}>
                          [{line.pageRef}]
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed">{line.text}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Saved Episodes Library */}
      {savedEpisodes.length > 0 && (
        <div className="rounded-2xl bg-[#111111] border border-[#292929] p-5 space-y-3">
          <h3 className="text-xs font-mono uppercase tracking-wider text-[#A1A1AA]">
            Saved Podcast Library ({savedEpisodes.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {savedEpisodes.map((ep) => (
              <button
                key={ep.id || ep.title}
                type="button"
                onClick={() => {
                  stopSpeech();
                  setEpisode(ep);
                  setActiveLineIdx(0);
                }}
                className="p-3 rounded-xl bg-[#181818] border border-[#292929] hover:border-[#FFFFFF] text-left space-y-1"
              >
                <p className="text-xs font-bold text-[#FFFFFF] truncate">{ep.title}</p>
                <p className="text-[11px] text-[#A1A1AA]">
                  {ep.format.replace('_', ' ')} · {ep.script.length} lines · {ep.language}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default PodcastStudioView;
