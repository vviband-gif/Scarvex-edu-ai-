import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Heart,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Wind,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { runEcosystemAi } from '../lib/aiClient';
import { AmbientSoundscapeBar } from './AmbientSoundscapeBar';

const MOOD_CHIPS = ['Anxious', 'Overwhelmed', 'Unmotivated', 'Burned Out', 'Exam Nerves', 'Distracted'];

interface BreathingPattern {
  id: string;
  name: string;
  description: string;
  phases: { label: 'Inhale' | 'Hold' | 'Exhale'; seconds: number; scale: number }[];
}

const PATTERNS: BreathingPattern[] = [
  {
    id: 'box',
    name: 'Box Breathing (4-4-4-4)',
    description: 'Steady nervous system reset before exams or deep problem solving.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.25 },
      { label: 'Hold', seconds: 4, scale: 1.25 },
      { label: 'Exhale', seconds: 4, scale: 0.85 },
      { label: 'Hold', seconds: 4, scale: 0.85 },
    ],
  },
  {
    id: '478',
    name: '4-7-8 Calm Release',
    description: 'Slows racing thoughts and lowers pre-test anxiety in 2 minutes.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.28 },
      { label: 'Hold', seconds: 7, scale: 1.28 },
      { label: 'Exhale', seconds: 8, scale: 0.82 },
    ],
  },
  {
    id: 'focus',
    name: 'Quick Focus Reset (4-2-6)',
    description: 'Fast 60-second clarity boost between study blocks.',
    phases: [
      { label: 'Inhale', seconds: 4, scale: 1.22 },
      { label: 'Hold', seconds: 2, scale: 1.22 },
      { label: 'Exhale', seconds: 6, scale: 0.86 },
    ],
  },
];

const GROUNDING_STEPS = [
  { id: 'g5', prompt: '5 things you can see around your study desk right now' },
  { id: 'g4', prompt: '4 physical textures you can touch (chair, notebook, keys)' },
  { id: 'g3', prompt: '3 gentle sounds you can hear in the room or outside' },
  { id: 'g2', prompt: '2 deep slow shoulder drops — unclench your jaw' },
  { id: 'g1', prompt: '1 small next study step you will start after this reset' },
];

