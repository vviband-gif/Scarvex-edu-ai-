import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, GraduationCap, School } from 'lucide-react';
import type { AccountRole } from '../types/study';
import { AuthCardForm, SCARVEX_LOGO } from './AuthCardForm';
import {
  AuthGeometricBackdrop,
  AuthLogoReveal,
  AuthRippleButton,
} from './AuthMotionPrimitives';
import { AuthCreatorCredit } from './BrandAttribution';
import { markOnboardingCompleted } from './OnboardingExperience';
import { PublicSeoFooterLinks } from './seo/PublicSeoPages';

interface AuthScreenProps {
  onRevisitTour?: () => void;
}

export function AuthScreen({ onRevisitTour }: AuthScreenProps) {
  const [selectedPortal, setSelectedPortal] = useState<AccountRole | null>(null);
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden overflow-y-auto pt-safe pb-safe bg-transparent text-[var(--text)] flex items-center justify-center px-4 py-8">
      <AuthGeometricBackdrop />

      <AnimatePresence mode="wait">
        {selectedPortal === null ? (
          <motion.div
            key="portal-chooser"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-[720px] space-y-6"
          >
            {/* Brand Header */}
            <div className="flex flex-col items-center text-center space-y-2.5">
              <AuthLogoReveal
                logoSrc={SCARVEX_LOGO}
                role="student"
                showRoleBadge={false}
              />
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
                LEARN • PRACTICE • GROW
              </p>
              <h1 className="font-display text-2xl sm:text-[30px] font-semibold tracking-[-0.025em] text-[var(--text)]">
                Choose your workspace
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md">
                Dedicated environments for students and educators. Pick a portal to sign in or create an account.
              </p>
            </div>

            {/* Two Separate Portal Cards: Student Login vs Teacher Login */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Student Portal Card */}
              <motion.button
                type="button"
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: prefersReducedMotion ? 0 : 0.04, duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => setSelectedPortal('student')}
                className="group text-left scarvex-clay-glass hover:border-[var(--accent-border)] hover:-translate-y-0.5 active:scale-[0.99] p-5 flex flex-col justify-between gap-6 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-11 h-11 rounded-[14px] bg-[var(--accent-subtle)] border border-[var(--accent-border)] shadow-[var(--clay-pill-active-shadow)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5" strokeWidth={1.6} />
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)] bg-[var(--clay-input-bg)] border border-[var(--clay-border)] px-2.5 py-1 rounded-[8px]">
                      01 · Learner
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text)]">
                      Student Login
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      AI Tutor, 3D Science Labs, Smart Notes, Flashcards, Quiz Engine, Study Planner &amp; streaks.
                    </p>
                  </div>
                </div>

                <div className="studio-btn-primary w-full min-h-[42px] px-4 text-[13px] font-medium flex items-center justify-between gap-2">
                  <span>Continue as Student</span>
                  <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                </div>
              </motion.button>

              {/* Teacher Portal Card */}
              <motion.button
                type="button"
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: prefersReducedMotion ? 0 : 0.08, duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => setSelectedPortal('teacher')}
                className="group text-left scarvex-clay-glass hover:border-[var(--accent-border)] hover:-translate-y-0.5 active:scale-[0.99] p-5 flex flex-col justify-between gap-6 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-11 h-11 rounded-[14px] bg-[var(--clay-input-bg)] border border-[var(--clay-border)] shadow-[var(--clay-btn-sec-shadow)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <School className="w-5 h-5" strokeWidth={1.6} />
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)] bg-[var(--clay-input-bg)] border border-[var(--clay-border)] px-2.5 py-1 rounded-[8px]">
                      02 · Educator
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-[var(--text)]">
                      Teacher Login
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      Live Classrooms, Paper AI grading, lesson notebooks, quizzes &amp; interactive 3D demonstrations.
                    </p>
                  </div>
                </div>

                <div className="studio-btn-secondary w-full min-h-[40px] px-3.5 text-[13px] font-medium flex items-center justify-between gap-2">
                  <span>Continue as Teacher</span>
                  <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                </div>
              </motion.button>
            </div>

            {onRevisitTour && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={onRevisitTour}
                  className="text-xs text-[var(--text-dim)] hover:text-[var(--text)] transition-colors py-1"
                >
                  Open quick product tour
                </button>
              </div>
            )}

            <div className="pt-1">
              <AuthCreatorCredit compact={false} />
              <PublicSeoFooterLinks
                onNavigatePath={(target) => {
                  try {
                    window.history.pushState({}, '', target);
                    window.dispatchEvent(new PopStateEvent('popstate'));
                  } catch {
                    window.location.href = target;
                  }
                }}
              />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`portal-auth-${selectedPortal}`}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-[440px] space-y-3"
          >
            {/* Dedicated Portal Switch Top Bar */}
            <div className="flex items-center justify-between gap-2">
              <AuthRippleButton
                type="button"
                onClick={() => setSelectedPortal(null)}
                rippleColor="rgba(10, 122, 255, 0.14)"
                className="studio-btn-secondary min-h-[34px] px-3 text-xs font-medium inline-flex items-center"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span>All Portals</span>
              </AuthRippleButton>

              <AuthRippleButton
                type="button"
                onClick={() =>
                  setSelectedPortal(selectedPortal === 'student' ? 'teacher' : 'student')
                }
                rippleColor="rgba(10, 122, 255, 0.14)"
                className="studio-btn-secondary min-h-[34px] px-3 text-xs font-medium inline-flex items-center"
              >
                {selectedPortal === 'student' ? (
                  <>
                    <School className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                    <span>Teacher Login</span>
                  </>
                ) : (
                  <>
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                    <span>Student Login</span>
                  </>
                )}
              </AuthRippleButton>
            </div>

            <AuthCardForm
              compact={false}
              showBrandHeader={true}
              portalRole={selectedPortal}
              onPortalRoleChange={setSelectedPortal}
              showInlineRoleSwitcher={false}
              onAuthSuccess={markOnboardingCompleted}
              onRevisitTour={onRevisitTour}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
