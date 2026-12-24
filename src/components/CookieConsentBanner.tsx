import React, { useState } from 'react';
import { Cookie, SlidersHorizontal, ShieldCheck } from 'lucide-react';
import { useLegal } from '../context/LegalContext';

export const CookieConsentBanner: React.FC = () => {
  const {
    cookiePrefs,
    isMinorAccount,
    acceptEssentialCookiesOnly,
    acceptAllCookies,
    updateCookiePreferences,
    openLegalModal,
  } = useLegal();

  const [customizing, setCustomizing] = useState(false);
  const [prefToggle, setPrefToggle] = useState(false);
  const [analyticsToggle, setAnalyticsToggle] = useState(false);
  const [saving, setSaving] = useState(false);

  if (cookiePrefs.decided) return null;

  const handleEssentialOnly = async () => {
    setSaving(true);
    try {
      await acceptEssentialCookiesOnly();
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptAll = async () => {
    setSaving(true);
    try {
      await acceptAllCookies();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustom = async () => {
    setSaving(true);
    try {
      await updateCookiePreferences({
        preferences: prefToggle,
        analytics: isMinorAccount ? false : analyticsToggle,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside
      aria-label="Cookie and storage preferences"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-3xl scarvex-clay-glass p-4 text-[var(--text)] sm:p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent)] shadow-[var(--clay-pill-active-shadow)]">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--text)]">Your Privacy & Cookie Choices</h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                Optional analytics off by default
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              SCARVEX EDU AI uses essential storage for login security and offline flashcards.
              Optional preference storage and analytics remain off unless you explicitly opt in.{' '}
              <button
                type="button"
                onClick={() => openLegalModal('cookies')}
                className="font-medium text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
              >
                Read Cookie Policy
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => openLegalModal('privacy')}
                className="font-medium text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
              >
                Privacy Policy
              </button>
            </p>
          </div>
        </div>

        {customizing && (
          <div className="grid gap-2.5 rounded-2xl border border-[var(--clay-border)] bg-[var(--clay-input-bg)] shadow-[var(--clay-input-shadow)] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-[var(--text)]">Essential & Authentication Storage</p>
                <p className="text-[var(--text-muted)]">
                  Required for account security, session login, and offline study cache.
                </p>
              </div>
              <span className="shrink-0 font-semibold text-[var(--text-muted)]">Always On</span>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5">
              <div>
                <p className="font-medium text-[var(--text)]">Preference Storage (Optional)</p>
                <p className="text-[var(--text-muted)]">
                  Remembers study language, theme variant, and certificate layout preferences.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefToggle}
                onChange={(e) => setPrefToggle(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>

            <label
              className={`flex items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5 ${
                isMinorAccount ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <div>
                <p className="font-medium text-[var(--text)]">Optional Analytics</p>
                <p className="text-[var(--text-muted)]">
                  {isMinorAccount
                    ? 'Permanently disabled for under-18 student accounts (no behavioral tracking).'
                    : 'Helps measure platform reliability. Strictly disabled unless checked.'}
                </p>
              </div>
              <input
                type="checkbox"
                disabled={isMinorAccount}
                checked={isMinorAccount ? false : analyticsToggle}
                onChange={(e) => setAnalyticsToggle(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setCustomizing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-border)] transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
            {customizing ? 'Hide Preferences' : 'Preferences'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleEssentialOnly}
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent-subtle)] hover:border-[var(--accent-border)] transition-colors"
          >
            Reject all
          </button>
          {customizing ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveCustom}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
            >
              Save Preferences
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleAcceptAll}
              className="rounded-lg border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
            >
              Accept all
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
