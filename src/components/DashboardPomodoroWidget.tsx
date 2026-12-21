import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { HomeworkTask } from '../types/study';
import { SpringProgressRing } from './SpringProgressRing';

type PomodoroPhase = 'focus' | 'short_break' | 'long_break';

interface DashboardPomodoroWidgetProps {
  tasks: HomeworkTask[];
  onCompleteFocusBlock: (minutesFocused: number, taskLabel: string) => Promise<void> | void;
  onOpenFullFocusMode: () => void;
  compact?: boolean;
}

const FOCUS_PRESETS = [15, 25, 45, 50] as const;
const SHORT_BREAK_MIN = 5;
const LONG_BREAK_MIN = 15;
const CYCLES_BEFORE_LONG_BREAK = 4;

function getTodayStorageKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `scarvex_dash_pomodoro_${y}-${m}-${d}`;
}

function readDailySessions(): number {
  try {
    const raw = window.localStorage.getItem(getTodayStorageKey());
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeDailySessions(count: number): void {
  try {
    window.localStorage.setItem(getTodayStorageKey(), String(count));
  } catch {
    // ignore storage quota errors
  }
}

/** Plays a soft, warm two-note completion chime using Web Audio API (no external audio dependencies). */
function playPomodoroChime(isBreakOver: boolean): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = isBreakOver ? [523.25, 659.25] : [659.25, 880.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1100);
  } catch {
    // Audio playback blocked or unavailable
  }
}

