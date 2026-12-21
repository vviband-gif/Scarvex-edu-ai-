import React, { useMemo, useState } from 'react';
import { Award, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { useStudy } from '../context/StudyContext';
import { BADGE_CATALOG } from '../lib/gamification';
import { NavSection } from '../types/study';

interface SidebarMasterProgressWidgetProps {
  collapsed?: boolean;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
}

const COMPACT_STORAGE_KEY = 'scarvex_sidebar_cert_widget_compact_v1';

function readInitialCompact(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(COMPACT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const SidebarMasterProgressWidget: React.FC<SidebarMasterProgressWidgetProps> = ({
  collapsed = false,
  activeSection,
  onNavigate,
}) => {
  const { userBadges, badgeProgress, masterCertificate } = useStudy();
  const [compact, setCompact] = useState<boolean>(readInitialCompact);

  const totalBadges = BADGE_CATALOG.length;
  const earnedCount = Object.keys(userBadges).length;
  const remainingCount = Math.max(0, totalBadges - earnedCount);
  const completionPct = Math.min(100, Math.round((earnedCount / Math.max(1, totalBadges)) * 100));
  const isIssued = Boolean(masterCertificate && masterCertificate.status === 'valid');
  const isReadyToClaim = !isIssued && remainingCount === 0;

  const closestBadge = useMemo(() => {
    const locked = badgeProgress.filter((item) => !item.unlocked);
    if (locked.length === 0) return null;
    return [...locked].sort((a, b) => {
      if (b.percent !== a.percent) return b.percent - a.percent;
      return a.target - b.target;
    })[0];
  }, [badgeProgress]);

  const toggleCompact = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCompact((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COMPACT_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // SVG circular gauge geometry
  const ringSize = collapsed ? 40 : 38;
  const strokeWidth = 3;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (completionPct / 100) * circumference;

  const tooltipText = isIssued
    ? `Master Certificate Unlocked (${earnedCount}/${totalBadges} badges)`
    : isReadyToClaim
      ? `All ${totalBadges} badges earned — Claim Master Certificate`
      : `Master Certificate: ${earnedCount}/${totalBadges} badges (${completionPct}%) · ${remainingCount} remaining`;

  // Compact circular floating gauge for collapsed desktop sidebar & tablet rail
  if (collapsed) {
    return (
      <div className="px-2 pb-1.5 shrink-0 flex justify-center">
        <button
          type="button"
          onClick={() => onNavigate('certificates')}
          title={tooltipText}
          aria-label={tooltipText}
          className={`relative w-10 h-10 rounded-[6px] border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
            activeSection === 'certificates'
              ? 'border-[var(--accent)] bg-[var(--card-hover)]'
              : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-strong)]'
          }`}
        >
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="var(--border)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold text-[var(--text-primary)] tabular-nums">
            {isIssued ? (
              <ShieldCheck className="w-3.5 h-3.5 text-[#D0D0D0]" />
            ) : (
              `${completionPct}%`
            )}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="mx-2 mb-2 shrink-0 rounded-[10px] border border-[var(--border)] bg-[var(--card)] overflow-hidden">
      {/* Top Row: Ring + Status + Collapse Toggle */}
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <button
          type="button"
          onClick={() => onNavigate('certificates')}
          className="flex flex-1 min-w-0 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-[6px]"
        >
          <div className="relative shrink-0" style={{ width: ringSize, height: ringSize }}>
            <svg
              width={ringSize}
              height={ringSize}
              viewBox={`0 0 ${ringSize} ${ringSize}`}
              className="-rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="var(--border)"
                strokeWidth={strokeWidth}
              />
              <circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              {isIssued ? (
                <ShieldCheck className="w-3.5 h-3.5 text-[#D0D0D0]" />
              ) : (
                `${completionPct}%`
              )}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {isIssued ? 'Master Unlocked' : 'Master Certificate'}
              </span>
            </div>
            <p className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums truncate">
              {isIssued
                ? `${earnedCount}/${totalBadges} badges · Verified`
                : isReadyToClaim
                  ? `${earnedCount}/${totalBadges} · Ready to claim`
                  : `${earnedCount}/${totalBadges} · ${remainingCount} left`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={toggleCompact}
          aria-label={compact ? 'Expand badge progress details' : 'Minimize badge progress details'}
          aria-expanded={!compact}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
        >
          {compact ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Expanded Details: Live Progress Rail, Closest Badge, and Quick Navigation */}
      {!compact && (
        <div className="px-3 pb-3 pt-0.5 space-y-2.5">
          {/* Linear proximity bar */}
          <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {/* Closest next badge proximity line */}
          {!isIssued && closestBadge && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
              <span className="truncate">
                Next: <strong className="font-medium text-[var(--text-primary)]">{closestBadge.badge.name}</strong>
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                {closestBadge.current}/{closestBadge.target}
              </span>
            </div>
          )}

          {/* Direct actions */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className={`min-h-[32px] px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                isIssued || isReadyToClaim
                  ? 'bg-[#FFFFFF] hover:bg-[#E4E4E7] text-[#000000]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)]'
              }`}
            >
              {isIssued ? 'View Cert' : isReadyToClaim ? 'Claim Now' : 'Certificate'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('achievements')}
              className="min-h-[32px] px-2 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap truncate"
            >
              <Award className="w-3 h-3 shrink-0 text-[#D0D0D0]" />
              Badges
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
