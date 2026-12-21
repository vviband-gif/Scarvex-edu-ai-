import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  CloudRain,
  Coffee,
  Gamepad2,
  Headphones,
  Loader2,
  Lock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { runEcosystemAi } from '../lib/aiClient';
import { ambientAudio, AmbientAudioState, SoundscapeId } from '../lib/ambientAudio';
import { ViewportMode } from '../types/study';
import { AmbientSoundscapeBar } from './AmbientSoundscapeBar';
import { Game2048, TangramPuzzle } from './BrainGamesView';

type FocusTab = 'pomodoro' | 'applock' | 'games';
type PomodoroPhase = 'focus' | 'short_break' | 'long_break';

interface PomodoroConfig {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  cyclesBeforeLongBreak: number;
  autoStartBreak: boolean;
  autoSyncSound: boolean;
  preferredSound: SoundscapeId;
}

const POMO_STORAGE_KEY = 'scarvex_pomodoro_config_v2';

const DEFAULT_POMO_CONFIG: PomodoroConfig = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  cyclesBeforeLongBreak: 4,
  autoStartBreak: true,
  autoSyncSound: true,
  preferredSound: 'rain',
};

function readPomodoroConfig(): PomodoroConfig {
  try {
    const raw = localStorage.getItem(POMO_STORAGE_KEY);
    if (!raw) return DEFAULT_POMO_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PomodoroConfig>;
    return {
      focusMin: Math.min(90, Math.max(5, Math.round(Number(parsed.focusMin) || 25))),
      shortBreakMin: Math.min(30, Math.max(1, Math.round(Number(parsed.shortBreakMin) || 5))),
      longBreakMin: Math.min(45, Math.max(5, Math.round(Number(parsed.longBreakMin) || 15))),
      cyclesBeforeLongBreak: Math.min(6, Math.max(2, Math.round(Number(parsed.cyclesBeforeLongBreak) || 4))),
      autoStartBreak: parsed.autoStartBreak ?? true,
      autoSyncSound: parsed.autoSyncSound ?? true,
      preferredSound:
        parsed.preferredSound === 'white' || parsed.preferredSound === 'cafe'
          ? parsed.preferredSound
          : 'rain',
    };
  } catch {
    return DEFAULT_POMO_CONFIG;
  }
}

const DEFAULT_DISTRACTING_APPS = [
  'Instagram',
  'TikTok',
  'YouTube',
  'X / Twitter',
  'Snapchat',
  'WhatsApp',
  'Reddit',
  'Discord',
  'Netflix',
  'Mobile Games',
];

function playSoftChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.85);
  } catch {
    // ignore if audio blocked
  }
}

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function FocusModeView({ viewport }: { viewport: ViewportMode }) {
  const { awardXp, updateDailyGoal, profile, offlineMode } = useStudy();
  const [tab, setTab] = useState<FocusTab>('pomodoro');
  const [breakGame, setBreakGame] = useState<'2048' | 'tangram'>('2048');

  // AI Focus Sprint Coach
  const [focusGoalInput, setFocusGoalInput] = useState('');
  const [focusAiPlan, setFocusAiPlan] = useState<string | null>(null);
  const [focusAiBusy, setFocusAiBusy] = useState(false);

  // Customizable Pomodoro state
  const [pomoConfig, setPomoConfig] = useState<PomodoroConfig>(readPomodoroConfig);
  const [showCustomIntervals, setShowCustomIntervals] = useState(false);
  const [phase, setPhase] = useState<PomodoroPhase>('focus');
  const [secondsLeft, setSecondsLeft] = useState(() => readPomodoroConfig().focusMin * 60);
  const [running, setRunning] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [focusBanner, setFocusBanner] = useState<string | null>(null);
  const [audioState, setAudioState] = useState<AmbientAudioState>(() => ambientAudio.getState());

  useEffect(() => ambientAudio.subscribe(setAudioState), []);

  const updatePomoConfig = (patch: Partial<PomodoroConfig>) => {
    setPomoConfig((prev) => {
      const next: PomodoroConfig = {
        ...prev,
        ...patch,
        focusMin: Math.min(90, Math.max(5, Math.round(patch.focusMin ?? prev.focusMin))),
        shortBreakMin: Math.min(30, Math.max(1, Math.round(patch.shortBreakMin ?? prev.shortBreakMin))),
        longBreakMin: Math.min(45, Math.max(5, Math.round(patch.longBreakMin ?? prev.longBreakMin))),
        cyclesBeforeLongBreak: Math.min(
          6,
          Math.max(2, Math.round(patch.cyclesBeforeLongBreak ?? prev.cyclesBeforeLongBreak)),
        ),
      };
      try {
        localStorage.setItem(POMO_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (!running) {
        if (phase === 'focus') setSecondsLeft(next.focusMin * 60);
        else if (phase === 'short_break') setSecondsLeft(next.shortBreakMin * 60);
        else setSecondsLeft(next.longBreakMin * 60);
      }
      return next;
    });
  };

  // Sync Ambient Soundscape automatically with Pomodoro Focus/Break state
  useEffect(() => {
    if (!pomoConfig.autoSyncSound) return;
    if (running && phase === 'focus') {
      ambientAudio.play(pomoConfig.preferredSound);
    } else if (ambientAudio.getState().playing) {
      ambientAudio.pause();
    }
  }, [running, phase, pomoConfig.autoSyncSound, pomoConfig.preferredSound]);

  // App Lock state
  const [appList, setAppList] = useState<string[]>(DEFAULT_DISTRACTING_APPS);
  const [selectedApps, setSelectedApps] = useState<string[]>([
    'Instagram',
    'TikTok',
    'YouTube',
    'Snapchat',
    'Mobile Games',
  ]);
  const [customApp, setCustomApp] = useState('');
  const [lockMinutes, setLockMinutes] = useState(25);
  const [lockActive, setLockActive] = useState(false);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);
  const [distractionCount, setDistractionCount] = useState(0);
  const [distractionAlert, setDistractionAlert] = useState<string | null>(null);
  const [unlockHoldPct, setUnlockHoldPct] = useState(0);
  const holdIntervalRef = useRef<number | null>(null);

  const getPhaseDurationSec = (p: PomodoroPhase, cfg = pomoConfig): number => {
    if (p === 'focus') return cfg.focusMin * 60;
    if (p === 'short_break') return cfg.shortBreakMin * 60;
    return cfg.longBreakMin * 60;
  };

  const activePresetId =
    pomoConfig.focusMin === 25 && pomoConfig.shortBreakMin === 5
      ? '25/5'
      : pomoConfig.focusMin === 50 && pomoConfig.shortBreakMin === 10
        ? '50/10'
        : pomoConfig.focusMin === 15 && pomoConfig.shortBreakMin === 3
          ? '15/3'
          : 'custom';

  // Pomodoro tick
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playSoftChime();
          if (phase === 'focus') {
            const nextCompleted = sessionsCompleted + 1;
            setSessionsCompleted(nextCompleted);
            const isLongBreak = nextCompleted % pomoConfig.cyclesBeforeLongBreak === 0;
            const nextPhase: PomodoroPhase = isLongBreak ? 'long_break' : 'short_break';
            const xpGain = Math.min(60, Math.max(15, Math.round(pomoConfig.focusMin * 1.2)));
            setFocusBanner(
              `Focus block completed (${pomoConfig.focusMin}m)! +${xpGain} XP awarded. ${
                isLongBreak ? 'Enjoy your Long Break!' : 'Take a short recharge break.'
              }`,
            );
            awardXp(xpGain, {
              lessonCompleted: true,
              focusMinutes: pomoConfig.focusMin,
              actionType: 'focus_session',
              reason: `Completed ${pomoConfig.focusMin}-min Pomodoro focus block`,
              badge: 'Deep Focus Scholar',
            });
            if (profile) {
              const addedHours = pomoConfig.focusMin / 60;
              updateDailyGoal({
                completedHoursToday: Number((profile.completedHoursToday + addedHours).toFixed(2)),
              });
            }
            setPhase(nextPhase);
            if (!pomoConfig.autoStartBreak) setRunning(false);
            return getPhaseDurationSec(nextPhase);
          } else {
            setFocusBanner('Break complete! Ready for your next deep focus sprint.');
            setPhase('focus');
            setRunning(false);
            return getPhaseDurationSec('focus');
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, pomoConfig, sessionsCompleted]);

  // App Lock countdown tick
  useEffect(() => {
    if (!lockActive) return;
    const id = window.setInterval(() => {
      setLockSecondsLeft((prev) => {
        if (prev <= 1) {
          setLockActive(false);
          playSoftChime();
          setFocusBanner(
            `App Lock completed (${lockMinutes} min distraction-free)! +40 XP awarded.`,
          );
          awardXp(40, {
            focusMinutes: lockMinutes,
            actionType: 'focus_session',
            reason: `Completed ${lockMinutes}-min distraction-free App Lock`,
            badge: 'Distraction-Free Shield',
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockActive, lockMinutes, awardXp]);

  // Detect tab switch / leaving study screen while App Lock is active
  useEffect(() => {
    if (!lockActive) return;
    const onVisChange = () => {
      if (document.hidden) {
        setDistractionCount((c) => c + 1);
      } else {
        setDistractionAlert(
          'Focus Shield reminder: Stay inside SCARVEX until your lock timer completes.',
        );
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [lockActive]);

  const handleSelectPreset = (p: '25/5' | '50/10' | '15/3') => {
    const map = {
      '25/5': { focusMin: 25, shortBreakMin: 5, longBreakMin: 15 },
      '50/10': { focusMin: 50, shortBreakMin: 10, longBreakMin: 20 },
      '15/3': { focusMin: 15, shortBreakMin: 3, longBreakMin: 10 },
    };
    setRunning(false);
    setPhase('focus');
    updatePomoConfig(map[p]);
    setSecondsLeft(map[p].focusMin * 60);
    setFocusBanner(null);
  };

  const handleSwitchPhase = (nextPhase: PomodoroPhase) => {
    setRunning(false);
    setPhase(nextPhase);
    setSecondsLeft(getPhaseDurationSec(nextPhase));
  };

  const toggleAppSelection = (appName: string) => {
    setSelectedApps((prev) =>
      prev.includes(appName) ? prev.filter((a) => a !== appName) : [...prev, appName],
    );
  };

  const handleAddCustomApp = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customApp.trim();
    if (!cleaned) return;
    if (!appList.includes(cleaned)) {
      setAppList((prev) => [cleaned, ...prev]);
    }
    if (!selectedApps.includes(cleaned)) {
      setSelectedApps((prev) => [cleaned, ...prev]);
    }
    setCustomApp('');
  };

  const handleStartAppLock = () => {
    if (selectedApps.length === 0) return;
    setDistractionCount(0);
    setDistractionAlert(null);
    setLockSecondsLeft(lockMinutes * 60);
    setLockActive(true);
    setUnlockHoldPct(0);
  };

  // Emergency 3-second hold-to-unlock
  const startHoldUnlock = () => {
    if (holdIntervalRef.current) window.clearInterval(holdIntervalRef.current);
    const started = Date.now();
    holdIntervalRef.current = window.setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - started) / 3000) * 100));
      setUnlockHoldPct(pct);
      if (pct >= 100) {
        if (holdIntervalRef.current) window.clearInterval(holdIntervalRef.current);
        setLockActive(false);
        setLockSecondsLeft(0);
        setUnlockHoldPct(0);
      }
    }, 50);
  };

  const cancelHoldUnlock = () => {
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setUnlockHoldPct(0);
  };

  const totalPhaseSec = getPhaseDurationSec(phase);
  const progressPct = Math.round(((totalPhaseSec - secondsLeft) / Math.max(1, totalPhaseSec)) * 100);
  const ringR = 78;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - progressPct / 100);

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Focus Mode &amp; App Lock
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Pomodoro deep-work timer, distracting app lock shield, and mindful break games
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
          {[
            { id: 'pomodoro' as FocusTab, label: 'Pomodoro Timer', icon: Timer },
            { id: 'applock' as FocusTab, label: 'App Lock Shield', icon: Lock },
            { id: 'games' as FocusTab, label: 'Break Games', icon: Gamepad2 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Active App Lock Banner (visible across tabs while lock is running) */}
      {lockActive && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#181818] border-2 border-[#808080] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#FFFFFF] text-[#000000] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Focus App Lock Active · {formatClock(lockSecondsLeft)} remaining
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {selectedApps.length} distracting apps locked · {distractionCount} tab-switch warning(s)
                </p>
              </div>
            </div>

            <button
              type="button"
              onMouseDown={startHoldUnlock}
              onMouseUp={cancelHoldUnlock}
              onMouseLeave={cancelHoldUnlock}
              onTouchStart={startHoldUnlock}
              onTouchEnd={cancelHoldUnlock}
              className="relative overflow-hidden min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 select-none"
            >
              <span
                className="absolute inset-y-0 left-0 bg-[#222222] transition-all duration-75"
                style={{ width: `${unlockHoldPct}%` }}
              />
              <Unlock className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">
                {unlockHoldPct > 0
                  ? `Holding... ${unlockHoldPct}%`
                  : 'Hold 3s for Emergency Unlock'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {selectedApps.map((app) => (
              <span
                key={app}
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[#292929] text-[11px] text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <Lock className="w-3 h-3 text-[#D0D0D0]" />
                {app}
              </span>
            ))}
          </div>

          {distractionAlert && (
            <div className="p-2.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{distractionAlert}</span>
            </div>
          )}
        </div>
      )}

      {focusBanner && (
        <div className="p-3.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[var(--text-primary)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
          <span>{focusBanner}</span>
        </div>
      )}

      {/* AMBIENT FOCUS SOUNDSCAPES (Rain, White Noise, Cafe + Volume) */}
      <AmbientSoundscapeBar title="Ambient Focus Soundscapes" />

      {/* AI FOCUS SPRINT COACH */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!focusGoalInput.trim()) return;
          setFocusAiBusy(true);
          try {
            const res = await runEcosystemAi({
              tool: 'focus_plan',
              input: focusGoalInput.trim(),
              context: `Session duration: ${tab === 'applock' ? lockMinutes : pomoConfig.focusMin} minutes | Locked apps: ${selectedApps.join(', ')}`,
              offlineMode,
            });
            setFocusAiPlan(res.output);
            await awardXp(10);
          } catch (err) {
            setFocusAiPlan(err instanceof Error ? err.message : 'Unable to generate focus sprint plan.');
          } finally {
            setFocusAiBusy(false);
          }
        }}
        className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={focusGoalInput}
            onChange={(e) => setFocusGoalInput(e.target.value)}
            placeholder="What are you studying this focus block? (e.g. Solve 10 Physics kinematics problems)"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
          />
          <button
            type="submit"
            disabled={focusAiBusy || !focusGoalInput.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            {focusAiBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {focusAiBusy ? 'Planning...' : 'AI Sprint Plan'}
          </button>
        </div>
        {focusAiPlan && (
          <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
            {focusAiPlan}
          </div>
        )}
      </form>

      {/* TAB 1: CUSTOMIZABLE POMODORO TIMER + AMBIENT SOUND INTEGRATION */}
      {tab === 'pomodoro' && (
        <section className="max-w-2xl mx-auto p-5 sm:p-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col items-center gap-6">
          {/* Phase Switcher */}
          <div className="w-full grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {(
              [
                ['focus', `Focus (${pomoConfig.focusMin}m)`],
                ['short_break', `Short Break (${pomoConfig.shortBreakMin}m)`],
                ['long_break', `Long Break (${pomoConfig.longBreakMin}m)`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSwitchPhase(id)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  phase === id
                    ? 'bg-[#FFFFFF] text-[#000000] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Preset Bar + Custom Intervals Trigger */}
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {(['25/5', '50/10', '15/3'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleSelectPreset(p)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                  activePresetId === p && !showCustomIntervals
                    ? 'bg-[#222222] text-[#FFFFFF] border-[#FFFFFF]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {p} min
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustomIntervals((v) => !v)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                showCustomIntervals || activePresetId === 'custom'
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Customize Intervals
            </button>
          </div>

          {/* Interactive Customizable Intervals Drawer */}
          {showCustomIntervals && (
            <div className="w-full p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[#292929] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="pomo-focus-min" className="text-[var(--text-secondary)] font-medium">
                      Focus Interval
                    </label>
                    <span className="font-mono font-semibold text-[#D0D0D0] tabular-nums">
                      {pomoConfig.focusMin} min
                    </span>
                  </div>
                  <input
                    id="pomo-focus-min"
                    type="range"
                    min={5}
                    max={90}
                    step={5}
                    value={pomoConfig.focusMin}
                    onChange={(e) => updatePomoConfig({ focusMin: Number(e.target.value) })}
                    className="w-full accent-[#D0D0D0] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="pomo-short-min" className="text-[var(--text-secondary)] font-medium">
                      Short Break
                    </label>
                    <span className="font-mono font-semibold text-[#D0D0D0] tabular-nums">
                      {pomoConfig.shortBreakMin} min
                    </span>
                  </div>
                  <input
                    id="pomo-short-min"
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={pomoConfig.shortBreakMin}
                    onChange={(e) => updatePomoConfig({ shortBreakMin: Number(e.target.value) })}
                    className="w-full accent-[#D0D0D0] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="pomo-long-min" className="text-[var(--text-secondary)] font-medium">
                      Long Break
                    </label>
                    <span className="font-mono font-semibold text-[#D0D0D0] tabular-nums">
                      {pomoConfig.longBreakMin} min
                    </span>
                  </div>
                  <input
                    id="pomo-long-min"
                    type="range"
                    min={5}
                    max={45}
                    step={5}
                    value={pomoConfig.longBreakMin}
                    onChange={(e) => updatePomoConfig({ longBreakMin: Number(e.target.value) })}
                    className="w-full accent-[#D0D0D0] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="pomo-cycles" className="text-[var(--text-secondary)] font-medium">
                      Focus Cycles before Long Break
                    </label>
                    <span className="font-mono font-semibold text-[#D0D0D0] tabular-nums">
                      {pomoConfig.cyclesBeforeLongBreak} cycles
                    </span>
                  </div>
                  <input
                    id="pomo-cycles"
                    type="range"
                    min={2}
                    max={6}
                    step={1}
                    value={pomoConfig.cyclesBeforeLongBreak}
                    onChange={(e) =>
                      updatePomoConfig({ cyclesBeforeLongBreak: Number(e.target.value) })
                    }
                    className="w-full accent-[#D0D0D0] cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pomoConfig.autoStartBreak}
                    onChange={(e) => updatePomoConfig({ autoStartBreak: e.target.checked })}
                    className="rounded accent-[#D0D0D0] w-4 h-4"
                  />
                  Auto-start break timer
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pomoConfig.autoSyncSound}
                    onChange={(e) => updatePomoConfig({ autoSyncSound: e.target.checked })}
                    className="rounded accent-[#D0D0D0] w-4 h-4"
                  />
                  Auto-play ambient sound during Focus
                </label>
              </div>
            </div>
          )}

          {/* Main Circular Pomodoro Ring */}
          <div className="relative w-[206px] h-[206px]">
            <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
              <circle
                cx="90"
                cy="90"
                r={ringR}
                fill="none"
                stroke="var(--border-hairline)"
                strokeWidth="10"
              />
              <circle
                cx="90"
                cy="90"
                r={ringR}
                fill="none"
                stroke="var(--text-primary)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-[#D0D0D0]">
                {phase === 'focus'
                  ? 'Deep Focus'
                  : phase === 'short_break'
                    ? 'Short Break'
                    : 'Long Break'}
              </span>
              <span className="font-mono text-4xl font-bold text-[var(--text-primary)] tabular-nums mt-1">
                {formatClock(secondsLeft)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] mt-1 font-mono tabular-nums">
                Cycle {(sessionsCompleted % pomoConfig.cyclesBeforeLongBreak) + 1}/{pomoConfig.cyclesBeforeLongBreak} · {sessionsCompleted} done
              </span>
            </div>
          </div>

          {/* Cycle Progress Dots */}
          <div className="flex items-center gap-2" aria-label="Pomodoro cycle progress">
            {Array.from({ length: pomoConfig.cyclesBeforeLongBreak }).map((_, idx) => {
              const filled = idx < (sessionsCompleted % pomoConfig.cyclesBeforeLongBreak);
              return (
                <span
                  key={idx}
                  className={`h-2 rounded-full transition-all ${
                    filled ? 'w-6 bg-[#FFFFFF]' : 'w-2.5 bg-[var(--border-strong)]'
                  }`}
                />
              );
            })}
          </div>

          {/* Primary Controls */}
          <div className="flex items-center gap-2.5 w-full max-w-sm">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="flex-1 min-h-[46px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-md"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              {running
                ? 'Pause'
                : phase === 'focus'
                  ? 'Start Focus'
                  : 'Start Break'}
            </button>
            <button
              type="button"
              aria-label="Reset timer"
              title="Reset current interval"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(getPhaseDurationSec(phase));
              }}
              className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B] flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Skip to next phase"
              title="Skip to next phase"
              onClick={() => {
                const nextP: PomodoroPhase = phase === 'focus' ? 'short_break' : 'focus';
                handleSwitchPhase(nextP);
              }}
              className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[#52525B] flex items-center justify-center transition-colors"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Integrated Ambient Sound Sync Strip */}
          <div className="w-full p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#D0D0D0]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Focus Soundscape Sync
                </span>
              </div>
              <button
                type="button"
                onClick={() => updatePomoConfig({ autoSyncSound: !pomoConfig.autoSyncSound })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  pomoConfig.autoSyncSound
                    ? 'bg-[#222222] border-[#808080] text-[#FFFFFF]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                }`}
              >
                {pomoConfig.autoSyncSound ? 'Auto-Sync ON' : 'Auto-Sync OFF'}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: 'rain' as SoundscapeId, label: 'Rain', icon: CloudRain },
                  { id: 'white' as SoundscapeId, label: 'White Noise', icon: AudioLines },
                  { id: 'cafe' as SoundscapeId, label: 'Cafe', icon: Coffee },
                ] as const
              ).map((s) => {
                const SIcon = s.icon;
                const active = pomoConfig.preferredSound === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      updatePomoConfig({ preferredSound: s.id });
                      if (running && phase === 'focus' && pomoConfig.autoSyncSound) {
                        ambientAudio.play(s.id);
                      }
                    }}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? 'bg-[#222222] border-[#FFFFFF] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <SIcon className={`w-3.5 h-3.5 ${active ? 'text-[#D0D0D0]' : 'text-[var(--text-muted)]'}`} />
                    {s.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => ambientAudio.toggleMute()}
                aria-label={audioState.muted ? 'Unmute ambient sound' : 'Mute ambient sound'}
                className="ml-auto w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[#D0D0D0]"
              >
                {audioState.muted || audioState.volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#D0D0D0]" />
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: DISTRACTING APP LOCK SHIELD */}
      {tab === 'applock' && (
        <section className="max-w-2xl mx-auto p-5 sm:p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#181818] text-[#D0D0D0] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Lock Distracting Apps While Studying
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Choose the apps and sites to lock during your study block. While locked, SCARVEX tracks tab switches and requires a 3-second hold to override early.
              </p>
            </div>
          </div>

          {/* Select Duration */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">Lock Duration</label>
            <div className="flex flex-wrap gap-2">
              {[15, 25, 45, 60, 90].map((min) => (
                <button
                  key={min}
                  type="button"
                  disabled={lockActive}
                  onClick={() => setLockMinutes(min)}
                  className={`min-h-[42px] px-4 rounded-xl text-xs font-mono font-medium border transition-colors ${
                    lockMinutes === min
                      ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {min} min
                </button>
              ))}
            </div>
          </div>

          {/* App Selection Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Distracting Apps to Lock ({selectedApps.length} selected)
              </label>
              <button
                type="button"
                disabled={lockActive}
                onClick={() =>
                  setSelectedApps(selectedApps.length === appList.length ? [] : [...appList])
                }
                className="text-xs text-[#D0D0D0] hover:underline disabled:opacity-40"
              >
                {selectedApps.length === appList.length ? 'Clear all' : 'Select all'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {appList.map((appName) => {
                const picked = selectedApps.includes(appName);
                return (
                  <button
                    key={appName}
                    type="button"
                    disabled={lockActive}
                    onClick={() => toggleAppSelection(appName)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                      picked
                        ? 'bg-[#181818] border-[#808080] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="truncate">{appName}</span>
                    {picked && <Lock className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Add Custom App */}
          <form onSubmit={handleAddCustomApp} className="flex gap-2">
            <input
              value={customApp}
              disabled={lockActive}
              onChange={(e) => setCustomApp(e.target.value)}
              placeholder="Add another distracting app or website..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={lockActive || !customApp.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          <button
            type="button"
            disabled={lockActive || selectedApps.length === 0}
            onClick={handleStartAppLock}
            className="w-full min-h-[46px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
          >
            <Lock className="w-4 h-4" />
            {lockActive
              ? `Apps Locked (${formatClock(lockSecondsLeft)})`
              : `Lock ${selectedApps.length} Apps for ${lockMinutes} min`}
          </button>
        </section>
      )}

      {/* TAB 3: BREAK GAMES (2048 & TANGRAM) */}
      {tab === 'games' && (
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setBreakGame('2048')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-medium border transition-colors ${
                breakGame === '2048'
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
              }`}
            >
              Play 2048
            </button>
            <button
              type="button"
              onClick={() => setBreakGame('tangram')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-medium border transition-colors ${
                breakGame === 'tangram'
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
              }`}
            >
              Play Tangram
            </button>
          </div>

          {breakGame === '2048' ? (
            <Game2048
              onMilestoneXp={(xp, won) =>
                awardXp(xp, { gameWon: won, badge: won ? '2048 Master' : undefined })
              }
            />
          ) : (
            <TangramPuzzle
              viewport={viewport}
              onSolved={() => awardXp(40, { gameWon: true, badge: 'Tangram Architect' })}
            />
          )}
        </div>
      )}
    </div>
  );
}
