import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Flame,
  Layers,
  ShieldCheck,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { ViewportMode } from '../types/study';
import { AuthCardForm, SCARVEX_LOGO } from './AuthCardForm';
import { AuthGeometricBackdrop, AuthRippleButton } from './AuthMotionPrimitives';
import { AuthCreatorCredit, InstagramGlyph } from './BrandAttribution';
import { OFFICIAL_SOCIAL_PROFILES } from '../lib/brand';

export const ONBOARDING_STORAGE_KEY = 'scarvex_onboarding_completed_v1';

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

interface OnboardingSlideMeta {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  highlights: string[];
}

const SLIDES: OnboardingSlideMeta[] = [
  {
    id: 'welcome',
    shortLabel: 'Welcome',
    title: 'Welcome to SCARVEX EDU AI',
    subtitle:
      'Your minimal obsidian study studio. AI Tutor, flashcards, adaptive quizzes, and focus lock synced seamlessly across every screen.',
    highlights: [
      'Lightning-fast AI Tutor with voice, photo & PDF reasoning',
      'Seamless sync across phone, tablet, laptop & desktop',
      'Obsidian distraction-free interface built for deep study',
    ],
  },
  {
    id: 'study-smarter',
    shortLabel: 'Study Smarter',
    title: 'Study Smarter',
    subtitle:
      'Turn any textbook PDF, handwritten photo, or topic into clear step-by-step explanations, active-recall flashcards, and graded quizzes.',
    highlights: [
      'Instant AI Tutor answers calibrated to your class level',
      'One-tap spaced-repetition flashcard decks from notes & PDFs',
      'Adaptive quizzes with balanced options & mistake coaching',
    ],
  },
  {
    id: 'daily-mastery',
    shortLabel: 'Daily Mastery',
    title: 'Track Daily Mastery',
    subtitle:
      'Stay locked in with daily mastery rings, Pomodoro focus timers with distraction app lock, exam countdowns, and streak tracking.',
    highlights: [
      'Interactive daily goal rings for hours or lessons',
      'Timed Focus Lock with calming reset breaks & brain games',
      'Cross-device XP, streaks & offline-ready study packs',
    ],
  },
  {
    id: 'auth',
    shortLabel: 'Account',
    title: 'Sign In / Create Account',
    subtitle:
      'Sign in with Google, Apple, Mobile OTP, or Email to sync your workspace everywhere — or start immediately as a guest.',
    highlights: [
      'Encrypted cloud sync for notes, decks, quizzes & chats',
      'Instant resume on mobile, iPad, MacBook & desktop',
      'Full offline mode cache for studying anywhere',
    ],
  },
];

/* ============================================================================
   SLIDE 1 INTERACTIVE VISUAL — WELCOME TO SCARVEX EDU AI
   ============================================================================ */
