import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Disc,
  Mic,
  MicOff,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioWaveformVisualizer } from './AudioWaveformVisualizer';

export interface RecordedVoiceNote {
  id: string;
  title: string;
  audioUrl: string;
  mimeType: string;
  base64Data: string;
  durationSec: number;
  createdAt: number;
  transcript?: string;
  transcribing?: boolean;
}

export interface VoiceTutorStageProps {
  language: string;
  locale: string;
  isListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isTranscribing: boolean;
  voiceModeType: 'ptt' | 'handsfree';
  voiceEngine: 'studio_ai' | 'browser';
  voiceMuted: boolean;
  speechRate: number;
  selectedVoiceUri: string;
  availableVoices: SpeechSynthesisVoice[];
  audioLevel: number;
  frequencyBands: number[];
  liveTranscript: string;
  spokenPreview: string;
  lastAiAudioUrl: string | null;
  voiceNotice: string | null;
  bargeInEnabled: boolean;
  isRecordingNote: boolean;
  recordingNoteSec: number;
  voiceNotes: RecordedVoiceNote[];
  onChangeVoiceMode: (next: 'ptt' | 'handsfree') => void;
  onChangeVoiceEngine: (next: 'studio_ai' | 'browser') => void;
  onToggleMute: () => void;
  onChangeSpeechRate: (rate: number) => void;
  onChangeVoiceUri: (uri: string) => void;
  onToggleBargeIn: () => void;
  onOrbToggle: () => void;
  onInterrupt: () => void;
  onToggleRecordVoiceNote: () => void;
  onAskVoiceNote: (noteId: string) => void;
  onSaveVoiceNoteToNotes: (noteId: string) => void;
  onDeleteVoiceNote: (noteId: string) => void;
}

const SPEECH_RATES = [0.85, 1.0, 1.15, 1.3];

