import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AudioWaveform } from 'lucide-react';

interface AudioWaveformVisualizerProps {
  analyser: AnalyserNode | null;
  audioBlob: Blob | null;
  audioUrl: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  reducedMotion: boolean;
  onSeek: (sec: number) => void;
}

type VisualizerMode = 'reactive_bars' | 'oscilloscope';

const BAR_COUNT = 52;

function formatTimeShort(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function defaultEnvelope(): number[] {
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const x = i / (BAR_COUNT - 1);
    const arc = Math.sin(x * Math.PI);
    const ripple = Math.sin(i * 0.65) * 0.16 + Math.cos(i * 1.15) * 0.1;
    return Math.max(0.18, Math.min(0.85, 0.28 + arc * 0.36 + ripple));
  });
}

/**
 * Decodes an audio Blob into a normalized static amplitude envelope across BAR_COUNT buckets
 * so the waveform reflects the song's real dynamics even before playback starts.
 */
async function decodeAudioEnvelope(blob: Blob): Promise<number[]> {
  if (typeof window === 'undefined') return defaultEnvelope();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return defaultEnvelope();

  const ctx = new AudioCtx();
  try {
    const buf = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
    const channel = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT));
    const raw: number[] = [];
    let maxVal = 0.001;

    for (let i = 0; i < BAR_COUNT; i++) {
      const start = i * blockSize;
      const end = Math.min(channel.length, start + blockSize);
      let sumSq = 0;
      const stride = Math.max(1, Math.floor((end - start) / 400));
      let samples = 0;
      for (let j = start; j < end; j += stride) {
        const s = channel[j];
        sumSq += s * s;
        samples++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, samples));
      raw.push(rms);
      if (rms > maxVal) maxVal = rms;
    }

    return raw.map((v) => Math.max(0.14, Math.min(0.96, 0.14 + (v / maxVal) * 0.82)));
  } catch {
    return defaultEnvelope();
  } finally {
    ctx.close().catch(() => {});
  }
}

