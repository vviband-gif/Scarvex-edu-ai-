import React, { useState } from 'react';
import { Flame, Gift, Loader2, Sparkles, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';

export const StreakMilestoneToast: React.FC = () => {
  const { activeMilestoneToast, dismissMilestoneToast, claimStreakMilestone } = useStudy();
  const [claiming, setClaiming] = useState(false);
  const [claimedDone, setClaimedDone] = useState(false);

  if (!activeMilestoneToast) return null;

  const handleClaim = async () => {
    setClaiming(true);
    const ok = await claimStreakMilestone(activeMilestoneToast.days);
    setClaiming(false);
    if (ok) {
      setClaimedDone(true);
      setTimeout(() => {
        setClaimedDone(false);
        dismissMilestoneToast();
      }, 1400);
    }
  };

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[85] w-[calc(100vw-2rem)] max-w-sm animate-fade-in"
      role="status"
      aria-live="polite"
    >
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
        <button
          type="button"
          onClick={dismissMilestoneToast}
          className="absolute right-2.5 top-2.5 rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors"
          aria-label="Dismiss milestone notification"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3.5 pr-6">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--text-primary)] text-[var(--bg-canvas)] scarvex-streak-pulse">
            <Flame className="h-6 w-6 fill-current" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              <Sparkles className="h-3 w-3" />
              Streak Milestone Unlocked
            </div>
            <h4 className="mt-0.5 text-sm font-extrabold text-[var(--text-primary)]">
              {activeMilestoneToast.days}-Day Streak · {activeMilestoneToast.title}
            </h4>
            <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
              {claimedDone
                ? `+${activeMilestoneToast.xpBonus} Bonus XP added to your account!`
                : `Celebrate your consistency and claim +${activeMilestoneToast.xpBonus} Bonus XP now.`}
            </p>

            {!claimedDone && (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClaim}
                  disabled={claiming}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--text-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--bg-canvas)] hover:opacity-85 transition-opacity disabled:opacity-60"
                >
                  {claiming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Gift className="h-3.5 w-3.5" />
                  )}
                  Claim +{activeMilestoneToast.xpBonus} XP
                </button>
                <button
                  type="button"
                  onClick={dismissMilestoneToast}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FFFFFF]"
                >
                  Later
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