export function VoiceTutorStage({
  language,
  locale,
  isListening,
  isSpeaking,
  isThinking,
  isTranscribing,
  voiceModeType,
  voiceEngine,
  voiceMuted,
  speechRate,
  selectedVoiceUri,
  availableVoices,
  audioLevel,
  frequencyBands,
  liveTranscript,
  spokenPreview,
  lastAiAudioUrl,
  voiceNotice,
  bargeInEnabled,
  isRecordingNote,
  recordingNoteSec,
  voiceNotes,
  onChangeVoiceMode,
  onChangeVoiceEngine,
  onToggleMute,
  onChangeSpeechRate,
  onChangeVoiceUri,
  onToggleBargeIn,
  onOrbToggle,
  onInterrupt,
  onToggleRecordVoiceNote,
  onAskVoiceNote,
  onSaveVoiceNoteToNotes,
  onDeleteVoiceNote,
}: VoiceTutorStageProps) {
  const [showAudioSettings, setShowAudioSettings] = useState(false);
  const [showVoiceNotes, setShowVoiceNotes] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({
    isListening: isListening || isRecordingNote,
    isSpeaking,
    isThinking: isThinking || isTranscribing,
    audioLevel,
    frequencyBands,
  });
  stateRef.current = {
    isListening: isListening || isRecordingNote,
    isSpeaking,
    isThinking: isThinking || isTranscribing,
    audioLevel,
    frequencyBands,
  };

  const sortedVoices = useMemo(() => {
    const langPrefix = locale.split('-')[0].toLowerCase();
    return [...availableVoices].sort((a, b) => {
      const aMatch = a.lang.toLowerCase().startsWith(langPrefix) ? 0 : 1;
      const bMatch = b.lang.toLowerCase().startsWith(langPrefix) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.name.localeCompare(b.name);
    });
  }, [availableVoices, locale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const getMonoRgb = (): [number, number, number] => [255, 255, 255];

    const size = 164;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let rafId = 0;
    let smoothedLevel = 0;
    let phase = 0;

    const draw = () => {
      const {
        isListening: listening,
        isSpeaking: speaking,
        isThinking: thinking,
        audioLevel: rawLevel,
        frequencyBands: bands,
      } = stateRef.current;

      const [m] = getMonoRgb();
      const rgba = (a: number) => `rgba(${m}, ${m}, ${m}, ${a})`;

      const targetLevel = listening
        ? Math.max(0.16, rawLevel)
        : speaking
          ? 0.38 + Math.abs(Math.sin(phase * 2.7)) * 0.28 + Math.abs(Math.cos(phase * 4.3)) * 0.14
          : thinking
            ? 0.2
            : 0.05;

      smoothedLevel += (targetLevel - smoothedLevel) * 0.16;
      phase += prefersReducedMotion
        ? 0.008
        : listening
          ? 0.055
          : speaking
            ? 0.048
            : thinking
              ? 0.045
              : 0.018;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = 38;

      // Crisp flat concentric monochrome pulse ring (zero gradients)
      const outerPulseRadius = baseRadius + 16 + smoothedLevel * 14;
      ctx.beginPath();
      ctx.arc(cx, cy, outerPulseRadius, 0, Math.PI * 2);
      ctx.strokeStyle = listening
        ? rgba(0.28)
        : speaking
          ? rgba(0.24)
          : thinking
            ? rgba(0.18)
            : rgba(0.1);
      ctx.lineWidth = 1;
      ctx.stroke();

      const count = 48;
      ctx.beginPath();
      for (let i = 0; i <= count; i++) {
        const idx = i % count;
        const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
        const bandIndex = Math.floor((idx / count) * Math.max(1, bands.length));
        const bandVal = bands[bandIndex] ?? 0;

        let disp = 0;
        if (listening) {
          disp = bandVal * 18 + Math.sin(angle * 4 + phase * 1.8) * (2.5 + smoothedLevel * 6);
        } else if (speaking) {
          disp =
            (Math.sin(angle * 3 + phase * 2.2) * 0.5 +
              Math.cos(angle * 5 - phase * 1.7) * 0.5) *
              (5 + smoothedLevel * 10) +
            smoothedLevel * 5;
        } else if (thinking) {
          disp = Math.sin(angle * 2 + phase * 2.4) * 4.5;
        } else {
          disp = Math.sin(angle * 2 + phase) * 1.6;
        }

        const r = baseRadius + 9 + (prefersReducedMotion ? disp * 0.25 : disp);
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = listening
        ? rgba(0.95)
        : speaking
          ? rgba(0.85)
          : thinking
            ? rgba(0.68)
            : rgba(0.32);
      ctx.lineWidth = listening || speaking ? 2.1 : 1.25;
      ctx.stroke();

      if (listening && bands.length > 0 && !prefersReducedMotion) {
        const barCount = Math.min(24, bands.length);
        for (let b = 0; b < barCount; b++) {
          const angle = (b / barCount) * Math.PI * 2 - Math.PI / 2;
          const v = Math.min(1, (bands[b] ?? 0) * 1.25);
          const inner = baseRadius + 14;
          const outer = inner + 3 + v * 14;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
          ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
          ctx.strokeStyle = rgba(0.26 + v * 0.72);
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      } else if (thinking) {
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius + 16, phase * 1.5, phase * 1.5 + Math.PI * 0.95);
        ctx.strokeStyle = rgba(0.88);
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius + 16 + smoothedLevel * 5, 0, Math.PI * 2);
        ctx.strokeStyle = speaking ? rgba(0.38) : rgba(0.16);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isListening, isRecordingNote, isSpeaking, isThinking, isTranscribing]);

  const activeWaveformRole = isListening || isRecordingNote
    ? 'listening'
    : isSpeaking
      ? 'speaking'
      : isThinking || isTranscribing
        ? 'thinking'
        : 'idle';

  const statusHeadline = isRecordingNote
    ? `Recording Voice Note (${recordingNoteSec}s) — tap Stop Note when finished`
    : isTranscribing
      ? 'Transcribing your voice with SCARVEX Speech AI...'
      : isListening
        ? voiceModeType === 'handsfree'
          ? 'Listening (Hands-Free)... speak naturally'
          : 'Listening... tap orb again to send to AI Tutor'
        : isSpeaking
          ? bargeInEnabled && voiceModeType === 'handsfree'
            ? 'AI Tutor speaking — speak anytime or tap orb to interrupt'
            : 'AI Tutor speaking — tap orb or press Space to interrupt'
          : isThinking
            ? 'Thinking... tap orb or Interrupt to speak'
            : voiceModeType === 'handsfree'
              ? 'Hands-Free Continuous Mode ready — tap orb to begin'
              : 'Tap orb (or press Space) to talk with SCARVEX Voice Tutor';

  return (
    <div className="p-3.5 sm:p-4 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-col items-center gap-3">
      {/* Top Voice Mode & Output Controls */}
      <div className="w-full flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            role="group"
            aria-label="Voice input mode"
            className="flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
          >
            <button
              type="button"
              onClick={() => onChangeVoiceMode('ptt')}
              className={`min-h-[36px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 text-xs rounded-lg transition-colors whitespace-nowrap touch-manipulation ${
                voiceModeType === 'ptt'
                  ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Tap-to-Talk
            </button>
            <button
              type="button"
              onClick={() => onChangeVoiceMode('handsfree')}
              className={`min-h-[36px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 text-xs rounded-lg transition-colors whitespace-nowrap touch-manipulation ${
                voiceModeType === 'handsfree'
                  ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Hands-Free
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleRecordVoiceNote}
            className={`min-h-[38px] sm:min-h-[34px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors touch-manipulation ${
              isRecordingNote
                ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#000000] font-semibold'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B]'
            }`}
          >
            <Disc className={`w-3.5 h-3.5 ${isRecordingNote ? 'animate-pulse text-[#000000]' : 'text-[#D0D0D0]'}`} />
            {isRecordingNote ? `Stop Note (${recordingNoteSec}s)` : 'Record Note'}
          </button>

          {voiceNotes.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVoiceNotes((v) => !v)}
              className={`min-h-[38px] sm:min-h-[34px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors touch-manipulation ${
                showVoiceNotes
                  ? 'bg-[#222222] border-[#FFFFFF] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5 text-[#D0D0D0]" />
              Notes ({voiceNotes.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(isSpeaking || isThinking) && (
            <button
              type="button"
              onClick={onInterrupt}
              className="min-h-[38px] sm:min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-semibold text-[#000000] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors touch-manipulation"
            >
              <Square className="w-3 h-3 fill-current" />
              Interrupt
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={voiceMuted}
            title={voiceMuted ? 'Unmute Voice Tutor speech output' : 'Mute Voice Tutor speech output'}
            className={`min-h-[38px] sm:min-h-[34px] px-2.5 sm:px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors touch-manipulation ${
              voiceMuted
                ? 'bg-[#222222] border-[#808080] text-[#D0D0D0] hover:bg-[#303030]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
            }`}
          >
            {voiceMuted ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#FFFFFF]" />
            )}
            <span className="hidden xs:inline">{voiceMuted ? 'Muted' : 'Voice On'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAudioSettings((v) => !v)}
            aria-expanded={showAudioSettings}
            title="Voice engine, speed, and barge-in settings"
            className={`min-h-[38px] sm:min-h-[34px] px-2.5 rounded-xl border text-xs inline-flex items-center gap-1 whitespace-nowrap transition-colors touch-manipulation ${
              showAudioSettings
                ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono tabular-nums">
              {speechRate.toFixed(2).replace(/\.00$/, '.0')}×
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible Voice Engine & Synthesis Settings */}
      {showAudioSettings && (
        <div className="w-full p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)] whitespace-nowrap">Voice Engine</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onChangeVoiceEngine('studio_ai')}
                className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  voiceEngine === 'studio_ai'
                    ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                AI Neural
              </button>
              <button
                type="button"
                onClick={() => onChangeVoiceEngine('browser')}
                className={`min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  voiceEngine === 'browser'
                    ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                }`}
              >
                Browser
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)] whitespace-nowrap">Speed</span>
            <div className="flex items-center gap-1">
              {SPEECH_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onChangeSpeechRate(rate)}
                  className={`min-h-[32px] px-2 py-1 rounded-lg font-mono text-[11px] tabular-nums transition-colors ${
                    Math.abs(speechRate - rate) < 0.01
                      ? 'bg-[#FFFFFF] text-[#000000] font-semibold'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <label htmlFor="scarvex-voice-select" className="text-[var(--text-secondary)] whitespace-nowrap">
              Voice
            </label>
            <select
              id="scarvex-voice-select"
              value={selectedVoiceUri}
              onChange={(e) => onChangeVoiceUri(e.target.value)}
              className="flex-1 min-w-0 min-h-[32px] px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none truncate"
            >
              <option value="">Auto ({language})</option>
              {sortedVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)]">Hands-Free Barge-In</span>
            <button
              type="button"
              onClick={onToggleBargeIn}
              aria-pressed={bargeInEnabled}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                bargeInEnabled
                  ? 'bg-[#222222] border-[#FFFFFF] text-[#FFFFFF]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)]'
              }`}
            >
              {bargeInEnabled ? 'Enabled' : 'Manual'}
            </button>
          </div>
        </div>
      )}

      {/* Center Audio-Reactive Canvas Orb + Live Interactive Waveform Strip */}
      <div className="w-full max-w-2xl flex flex-col sm:flex-row items-center gap-3 sm:gap-5 justify-center">
        <div className="relative flex items-center justify-center select-none shrink-0">
          <canvas
            ref={canvasRef}
            width={164}
            height={164}
            aria-hidden="true"
            className="w-[136px] h-[136px] sm:w-[152px] sm:h-[152px] pointer-events-none"
          />

          <button
            type="button"
            onClick={onOrbToggle}
            aria-label={
              isSpeaking || isThinking
                ? 'Interrupt AI Tutor and speak'
                : isListening
                  ? 'Stop listening and send'
                  : 'Start speaking to Voice Tutor'
            }
            className={`absolute w-[74px] h-[74px] sm:w-[80px] sm:h-[80px] rounded-full border flex flex-col items-center justify-center gap-0.5 transition-transform duration-150 cursor-pointer shadow-xl touch-manipulation active:scale-95 ${
              isListening
                ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF] scale-105'
                : isSpeaking
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[#FFFFFF] hover:scale-[1.03]'
                  : isThinking || isTranscribing
                    ? 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-strong)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[#FFFFFF] hover:scale-[1.03]'
            }`}
          >
            {isListening ? (
              <MicOff className="w-6 h-6" />
            ) : isSpeaking ? (
              <AudioLines className="w-6 h-6 text-[#FFFFFF]" />
            ) : (
              <Mic className="w-6 h-6 text-[#FFFFFF]" />
            )}
            <span className="text-[11px] font-medium tracking-wide">
              {isListening ? 'Send' : isSpeaking ? 'Cut In' : isThinking || isTranscribing ? 'Wait' : 'Speak'}
            </span>
          </button>
        </div>

        {/* Live Session Waveform & Caption */}
        <div className="flex-1 min-w-0 w-full space-y-2">
          <AudioWaveformVisualizer
            mode="live"
            frequencyBands={frequencyBands}
            audioLevel={audioLevel}
            isActive={isListening || isRecordingNote || isSpeaking || isThinking || isTranscribing}
            activeRole={activeWaveformRole}
            compact
          />

          <div className="text-center sm:text-left space-y-1 min-h-[38px]">
            <p className="text-xs font-medium text-[var(--text-primary)]">{statusHeadline}</p>
            {liveTranscript ? (
              <p className="text-xs text-[#D0D0D0] italic line-clamp-2">“{liveTranscript}”</p>
            ) : isSpeaking && spokenPreview ? (
              <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{spokenPreview}</p>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)]">
                {voiceEngine === 'studio_ai' ? 'AI Neural Voice + Universal Mic' : 'Browser Fast Voice'} · {language} ·{' '}
                <span className="font-mono tabular-nums">
                  {speechRate.toFixed(2).replace(/\.00$/, '.0')}×
                </span>
              </p>
            )}
            {voiceNotice && <p className="text-[11px] text-[#D0D0D0]">{voiceNotice}</p>}
          </div>
        </div>
      </div>

      {/* Last AI Spoken Reply Scrubbable Waveform */}
      {lastAiAudioUrl && (
        <div className="w-full max-w-2xl">
          <AudioWaveformVisualizer
            mode="playback"
            audioUrl={lastAiAudioUrl}
            title="Latest AI Voice Tutor Replay"
            subtitle="Click or drag anywhere on the waveform to scrub"
            downloadFileName="scarvex-voice-tutor-reply.wav"
            compact
          />
        </div>
      )}

      {/* Recorded Voice Notes Interactive Waveform List */}
      {showVoiceNotes && voiceNotes.length > 0 && (
        <div className="w-full max-w-2xl space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Recorded Voice Notes ({voiceNotes.length})
            </p>
            <button
              type="button"
              onClick={() => setShowVoiceNotes(false)}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Hide
            </button>
          </div>
          <div className="space-y-2 max-h-[220px] overflow-y-auto pr-0.5">
            {voiceNotes.map((vn) => (
              <div
                key={vn.id}
                className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-2.5 space-y-2"
              >
                <AudioWaveformVisualizer
                  mode="playback"
                  audioUrl={vn.audioUrl}
                  title={vn.title}
                  subtitle={`${vn.durationSec}s · ${new Date(vn.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                  downloadFileName={`${vn.title.replace(/\s+/g, '-').toLowerCase()}.webm`}
                  compact
                />
                {vn.transcript && (
                  <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-lg px-2.5 py-1.5 border border-[var(--border-hairline)]">
                    “{vn.transcript}”
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={vn.transcribing}
                      onClick={() => onAskVoiceNote(vn.id)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {vn.transcribing ? (
                        <Sparkles className="w-3 h-3 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      {vn.transcribing ? 'Transcribing...' : 'Ask AI Tutor'}
                    </button>
                    <button
                      type="button"
                      disabled={vn.transcribing}
                      onClick={() => onSaveVoiceNoteToNotes(vn.id)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[#52525B] text-[var(--text-primary)] text-[11px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Save className="w-3 h-3 text-[#D0D0D0]" />
                      Save to Notes
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteVoiceNote(vn.id)}
                    aria-label="Delete voice note"
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[#FFFFFF]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