export function MoodResetView() {
  const { awardXp, offlineMode, studentClass } = useStudy();
  const [patternId, setPatternId] = useState<string>('box');
  const [active, setActive] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secLeft, setSecLeft] = useState(PATTERNS[0].phases[0].seconds);
  const [cycles, setCycles] = useState(0);
  const [checkedGrounding, setCheckedGrounding] = useState<string[]>([]);
  const [resetNote, setResetNote] = useState('');
  const [savedCalm, setSavedCalm] = useState(false);

  // AI Mood Coach
  const [moodFeeling, setMoodFeeling] = useState('Anxious');
  const [moodDetail, setMoodDetail] = useState('');
  const [moodAiOutput, setMoodAiOutput] = useState<string | null>(null);
  const [moodAiBusy, setMoodAiBusy] = useState(false);

  const pattern = PATTERNS.find((p) => p.id === patternId) ?? PATTERNS[0];
  const currentPhase = pattern.phases[phaseIdx % pattern.phases.length];

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      setSecLeft((prev) => {
        if (prev <= 1) {
          const nextIdx = (phaseIdx + 1) % pattern.phases.length;
          setPhaseIdx(nextIdx);
          if (nextIdx === 0) {
            setCycles((c) => {
              const updated = c + 1;
              if (updated === 2) {
                awardXp(15, { badge: 'Calm Mind Scholar' });
              }
              return updated;
            });
          }
          return pattern.phases[nextIdx].seconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, phaseIdx, pattern, awardXp]);

  const handleSelectPattern = (id: string) => {
    const next = PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];
    setPatternId(id);
    setActive(false);
    setPhaseIdx(0);
    setSecLeft(next.phases[0].seconds);
    setCycles(0);
  };

  const toggleGround = (id: string) => {
    setCheckedGrounding((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Mood Reset &amp; AI Calm Coach
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          AI-guided emotional reset, breathing patterns, and grounding to clear study fatigue
        </p>
      </div>

      {/* AI CALM & MOOD COACH */}
      <section className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#D0D0D0]" />
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              AI Calm &amp; Study Mood Coach
            </h3>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Pick how you feel for a 2-minute reset plan
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {MOOD_CHIPS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMoodFeeling(m);
                if (m === 'Anxious' || m === 'Exam Nerves') handleSelectPattern('478');
                else if (m === 'Distracted' || m === 'Unmotivated') handleSelectPattern('focus');
                else handleSelectPattern('box');
              }}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-medium border whitespace-nowrap transition-colors ${
                moodFeeling === m
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setMoodAiBusy(true);
            try {
              const res = await runEcosystemAi({
                tool: 'mood_reset',
                input: `I am feeling ${moodFeeling}.${moodDetail.trim() ? ` Details: ${moodDetail.trim()}` : ''}`,
                context: `Student level: ${studentClass}`,
                offlineMode,
              });
              setMoodAiOutput(res.output);
              await awardXp(10);
            } catch (err) {
              setMoodAiOutput(err instanceof Error ? err.message : 'Unable to reach AI Calm Coach.');
            } finally {
              setMoodAiBusy(false);
            }
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            value={moodDetail}
            onChange={(e) => setMoodDetail(e.target.value)}
            placeholder="Optional: what is stressing or blocking you right now?"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
          />
          <button
            type="submit"
            disabled={moodAiBusy}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            {moodAiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {moodAiBusy ? 'Calming...' : 'Get AI Reset Plan'}
          </button>
        </form>

        {moodAiOutput && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
            {moodAiOutput}
          </div>
        )}
      </section>

      {/* AMBIENT CALM SOUNDSCAPES (Rain, White Noise, Cafe + Volume) */}
      <AmbientSoundscapeBar title="Calm Ambient Soundscapes" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Guided Breathing Visualizer */}
        <section className="lg:col-span-7 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-col items-center gap-6">
          <div className="flex flex-wrap justify-center gap-2">
            {PATTERNS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPattern(p.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                  patternId === p.id
                    ? 'bg-[#FFFFFF] text-[#000000] border-[#808080]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <p className="text-xs text-center text-[var(--text-secondary)] max-w-md">
            {pattern.description}
          </p>

          {/* Animated Breathing Circle */}
          <div className="relative w-52 h-52 flex items-center justify-center">
            <div
              className="absolute inset-4 rounded-full bg-[#222222] border-2 border-[#808080] transition-transform duration-1000 ease-in-out"
              style={{
                transform: `scale(${active ? currentPhase.scale : 0.95})`,
              }}
            />
            <div
              className="relative z-10 w-32 h-32 rounded-full bg-[var(--bg-canvas)] border border-[#292929] flex flex-col items-center justify-center shadow-lg transition-transform duration-1000 ease-in-out"
              style={{
                transform: `scale(${active ? 0.96 + (currentPhase.scale - 1) * 0.45 : 1})`,
              }}
            >
              <Wind className="w-5 h-5 text-[#D0D0D0] mb-1" />
              <span className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {active ? currentPhase.label : 'Ready'}
              </span>
              <span className="font-mono text-2xl font-bold text-[#D0D0D0] tabular-nums">
                {secLeft}s
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full max-w-xs">
            <button
              type="button"
              onClick={() => setActive((a) => !a)}
              className="flex-1 min-h-[46px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              {active ? 'Pause' : 'Start Breathing'}
            </button>
            <button
              type="button"
              aria-label="Reset breathing cycle"
              onClick={() => handleSelectPattern(patternId)}
              className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs font-mono text-[var(--text-muted)]">
            Completed cycles: {cycles} {cycles >= 2 ? '· +15 XP Calm Mind earned' : '(complete 2 cycles for +15 XP)'}
          </p>
        </section>

        {/* 5-4-3-2-1 Grounding + Micro Reset */}
        <section className="lg:col-span-5 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-5">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-[#D0D0D0]" />
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              5-4-3-2-1 Grounding Check
            </h3>
          </div>

          <div className="space-y-2">
            {GROUNDING_STEPS.map((step) => {
              const done = checkedGrounding.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleGround(step.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                    done
                      ? 'bg-[#181818] border-[#292929] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#D0D0D0] shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  )}
                  <span className="text-xs leading-snug">{step.prompt}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
            <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
              One calm intention for your next 25 minutes
            </label>
            <input
              value={resetNote}
              onChange={(e) => {
                setResetNote(e.target.value);
                setSavedCalm(false);
              }}
              placeholder="e.g. Finish 5 practice questions steadily without rushing"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
            />
            <button
              type="button"
              disabled={!resetNote.trim()}
              onClick={() => {
                setSavedCalm(true);
                awardXp(10);
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              {savedCalm ? 'Intention Locked — Ready to Focus (+10 XP)' : 'Set Calm Intention'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