export function DashboardPomodoroWidget({
  tasks,
  onCompleteFocusBlock,
  onOpenFullFocusMode,
  compact = false,
}: DashboardPomodoroWidgetProps) {
  const [phase, setPhase] = useState<PomodoroPhase>('focus');
  const [focusMinutes, setFocusMinutes] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [running, setRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [completedToday, setCompletedToday] = useState<number>(() => readDailySessions());
  const [focusLabel, setFocusLabel] = useState<string>('');
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  const pendingTasks = useMemo(() => tasks.filter((t) => !t.done).slice(0, 3), [tasks]);

  const totalPhaseSeconds = useMemo(() => {
    if (phase === 'focus') return focusMinutes * 60;
    if (phase === 'short_break') return SHORT_BREAK_MIN * 60;
    return LONG_BREAK_MIN * 60;
  }, [phase, focusMinutes]);

  const elapsedSeconds = Math.max(0, totalPhaseSeconds - secondsLeft);
  const progressPct = useMemo(() => {
    if (totalPhaseSeconds <= 0) return 0;
    // Show remaining fill as a smooth 0..100 ring (starts full when idle at 100% or fills as progress advances)
    // Using elapsed progress (or 100% remaining when fresh) — filling cleanly as you focus feels rewarding
    // and starts at a crisp 100% readiness ring before shrinking/filling.
    // Specifically: show progress completed when active, and full ready ring (100%) only when completed.
    if (elapsedSeconds === 0 && !running) {
      return 100;
    }
    return Math.min(100, Math.max(2, Math.round((secondsLeft / totalPhaseSeconds) * 100)));
  }, [elapsedSeconds, running, secondsLeft, totalPhaseSeconds]);

  const completedBannerTimerRef = useRef<number | null>(null);
  const showBanner = useCallback((msg: string) => {
    setCompletionBanner(msg);
    if (completedBannerTimerRef.current) {
      window.clearTimeout(completedBannerTimerRef.current);
    }
    completedBannerTimerRef.current = window.setTimeout(() => {
      setCompletionBanner(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (completedBannerTimerRef.current) {
        window.clearTimeout(completedBannerTimerRef.current);
      }
    };
  }, []);

  const handlePhaseFinished = useCallback(
    async (naturalFinish: boolean) => {
      setRunning(false);
      if (phase === 'focus') {
        const loggedMin = naturalFinish
          ? focusMinutes
          : Math.max(1, Math.round(elapsedSeconds / 60));
        if (soundEnabled) playPomodoroChime(false);
        const nextCount = completedToday + 1;
        setCompletedToday(nextCount);
        writeDailySessions(nextCount);
        await onCompleteFocusBlock(loggedMin, focusLabel.trim() || 'Pomodoro Focus Block');

        const isLongBreakNext = nextCount % CYCLES_BEFORE_LONG_BREAK === 0;
        const nextPhase: PomodoroPhase = isLongBreakNext ? 'long_break' : 'short_break';
        const nextMins = isLongBreakNext ? LONG_BREAK_MIN : SHORT_BREAK_MIN;
        setPhase(nextPhase);
        setSecondsLeft(nextMins * 60);
        showBanner(
          `+${loggedMin}m logged & XP awarded · Ready for a ${nextMins}m ${isLongBreakNext ? 'long' : 'short'} break`,
        );
      } else {
        if (soundEnabled) playPomodoroChime(true);
        setPhase('focus');
        setSecondsLeft(focusMinutes * 60);
        showBanner('Break complete · Ready for your next focus block');
      }
    },
    [
      completedToday,
      elapsedSeconds,
      focusLabel,
      focusMinutes,
      onCompleteFocusBlock,
      phase,
      showBanner,
      soundEnabled,
    ],
  );

  // Countdown tick
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void handlePhaseFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, handlePhaseFinished]);

  const switchPhase = (next: PomodoroPhase) => {
    setRunning(false);
    setPhase(next);
    if (next === 'focus') {
      setSecondsLeft(focusMinutes * 60);
    } else if (next === 'short_break') {
      setSecondsLeft(SHORT_BREAK_MIN * 60);
    } else {
      setSecondsLeft(LONG_BREAK_MIN * 60);
    }
  };

  const selectFocusPreset = (mins: number) => {
    setFocusMinutes(mins);
    if (phase === 'focus') {
      setRunning(false);
      setSecondsLeft(mins * 60);
    }
  };

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(totalPhaseSeconds);
  };

  const handleSkip = () => {
    if (phase === 'focus' && elapsedSeconds >= 60) {
      void handlePhaseFinished(false);
      return;
    }
    setRunning(false);
    if (phase === 'focus') {
      const nextPhase: PomodoroPhase =
        (completedToday + 1) % CYCLES_BEFORE_LONG_BREAK === 0 ? 'long_break' : 'short_break';
      switchPhase(nextPhase);
    } else {
      switchPhase('focus');
    }
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');
  const activeCycleIndex = completedToday % CYCLES_BEFORE_LONG_BREAK;
  const ringStrokeColor =
    phase === 'focus'
      ? 'var(--text-primary)'
      : phase === 'short_break'
        ? 'var(--text-secondary)'
        : 'var(--text-muted)';

  return (
    <section
      aria-label="Pomodoro Focus Timer"
      className={`rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col justify-between gap-4 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      {/* Header + Phase Segmented Controls */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              phase === 'focus'
                ? 'bg-[#222222] border-[#292929] text-[#D0D0D0]'
                : 'bg-[#181818] border-[#292929] text-[#D0D0D0]'
            }`}
          >
            {phase === 'focus' ? <Timer className="w-4 h-4" /> : <Coffee className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)] leading-tight">
              Pomodoro Focus Timer
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                <Flame className="w-3 h-3 text-[#D0D0D0]" />
                {completedToday} {completedToday === 1 ? 'block' : 'blocks'} today
              </span>
              <span aria-hidden="true">·</span>
              <span>Cycle {activeCycleIndex + 1} of {CYCLES_BEFORE_LONG_BREAK}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {(
              [
                ['focus', 'Focus'],
                ['short_break', 'Short Break'],
                ['long_break', 'Long Break'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => switchPhase(id)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  phase === id
                    ? id === 'focus'
                      ? 'bg-[#FFFFFF] text-[#000000] font-medium'
                      : 'bg-[#FFFFFF] text-[#000000] font-medium'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
            title={soundEnabled ? 'Chime on' : 'Chime muted'}
            className="w-8 h-8 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[#52525B] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Timer Ring + Controls + Presets */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* Countdown Ring */}
        <div className="md:col-span-4 flex flex-col items-center justify-center gap-2">
          <SpringProgressRing
            percent={progressPct}
            size={140}
            radius={58}
            strokeWidth={9}
            strokeColor={ringStrokeColor}
            delay={0.12}
            spring={
              running
                ? { stiffness: 200, damping: 26, mass: 0.55 }
                : { stiffness: 78, damping: 16, mass: 0.9 }
            }
            ariaLabel={`${phase === 'focus' ? 'Focus block' : 'Break'} ${minsDisplay}:${secsDisplay} remaining`}
            className="w-[136px] h-[136px]"
          >
            <span className="font-mono text-[28px] font-bold text-[var(--text-primary)] tabular-nums leading-none tracking-tight">
              {minsDisplay}:{secsDisplay}
            </span>
            <span className="text-[11px] font-medium text-[var(--text-muted)] mt-1.5">
              {phase === 'focus'
                ? running
                  ? 'Deep Focus'
                  : 'Ready to Focus'
                : phase === 'short_break'
                  ? 'Short Break'
                  : 'Long Break'}
            </span>
          </SpringProgressRing>

          {/* 4-Cycle Progress Bars */}
          <div className="flex items-center gap-1.5" aria-label="Pomodoro cycle progress">
            {Array.from({ length: CYCLES_BEFORE_LONG_BREAK }).map((_, idx) => {
              const filled = idx < activeCycleIndex || (completedToday > 0 && activeCycleIndex === 0 && phase === 'long_break');
              const isCurrent = idx === activeCycleIndex && phase === 'focus';
              return (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    filled
                      ? 'w-5 bg-[#FFFFFF]'
                      : isCurrent && running
                        ? 'w-6 bg-[#FFFFFF]'
                        : isCurrent
                          ? 'w-5 bg-[#303030]'
                          : 'w-3 bg-[var(--border-hairline)]'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Right Controls, Duration Presets & Task Intent */}
        <div className="md:col-span-8 space-y-3.5 min-w-0">
          {/* Focus Intent Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="dash-pomodoro-intent"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Current Focus Block
              </label>
              <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                Auto-logs study hrs + XP
              </span>
            </div>
            <input
              id="dash-pomodoro-intent"
              type="text"
              value={focusLabel}
              onChange={(e) => setFocusLabel(e.target.value)}
              placeholder="What are you studying? (e.g., Organic Chemistry Ch. 3)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            {pendingTasks.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[11px] text-[var(--text-muted)]">Quick pick:</span>
                {pendingTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => setFocusLabel(task.title)}
                    className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors truncate max-w-[180px] ${
                      focusLabel === task.title
                        ? 'bg-[#181818] border-[#808080] text-[#D0D0D0] font-medium'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B]'
                    }`}
                  >
                    {task.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Focus Duration Presets */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs text-[var(--text-muted)]">Focus length</span>
            <div className="flex items-center gap-1.5">
              {FOCUS_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => selectFocusPreset(mins)}
                  className={`min-h-[32px] px-2.5 rounded-lg border font-mono text-xs tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    focusMinutes === mins
                      ? 'bg-[#FFFFFF] border-[#808080] text-[#000000] font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#52525B]'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setRunning((r) => !r)}
              className={`min-h-[42px] px-5 rounded-xl text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                running
                  ? 'bg-[#FFFFFF] hover:bg-[#E4E4E7]'
                  : phase === 'focus'
                    ? 'bg-[#FFFFFF] hover:bg-[#E4E4E7]'
                    : 'bg-[#FFFFFF] hover:bg-[#E4E4E7]'
              }`}
            >
              {running ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  {elapsedSeconds > 0 ? 'Resume' : phase === 'focus' ? 'Start Focus' : 'Start Break'}
                </>
              )}
            </motion.button>

            <button
              type="button"
              onClick={handleReset}
              disabled={elapsedSeconds === 0 && !running}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={handleSkip}
              title={
                phase === 'focus' && elapsedSeconds >= 60
                  ? 'Complete & log elapsed focus minutes'
                  : 'Advance to next Pomodoro phase'
              }
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[#52525B] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5 text-[#D0D0D0]" />
              {phase === 'focus' && elapsedSeconds >= 60 ? 'Finish & Log' : 'Skip'}
            </button>

            {!compact && (
              <button
                type="button"
                onClick={onOpenFullFocusMode}
                className="ml-auto text-xs font-medium text-[#D0D0D0] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                Full Focus Lock
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Completion Confirmation Banner */}
      <AnimatePresence>
        {completionBanner && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="px-3.5 py-2.5 rounded-xl bg-[#181818] border border-[#292929] text-xs text-[#D0D0D0] font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{completionBanner}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
