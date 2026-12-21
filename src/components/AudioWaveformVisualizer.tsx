import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw } from 'lucide-react';

export interface AudioWaveformVisualizerProps {
  /** 'live' renders real-time mic/AI frequency bands; 'playback' renders an interactive scrubbable waveform for recorded/generated audio */
  mode: 'live' | 'playback';
  /** Live frequency bands (0..1) when mode === 'live' */
  frequencyBands?: number[];
  /** Live overall amplitude (0..1) when mode === 'live' */
  audioLevel?: number;
  /** Whether live mic or AI voice is currently active */
  isActive?: boolean;
  /** Visual role tint in live mode */
  activeRole?: 'listening' | 'speaking' | 'thinking' | 'idle';
  /** Audio URL (blob: or data: or https:) for playback mode */
  audioUrl?: string | null;
  /** Optional pre-computed peaks (0..1) */
  peaks?: number[];
  /** External controlled playback audio element ref (optional) */
  externalAudioRef?: React.RefObject<HTMLAudioElement | null>;
  /** Label shown in playback header */
  title?: string;
  /** Subtitle / metadata */
  subtitle?: string;
  /** Optional downloadable filename */
  downloadFileName?: string;
  /** Compact height variant */
  compact?: boolean;
  /** Optional playback speed options */
  showSpeedControl?: boolean;
  /** Callback when playback completes */
  onEnded?: () => void;
  /** Callback when playback state changes */
  onPlayingChange?: (playing: boolean) => void;
  className?: string;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function generateFallbackPeaks(seedStr: string, count = 64): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const rand = ((hash >>> 0) % 1000) / 1000;
    const envelope = 0.35 + 0.65 * Math.sin((i / count) * Math.PI);
    out.push(Math.max(0.14, Math.min(0.98, (0.25 + rand * 0.75) * envelope)));
  }
  return out;
}

const SPEED_STEPS = [0.75, 1, 1.25, 1.5, 2];

