import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface WorkspaceSkeletonProps {
  title?: string;
}

export function WorkspaceSkeleton({ title }: WorkspaceSkeletonProps) {
  return (
    <div
      className="space-y-5"
      role="status"
      aria-live="polite"
      aria-label={title ? `Loading ${title}` : 'Loading workspace'}
    >
      {/* Header skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div className="space-y-2.5">
          <div className="h-3 w-28 rounded-[4px] mono-skeleton" />
          <div className="h-7 w-60 max-w-[80vw] rounded-[6px] mono-skeleton" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 rounded-[6px] mono-skeleton" />
          <div className="h-9 w-28 rounded-[6px] mono-skeleton" />
        </div>
      </div>

      {/* KPI metric row skeleton */}
      <div className="rounded-[10px] bg-[var(--card)] border border-[var(--border)] grid grid-cols-2 lg:grid-cols-4 divide-x divide-[var(--border)]">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="p-5 space-y-3">
            <div className="h-2.5 w-20 rounded-[3px] mono-skeleton" />
            <div className="h-6 w-16 rounded-[4px] mono-skeleton" />
            <div className="h-1.5 w-full rounded-[2px] mono-skeleton" />
          </div>
        ))}
      </div>

      {/* Main split workspace skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-4 min-h-[260px]">
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-44 rounded-[4px] mono-skeleton" />
            <div className="h-7 w-24 rounded-[6px] mono-skeleton" />
          </div>
          <div className="space-y-2.5">
            <div className="h-3.5 w-full rounded-[3px] mono-skeleton" />
            <div className="h-3.5 w-5/6 rounded-[3px] mono-skeleton" />
            <div className="h-3.5 w-2/3 rounded-[3px] mono-skeleton" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="h-24 rounded-[8px] mono-skeleton" />
            <div className="h-24 rounded-[8px] mono-skeleton" />
          </div>
        </div>
        <div className="lg:col-span-4 rounded-[10px] bg-[var(--card)] border border-[var(--border)] p-5 space-y-3 min-h-[260px]">
          <div className="h-4 w-36 rounded-[4px] mono-skeleton" />
          <div className="h-14 rounded-[8px] mono-skeleton" />
          <div className="h-14 rounded-[8px] mono-skeleton" />
          <div className="h-14 rounded-[8px] mono-skeleton" />
        </div>
      </div>

      {title && (
        <p className="text-center font-mono text-[11px] text-[var(--text-dim)] tracking-wide">
          Loading {title}...
        </p>
      )}
    </div>
  );
}

interface EmptyStateCardProps {
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
}

export function EmptyStateCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  compact = false,
}: EmptyStateCardProps) {
  return (
    <div
      className={`rounded-[10px] bg-[var(--surface)] border border-[var(--border)] text-center flex flex-col items-center justify-center ${
        compact ? 'p-5 space-y-2.5' : 'p-8 sm:p-10 space-y-3.5'
      }`}
    >
      {Icon && (
        <Icon className="w-5 h-5 text-[var(--text-dim)]" strokeWidth={1.5} />
      )}
      <div className="space-y-1 max-w-sm">
        <h3 className="font-display text-sm font-semibold text-[var(--text)]">{title}</h3>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">{description}</p>
      </div>
      {(actionLabel || secondaryLabel) && (
        <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="studio-btn-primary min-h-[34px] px-3.5 text-xs font-medium whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="studio-btn-secondary min-h-[34px] px-3.5 text-xs font-medium whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ErrorStateCardProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorStateCard({
  title = 'Action Interrupted',
  message,
  onRetry,
  retryLabel = 'Try Again',
}: ErrorStateCardProps) {
  return (
    <div
      role="alert"
      className="rounded-[10px] bg-[var(--card)] border border-[var(--border-strong)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertTriangle className="w-4 h-4 text-[var(--text)] shrink-0 mt-0.5" strokeWidth={1.5} />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-semibold text-[var(--text)]">{title}</p>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed break-words">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="studio-btn-primary min-h-[34px] px-3.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
