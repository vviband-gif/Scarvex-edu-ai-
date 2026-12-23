import React from 'react';
import { Cloud, CloudOff, RefreshCw, WifiOff, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';

export const OfflineStatusBar: React.FC = () => {
  const {
    user,
    isGuest,
    offlineMode,
    isNetworkOnline,
    pendingSyncCount,
    isSyncingCloud,
    lastSyncedAtMs,
    syncNotice,
    clearSyncNotice,
    syncNow,
    toggleOfflineMode,
  } = useStudy();

  const isOffline = !isNetworkOnline || offlineMode;
  const shouldShow =
    isOffline || pendingSyncCount > 0 || isSyncingCloud || Boolean(syncNotice);

  if (!shouldShow) return null;

  const canSyncCloud = Boolean(user && !isGuest && isNetworkOnline && !offlineMode);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-md z-50 scarvex-clay-glass px-4 py-3 text-xs text-[var(--text)] transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 shrink-0 text-[var(--accent)]">
            {isOffline ? (
              offlineMode ? (
                <CloudOff className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <WifiOff className="w-4 h-4 text-[var(--accent)]" />
              )
            ) : isSyncingCloud ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)]" />
            ) : (
              <Cloud className="w-4 h-4 text-[var(--accent)]" />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-[var(--text)]">
              {offlineMode
                ? 'Offline Mode Active'
                : !isNetworkOnline
                  ? 'Working Offline (Cached)'
                  : isSyncingCloud
                    ? 'Syncing Offline Changes...'
                    : pendingSyncCount > 0
                      ? `${pendingSyncCount} Pending Cloud ${pendingSyncCount === 1 ? 'Change' : 'Changes'}`
                      : 'Cloud Sync Updated'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              {syncNotice
                ? syncNotice
                : isOffline
                  ? 'Flashcards, notes, and quizzes continue locally in IndexedDB & localStorage. Changes auto-sync when online.'
                  : lastSyncedAtMs
                    ? `Last synced ${new Date(lastSyncedAtMs).toLocaleTimeString()}`
                    : 'Local cache ready for offline study.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canSyncCloud && (pendingSyncCount > 0 || !isSyncingCloud) && (
            <button
              type="button"
              disabled={isSyncingCloud}
              onClick={() => void syncNow()}
              className="px-2.5 py-1 rounded-md bg-[var(--surface)] hover:bg-[var(--accent-subtle)] border border-[var(--border)] hover:border-[var(--accent-border)] text-[11px] font-medium text-[var(--text)] inline-flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 text-[var(--accent)] ${isSyncingCloud ? 'animate-spin' : ''}`} />
              Sync
            </button>
          )}
          {offlineMode && isNetworkOnline && (
            <button
              type="button"
              onClick={() => void toggleOfflineMode(false)}
              className="px-2.5 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11px] font-medium text-white transition-colors"
            >
              Go Online
            </button>
          )}
          {syncNotice && !isOffline && pendingSyncCount === 0 && (
            <button
              type="button"
              onClick={clearSyncNotice}
              aria-label="Dismiss sync notification"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