export function AudioWaveformVisualizer({
  mode,
  frequencyBands = [],
  audioLevel = 0,
  isActive = false,
  activeRole = 'idle',
  audioUrl,
  peaks: providedPeaks,
  externalAudioRef,
  title,
  subtitle,
  downloadFileName,
  compact = false,
  showSpeedControl = true,
  onEnded,
  onPlayingChange,
  className = '',
}: AudioWaveformVisualizerProps) {
  const internalAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioRef = externalAudioRef ?? internalAudioRef;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  const [decodedPeaks, setDecodedPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);

  // Decode real waveform peaks from audioUrl using Web Audio API
  useEffect(() => {
    if (mode !== 'playback') return;
    if (providedPeaks && providedPeaks.length > 0) {
      setDecodedPeaks(providedPeaks);
      return;
    }
    if (!audioUrl) {
      setDecodedPeaks([]);
      return;
    }

    let cancelled = false;
    const fallback = generateFallbackPeaks(audioUrl.slice(-48) || title || 'scarvex', 64);
    setDecodedPeaks(fallback);

    const decode = async () => {
      try {
        const res = await fetch(audioUrl);
        const arrayBuf = await res.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
          if (cancelled) return;
          const channel = audioBuffer.getChannelData(0);
          const barCount = compact ? 48 : 72;
          const blockSize = Math.max(1, Math.floor(channel.length / barCount));
          const computed: number[] = [];
          let maxVal = 0.01;
          for (let i = 0; i < barCount; i++) {
            const start = i * blockSize;
            let sumSq = 0;
            const end = Math.min(channel.length, start + blockSize);
            const stride = Math.max(1, Math.floor((end - start) / 128));
            let samples = 0;
            for (let j = start; j < end; j += stride) {
              const v = channel[j] || 0;
              sumSq += v * v;
              samples += 1;
            }
            const rms = Math.sqrt(sumSq / Math.max(1, samples));
            if (rms > maxVal) maxVal = rms;
            computed.push(rms);
          }
          const normalized = computed.map((v) => Math.max(0.1, Math.min(1, v / maxVal)));
          if (!cancelled) {
            setDecodedPeaks(normalized);
            if (Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
              setDuration((prev) => (prev > 0 ? prev : audioBuffer.duration));
            }
          }
        } finally {
          ctx.close().catch(() => {});
        }
      } catch {
        // Keep deterministic fallback peaks
      }
    };

    void decode();
    return () => {
      cancelled = true;
    };
  }, [mode, audioUrl, providedPeaks, compact, title]);

  // Wire audio element events in playback mode
  useEffect(() => {
    if (mode !== 'playback') return;
    const el = audioRef.current;
    if (!el) return;

    const handleTime = () => setCurrentTime(el.currentTime || 0);
    const handleMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    const handlePlay = () => {
      setIsPlaying(true);
      onPlayingChange?.(true);
    };
    const handlePause = () => {
      setIsPlaying(false);
      onPlayingChange?.(false);
    };
    const handleEnd = () => {
      setIsPlaying(false);
      onPlayingChange?.(false);
      onEnded?.();
    };

    el.addEventListener('timeupdate', handleTime);
    el.addEventListener('loadedmetadata', handleMeta);
    el.addEventListener('durationchange', handleMeta);
    el.addEventListener('play', handlePlay);
    el.addEventListener('pause', handlePause);
    el.addEventListener('ended', handleEnd);

    return () => {
      el.removeEventListener('timeupdate', handleTime);
      el.removeEventListener('loadedmetadata', handleMeta);
      el.removeEventListener('durationchange', handleMeta);
      el.removeEventListener('play', handlePlay);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('ended', handleEnd);
    };
  }, [mode, audioRef, audioUrl, onEnded, onPlayingChange]);

  // Reset progress when audioUrl changes
  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [audioUrl, audioRef, playbackRate]);

  const liveHistoryRef = useRef<number[]>(Array(56).fill(0.08));
  const liveStateRef = useRef({ frequencyBands, audioLevel, isActive, activeRole });
  liveStateRef.current = { frequencyBands, audioLevel, isActive, activeRole };

  const progress = useMemo(() => {
    if (duration <= 0) return 0;
    return Math.max(0, Math.min(1, currentTime / duration));
  }, [currentTime, duration]);

  // Draw waveform canvas (live 60fps or playback reactive)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;

    const getMonochromePalette = () => ({
      primary: '#FFFFFF',
      speaking: '#D0D0D0',
      thinking: 'rgba(208, 208, 208, 0.72)',
      hover: 'rgba(208, 208, 208, 0.52)',
      muted: 'rgba(128, 128, 128, 0.32)',
      playhead: '#FFFFFF',
    });

    const drawFrame = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(180, Math.floor(rect.width));
      const height = Math.max(36, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const palette = getMonochromePalette();
      const midY = height / 2;

      if (mode === 'live') {
        const { frequencyBands: bands, audioLevel: lvl, isActive: active, activeRole: role } =
          liveStateRef.current;
        phase += active ? 0.09 : 0.025;
        const barCount = compact ? 36 : 56;
        if (liveHistoryRef.current.length !== barCount) {
          liveHistoryRef.current = Array(barCount).fill(0.08);
        }
        const history = liveHistoryRef.current;
        const gap = 3;
        const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);

        for (let i = 0; i < barCount; i++) {
          let target = 0.08;
          if (role === 'listening' && active) {
            const bandIdx = Math.floor((i / barCount) * Math.max(1, bands.length));
            const raw = bands[bandIdx] ?? lvl;
            const sym = Math.sin((i / (barCount - 1)) * Math.PI);
            target = Math.max(0.12, Math.min(0.98, raw * (0.65 + sym * 0.55) + Math.abs(Math.sin(phase + i * 0.35)) * 0.14));
          } else if (role === 'speaking' && active) {
            const sym = Math.sin((i / (barCount - 1)) * Math.PI);
            const wave =
              0.42 +
              0.36 * Math.sin(phase * 1.45 + i * 0.38) +
              0.22 * Math.cos(phase * 2.1 - i * 0.24);
            target = Math.max(0.14, Math.min(0.96, wave * (0.45 + sym * 0.65)));
          } else if (role === 'thinking') {
            const pulse = Math.exp(-Math.pow(((i / barCount) - ((phase * 0.25) % 1)) * 5, 2));
            target = 0.12 + pulse * 0.52;
          } else {
            target = 0.09 + 0.04 * Math.sin(phase + i * 0.28);
          }

          history[i] += (target - history[i]) * 0.24;
          const barH = Math.max(4, history[i] * (height - 8));
          const x = i * (barW + gap);
          const y = midY - barH / 2;

          ctx.fillStyle =
            role === 'listening' && active
              ? palette.primary
              : role === 'speaking' && active
                ? palette.speaking
                : role === 'thinking'
                  ? palette.thinking
                  : palette.muted;

          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, barW / 2);
          ctx.fill();
        }
      } else {
        const bars = decodedPeaks.length > 0 ? decodedPeaks : generateFallbackPeaks('empty', compact ? 44 : 64);
        const barCount = bars.length;
        const gap = 2.5;
        const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);

        for (let i = 0; i < barCount; i++) {
          const ratio = i / Math.max(1, barCount - 1);
          const amp = bars[i] ?? 0.2;
          const barH = Math.max(4, amp * (height - 8));
          const x = i * (barW + gap);
          const y = midY - barH / 2;
          const played = ratio <= progress;
          const hovered = hoverProgress !== null && ratio <= hoverProgress && !played;

          if (played) {
            ctx.fillStyle = palette.primary;
          } else if (hovered) {
            ctx.fillStyle = palette.hover;
          } else {
            ctx.fillStyle = palette.muted;
          }

          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, barW / 2);
          ctx.fill();
        }

        // Playhead hairline
        if (duration > 0) {
          const px = Math.max(1, Math.min(width - 1, progress * width));
          ctx.fillStyle = palette.playhead;
          ctx.fillRect(px - 1, 2, 2, height - 4);
        }
      }

      ctx.restore();

      if (mode === 'live') {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [mode, compact, decodedPeaks, progress, hoverProgress, duration]);

  const seekToClientX = useCallback(
    (clientX: number) => {
      if (mode !== 'playback') return;
      const el = audioRef.current;
      const box = containerRef.current?.getBoundingClientRect();
      if (!el || !box || box.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
      const targetDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      if (targetDur > 0) {
        el.currentTime = ratio * targetDur;
        setCurrentTime(ratio * targetDur);
      }
    },
    [mode, audioRef, duration],
  );

  const togglePlay = useCallback(async () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (el.paused) {
      try {
        el.playbackRate = playbackRate;
        await el.play();
      } catch {
        // autoplay blocked
      }
    } else {
      el.pause();
    }
  }, [audioRef, audioUrl, playbackRate]);

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_STEPS.indexOf(playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }, [playbackRate, audioRef]);

  const restartPlayback = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setCurrentTime(0);
  }, [audioRef]);

  const handleDownload = useCallback(() => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = downloadFileName || 'scarvex-audio.wav';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [audioUrl, downloadFileName]);

  if (mode === 'live') {
    return (
      <div
        className={`w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-2 ${className}`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            {activeRole === 'listening'
              ? 'Live Microphone Waveform'
              : activeRole === 'speaking'
                ? 'AI Voice Output Waveform'
                : activeRole === 'thinking'
                  ? 'Synthesizing Response...'
                  : 'Audio Waveform Ready'}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
            {activeRole === 'listening'
              ? `${Math.round(audioLevel * 100)}% input`
              : activeRole === 'speaking'
                ? 'Active'
                : 'Standby'}
          </span>
        </div>
        <canvas
          ref={canvasRef}
          className={`w-full block ${compact ? 'h-10' : 'h-12'}`}
          aria-label="Live audio waveform visualizer"
        />
      </div>
    );
  }

  return (
    <div
      className={`w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3 space-y-2 ${className}`}
    >
      {!externalAudioRef && audioUrl && (
        <audio ref={internalAudioRef} src={audioUrl} preload="metadata" className="hidden" />
      )}

      {(title || subtitle) && (
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            {title && (
              <p className="text-xs font-medium text-[var(--text-primary)] truncate">{title}</p>
            )}
            {subtitle && (
              <p className="text-[11px] text-[var(--text-muted)] truncate">{subtitle}</p>
            )}
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!audioUrl}
          aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
          className="min-h-[40px] min-w-[40px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 touch-manipulation"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        {/* Interactive Click/Drag Scrub Waveform */}
        <div
          ref={containerRef}
          role="slider"
          tabIndex={0}
          aria-label="Audio playback timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(currentTime)}
          onPointerDown={(e) => {
            isScrubbingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekToClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            const box = containerRef.current?.getBoundingClientRect();
            if (box && box.width > 0) {
              setHoverProgress(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
            }
            if (isScrubbingRef.current) {
              seekToClientX(e.clientX);
            }
          }}
          onPointerUp={(e) => {
            isScrubbingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
          onPointerLeave={() => {
            if (!isScrubbingRef.current) setHoverProgress(null);
          }}
          onKeyDown={(e) => {
            const el = audioRef.current;
            if (!el) return;
            if (e.key === 'ArrowRight') {
              el.currentTime = Math.min(duration || el.currentTime + 5, el.currentTime + 5);
            } else if (e.key === 'ArrowLeft') {
              el.currentTime = Math.max(0, el.currentTime - 5);
            } else if (e.key === ' ') {
              e.preventDefault();
              void togglePlay();
            }
          }}
          className="flex-1 min-w-0 cursor-pointer touch-none select-none rounded-lg px-1 py-1 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] transition-colors"
        >
          <canvas
            ref={canvasRef}
            className={`w-full block ${compact ? 'h-9' : 'h-11'}`}
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!title && !subtitle && (
            <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--text-muted)] mr-1">
              {formatTime(currentTime)}/{formatTime(duration)}
            </span>
          )}
          <button
            type="button"
            onClick={restartPlayback}
            title="Restart"
            aria-label="Restart audio"
            className="min-h-[36px] min-w-[36px] rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center touch-manipulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {showSpeedControl && (
            <button
              type="button"
              onClick={cycleSpeed}
              title="Change playback speed"
              className="min-h-[36px] px-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] font-mono tabular-nums text-[var(--text-primary)] hover:border-[#52525B] touch-manipulation"
            >
              {playbackRate}×
            </button>
          )}
          {downloadFileName && audioUrl && (
            <button
              type="button"
              onClick={handleDownload}
              title="Download audio"
              aria-label="Download audio"
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center touch-manipulation"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
