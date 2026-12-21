import React, { useEffect } from 'react';
import { Award, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import { BadgeArtwork, RARITY_STYLES } from './BadgeArtwork';

interface BadgeUnlockModalProps {
  onViewCollection: () => void;
}

export function BadgeUnlockModal({ onViewCollection }: BadgeUnlockModalProps) {
  const { pendingBadgePopups, dismissBadgePopup } = useStudy();
  const prefersReduced = useReducedMotion();
  const activeBadge = pendingBadgePopups[0] ?? null;

  useEffect(() => {
    if (!activeBadge) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissBadgePopup();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeBadge, dismissBadgePopup]);

  const rarity = activeBadge ? RARITY_STYLES[activeBadge.rarity] : null;

  return (
    <AnimatePresence>
      {activeBadge && rarity && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Achievement unlocked: ${activeBadge.name}`}
          className="fixed inset-0 z-[90] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0.1 : 0.2 }}
            onClick={dismissBadgePopup}
            className="absolute inset-0 bg-black/75"
          />

          <motion.div
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.86, y: 18, filter: 'blur(6px)' }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
            }
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.92, y: 10, filter: 'blur(4px)' }
            }
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="relative z-10 w-full max-w-sm rounded-3xl bg-[#111111] border border-[#808080] p-6 text-center shadow-2xl overflow-hidden"
          >
            {/* Subtle Purple Radial Glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-[#222222] blur-3xl"
            />

            <button
              type="button"
              onClick={dismissBadgePopup}
              aria-label="Close achievement notification"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="relative z-10 flex flex-col items-center gap-3.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#222222] border border-[#292929] text-[11px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                <Sparkles className="w-3.5 h-3.5 text-[#D0D0D0]" />
                Achievement Unlocked
              </div>

              <motion.div
                initial={prefersReduced ? false : { scale: 0.72, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 280, damping: 18, delay: 0.06 }}
                className="my-1"
              >
                <BadgeArtwork badge={activeBadge} unlocked={true} size="lg" />
              </motion.div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${rarity.pillClass}`}
                  >
                    {activeBadge.rarity}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#222222] border border-[#292929] text-[#FFFFFF]">
                    +{activeBadge.xpReward} XP
                  </span>
                </div>

                <h3 className="font-display text-xl font-bold text-white tracking-tight">
                  {activeBadge.name}
                </h3>
                <p className="text-xs text-[#D0D0D0] leading-relaxed max-w-[280px] mx-auto">
                  {activeBadge.requirement}
                </p>
                <p className="text-[11px] text-[#A1A1AA] max-w-[280px] mx-auto">
                  {activeBadge.description}
                </p>
              </div>

              <div className="w-full grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    dismissBadgePopup();
                    onViewCollection();
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Award className="w-3.5 h-3.5 text-[#D0D0D0]" />
                  All Badges
                </button>
                <button
                  type="button"
                  onClick={dismissBadgePopup}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-xs font-semibold text-[#000000] transition-colors shadow-lg"
                >
                  {pendingBadgePopups.length > 1
                    ? `Next (${pendingBadgePopups.length - 1})`
                    : 'Continue'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
