import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  CloudRain,
  Coffee,
  Headphones,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ambientAudio, AmbientAudioState, SoundscapeId } from '../lib/ambientAudio';

const SOUNDSCAPES: {
  id: SoundscapeId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'rain', label: 'Rain', subtitle: 'Steady rainfall', icon: CloudRain },
  { id: 'white', label: 'White Noise', subtitle: 'Soft focus hum', icon: AudioLines },
  { id: 'cafe', label: 'Cafe', subtitle: 'Warm study room', icon: Coffee },
];

interface AmbientSoundscapeBarProps {
  title?: string;
}

export function AmbientSoundscapeBar({
  title = 'Ambient Focus Soundscapes',
}: AmbientSoundscapeBarProps) {
  const [audio, setAudio] = useState<AmbientAudioState>(() => ambientAudio.getState());

  useEffect(() => {
    return ambientAudio.subscribe(setAudio);
  }, []);

  const volumePct = Math.round((audio.muted ? 0 : audio.volume) * 100);
  const activeMeta = SOUNDSCAPES.find((s) => s.id === audio.activeSound);

  return (
    <section
      aria-label="Ambient Focus Soundscapes"
      className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3.5"
    >
      {/* Top Row: Heading + Active Play/Pause Control */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#181818] text-[#D0D0D0] flex items-center justify-center shrink-0">
            <Headphones className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
              {title}
            </h3>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {audio.playing && activeMeta
                ? `Playing ${activeMeta.label} · ${activeMeta.subtitle}`
                : 'Select a soundscape to block distractions offline'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => ambientAudio.togglePlayPause()}
          aria-label={audio.playing ? 'Pause ambient soundscape' : 'Play ambient soundscape'}
          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            audio.playing
              ? 'bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000]'
              : 'bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-[var(--text-primary)]'
          }`}
        >
          {audio.playing ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play</span>
            </>
          )}
        </button>
      </div>

      {/* Soundscape Selector Grid + Volume Control */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-7 grid grid-cols-3 gap-2">
          {SOUNDSCAPES.map((item) => {
            const Icon = item.icon;
            const isSelected = audio.activeSound === item.id;
            const isPlayingThis = isSelected && audio.playing;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isPlayingThis}
                onClick={() => ambientAudio.toggleSound(item.id)}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                  isPlayingThis
                    ? 'bg-[#222222] border-[#808080] text-[var(--text-primary)]'
                    : isSelected
                      ? 'bg-[var(--bg-elevated)] border-[#292929] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isPlayingThis ? 'text-[#D0D0D0]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate leading-tight">{item.label}</p>
                  <p className="text-[10px] text-[var(--text-muted)] truncate hidden sm:block">
                    {isPlayingThis ? 'Active' : item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Volume Slider Control */}
        <div className="md:col-span-5 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] min-h-[46px]">
          <button
            type="button"
            onClick={() => ambientAudio.toggleMute()}
            aria-label={audio.muted || volumePct === 0 ? 'Unmute soundscape' : 'Mute soundscape'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[#FFFFFF] shrink-0 transition-colors"
          >
            {audio.muted || volumePct === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#D0D0D0]" />
            )}
          </button>

          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <label htmlFor="ambient-volume-slider" className="font-medium">
                Volume
              </label>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {volumePct}%
              </span>
            </div>
            <input
              id="ambient-volume-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={volumePct}
              aria-label="Ambient soundscape volume"
              onChange={(e) => ambientAudio.setVolume(Number(e.target.value) / 100)}
              className="w-full h-1.5 rounded-lg appearance-none bg-[var(--border-strong)] accent-[#FFFFFF] cursor-pointer"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