export const AudioWaveformVisualizer: React.FC<AudioWaveformVisualizerProps> = ({
  analyser,
  audioBlob,
  audioUrl,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  reducedMotion,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<VisualizerMode>('reactive_bars');
  const [envelope, setEnvelope] = useState<number[]>(() => defaultEnvelope());
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [liveAmplitudePct, setLiveAmplitudePct] = useState(0);

  // Mutable animation buffers (zero React state churn at 60fps)
  const smoothHeightsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));
  const peakCapsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));
  const smoothRmsRef = useRef<number>(0);
  const lastMetricTickRef = useRef<number>(0);

  // Decode actual track amplitude envelope whenever the active audioBlob changes
  useEffect(() => {
    let active = true;
    if (!audioBlob) {
      setEnvelope(defaultEnvelope());
      return;
    }
    decodeAudioEnvelope(audioBlob).then((env) => {
      if (active) setEnvelope(env);
    });
    return () => {
      active = false;
    };
  }, [audioBlob]);

  // Keep latest props available to the RAF draw loop without restarting it
  const latestRef = useRef({
    analyser,
    isPlaying,
    currentTime,
    duration,
    volume,
    muted,
    reducedMotion,
    envelope,
    hoverRatio,
    mode,
  });
  latestRef.current = {
    analyser,
    isPlaying,
    currentTime,
    duration,
    volume,
    muted,
    reducedMotion,
    envelope,
    hoverRatio,
    mode,
  };

  // High-DPI responsive canvas resize + 60fps amplitude-reactive rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(96, Math.floor(rect.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let freqBuf: Uint8Array<ArrayBuffer> | null = null;
    let timeBuf: Uint8Array<ArrayBuffer> | null = null;

    const draw = (nowMs: number) => {
      const {
        analyser: node,
        isPlaying: playing,
        currentTime: time,
        duration: dur,
        volume: vol,
        muted: isMuted,
        reducedMotion: reduced,
        envelope: baseEnv,
        hoverRatio: hover,
        mode: vizMode,
      } = latestRef.current;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const playedRatio = dur > 0 ? Math.max(0, Math.min(1, time / dur)) : 0;
      const effectiveGain = isMuted ? 0 : Math.max(0.25, vol);

      // Compute real-time RMS amplitude and frequency spectrum from AnalyserNode
      let instantRms = 0;
      let hasLiveSignal = false;

      if (playing && node && !reduced) {
        if (!freqBuf || freqBuf.length !== node.frequencyBinCount) {
          freqBuf = new Uint8Array(new ArrayBuffer(node.frequencyBinCount));
        }
        if (!timeBuf || timeBuf.length !== node.fftSize) {
          timeBuf = new Uint8Array(new ArrayBuffer(node.fftSize));
        }
        node.getByteFrequencyData(freqBuf);
        node.getByteTimeDomainData(timeBuf);

        let sumSq = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const norm = (timeBuf[i] - 128) / 128;
          sumSq += norm * norm;
        }
        instantRms = Math.min(1, Math.sqrt(sumSq / timeBuf.length) * 2.8);
        hasLiveSignal = instantRms > 0.008;
      }

      // Smooth RMS envelope for reactive glow & amplitude meter
      const targetRms = playing && !reduced ? (hasLiveSignal ? instantRms : 0.32 * effectiveGain) : 0;
      smoothRmsRef.current += (targetRms - smoothRmsRef.current) * (targetRms > smoothRmsRef.current ? 0.38 : 0.14);

      if (nowMs - lastMetricTickRef.current > 90) {
        lastMetricTickRef.current = nowMs;
        const pct = playing ? Math.min(100, Math.round(smoothRmsRef.current * 100)) : 0;
        setLiveAmplitudePct((prev) => (prev === pct ? prev : pct));
      }

      // Subtle amplitude-reactive center baseline
      const centerY = height * 0.56;
      const baselineAlpha = 0.12 + smoothRmsRef.current * 0.24;
      ctx.strokeStyle = `rgba(255, 255, 255, ${baselineAlpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, centerY);
      ctx.lineTo(width, centerY);
      ctx.stroke();

      const padX = 12;
      const innerW = Math.max(40, width - padX * 2);

      if (vizMode === 'oscilloscope') {
        // Real-time time-domain oscilloscope wave with amplitude-driven stroke brightness
        const midY = height * 0.52;
        const maxSwing = height * 0.38;

        // Played progress tint behind oscilloscope
        if (playedRatio > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.06 + smoothRmsRef.current * 0.08).toFixed(3)})`;
          ctx.fillRect(padX, 8, innerW * playedRatio, height - 16);
        }

        ctx.beginPath();
        const sampleCount = 140;
        for (let i = 0; i < sampleCount; i++) {
          const t = i / (sampleCount - 1);
          const x = padX + t * innerW;
          let amp = 0;
          if (playing && !reduced && timeBuf && hasLiveSignal) {
            const idx = Math.min(timeBuf.length - 1, Math.floor(t * timeBuf.length));
            amp = ((timeBuf[idx] - 128) / 128) * 1.45;
          } else {
            const envIdx = Math.min(baseEnv.length - 1, Math.floor(t * baseEnv.length));
            const envVal = baseEnv[envIdx] ?? 0.3;
            const phase = playing && !reduced ? nowMs * 0.008 : 0;
            amp = Math.sin(t * Math.PI * 10 + phase) * envVal * (playing ? 0.65 : 0.35);
          }
          const y = midY + Math.max(-1, Math.min(1, amp)) * maxSwing;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2 + smoothRmsRef.current * 1.4;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        // Subtle white harmonic highlight trace on louder peaks
        if (playing && smoothRmsRef.current > 0.18 && !reduced) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${(smoothRmsRef.current * 0.45).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else {
        // Responsive Amplitude-Reactive Mirrored Bars + Floating Peak Caps
        const gap = Math.max(2, Math.min(4, innerW / (BAR_COUNT * 4.5)));
        const barW = Math.max(2, (innerW - gap * (BAR_COUNT - 1)) / BAR_COUNT);
        const topMaxH = centerY - 12;
        const reflectMaxH = height - centerY - 8;
        const smooth = smoothHeightsRef.current;
        const peaks = peakCapsRef.current;

        for (let i = 0; i < BAR_COUNT; i++) {
          const barRatio = (i + 0.5) / BAR_COUNT;
          const isPlayed = barRatio <= playedRatio;
          const distFromPlayhead = Math.abs(barRatio - playedRatio);
          const playheadBoost = playing ? Math.max(0, 1 - distFromPlayhead * 7.5) * 0.35 : 0;

          const envVal = baseEnv[i] ?? 0.3;
          let targetNorm = envVal * 0.62;

          if (playing && !reduced) {
            if (freqBuf && hasLiveSignal) {
              // Logarithmic frequency bin distribution (bass -> vocal mids -> crisp highs)
              const logPos = Math.pow(i / (BAR_COUNT - 1), 1.35);
              const binIdx = Math.min(
                freqBuf.length - 1,
                Math.floor(logPos * (freqBuf.length * 0.82)),
              );
              const binVal = (freqBuf[binIdx] ?? 0) / 255;
              // Blend real decoded envelope + live frequency band + global RMS vocal punch
              targetNorm = Math.min(
                1,
                envVal * 0.34 +
                  binVal * 0.66 +
                  instantRms * (0.28 + playheadBoost) * effectiveGain,
              );
            } else {
              // Gentle organic motion if MediaElementSource is blocked by browser policy
              const wave =
                0.5 +
                0.5 * Math.sin(nowMs * 0.0075 + i * 0.42) * Math.cos(nowMs * 0.0032 - i * 0.19);
              targetNorm = Math.min(1, envVal * 0.55 + wave * 0.35 * effectiveGain + playheadBoost * 0.25);
            }
          }

          // Fast attack, smooth decay for tactile amplitude responsiveness
          const prev = smooth[i] || envVal * 0.5;
          const lerp = targetNorm > prev ? 0.42 : 0.16;
          const nextVal = prev + (targetNorm - prev) * lerp;
          smooth[i] = Math.max(0.1, Math.min(1, nextVal));

          // Peak-hold cap with gravity decay
          if (smooth[i] > peaks[i]) {
            peaks[i] = smooth[i];
          } else {
            peaks[i] = Math.max(smooth[i], peaks[i] - (playing ? 0.012 : 0.03));
          }

          const x = padX + i * (barW + gap);
          const barH = Math.max(4, smooth[i] * topMaxH);
          const reflectH = Math.max(2, smooth[i] * reflectMaxH * 0.68);
          const radius = Math.min(barW / 2, 3);

          // Upper active amplitude bar
          if (isPlayed) {
            const peakLift = smooth[i] > 0.72 && playing ? 1 : 0;
            ctx.fillStyle = peakLift ? '#FFFFFF' : '#D0D0D0';
          } else {
            const unplayedAlpha = playing
              ? 0.2 + smooth[i] * 0.22
              : 0.22;
            ctx.fillStyle = `rgba(128, 128, 128, ${unplayedAlpha.toFixed(3)})`;
          }

          ctx.beginPath();
          ctx.roundRect(x, centerY - barH, barW, barH, [radius, radius, 1, 1]);
          ctx.fill();

          // Mirrored reflection below baseline
          ctx.fillStyle = isPlayed
            ? `rgba(208, 208, 208, ${(0.22 + smooth[i] * 0.18).toFixed(3)})`
            : 'rgba(128, 128, 128, 0.12)';
          ctx.beginPath();
          ctx.roundRect(x, centerY + 2, barW, reflectH, [1, 1, radius, radius]);
          ctx.fill();

          // Floating peak cap during live playback
          if (playing && !reduced && peaks[i] > 0.22) {
            const capY = centerY - peaks[i] * topMaxH - 3.5;
            ctx.fillStyle = isPlayed ? '#FFFFFF' : '#808080';
            ctx.fillRect(x, Math.max(4, capY), barW, 2);
          }
        }
      }

      // Active Playhead Hairline
      if (dur > 0) {
        const playheadX = padX + playedRatio * innerW;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(playheadX, 6);
        ctx.lineTo(playheadX, height - 6);
        ctx.stroke();
      }

      // Hover Scrub Hairline
      if (hover !== null && dur > 0) {
        const hx = padX + hover * innerW;
        ctx.strokeStyle = '#D0D0D0';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, 6);
        ctx.lineTo(hx, height - 6);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      if (playing && !reduced) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isPlaying, currentTime, duration, envelope, hoverRatio, mode, reducedMotion, volume, muted, analyser]);

  const ratioFromClientX = useCallback((clientX: number): number => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left - 12) / Math.max(1, rect.width - 24)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!audioUrl || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    onSeek(ratio * duration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!audioUrl || duration <= 0) return;
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      onSeek(ratio * duration);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!audioUrl || duration <= 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(duration, currentTime + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - 5));
    }
  };

  return (
    <div className="space-y-2">
      {/* Compact Visualizer Controls & Live Amplitude Readout */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-[#A1A1AA] tabular-nums">
          <span className={isPlaying ? 'text-[#FFFFFF] font-medium' : 'text-[#A1A1AA]'}>
            {isPlaying ? 'Live Amplitude' : 'Track Waveform'}
          </span>
          <span aria-hidden="true" className="text-[#303030]">
            ·
          </span>
          <span className="text-[#FFFFFF] font-medium">
            {isPlaying ? `${liveAmplitudePct}%` : 'Ready'}
          </span>
        </div>

        <div className="inline-flex items-center rounded-lg border border-[#292929] bg-[#000000] p-0.5">
          <button
            type="button"
            onClick={() => setMode('reactive_bars')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'reactive_bars'
                ? 'bg-[#FFFFFF] text-[#000000]'
                : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
            }`}
          >
            <AudioWaveform className="w-3 h-3" />
            <span>Spectrum</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('oscilloscope')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'oscilloscope'
                ? 'bg-[#FFFFFF] text-[#000000]'
                : 'text-[#A1A1AA] hover:text-[#FFFFFF]'
            }`}
          >
            <Activity className="w-3 h-3" />
            <span>Wave</span>
          </button>
        </div>
      </div>

      {/* Interactive High-DPI Amplitude Canvas */}
      <div
        ref={containerRef}
        role="slider"
        aria-label="Audio waveform visualizer and seek bar"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!isDragging) setHoverRatio(null);
        }}
        onKeyDown={handleKeyDown}
        className={`relative h-32 w-full rounded-2xl border bg-[#000000] overflow-hidden select-none touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] transition-colors ${
          isPlaying ? 'border-[#808080]' : 'border-[#292929]'
        } ${audioUrl ? 'cursor-pointer' : 'cursor-default'}`}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />

        {/* Hover Timestamp Scrubber Tooltip */}
        {hoverRatio !== null && audioUrl && duration > 0 && (
          <div
            className="pointer-events-none absolute top-2 -translate-x-1/2 rounded-md border border-[#808080] bg-[#000000] px-2 py-0.5 text-[10px] font-medium text-[#FFFFFF] tabular-nums"
            style={{
              left: `${Math.max(8, Math.min(92, hoverRatio * 100))}%`,
            }}
          >
            {formatTimeShort(hoverRatio * duration)}
          </div>
        )}
      </div>
    </div>
  );
};
