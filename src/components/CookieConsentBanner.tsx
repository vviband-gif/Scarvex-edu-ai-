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
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-3xl rounded-2xl border border-[#292929] bg-[#111111]/95 p-4 text-white shadow-2xl sm:p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#292929] bg-[#181818] text-[#D0D0D0]">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">Your Privacy & Cookie Choices</h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#A1A1AA]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#D0D0D0]" />
                Optional analytics off by default
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#D0D0D0]">
              SCARVEX EDU AI uses essential storage for login security and offline flashcards.
              Optional preference storage and analytics remain off unless you explicitly opt in.{' '}
              <button
                type="button"
                onClick={() => openLegalModal('cookies')}
                className="font-medium text-[#FFFFFF] underline underline-offset-2 hover:text-white"
              >
                Read Cookie Policy
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => openLegalModal('privacy')}
                className="font-medium text-[#FFFFFF] underline underline-offset-2 hover:text-white"
              >
                Privacy Policy
              </button>
            </p>
          </div>
        </div>

        {customizing && (
          <div className="grid gap-2.5 rounded-xl border border-[#292929] bg-black p-3.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-white">Essential & Authentication Storage</p>
                <p className="text-[#A1A1AA]">
                  Required for account security, session login, and offline study cache.
                </p>
              </div>
              <span className="shrink-0 font-semibold text-[#A1A1AA]">Always On</span>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[#292929] pt-2.5">
              <div>
                <p className="font-medium text-white">Preference Storage (Optional)</p>
                <p className="text-[#A1A1AA]">
                  Remembers study language, theme variant, and certificate layout preferences.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefToggle}
                onChange={(e) => setPrefToggle(e.target.checked)}
                className="h-4 w-4 accent-[#D0D0D0]"
              />
            </label>

            <label
              className={`flex items-center justify-between gap-3 border-t border-[#292929] pt-2.5 ${
                isMinorAccount ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <div>
                <p className="font-medium text-white">Optional Analytics</p>
                <p className="text-[#A1A1AA]">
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
                className="h-4 w-4 accent-[#D0D0D0]"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setCustomizing((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-black px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#292929] hover:text-white transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {customizing ? 'Hide Options' : 'Customize'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleEssentialOnly}
            className="rounded-lg border border-[#383842] bg-[#151519] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#52525B] transition-colors"
          >
            Essential Only
          </button>
          {customizing ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveCustom}
              className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors"
            >
              Save Preferences
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleAcceptAll}
              className="rounded-lg border border-[#383842] bg-[#151519] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#52525B] transition-colors"
            >
              Accept Optional
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