function WelcomeVisual({ compact }: { compact: boolean }) {
  const [selectedNode, setSelectedNode] = useState<'tutor' | 'quiz' | 'focus'>('tutor');

  const nodeInfo: Record<
    'tutor' | 'quiz' | 'focus',
    { label: string; detail: string; metric: string }
  > = {
    tutor: {
      label: 'Lightning AI Tutor',
      detail: 'Sub-second step-by-step help via text, voice, PDF & photos',
      metric: '< 1s TTFT',
    },
    quiz: {
      label: 'Adaptive Quiz Engine',
      detail: 'Instant exam-grade quizzes & automated paper correction',
      metric: 'PDF + Photo',
    },
    focus: {
      label: 'Focus & App Lock',
      detail: 'Lock distractions during deep Pomodoro study blocks',
      metric: 'Deep Focus',
    },
  };

  return (
    <div
      className={`w-full rounded-3xl bg-[#181818] border border-white/10 relative overflow-hidden flex flex-col items-center justify-between ${
        compact ? 'p-4 gap-3' : 'p-7 lg:p-8 gap-6 min-h-[380px] lg:min-h-[430px]'
      }`}
    >
      {/* Subtle monochrome purple ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-[#181818] blur-3xl"
      />

      {/* Center Emblem & Orbit Rings */}
      <div
        className={`relative flex items-center justify-center ${
          compact ? 'h-[126px] w-full' : 'h-[195px] w-full'
        }`}
      >
        <div
          aria-hidden="true"
          className={`absolute rounded-full border border-white/8 ${
            compact ? 'w-[122px] h-[122px]' : 'w-[190px] h-[190px]'
          }`}
        />
        <div
          aria-hidden="true"
          className={`absolute rounded-full border border-[#292929] ${
            compact ? 'w-[92px] h-[92px]' : 'w-[140px] h-[140px]'
          }`}
        />
        <motion.div
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 p-1.5 rounded-3xl bg-[#111111] border border-white/30"
        >
          <img
            src={SCARVEX_LOGO}
            alt="SCARVEX EDU AI emblem"
            className={`${
              compact ? 'w-14 h-14 rounded-2xl' : 'w-20 h-20 rounded-2xl'
            } object-cover`}
          />
        </motion.div>
      </div>

      {/* Interactive Capability Switcher */}
      <div className="w-full space-y-2.5 relative z-10">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'tutor', label: 'AI Tutor', icon: Bot },
              { id: 'quiz', label: 'Quizzes', icon: BookOpen },
              { id: 'focus', label: 'Focus Lock', icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = selectedNode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedNode(item.id)}
                className={`min-h-[42px] px-2 rounded-xl border text-xs font-medium flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                  active
                    ? 'bg-[#222222] border-[#FFFFFF] text-white'
                    : 'bg-[#181818] border-white/8 text-[#A1A1AA] hover:text-white hover:border-white/20'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FFFFFF]' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={selectedNode}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="px-3.5 py-2.5 rounded-2xl bg-[#111111] border border-white/8 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 text-left">
              <p className="text-xs font-semibold text-white truncate">
                {nodeInfo[selectedNode].label}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                {nodeInfo[selectedNode].detail}
              </p>
            </div>
            <span className="text-[11px] font-mono text-[#FFFFFF] whitespace-nowrap shrink-0 tabular-nums">
              {nodeInfo[selectedNode].metric}
            </span>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ============================================================================
   SLIDE 2 INTERACTIVE VISUAL — STUDY SMARTER
   ============================================================================ */
function StudySmarterVisual({ compact }: { compact: boolean }) {
  const [tab, setTab] = useState<'tutor' | 'cards' | 'quiz'>('tutor');
  const [flipped, setFlipped] = useState(false);
  const [pickedOption, setPickedOption] = useState<number | null>(null);

  return (
    <div
      className={`w-full rounded-3xl bg-[#181818] border border-white/10 relative overflow-hidden flex flex-col justify-between ${
        compact ? 'p-4 gap-3' : 'p-6 lg:p-7 gap-5 min-h-[380px] lg:min-h-[430px]'
      }`}
    >
      {/* Interactive Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#111111] border border-white/8">
        {(
          [
            { id: 'tutor', label: 'AI Tutor', icon: Zap },
            { id: 'cards', label: 'Flashcards', icon: Layers },
            { id: 'quiz', label: 'Smart Quiz', icon: Sparkles },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                active ? 'bg-[#FFFFFF] text-[#000000]' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Interactive Stage */}
      <div className="flex-1 flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {tab === 'tutor' && (
            <motion.div
              key="tutor"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="space-y-2.5 text-left"
            >
              <div className="ml-auto max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-br-md bg-[#FFFFFF] text-[#000000] text-xs leading-relaxed">
                Explain Newton&apos;s Second Law simply with a quick example.
              </div>
              <div className="max-w-[92%] px-3.5 py-3 rounded-2xl rounded-bl-md bg-[#222222] border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#FFFFFF] font-medium">
                  <span>SCARVEX AI Tutor · Lightning</span>
                  <span className="font-mono text-[#A1A1AA]">0.4s</span>
                </div>
                <p className="text-xs text-[#FFFFFF] leading-relaxed">
                  Force equals mass times acceleration (<span className="font-mono text-white">F = m · a</span>).
                  Pushing an empty cart accelerates faster than a full cart with the same push.
                </p>
              </div>
            </motion.div>
          )}

          {tab === 'cards' && (
            <motion.div
              key="cards"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="space-y-2"
            >
              <button
                type="button"
                onClick={() => setFlipped((v) => !v)}
                className={`w-full rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                  flipped
                    ? 'bg-[#181818] border-[#FFFFFF]'
                    : 'bg-[#181818] border-white/10 hover:border-[#52525B]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-[#A1A1AA] mb-2">
                  <span>{flipped ? 'Answer · Spaced Repetition' : 'Card 1 / 12 · Biology'}</span>
                  <span className="text-[#FFFFFF] font-medium">Tap to flip</span>
                </div>
                <p className="text-sm font-semibold text-white leading-snug">
                  {flipped
                    ? 'ATP synthase uses the proton gradient across the inner mitochondrial membrane to synthesize ATP.'
                    : 'How does oxidative phosphorylation generate ATP inside mitochondria?'}
                </p>
              </button>
              <p className="text-[11px] text-[#A1A1AA] text-center">
                Tap card above to preview active recall
              </p>
            </motion.div>
          )}

          {tab === 'quiz' && (
            <motion.div
              key="quiz"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="space-y-2 text-left"
            >
              <p className="text-xs font-semibold text-white">
                Which data structure offers O(1) average lookup time?
              </p>
              <div className="grid grid-cols-2 gap-2">
                {['Linked List', 'Hash Table', 'Binary Tree', 'Queue'].map((opt, idx) => {
                  const isCorrect = idx === 1;
                  const isPicked = pickedOption === idx;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPickedOption(idx)}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium text-left flex items-center justify-between transition-colors ${
                        isPicked
                          ? isCorrect
                            ? 'bg-[#222222] border-[#FFFFFF] text-white'
                            : 'bg-[#181818] border-[#808080] text-[#FFFFFF]'
                          : 'bg-[#181818] border-white/10 text-[#D0D0D0] hover:border-white/25'
                      }`}
                    >
                      <span className="truncate">{opt}</span>
                      {isPicked && isCorrect && <Check className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {pickedOption !== null && (
                <p className="text-[11px] text-[#FFFFFF]">
                  {pickedOption === 1
                    ? 'Correct — Hash tables map keys directly to bucket indices in O(1).'
                    : 'Hint: Think about direct key-to-index hashing (Hash Table).'}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Quiet Footer Metadata */}
      <div className="flex items-center justify-between text-[11px] text-[#A1A1AA] border-t border-white/8 pt-2.5">
        <span>PDF · Photos · Voice · Notes</span>
        <span className="text-[#D0D0D0] font-medium">Interactive Preview</span>
      </div>
    </div>
  );
}

/* ============================================================================
   SLIDE 3 INTERACTIVE VISUAL — TRACK DAILY MASTERY
   ============================================================================ */
function DailyMasteryVisual({ compact }: { compact: boolean }) {
  const [goalPct, setGoalPct] = useState(74);
  const [focusLocked, setFocusLocked] = useState(true);

  const radius = compact ? 38 : 48;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - goalPct / 100);

  const weekData = [
    { day: 'M', h: 42 },
    { day: 'T', h: 64 },
    { day: 'W', h: 55 },
    { day: 'T', h: 82 },
    { day: 'F', h: 70 },
    { day: 'S', h: 90 },
    { day: 'S', h: Math.min(100, goalPct) },
  ];

  return (
    <div
      className={`w-full rounded-3xl bg-[#181818] border border-white/10 relative overflow-hidden flex flex-col justify-between ${
        compact ? 'p-4 gap-3' : 'p-6 lg:p-7 gap-5 min-h-[380px] lg:min-h-[430px]'
      }`}
    >
      {/* Top Row: Interactive Circular Mastery Ring + Quick Log */}
      <div className="flex items-center gap-4">
        <div className="relative shrink-0 flex items-center justify-center">
          <svg
            width={(radius + 8) * 2}
            height={(radius + 8) * 2}
            className="-rotate-90"
            aria-label={`Daily mastery progress ${goalPct}%`}
          >
            <circle
              cx={radius + 8}
              cy={radius + 8}
              r={radius}
              fill="none"
              stroke="rgba(255, 255, 255, 0.09)"
              strokeWidth="7"
            />
            <circle
              cx={radius + 8}
              cy={radius + 8}
              r={radius}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              style={{ transition: 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {goalPct}%
            </span>
            <span className="text-[10px] text-[#A1A1AA]">Daily Goal</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 text-left space-y-2">
          <div>
            <p className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#D0D0D0]" />
              <span>14-Day Study Streak</span>
            </p>
            <p className="text-[11px] text-[#A1A1AA] mt-0.5 tabular-nums">
              1,480 XP · Physics Exam in 12d
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGoalPct((p) => (p >= 100 ? 60 : Math.min(100, p + 13)))}
              className="min-h-[34px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {goalPct >= 100 ? 'Reset Demo' : '+ Log Session'}
            </button>
            <button
              type="button"
              onClick={() => setFocusLocked((v) => !v)}
              className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                focusLocked
                  ? 'bg-[#181818] border-[#808080] text-[#FFFFFF]'
                  : 'bg-[#181818] border-white/10 text-[#A1A1AA]'
              }`}
            >
              {focusLocked ? 'App Lock On' : 'App Lock Off'}
            </button>
          </div>
        </div>
      </div>

      {/* 7-Day Activity Bar Chart */}
      <div className="rounded-2xl bg-[#111111] border border-white/8 p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
          <span className="flex items-center gap-1.5 text-[#D0D0D0] font-medium">
            <Target className="w-3.5 h-3.5 text-[#D0D0D0]" />
            Weekly Consistency
          </span>
          <span className="font-mono tabular-nums text-[#A1A1AA]">16.5 hrs</span>
        </div>
        <div className={`grid grid-cols-7 gap-2 items-end ${compact ? 'h-[62px]' : 'h-[88px]'}`}>
          {weekData.map((bar, idx) => (
            <div key={idx} className="h-full flex flex-col items-center justify-end gap-1.5">
              <div className="w-full flex-1 flex items-end">
                <div
                  className={`w-full rounded-lg transition-all duration-300 ${
                    idx === 6 ? 'bg-[#FFFFFF]' : 'bg-white/15'
                  }`}
                  style={{ height: `${bar.h}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-[#A1A1AA]">{bar.day}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN RESPONSIVE INTERACTIVE ONBOARDING EXPERIENCE
   ============================================================================ */
interface OnboardingExperienceProps {
  viewport: ViewportMode;
  /** Starting slide index (0 = Welcome, 3 = Sign In / Create Account) */
  initialStep?: number;
  /** True when user is already signed in and revisiting onboarding from Settings */
  isRevisit?: boolean;
  /** Callback when onboarding is closed or finished during revisit */
  onCloseRevisit?: () => void;
}

export function OnboardingExperience({
  viewport,
  initialStep = 0,
  isRevisit = false,
  onCloseRevisit,
}: OnboardingExperienceProps) {
  const { profile, isGuest } = useStudy();
  const prefersReducedMotion = useReducedMotion();

  const [step, setStep] = useState<number>(Math.max(0, Math.min(SLIDES.length - 1, initialStep)));
  const [direction, setDirection] = useState<number>(1);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const currentSlide = SLIDES[step];
  const isLastStep = step === SLIDES.length - 1;
  const isMobile = viewport === 'mobile';

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIndex));
      if (clamped === step) return;
      setDirection(clamped > step ? 1 : -1);
      setStep(clamped);
    },
    [step],
  );

  const handleNext = useCallback(() => {
    if (step < SLIDES.length - 1) {
      goToStep(step + 1);
    } else if (isRevisit) {
      markOnboardingCompleted();
      onCloseRevisit?.();
    }
  }, [step, goToStep, isRevisit, onCloseRevisit]);

  const handlePrev = useCallback(() => {
    if (step > 0) {
      goToStep(step - 1);
    }
  }, [step, goToStep]);

  const handleSkip = useCallback(() => {
    markOnboardingCompleted();
    if (isRevisit) {
      onCloseRevisit?.();
    } else {
      goToStep(SLIDES.length - 1);
    }
  }, [isRevisit, onCloseRevisit, goToStep]);

  // Desktop keyboard navigation (Left / Right / Enter / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isFormInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isFormInput) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (step < SLIDES.length - 1) handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (step > 0) handlePrev();
      } else if (e.key === 'Escape' && isRevisit) {
        e.preventDefault();
        onCloseRevisit?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, handleNext, handlePrev, isRevisit, onCloseRevisit]);

  // Smooth touch swipe gestures for Android & iPhone / Tablets
  const onTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0 && step < SLIDES.length - 1) {
        handleNext();
      } else if (dx > 0 && step > 0) {
        handlePrev();
      }
    }
  };

  const slideVariants = {
    enter: (dir: number) => ({
      opacity: 0,
      x: prefersReducedMotion ? 0 : dir > 0 ? 28 : -28,
    }),
    center: {
      opacity: 1,
      x: 0,
    },
    exit: (dir: number) => ({
      opacity: 0,
      x: prefersReducedMotion ? 0 : dir > 0 ? -28 : 28,
    }),
  };

  const renderRightStage = (compact: boolean) => {
    if (step === 0) return <WelcomeVisual compact={compact} />;
    if (step === 1) return <StudySmarterVisual compact={compact} />;
    if (step === 2) return <DailyMasteryVisual compact={compact} />;

    // Step 4: Real Auth Card or Signed-In Completion Card (when revisiting from Settings)
    if (isRevisit) {
      return (
        <div
          className={`w-full rounded-3xl bg-[#181818] border border-white/10 shadow-2xl flex flex-col items-center text-center justify-center ${
            compact ? 'p-5 space-y-3.5' : 'p-8 space-y-5 min-h-[380px]'
          }`}
        >
          <div className="w-14 h-14 rounded-2xl bg-[#181818] border border-[#292929] flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-[#D0D0D0]" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg sm:text-xl font-bold text-white">
              You&apos;re all set, {profile?.displayName || 'Scholar'}
            </h3>
            <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-sm">
              {isGuest
                ? 'You are currently studying in Guest Mode. You can sign up anytime in Profile & Settings.'
                : `Signed in and syncing across devices · ${profile?.xp ?? 0} XP · ${profile?.streakDays ?? 1}-day streak.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              markOnboardingCompleted();
              onCloseRevisit?.();
            }}
            className="w-full max-w-xs min-h-[46px] px-5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Return to Workspace
          </button>
        </div>
      );
    }

    return (
      <AuthCardForm
        compact={compact}
        showBrandHeader={!compact}
        onAuthSuccess={markOnboardingCompleted}
      />
    );
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="SCARVEX EDU AI Onboarding"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="fixed inset-0 z-50 h-dvh w-full max-w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between pt-safe pb-safe select-none"
    >
      <AuthGeometricBackdrop />

      {/* Screen-reader live step announcement */}
      <div className="sr-only" aria-live="polite">
        Step {step + 1} of {SLIDES.length}: {currentSlide.title}
      </div>

      {/* ====================================================================
          TOP NAVIGATION BAR (Clean 3-zone header)
          ==================================================================== */}
      <header
        className={`relative z-10 shrink-0 w-full max-w-7xl mx-auto border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 ${
          isMobile ? 'h-12 px-4' : 'h-15 px-6 lg:px-10'
        }`}
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <img
            src={SCARVEX_LOGO}
            alt="SCARVEX EDU AI"
            className="w-7 h-7 rounded-lg object-cover border border-[var(--border-strong)]"
          />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            SCARVEX EDU AI
          </span>
        </div>

        {/* Tablet & Desktop Step Links */}
        {!isMobile && (
          <nav aria-label="Onboarding steps" className="hidden md:flex items-center gap-6">
            {SLIDES.map((s, idx) => {
              const active = idx === step;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={() => goToStep(idx)}
                  className={`text-xs font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] rounded-sm ${
                    active
                      ? 'text-[var(--text-primary)] border-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] border-transparent hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="font-mono mr-1.5 text-[11px] opacity-70">0{idx + 1}</span>
                  {s.shortLabel}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Primary Control: Skip / Close */}
        <div className="flex items-center gap-2 shrink-0">
          {isRevisit ? (
            <button
              type="button"
              onClick={() => {
                markOnboardingCompleted();
                onCloseRevisit?.();
              }}
              aria-label="Close onboarding tour"
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          ) : !isLastStep ? (
            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
            >
              Skip
            </button>
          ) : (
            <span className="text-xs font-mono text-[#A1A1AA] tabular-nums px-1">
              04 / 04
            </span>
          )}
        </div>
      </header>

      {/* ====================================================================
          MAIN CONTENT AREA — ADAPTIVE MOBILE / TABLET / DESKTOP / LARGE
          ==================================================================== */}
      {isMobile ? (
        /* MOBILE FIT-TO-SCREEN (ALLOW SCROLL SAFELY WHEN AUTH SIGNUP EXPANDS) */
        <main className="relative z-10 flex-1 min-h-0 w-full px-4 flex flex-col justify-between overflow-hidden">
          <div
            className={`flex-1 min-h-0 flex flex-col ${
              isLastStep
                ? 'overflow-y-auto no-scrollbar py-2 justify-start'
                : 'overflow-hidden justify-center'
            }`}
          >
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={currentSlide.id}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="w-full max-w-[420px] mx-auto my-auto flex flex-col justify-center gap-3.5"
              >
                {isLastStep ? (
                  <>
                    <div className="text-center space-y-0.5">
                      <h1 className="font-display text-xl font-bold tracking-tight text-white">
                        {currentSlide.title}
                      </h1>
                      <p className="text-xs text-[#A1A1AA]">
                        Sync your workspace across every device
                      </p>
                    </div>
                    {renderRightStage(true)}
                  </>
                ) : (
                  <>
                    {renderRightStage(true)}
                    <div className="text-center space-y-1.5 px-1">
                      <p className="text-[11px] font-mono text-[#FFFFFF] tabular-nums">
                        0{step + 1} / 0{SLIDES.length}
                      </p>
                      <h1 className="font-display text-2xl font-bold tracking-tight text-white leading-tight">
                        {currentSlide.title}
                      </h1>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed max-w-sm mx-auto">
                        {currentSlide.subtitle}
                      </p>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Mobile Thumb-Zone Navigation & Animated Progress Indicators */}
          <footer className="shrink-0 pt-2 pb-3 w-full max-w-[420px] mx-auto space-y-2.5">
            {/* Animated Step Progress Pills */}
            <div
              className="flex items-center justify-center gap-2"
              role="tablist"
              aria-label="Onboarding progress"
            >
              {SLIDES.map((s, idx) => {
                const active = idx === step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Go to step ${idx + 1}: ${s.title}`}
                    onClick={() => goToStep(idx)}
                    className="min-h-[28px] px-1 flex items-center justify-center focus-visible:outline-none"
                  >
                    <motion.span
                      layout
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className={`block h-1.5 rounded-full transition-colors ${
                        active ? 'w-7 bg-[#FFFFFF]' : 'w-2 bg-white/20 hover:bg-white/40'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Bottom Controls */}
            {!isLastStep ? (
              <div className="flex items-center gap-2.5">
                {step > 0 && (
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous step"
                    className="min-h-[46px] min-w-[48px] px-3.5 rounded-2xl bg-[#181818] hover:bg-[#222222] border border-white/10 text-[#FFFFFF] flex items-center justify-center transition-colors active:scale-97 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                )}
                <AuthRippleButton
                  type="button"
                  onClick={handleNext}
                  rippleColor="rgba(0, 0, 0, 0.18)"
                  className="flex-1 min-h-[46px] px-5 rounded-2xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-sm font-semibold flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span>{step === SLIDES.length - 2 ? 'Get Started' : 'Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </AuthRippleButton>
              </div>
            ) : (
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={handlePrev}
                  className="min-h-[36px] px-2 text-xs text-[#A1A1AA] hover:text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <span className="text-[11px] text-[#A1A1AA]">Swipe right to review</span>
              </div>
            )}
          </footer>
        </main>
      ) : (
        /* TABLET, LAPTOP, MACBOOK, DESKTOP & LARGE MONITOR SPLIT CANVAS */
        <main
          className={`relative z-10 flex-1 min-h-0 w-full max-w-7xl mx-auto px-6 lg:px-10 flex flex-col ${
            isLastStep ? 'overflow-y-auto no-scrollbar py-4 justify-start lg:justify-center' : 'justify-center overflow-hidden'
          }`}
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={currentSlide.id}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-12 gap-8 lg:gap-12 items-center w-full my-auto"
            >
              {/* Left Editorial Narrative Column */}
              <div className="col-span-12 md:col-span-5 lg:col-span-5 space-y-6 text-left">
                <div className="space-y-3">
                  <p className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                    0{step + 1} / 0{SLIDES.length} · {currentSlide.shortLabel}
                  </p>
                  <h1
                    className="font-display font-bold tracking-tight text-[var(--text-primary)] leading-[1.08]"
                    style={{ fontSize: 'clamp(1.95rem, 3.1vw, 3.15rem)' }}
                  >
                    {currentSlide.title}
                  </h1>
                  <p className="text-sm lg:text-base text-[var(--text-secondary)] leading-relaxed max-w-md">
                    {currentSlide.subtitle}
                  </p>
                </div>

                {/* Clean Unboxed Capability List */}
                <ul className="space-y-2.5 border-t border-[var(--border-hairline)] pt-5">
                  {currentSlide.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-xs lg:text-sm text-[var(--text-secondary)]">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--text-primary)] shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                {/* Desktop / Tablet Navigation Controls */}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={step === 0}
                    onClick={handlePrev}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>

                  {!isLastStep && (
                    <AuthRippleButton
                      type="button"
                      onClick={handleNext}
                      rippleColor="rgba(0, 0, 0, 0.18)"
                      className="min-h-[44px] px-6 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-sm font-semibold inline-flex items-center whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
                    >
                      <span>{step === SLIDES.length - 2 ? 'Continue to Account' : 'Next'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </AuthRippleButton>
                  )}
                </div>
              </div>

              {/* Right Interactive Visual / Auth Stage */}
              <div className="col-span-12 md:col-span-7 lg:col-span-7 flex items-center justify-center">
                <div className={`w-full ${isLastStep ? 'max-w-[440px]' : 'max-w-[560px]'}`}>
                  {renderRightStage(false)}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </main>
      )}

      {/* Tablet & Desktop Bottom Progress Footer */}
      {!isMobile && (
        <footer className="relative z-10 shrink-0 w-full max-w-7xl mx-auto px-6 lg:px-10 pb-6 flex items-center justify-between gap-4">
          <div
            className="flex items-center gap-2"
            role="tablist"
            aria-label="Onboarding progress"
          >
            {SLIDES.map((s, idx) => {
              const active = idx === step;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Step ${idx + 1}: ${s.title}`}
                  onClick={() => goToStep(idx)}
                  className="py-2 px-0.5 focus-visible:outline-none"
                >
                  <motion.span
                    layout
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className={`block h-1.5 rounded-full transition-colors ${
                      active ? 'w-10 bg-[#FFFFFF]' : 'w-3 bg-white/20 hover:bg-white/40'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-4">
            {!isLastStep && <AuthCreatorCredit showSocialButtons={false} />}
            <div className="flex items-center gap-1.5">
              <a
                href={OFFICIAL_SOCIAL_PROFILES.brand.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={OFFICIAL_SOCIAL_PROFILES.brand.ariaLabel}
                title={OFFICIAL_SOCIAL_PROFILES.brand.ctaLabel}
                className="w-7 h-7 rounded-lg bg-[#181818] border border-white/10 hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FFFFFF] flex items-center justify-center transition-colors"
              >
                <InstagramGlyph className="w-3.5 h-3.5" />
              </a>
              <a
                href={OFFICIAL_SOCIAL_PROFILES.founder.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={OFFICIAL_SOCIAL_PROFILES.founder.ariaLabel}
                title={OFFICIAL_SOCIAL_PROFILES.founder.ctaLabel}
                className="w-7 h-7 rounded-lg bg-[#181818] border border-white/10 hover:border-[#52525B] text-[#A1A1AA] hover:text-[#FFFFFF] flex items-center justify-center transition-colors"
              >
                <InstagramGlyph className="w-3.5 h-3.5" />
              </a>
            </div>
            <p className="text-xs text-[#A1A1AA] hidden lg:block">
              Use <span className="font-mono text-[#D0D0D0]">←</span> /{' '}
              <span className="font-mono text-[#D0D0D0]">→</span> keys or swipe to navigate
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
