import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Calendar, Check, Flame, Gift, Sparkles, Trophy } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  buildStreakHeatmap,
  HeatmapCell,
  STREAK_MILESTONES,
} from '../lib/gamification';

interface StreakTrackerCardProps {
  compact?: boolean;
  onOpenAchievements?: () => void;
}

const HEATMAP_COLORS: Record<HeatmapCell['level'], string> = {
  0: 'bg-[var(--heat-0)] border-[var(--border)]',
  1: 'bg-[var(--heat-1)] border-transparent',
  2: 'bg-[var(--heat-2)] border-transparent',
  3: 'bg-[var(--heat-3)] border-transparent',
  4: 'bg-[var(--heat-4)] border-transparent',
};

export function StreakTrackerCard({
  compact = false,
  onOpenAchievements,
}: StreakTrackerCardProps) {
  const { profile, streakHistory, claimStreakMilestone } = useStudy();
  const prefersReduced = useReducedMotion();
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);
  const [claimingDays, setClaimingDays] = useState<number | null>(null);
  const [milestoneBurst, setMilestoneBurst] = useState(false);

  const currentStreak = Math.max(0, profile?.streakDays ?? 1);
  const longestStreak = Math.max(currentStreak, profile?.longestStreak ?? currentStreak);
  const claimedSet = useMemo(
    () => new Set(profile?.claimedStreakMilestones ?? []),
    [profile?.claimedStreakMilestones],
  );

  const unlockedMilestones = useMemo(
    () => STREAK_MILESTONES.filter((m) => longestStreak >= m.days),
    [longestStreak],
  );
  const unclaimedMilestones = useMemo(
    () => unlockedMilestones.filter((m) => !claimedSet.has(m.days)),
    [unlockedMilestones, claimedSet],
  );
  const hasUnlockedMilestone = unlockedMilestones.length > 0;
  const hasUnclaimedMilestone = unclaimedMilestones.length > 0;

  const prevUnlockedCountRef = useRef<number>(unlockedMilestones.length);
  useEffect(() => {
    if (unlockedMilestones.length > prevUnlockedCountRef.current) {
      setMilestoneBurst(true);
      const t = window.setTimeout(() => setMilestoneBurst(false), 1800);
      prevUnlockedCountRef.current = unlockedMilestones.length;
      return () => window.clearTimeout(t);
    }
    prevUnlockedCountRef.current = unlockedMilestones.length;
  }, [unlockedMilestones.length]);

  const weeksToShow = compact ? 8 : 12;
  const columns = useMemo(
    () => buildStreakHeatmap(streakHistory, weeksToShow),
    [streakHistory, weeksToShow],
  );

  const activeDaysCount = useMemo(
    () =>
      columns
        .flat()
        .filter((cell) => cell.activitiesCount > 0 || cell.xpEarned > 0).length,
    [columns],
  );

  const nextMilestone = useMemo(
    () => STREAK_MILESTONES.find((m) => longestStreak < m.days) ?? STREAK_MILESTONES[STREAK_MILESTONES.length - 1],
    [longestStreak],
  );

  const handleClaim = async (days: number) => {
    setClaimingDays(days);
    try {
      const ok = await claimStreakMilestone(days);
      if (ok) {
        setMilestoneBurst(true);
        window.setTimeout(() => setMilestoneBurst(false), 1500);
      }
    } finally {
      setClaimingDays(null);
    }
  };

  return (
    <section
      aria-label="Study Streak Tracker & Calendar Heatmap"
      className="p-5 sm:p-6 rounded-[10px] bg-[var(--card)] border border-[var(--border)] space-y-5"
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-[6px] bg-[var(--surface)] border text-[var(--text)] flex items-center justify-center shrink-0 ${
              hasUnclaimedMilestone
                ? 'border-[var(--accent)]'
                : 'border-[var(--border)]'
            }`}
          >
            <Flame className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[var(--text)]">
                Study Streak Tracker
              </h3>
              <span
                title={
                  hasUnclaimedMilestone
                    ? `${unclaimedMilestones.length} streak milestone reward${unclaimedMilestones.length > 1 ? 's' : ''} ready to claim`
                    : hasUnlockedMilestone
                      ? `${unlockedMilestones.length} streak milestone${unlockedMilestones.length > 1 ? 's' : ''} unlocked`
                      : `${currentStreak}-day study streak`
                }
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[10px] font-mono font-medium border ${
                  hasUnclaimedMilestone
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)] border-[var(--accent-border)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
                }`}
              >
                {hasUnclaimedMilestone && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                )}
                <span className="tabular-nums">{currentStreak}d active</span>
                {hasUnclaimedMilestone && (
                  <span className="uppercase tracking-wider">
                    · {unclaimedMilestones.length} ready
                  </span>
                )}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
              Daily consistency heatmap · Best streak: {longestStreak}d
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-xs">
            <span className="text-[var(--text-muted)]">Active ({weeksToShow}w): </span>
            <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
              {activeDaysCount}
            </span>
          </div>
          {onOpenAchievements && (
            <button
              type="button"
              onClick={onOpenAchievements}
              className="studio-btn-secondary min-h-[32px] px-3 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Award className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
              Badges
            </button>
          )}
        </div>
      </div>

      {/* Interactive Calendar Heatmap */}
      <div className="p-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <Calendar className="w-3.5 h-3.5 text-[var(--text-dim)]" strokeWidth={1.5} />
            <span>Last {weeksToShow * 7} Days Activity</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--text-dim)]">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={`w-2.5 h-2.5 rounded-[3px] border ${HEATMAP_COLORS[lvl]}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1.5 min-w-full justify-between">
            {columns.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1.5">
                {week.map((cell) => {
                  const isSelected = selectedCell?.date === cell.date;
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onMouseEnter={() => setSelectedCell(cell)}
                      onFocus={() => setSelectedCell(cell)}
                      onClick={() => setSelectedCell(cell)}
                      aria-label={`${cell.label}: ${cell.activitiesCount} activities, ${cell.xpEarned} XP`}
                      className={`w-4 h-4 sm:w-[17px] sm:h-[17px] rounded-[3px] border transition-colors focus:outline-none ${
                        HEATMAP_COLORS[cell.level]
                      } ${
                        cell.isToday
                          ? 'ring-1 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]'
                          : ''
                      } ${isSelected ? 'ring-1 ring-[var(--text)]' : ''}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Selected Day Detail Bar */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--border)] text-[11px] flex-wrap">
          {selectedCell ? (
            <>
              <span className="font-medium text-[var(--text)]">
                {selectedCell.label}
                {selectedCell.isToday ? ' (Today)' : ''}
              </span>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {selectedCell.activitiesCount} activities · {selectedCell.minutesStudied}m ·{' '}
                <strong className="text-[var(--accent)]">+{selectedCell.xpEarned} XP</strong>
              </span>
            </>
          ) : (
            <>
              <span className="text-[var(--text-dim)]">
                Hover or tap any day square to inspect activity
              </span>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                Next milestone: {nextMilestone.days}d ({Math.max(0, nextMilestone.days - longestStreak)}d left)
              </span>
            </>
          )}
        </div>
      </div>

      {/* Milestone Rewards Rail */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text)]">
            <Gift className="w-3.5 h-3.5 text-[var(--text-dim)]" strokeWidth={1.5} />
            <span>Streak Milestones</span>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-dim)]">
            Bonus XP
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {STREAK_MILESTONES.map((m, idx) => {
            const reached = longestStreak >= m.days;
            const claimed = claimedSet.has(m.days);
            const pct = Math.min(100, Math.round((longestStreak / m.days) * 100));

            return (
              <motion.div
                key={m.days}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: prefersReduced ? 0 : 0.16,
                  delay: prefersReduced ? 0 : idx * 0.03,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`p-3 rounded-[8px] border flex flex-col justify-between gap-2 transition-colors ${
                  claimed
                    ? 'bg-[var(--surface)] border-[var(--border)]'
                    : reached
                      ? 'bg-[var(--card-hover)] border-[var(--accent-border)]'
                      : 'bg-[var(--surface)] border-[var(--border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-semibold text-[var(--text)] tabular-nums">
                    {m.days}d
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                    +{m.xpBonus} XP
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-medium text-[var(--text)] truncate">
                      {m.title}
                    </p>
                    <span className="text-[9.5px] font-mono text-[var(--text-dim)] tabular-nums shrink-0">
                      {pct}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${m.title} streak milestone progress`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 h-1 w-full rounded-[2px] bg-[var(--border)] overflow-hidden"
                  >
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-[2px] transition-[width] duration-300 ${
                        reached ? 'bg-[var(--accent)]' : 'bg-[var(--text-dim)]'
                      }`}
                    />
                  </div>
                </div>

                {claimed ? (
                  <div className="h-7 rounded-[6px] border border-[var(--border)] text-[var(--text-muted)] text-[10px] font-medium inline-flex items-center justify-center gap-1">
                    <Check className="w-3 h-3" strokeWidth={1.5} />
                    Claimed
                  </div>
                ) : reached ? (
                  <button
                    type="button"
                    disabled={claimingDays === m.days}
                    onClick={() => handleClaim(m.days)}
                    className="studio-btn-primary h-7 text-[10px] font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" strokeWidth={1.5} />
                    {claimingDays === m.days ? 'Claiming...' : 'Claim XP'}
                  </button>
                ) : (
                  <div className="h-7 rounded-[6px] border border-[var(--border)] text-[var(--text-dim)] text-[10px] font-mono inline-flex items-center justify-center gap-1 tabular-nums">
                    <Trophy className="w-3 h-3 opacity-60" strokeWidth={1.5} />
                    {longestStreak}/{m.days}d
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
