import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Crown,
  Flame,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import {
  BADGE_BY_ID,
  getCurrentMonthKey,
  getCurrentWeekKey,
  getInitials,
  getLevelInfo,
  rankLeaderboardEntries,
} from '../lib/gamification';
import { LeaderboardTimeframe, NavSection } from '../types/study';
import { BadgeArtwork } from './BadgeArtwork';
import { UserAvatar } from './UserAvatar';

interface LeaderboardViewProps {
  onNavigate: (section: NavSection) => void;
}

const TIMEFRAME_TABS: {
  id: LeaderboardTimeframe;
  label: string;
  subtitle: string;
}[] = [
  { id: 'global', label: 'Global Rankings', subtitle: 'All-time verified XP' },
  { id: 'weekly', label: 'Weekly Rankings', subtitle: `Week ${getCurrentWeekKey()}` },
  { id: 'monthly', label: 'Monthly Rankings', subtitle: `Month ${getCurrentMonthKey()}` },
  { id: 'top', label: 'Top Learners', subtitle: 'Elite podium & leaders' },
];

export function LeaderboardView({ onNavigate }: LeaderboardViewProps) {
  const {
    profile,
    avatarUrl,
    activeUid,
    isGuest,
    offlineMode,
    leaderboard,
    leaderboardLoading,
    leaderboardError,
    leaderboardUsingCache,
    leaderboardHasMore,
    refreshLeaderboard,
    loadMoreLeaderboard,
    badgeProgress,
  } = useStudy();

  const [timeframe, setTimeframe] = useState<LeaderboardTimeframe>('global');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRules, setShowRules] = useState(false);

  // Fetch fresh real Firestore rankings on mount when signed in & online
  useEffect(() => {
    if (!isGuest && !offlineMode) {
      refreshLeaderboard();
    }
  }, [isGuest, offlineMode, refreshLeaderboard]);

  const myUnlockedCount = useMemo(
    () => badgeProgress.filter((b) => b.unlocked).length,
    [badgeProgress],
  );

  const liveLeaderboard = useMemo(() => {
    if (!profile || !activeUid || isGuest) return leaderboard;
    const currentWeek = getCurrentWeekKey();
    const currentMonth = getCurrentMonthKey();
    let found = false;
    const merged = leaderboard.map((entry) => {
      if (entry.userId !== activeUid) return entry;
      found = true;
      return {
        ...entry,
        displayName: profile.displayName || entry.displayName,
        avatarUrl: avatarUrl || entry.avatarUrl || '',
        xp: Math.max(entry.xp, profile.xp),
        weeklyXp:
          profile.weekKey === currentWeek
            ? Math.max(entry.weeklyXp ?? 0, profile.weeklyXp ?? 0)
            : entry.weeklyXp ?? 0,
        monthlyXp:
          profile.monthKey === currentMonth
            ? Math.max(entry.monthlyXp ?? 0, profile.monthlyXp ?? 0)
            : entry.monthlyXp ?? 0,
        weekKey: currentWeek,
        monthKey: currentMonth,
        level: getLevelInfo(Math.max(entry.xp, profile.xp)).level,
        badgeCount: Math.max(entry.badgeCount ?? 0, myUnlockedCount),
        streakDays: Math.max(entry.streakDays ?? 0, profile.streakDays ?? 1),
      };
    });
    if (found) return merged;
    return [
      ...merged,
      {
        userId: activeUid,
        displayName: profile.displayName || 'Scholar',
        avatarUrl: avatarUrl || '',
        xp: profile.xp,
        weeklyXp: profile.weekKey === currentWeek ? profile.weeklyXp ?? 0 : 0,
        monthlyXp: profile.monthKey === currentMonth ? profile.monthlyXp ?? 0 : 0,
        weekKey: currentWeek,
        monthKey: currentMonth,
        level: getLevelInfo(profile.xp).level,
        badgeCount: myUnlockedCount,
        latestBadgeId: badgeProgress.find((b) => b.unlocked)?.badge.id ?? '',
        streakDays: profile.streakDays ?? 1,
        gamesWon: profile.gamesWon ?? 0,
        bestQuizScore: profile.bestQuizScore ?? 0,
        quizzesCompleted: profile.quizzesCompleted ?? 0,
        activitiesCompleted: profile.activitiesCompleted ?? 0,
        updatedAtMs: Date.now(),
      },
    ];
  }, [leaderboard, profile, avatarUrl, activeUid, isGuest, myUnlockedCount, badgeProgress]);

  const rankedAll = useMemo(
    () => rankLeaderboardEntries(liveLeaderboard, timeframe),
    [liveLeaderboard, timeframe],
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = timeframe === 'top' ? rankedAll.slice(0, 25) : rankedAll;
    if (!q) return base;
    return base.filter((entry) => entry.displayName.toLowerCase().includes(q));
  }, [rankedAll, timeframe, searchQuery]);

  const myRankedEntry = useMemo(
    () => rankedAll.find((e) => e.userId === activeUid) ?? null,
    [rankedAll, activeUid],
  );

  const nextRankAbove = useMemo(() => {
    if (!myRankedEntry || myRankedEntry.rank <= 1) return null;
    return rankedAll[myRankedEntry.rank - 2] ?? null;
  }, [rankedAll, myRankedEntry]);

  const myLevel = useMemo(() => getLevelInfo(profile?.xp ?? 0), [profile?.xp]);
  const topThree = useMemo(() => rankedAll.slice(0, 3), [rankedAll]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D0D0D0]">
            SCARVEX Live Rankings
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] leading-tight">
            Global Leaderboard
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Verified SCARVEX learners ranked by live validated XP.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Info className="w-3.5 h-3.5 text-[#D0D0D0] shrink-0" />
            Ranking Rules
          </button>
          <button
            type="button"
            disabled={leaderboardLoading || isGuest || offlineMode}
            onClick={() => refreshLeaderboard()}
            className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D0D0D0] shrink-0 ${leaderboardLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="h-9 px-3.5 rounded-xl bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            My Badges
          </button>
        </div>
      </div>

      {/* Transparent Scoring & Tie-Breaking Rules Panel */}
      {showRules && (
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[#292929] text-xs text-[var(--text-secondary)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-primary)]">
              Fair Ranking &amp; Anti-Duplicate XP System
            </span>
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p>
            Every XP reward is server-validated and deduplicated by unique activity key. Weekly rankings automatically reset each ISO week ({getCurrentWeekKey()}) and monthly rankings reset each calendar month ({getCurrentMonthKey()}).
          </p>
          <p className="text-[var(--text-muted)]">
            <strong className="text-[var(--text-primary)]">Tie-breaking order:</strong> Period XP → Best Quiz Score → Active Streak Days → Completed Quizzes → Total XP. Private user data (such as email) is never exposed on the leaderboard.
          </p>
        </div>
      )}

      {/* Personal Ranking Card */}
      <section
        aria-label="Personal Ranking"
        className="p-5 rounded-2xl bg-[#181818] border border-[#808080] flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#FFFFFF] text-[#000000] font-mono text-lg font-bold flex items-center justify-center shrink-0 shadow-lg">
            {myRankedEntry ? `#${myRankedEntry.rank}` : '—'}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[#222222] text-[#FFFFFF] border border-[#292929]">
                Your Ranking
              </span>
              <span className="text-xs font-mono text-[var(--text-muted)]">
                Level {myLevel.level} · {myLevel.title}
              </span>
            </div>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] truncate mt-0.5">
              {profile?.displayName || 'Scholar'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {nextRankAbove
                ? `${Math.max(1, nextRankAbove.displayXp - (myRankedEntry?.displayXp ?? 0)).toLocaleString()} XP behind #${nextRankAbove.rank} (${nextRankAbove.displayName})`
                : myRankedEntry?.rank === 1
                  ? 'You are currently #1 on this leaderboard!'
                  : isGuest
                    ? 'Sign in with an account to appear on the live Global Leaderboard.'
                    : 'Complete a quiz, flashcard session, or focus sprint to climb the ranks.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
            <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              {timeframe === 'weekly' ? 'Weekly XP' : timeframe === 'monthly' ? 'Monthly XP' : 'Total XP'}
            </p>
            <p className="font-mono text-base font-bold text-[#D0D0D0] tabular-nums">
              {(myRankedEntry?.displayXp ?? profile?.xp ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
            <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Badges</p>
            <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
              {myUnlockedCount}
            </p>
          </div>
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-center">
            <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Streak</p>
            <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
              {profile?.streakDays ?? 1}d
            </p>
          </div>
        </div>
      </section>

      {/* Timeframe Tabs & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {TIMEFRAME_TABS.map((tab) => {
            const active = timeframe === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTimeframe(tab.id)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#FFFFFF] border-[#FFFFFF] text-[#000000] shadow-sm'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 px-3.5 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[#FFFFFF] w-full lg:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search learners by name..."
            aria-label="Search learners by display name"
            className="flex-1 h-full py-0 bg-transparent text-xs leading-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top 3 Metallic Podium (shown when not searching and real learners exist) */}
      {!searchQuery.trim() && topThree.length > 0 && (
        <section
          aria-label="Top 3 Learners Podium"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
        >
          {topThree.map((entry, idx) => {
            const isMe = entry.userId === activeUid;
            const latestBadge = entry.latestBadgeId ? BADGE_BY_ID[entry.latestBadgeId] : null;
            const podiumAccent =
              idx === 0
                ? 'border-[#FFFFFF] bg-[#181818]'
                : idx === 1
                  ? 'border-[#808080]/40 bg-[#181818]'
                  : 'border-[#292929] bg-[#181818]';

            return (
              <motion.div
                key={entry.userId}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.05 }}
                className={`p-5 rounded-2xl border flex flex-col items-center text-center gap-3 ${podiumAccent}`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold ${
                      idx === 0
                        ? 'bg-[#FFFFFF] text-[#000000]'
                        : idx === 1
                          ? 'bg-[#181818]/15 text-[#FFFFFF]'
                          : 'bg-[#222222] text-[#FFFFFF]'
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  {idx === 0 && <Crown className="w-4 h-4 text-[#D0D0D0]" />}
                </div>

                <div className="relative">
                  <UserAvatar
                    src={entry.avatarUrl}
                    name={entry.displayName}
                    size="lg"
                    shape="circle"
                    className="border-2 border-[#808080]"
                  />
                  {latestBadge && (
                    <div className="absolute -bottom-1.5 -right-1.5">
                      <BadgeArtwork badge={latestBadge} unlocked={true} size="xs" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 w-full">
                  <h4 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                    {entry.displayName} {isMe && <span className="text-[#D0D0D0]">(You)</span>}
                  </h4>
                  <p className="font-mono text-lg font-bold text-[#D0D0D0] tabular-nums mt-0.5">
                    {entry.displayXp.toLocaleString()} XP
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums mt-1">
                    Lv.{entry.computedLevel} · {entry.computedBadgeCount} badges · {entry.streakDays}d streak
                  </p>
                </div>
              </motion.div>
            );
          })}
        </section>
      )}

      {/* Calm Cached Fallback Notice */}
      {leaderboardUsingCache && !leaderboardError && (
        <div className="p-3.5 rounded-2xl bg-[#181818] border border-[#292929] text-xs text-[var(--text-secondary)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#D0D0D0] shrink-0" />
            <span>Showing your latest verified rankings snapshot while live sync reconnects.</span>
          </div>
          <button
            type="button"
            disabled={leaderboardLoading}
            onClick={() => refreshLeaderboard()}
            className="px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#222222] text-[#FFFFFF] font-semibold whitespace-nowrap"
          >
            Sync Now
          </button>
        </div>
      )}

      {/* Error State */}
      {leaderboardError && (
        <div className="p-4 rounded-2xl bg-[#181818] border border-[#292929] text-xs text-[#FFFFFF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{leaderboardError}</span>
          </div>
          <button
            type="button"
            onClick={() => refreshLeaderboard()}
            className="px-3 py-1.5 rounded-lg bg-[#222222] hover:bg-[#222222] font-semibold whitespace-nowrap"
          >
            Refresh
          </button>
        </div>
      )}

      {/* Rankings Table / Cards */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#D0D0D0]" />
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {TIMEFRAME_TABS.find((t) => t.id === timeframe)?.label}
            </h3>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              ({filteredList.length} ranked)
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            {TIMEFRAME_TABS.find((t) => t.id === timeframe)?.subtitle}
          </span>
        </div>

        {leaderboardLoading && filteredList.length === 0 ? (
          <div className="divide-y divide-[var(--border-hairline)]" aria-label="Loading rankings">
            {[0, 1, 2, 3, 4].map((skeletonIdx) => (
              <div
                key={skeletonIdx}
                className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 animate-pulse"
              >
                <div className="flex items-center gap-3 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-[var(--bg-elevated)]" />
                  <div className="w-9 h-9 rounded-full bg-[var(--bg-elevated)]" />
                  <div className="space-y-2 flex-1 max-w-xs">
                    <div className="h-3.5 w-36 rounded bg-[var(--bg-elevated)]" />
                    <div className="h-2.5 w-48 rounded bg-[var(--bg-elevated)]/70" />
                  </div>
                </div>
                <div className="h-5 w-20 rounded bg-[var(--bg-elevated)]" />
              </div>
            ))}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-12 px-5 text-center space-y-2.5">
            <Trophy className="w-9 h-9 text-[#D0D0D0] mx-auto" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {searchQuery.trim()
                ? `No learners found matching "${searchQuery.trim()}"`
                : isGuest
                  ? 'Sign in to view & join the live Global Leaderboard'
                  : 'No ranked learners yet'}
            </p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              {searchQuery.trim()
                ? 'Try searching with a different display name.'
                : 'SCARVEX never uses bots or fake scores. Complete a quiz, study session, or focus sprint to set the first verified score!'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {filteredList.map((entry) => {
              const isMe = entry.userId === activeUid;
              const topBadge = entry.latestBadgeId ? BADGE_BY_ID[entry.latestBadgeId] : null;
              return (
                <div
                  key={entry.userId}
                  className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isMe ? 'bg-[#181818]' : 'hover:bg-[var(--bg-elevated)]/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Rank Number */}
                    <span
                      className={`w-8 h-8 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                        entry.rank === 1
                          ? 'bg-[#FFFFFF] text-[#000000] shadow-sm'
                          : entry.rank === 2
                            ? 'bg-[#181818]/20 text-[#FFFFFF] border border-[#D0D0D0]/35'
                            : entry.rank === 3
                              ? 'bg-[#222222] text-[#FFFFFF] border border-[#292929]'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border border-[var(--border-hairline)]'
                      }`}
                    >
                      {entry.rank}
                    </span>

                    {/* Avatar */}
                    <UserAvatar
                      src={entry.avatarUrl}
                      name={entry.displayName}
                      size="md"
                      shape="circle"
                    />

                    {/* Display Name + Level + Badges + Streak */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {entry.displayName}
                        </p>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#222222] text-[#FFFFFF] text-[10px] font-semibold shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 text-[11px] text-[var(--text-muted)] font-mono tabular-nums flex-wrap mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#D0D0D0]" />
                          Lv.{entry.computedLevel}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Award className="w-3 h-3 text-[#D0D0D0]" />
                          {entry.computedBadgeCount} badges
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3 h-3 text-[#D0D0D0]" />
                          {entry.streakDays}d
                        </span>
                        {entry.bestQuizScore > 0 && (
                          <span className="hidden sm:inline">
                            Best quiz {entry.bestQuizScore}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Latest Badge + XP */}
                  <div className="flex items-center gap-3 shrink-0">
                    {topBadge && (
                      <div className="hidden sm:block" title={`Latest badge: ${topBadge.name}`}>
                        <BadgeArtwork badge={topBadge} unlocked={true} size="xs" />
                      </div>
                    )}
                    <div className="text-right">
                      <p className="font-mono text-sm sm:text-base font-bold text-[#D0D0D0] tabular-nums">
                        {entry.displayXp.toLocaleString()} XP
                      </p>
                      {timeframe !== 'global' && (
                        <p className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                          {entry.xp.toLocaleString()} total
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Load More */}
        {leaderboardHasMore && !searchQuery.trim() && (
          <div className="p-4 border-t border-[var(--border-hairline)] flex justify-center">
            <button
              type="button"
              disabled={leaderboardLoading}
              onClick={() => loadMoreLeaderboard()}
              className="min-h-[40px] px-5 rounded-xl bg-[var(--bg-elevated)] hover:border-[#52525B] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 disabled:opacity-50 transition-colors"
            >
              {leaderboardLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D0D0D0]" />
              ) : null}
              {leaderboardLoading ? 'Loading...' : 'Load More Learners'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
