import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Filter,
  Lock,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  BADGE_CATALOG,
  BADGE_CATEGORY_META,
  getLevelInfo,
  RARITY_ORDER,
} from '../lib/gamification';
import { BadgeCategory, BadgeRarity, NavSection } from '../types/study';
import { BadgeArtwork, RARITY_STYLES } from './BadgeArtwork';

interface AchievementsViewProps {
  onNavigate: (section: NavSection) => void;
}

const CATEGORIES: ('all' | BadgeCategory)[] = [
  'all',
  'learning',
  'quiz',
  'consistency',
  'special',
];

const RARITIES: ('all' | BadgeRarity)[] = [
  'all',
  'Common',
  'Uncommon',
  'Rare',
  'Epic',
  'Legendary',
];

export function AchievementsView({ onNavigate }: AchievementsViewProps) {
  const { profile, badgeProgress } = useStudy();

  const [categoryFilter, setCategoryFilter] = useState<'all' | BadgeCategory>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | BadgeRarity>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const levelInfo = useMemo(() => getLevelInfo(profile?.xp ?? 0), [profile?.xp]);

  const stats = useMemo(() => {
    const unlocked = badgeProgress.filter((b) => b.unlocked);
    const total = badgeProgress.length;
    const pct = total > 0 ? Math.round((unlocked.length / total) * 100) : 0;
    const totalBadgeXp = unlocked.reduce((sum, b) => sum + b.badge.xpReward, 0);
    const rarest = [...unlocked].sort(
      (a, b) => RARITY_ORDER[b.badge.rarity] - RARITY_ORDER[a.badge.rarity],
    )[0];
    const nextClosest = badgeProgress
      .filter((b) => !b.unlocked)
      .sort((a, b) => b.percent - a.percent)[0];

    return {
      unlockedCount: unlocked.length,
      total,
      pct,
      totalBadgeXp,
      rarest: rarest ?? null,
      nextClosest: nextClosest ?? null,
    };
  }, [badgeProgress]);

  const filteredBadges = useMemo(() => {
    return badgeProgress.filter((item) => {
      if (categoryFilter !== 'all' && item.badge.category !== categoryFilter) return false;
      if (rarityFilter !== 'all' && item.badge.rarity !== rarityFilter) return false;
      if (statusFilter === 'unlocked' && !item.unlocked) return false;
      if (statusFilter === 'locked' && item.unlocked) return false;
      return true;
    });
  }, [badgeProgress, categoryFilter, rarityFilter, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D0D0D0]">
            SCARVEX Achievement Hall
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
            Badges &amp; Achievements
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Earn metallic obsidian badges through real study sessions, high quiz accuracy, and daily consistency.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="min-h-[42px] px-4 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-md transition-colors"
        >
          <Trophy className="w-4 h-4" />
          Global Leaderboard
        </button>
      </div>

      {/* Achievement Statistics Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Collection Progress</span>
            <Award className="w-4 h-4 text-[#D0D0D0]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {stats.unlockedCount}/{stats.total}
            </span>
            <span className="text-xs font-mono text-[#D0D0D0] tabular-nums">
              {stats.pct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#FFFFFF] transition-all duration-500"
              style={{ width: `${stats.pct}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Level &amp; Badge XP</span>
            <Sparkles className="w-4 h-4 text-[#D0D0D0]" />
          </div>
          <p className="font-mono text-2xl font-bold text-[#D0D0D0] tabular-nums">
            +{stats.totalBadgeXp.toLocaleString()} XP
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Level {levelInfo.level} {levelInfo.title} · {(profile?.xp ?? 0).toLocaleString()} total XP
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center gap-3">
          {stats.rarest ? (
            <BadgeArtwork badge={stats.rarest.badge} unlocked={true} size="sm" />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
              <Award className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-[#D0D0D0] font-semibold">
              Rarest Badge
            </p>
            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {stats.rarest ? stats.rarest.badge.name : 'None unlocked yet'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {stats.rarest ? stats.rarest.badge.rarity : 'Complete your first task'}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Next Closest Badge
            </span>
            {stats.nextClosest && (
              <span className="font-mono text-[11px] text-[#D0D0D0] tabular-nums">
                {stats.nextClosest.percent}%
              </span>
            )}
          </div>
          {stats.nextClosest ? (
            <>
              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {stats.nextClosest.badge.name}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {stats.nextClosest.current}/{stats.nextClosest.target} · {stats.nextClosest.badge.requirement}
              </p>
            </>
          ) : (
            <p className="text-xs text-[#D0D0D0] font-medium">
              All {BADGE_CATALOG.length} badges unlocked!
            </p>
          )}
        </div>
      </section>

      {/* Filter Bar: Categories + Rarity + Status */}
      <section className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => {
            const count =
              cat === 'all'
                ? badgeProgress.length
                : badgeProgress.filter((b) => b.badge.category === cat).length;
            const earnedInCat =
              cat === 'all'
                ? stats.unlockedCount
                : badgeProgress.filter((b) => b.badge.category === cat && b.unlocked).length;
            const active = categoryFilter === cat;

            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#000000] shadow-sm'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{cat === 'all' ? 'All Categories' : BADGE_CATEGORY_META[cat].label}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  {earnedInCat}/{count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)] mr-1" />
            {RARITIES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRarityFilter(r)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  rarityFilter === r
                    ? 'bg-[#222222] border-[#FFFFFF] text-[#FFFFFF]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r === 'all' ? 'All Rarities' : r}
              </button>
            ))}
          </div>

          <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
            {(
              [
                ['all', 'All'],
                ['unlocked', 'Unlocked'],
                ['locked', 'In Progress'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  statusFilter === id
                    ? 'bg-[#FFFFFF] text-[#000000]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Badge Cards Grid */}
      {filteredBadges.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center space-y-2">
          <Award className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No badges match your active filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setRarityFilter('all');
              setStatusFilter('all');
            }}
            className="text-xs font-semibold text-[#D0D0D0] hover:underline"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBadges.map((item, idx) => {
            const { badge, unlocked, unlockedAtMs, current, target, percent } = item;
            const rarityStyle = RARITY_STYLES[badge.rarity];

            return (
              <motion.article
                key={badge.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.025, 0.25) }}
                className={`relative p-5 rounded-2xl border flex flex-col justify-between gap-4 overflow-hidden transition-all ${
                  unlocked
                    ? 'bg-[var(--bg-surface)] border-[#808080] shadow-lg'
                    : 'bg-[var(--bg-surface)]/70 border-[var(--border-hairline)]'
                }`}
              >
                {unlocked && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full bg-[#181818] blur-2xl"
                  />
                )}

                <div className="relative z-10 flex items-start gap-4">
                  <BadgeArtwork badge={badge} unlocked={unlocked} size="md" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${rarityStyle.pillClass}`}
                      >
                        {badge.rarity}
                      </span>
                      <span className="text-[10px] font-mono text-[#D0D0D0] font-semibold">
                        +{badge.xpReward} XP
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)] leading-snug">
                      {badge.name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      {badge.description}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 space-y-2 pt-3 border-t border-[var(--border-hairline)]">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--text-secondary)] font-medium truncate">
                      {badge.requirement}
                    </span>
                    <span className="font-mono text-[var(--text-primary)] tabular-nums shrink-0">
                      {current}/{target}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        unlocked
                          ? 'bg-[#181818]'
                          : 'bg-[#222222]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="capitalize text-[var(--text-muted)]">
                      {BADGE_CATEGORY_META[badge.category].label} Badge
                    </span>
                    {unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[#D0D0D0] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {unlockedAtMs
                          ? `Unlocked ${new Date(unlockedAtMs).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}`
                          : 'Unlocked'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <Lock className="w-3 h-3" />
                        {percent}% complete
                      </span>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
