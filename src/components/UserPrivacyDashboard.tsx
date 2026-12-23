import React, { useMemo, useState } from 'react';
import {
  Baby,
  CheckCircle2,
  Cookie,
  Download,
  FileEdit,
  Globe,
  KeyRound,
  LogOut,
  MailX,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useStudy } from '../context/StudyContext';
import { useLegal } from '../context/LegalContext';
import type { NavSection } from '../types/study';

interface UserPrivacyDashboardProps {
  onNavigate: (section: NavSection) => void;
}

export function UserPrivacyDashboard({ onNavigate }: UserPrivacyDashboardProps) {
  const { user, profile, isGuest, exitSession, updateExtendedProfile } = useStudy();
  const {
    legalDocuments,
    cookiePrefs,
    ageGroup,
    latestConsent,
    parentalConsent,
    isMinorAccount,
    isChildAccountRestricted,
    updateCookiePreferences,
    withdrawOptionalConsent,
    exportPersonalData,
    submitPrivacyRequest,
  } = useLegal();

  const [exporting, setExporting] = useState(false);
  const [savingLb, setSavingLb] = useState(false);
  const [prefToggle, setPrefToggle] = useState(cookiePrefs.preferences);
  const [analyticsToggle, setAnalyticsToggle] = useState(cookiePrefs.analytics);
  const [savingCookies, setSavingCookies] = useState(false);

  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [correctionSubject, setCorrectionSubject] = useState('');
  const [correctionDetails, setCorrectionDetails] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const [optOutBusy, setOptOutBusy] = useState(false);
  const [refreshingSession, setRefreshingSession] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const currentUser = auth.currentUser;
  const connectedProviders = useMemo(() => {
    const raw = currentUser?.providerData || [];
    if (raw.length === 0) return isGuest ? ['Local Guest Mode'] : ['Email / Password'];
    return raw.map((p) => {
      if (p.providerId === 'google.com') return 'Google Sign-In';
      if (p.providerId === 'password') return 'Email / Password';
      if (p.providerId === 'phone') return 'Phone OTP';
      return p.providerId;
    });
  }, [currentUser, isGuest]);

  const leaderboardVisible = profile?.privacyLeaderboardOptIn === true;

  const handleToggleLeaderboard = async () => {
    setSavingLb(true);
    setBannerMsg(null);
    try {
      await updateExtendedProfile({ privacyLeaderboardOptIn: !leaderboardVisible });
      setBannerMsg({
        kind: 'ok',
        text: !leaderboardVisible
          ? 'Public leaderboard opt-in enabled. Only your display name and study metrics are shown.'
          : 'Leaderboard set to Private (default). Your profile is hidden from public rankings.',
      });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Could not update leaderboard privacy setting.' });
    } finally {
      setSavingLb(false);
    }
  };

  const handleSaveCookies = async () => {
    setSavingCookies(true);
    setBannerMsg(null);
    try {
      await updateCookiePreferences({
        preferences: prefToggle,
        analytics: isMinorAccount ? false : analyticsToggle,
      });
      setBannerMsg({ kind: 'ok', text: 'Cookie & browser storage preferences saved and logged.' });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Failed to save cookie preferences.' });
    } finally {
      setSavingCookies(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setBannerMsg(null);
    try {
      await exportPersonalData();
      setBannerMsg({ kind: 'ok', text: 'Personal data JSON export downloaded.' });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Unable to generate data export.' });
    } finally {
      setExporting(false);
    }
  };

  const handleMarketingOptOut = async () => {
    setOptOutBusy(true);
    setBannerMsg(null);
    try {
      await withdrawOptionalConsent();
      const targetEmail = user?.email || '';
      if (targetEmail && targetEmail.includes('@')) {
        const res = await fetch('/api/compliance/marketing-opt-out', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: targetEmail, source: 'user_privacy_dashboard' }),
        });
        if (!res.ok) {
          setBannerMsg({
            kind: 'ok',
            text: 'Optional communications consent withdrawn in your account log.',
          });
          return;
        }
      }
      setBannerMsg({
        kind: 'ok',
        text: 'Unsubscribed from optional promotional emails (CAN-SPAM suppression applied). Transactional security emails continue.',
      });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Could not process unsubscribe preference.' });
    } finally {
      setOptOutBusy(false);
    }
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionDetails.trim()) return;
    setSubmittingCorrection(true);
    setBannerMsg(null);
    try {
      const created = await submitPrivacyRequest({
        requestType: 'data_correction',
        subject: correctionSubject.trim() || 'Account Data Correction Request',
        details: correctionDetails.trim(),
      });
      setCorrectionSubject('');
      setCorrectionDetails('');
      setShowCorrectionForm(false);
      setBannerMsg({
        kind: 'ok',
        text: `Data correction request logged (Ref: ${created.referenceCode}). Track status in Legal & Privacy Center.`,
      });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Could not submit data correction request.' });
    } finally {
      setSubmittingCorrection(false);
    }
  };

  const handleDeletionShortcut = async () => {
    setBannerMsg(null);
    try {
      const created = await submitPrivacyRequest({
        requestType: 'data_deletion',
        subject: 'Student Data Deletion Request',
        details: 'Initiated directly from Profile & Settings -> Privacy & Security Dashboard.',
      });
      setBannerMsg({
        kind: 'ok',
        text: `Data deletion request logged (Ref: ${created.referenceCode}). You can monitor or cancel it in the Legal & Privacy Center.`,
      });
    } catch {
      setBannerMsg({ kind: 'err', text: 'Could not log deletion request. Open the Legal Center to try again.' });
    }
  };

  const handleRefreshSession = async () => {
    setRefreshingSession(true);
    setBannerMsg(null);
    try {
      if (currentUser) {
        await currentUser.reload();
        await currentUser.getIdToken(true);
        setBannerMsg({ kind: 'ok', text: 'Active authentication session refreshed.' });
      } else {
        setBannerMsg({ kind: 'ok', text: 'Guest local session active — no cloud tokens stored.' });
      }
    } catch {
      setBannerMsg({ kind: 'err', text: 'Failed to refresh authentication session.' });
    } finally {
      setRefreshingSession(false);
    }
  };

  const ageLabel =
    ageGroup === 'under_13'
      ? 'Under 13 (Strict Child Protection)'
      : ageGroup === '13_to_17'
        ? '13–17 (Minor Protection Mode)'
        : '18+ (Standard Learner)';

  return (
    <div className="space-y-4 pt-3 border-t border-[var(--border-hairline)]">
      {bannerMsg && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            bannerMsg.kind === 'ok'
              ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--text)]'
              : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Personal Info, Consent, Guardian & Security Summary Grid */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2 text-xs">
          <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[var(--accent)]" />
            Personal Information Overview
          </p>
          <div className="space-y-1 text-[var(--text-secondary)]">
            <p>
              Name: <span className="text-[var(--text-primary)] font-medium">{profile?.displayName || user?.displayName || 'Guest Learner'}</span>
            </p>
            <p>
              Email: <span className="text-[var(--text-primary)]">{user?.email || 'Local guest mode'}</span>{' '}
              {!isGuest && (
                <span className="text-[var(--text-muted)]">
                  ({currentUser?.emailVerified ? 'Verified' : 'Unverified'})
                </span>
              )}
            </p>
            <p>
              Age Group: <span className="text-[var(--text-primary)]">{ageLabel}</span>
            </p>
            <p>
              Account Role: <span className="text-[var(--text-primary)] capitalize">{profile?.accountRole || 'student'}</span>
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2 text-xs">
          <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
            Consent &amp; Account Security
          </p>
          <div className="space-y-1 text-[var(--text-secondary)]">
            <p>
              Policy Versions: Terms {legalDocuments.terms.version} · Privacy {legalDocuments.privacy.version}
            </p>
            <p>
              Latest Consent:{' '}
              <span className="text-[var(--text-primary)]">
                {latestConsent?.recordedAtIso
                  ? new Date(latestConsent.recordedAtIso).toLocaleDateString()
                  : 'Default protections active'}
              </span>
            </p>
            <p>
              Connected Services: <span className="text-[var(--text-primary)]">{connectedProviders.join(', ')}</span>
            </p>
            <p>
              Last Sign-In:{' '}
              <span className="text-[var(--text-primary)]">
                {currentUser?.metadata?.lastSignInTime
                  ? new Date(currentUser.metadata.lastSignInTime).toLocaleString()
                  : 'Local browser session'}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Privacy Toggles: Leaderboard & Parental Consent */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[var(--accent)]" />
              Public Leaderboard Visibility
            </p>
            <p className="text-[var(--text-muted)]">
              Private by default. Only your display name and XP metrics appear if opted in—never your email.
            </p>
          </div>
          <button
            type="button"
            disabled={savingLb}
            onClick={() => void handleToggleLeaderboard()}
            className={`shrink-0 px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
              leaderboardVisible
                ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            {savingLb ? 'Saving...' : leaderboardVisible ? 'Opted In' : 'Private'}
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Baby className="w-3.5 h-3.5 text-[var(--accent)]" />
              Parent / Guardian Consent
            </p>
            <p className="text-[var(--text-muted)]">
              {isMinorAccount
                ? parentalConsent?.status === 'verified'
                  ? `Verified (${parentalConsent.relationship})`
                  : isChildAccountRestricted
                    ? 'Pending guardian verification (restricted mode active)'
                    : 'Under-18 protection active'
                : 'Adult account (optional guardian review not required)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('legal')}
            className="shrink-0 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)]"
          >
            Manage
          </button>
        </div>
      </div>

      {/* Cookie Preferences */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <Cookie className="w-3.5 h-3.5 text-[var(--accent)]" />
            Cookie &amp; Browser Storage Preferences
          </p>
          <span className="text-[11px] text-[var(--text-muted)]">
            Zero ad trackers · Self-hosted fonts
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={prefToggle}
              onChange={(e) => setPrefToggle(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Preference Storage
          </label>
          <label
            className={`inline-flex items-center gap-2 ${
              isMinorAccount ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
            } text-[var(--text-secondary)]`}
          >
            <input
              type="checkbox"
              disabled={isMinorAccount}
              checked={isMinorAccount ? false : analyticsToggle}
              onChange={(e) => setAnalyticsToggle(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Optional Analytics {isMinorAccount ? '(Locked off for <18)' : ''}
          </label>
          <button
            type="button"
            disabled={savingCookies}
            onClick={() => void handleSaveCookies()}
            className="ml-auto px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)] disabled:opacity-50"
          >
            {savingCookies ? 'Saving...' : 'Save Cookie Choices'}
          </button>
        </div>
      </div>

      {/* Functional Rights & Session Controls */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExport()}
          className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? 'Exporting...' : 'Download JSON Export'}
        </button>

        <button
          type="button"
          onClick={() => setShowCorrectionForm((v) => !v)}
          className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5"
        >
          <FileEdit className="w-3.5 h-3.5" />
          Request Data Correction
        </button>

        <button
          type="button"
          disabled={optOutBusy}
          onClick={() => void handleMarketingOptOut()}
          className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <MailX className="w-3.5 h-3.5" />
          {optOutBusy ? 'Updating...' : 'Unsubscribe Marketing Emails'}
        </button>

        <button
          type="button"
          onClick={() => void handleDeletionShortcut()}
          className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Request Data Deletion
        </button>

        <button
          type="button"
          disabled={refreshingSession}
          onClick={() => void handleRefreshSession()}
          className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshingSession ? 'animate-spin' : ''}`} />
          Refresh Session
        </button>

        {!isGuest && (
          <button
            type="button"
            onClick={() => void exitSession()}
            className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-border)] inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out Session
          </button>
        )}
      </div>

      {showCorrectionForm && (
        <form
          onSubmit={(e) => void handleCorrectionSubmit(e)}
          className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border)] space-y-2.5 text-xs"
        >
          <p className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
            Submit Data Correction Request
          </p>
          <input
            type="text"
            value={correctionSubject}
            onChange={(e) => setCorrectionSubject(e.target.value)}
            placeholder="Field or record to correct (e.g., Certificate name or age category)"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <textarea
            rows={2}
            required
            value={correctionDetails}
            onChange={(e) => setCorrectionDetails(e.target.value)}
            placeholder="Describe the inaccurate record and what it should be updated to."
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowCorrectionForm(false)}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingCorrection}
              className="px-3.5 py-1.5 rounded-lg bg-[#FFFFFF] text-[#000000] text-[11px] font-semibold disabled:opacity-50"
            >
              {submittingCorrection ? 'Submitting...' : 'Submit Correction'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
