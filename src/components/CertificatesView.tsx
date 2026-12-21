import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  Printer,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Type,
  UserCheck,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  CERTIFICATE_EMBLEM_OPTIONS,
  CERTIFICATE_HEADER_FONT_OPTIONS,
  DEFAULT_CERTIFICATE_STYLE,
  getHeaderFontOption,
} from '../lib/certificateStyles';
import { BADGE_CATALOG } from '../lib/gamification';
import { AchievementCertificateRecord, NavSection } from '../types/study';
import { CertificateArtwork, CertificateEmblemSvg } from './CertificateArtwork';

interface CertificatesViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenVerify: (certificateId: string) => void;
}

const PLACEHOLDER_NAMES = new Set([
  '',
  'scholar',
  'guest',
  'guest scholar',
  'student',
  'student name',
  'user',
  'anonymous',
  'unknown',
  'learner',
]);

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  onNavigate,
  onOpenVerify,
}) => {
  const {
    user,
    isGuest,
    profile,
    badgeProgress,
    userBadges,
    certificates,
    masterCertificate,
    certificateIssuing,
    certificateError,
    certificateProfileIncomplete,
    checkAndIssueMasterCertificate,
    downloadCertificatePdf,
    revokeCertificate,
    certificateStyle,
    updateCertificateStyle,
    resetCertificateStyle,
    updateDailyGoal,
  } = useStudy();

  const [previewOpen, setPreviewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [inspectLockedStyle, setInspectLockedStyle] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState(profile?.displayName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const isCustomStyle =
    certificateStyle.headerFont !== DEFAULT_CERTIFICATE_STYLE.headerFont ||
    certificateStyle.emblemStyle !== DEFAULT_CERTIFICATE_STYLE.emblemStyle;
  const activeFontMeta = getHeaderFontOption(certificateStyle.headerFont);
  const activeEmblemMeta =
    CERTIFICATE_EMBLEM_OPTIONS.find((opt) => opt.id === certificateStyle.emblemStyle) ??
    CERTIFICATE_EMBLEM_OPTIONS[0];

  const totalAvailable = BADGE_CATALOG.length;
  const earnedCount = Object.keys(userBadges).length;
  const completionPct = Math.min(100, Math.round((earnedCount / Math.max(1, totalAvailable)) * 100));
  const allBadgesEarned = earnedCount >= totalAvailable;

  const currentName = (profile?.displayName ?? '').trim();
  const isNamePlaceholder = PLACEHOLDER_NAMES.has(currentName.toLowerCase()) || currentName.length < 2;
  const needsRealName = certificateProfileIncomplete || (allBadgesEarned && isNamePlaceholder);

  const remainingBadges = useMemo(
    () => badgeProgress.filter((item) => !item.unlocked),
    [badgeProgress],
  );

  const handleSaveFullName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2 || PLACEHOLDER_NAMES.has(cleaned.toLowerCase())) {
      setActionError('Please enter your real full name (at least 2 characters).');
      return;
    }
    setSavingName(true);
    setActionError(null);
    try {
      await updateDailyGoal({ displayName: cleaned });
      if (allBadgesEarned) {
        await checkAndIssueMasterCertificate();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save full name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleDownloadPdf = async (cert: AchievementCertificateRecord) => {
    setDownloadingId(cert.certificateId);
    setActionError(null);
    try {
      await downloadCertificatePdf(cert);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'PDF download failed. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleCopyVerifyLink = async (cert: AchievementCertificateRecord) => {
    const verifyUrl =
      cert.verificationUrl ||
      (typeof window !== 'undefined'
        ? `${window.location.origin}/verify/${cert.certificateId}`
        : `/verify/${cert.certificateId}`);
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopiedId(cert.certificateId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setActionError('Unable to copy link automatically. Use the Verify Certificate button instead.');
    }
  };

  const handleConfirmRevoke = async (cert: AchievementCertificateRecord) => {
    setRevokingId(cert.certificateId);
    setActionError(null);
    const ok = await revokeCertificate(cert);
    setRevokingId(null);
    setConfirmRevokeId(null);
    if (!ok) {
      setActionError('Unable to update certificate status right now.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-16">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#D0D0D0]">
            <Award className="h-3.5 w-3.5" />
            SCARVEX Official Credentials
          </div>
          <h1 className="mt-1 sm:text-3xl font-extrabold tracking-tight text-white">
            Master Achievement Certificate
          </h1>
          <p className="mt-1 text-[#A1A1AA]">
            Automatically verified and unlocked when you complete 100% of all {totalAvailable}{' '}
            SCARVEX EDU AI achievement badges.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/5 px-4 py-2.5 font-semibold text-[#FFFFFF] hover:bg-white/10 transition-colors"
          >
            <Sparkles className="h-4 w-4 text-[#D0D0D0]" />
            View Badge Collection ({earnedCount}/{totalAvailable})
          </button>
          {allBadgesEarned && !masterCertificate && !isGuest && (
            <button
              type="button"
              onClick={() => checkAndIssueMasterCertificate()}
              disabled={certificateIssuing}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-60"
            >
              {certificateIssuing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Generate Official Certificate
            </button>
          )}
        </div>
      </div>

      {/* Progress & Eligibility Status Card */}
      <div className="rounded-3xl border border-white/10 bg-[#111111] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                masterCertificate && masterCertificate.status === 'valid'
                  ? 'border-[#292929] bg-[#181818] text-[#FFFFFF]'
                  : allBadgesEarned
                    ? 'border-[#808080] bg-[#181818] text-[#D0D0D0]'
                    : 'border-white/10 bg-white/5 text-[#A1A1AA]'
              }`}
            >
              {masterCertificate && masterCertificate.status === 'valid' ? (
                <ShieldCheck className="h-6 w-6" />
              ) : allBadgesEarned ? (
                <Award className="h-6 w-6" />
              ) : (
                <Lock className="h-6 w-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="sm:text-lg font-bold text-white">
                  {masterCertificate && masterCertificate.status === 'valid'
                    ? 'Certificate Unlocked & Verified'
                    : allBadgesEarned
                      ? '100% Badges Completed — Ready to Issue'
                      : 'Certificate Locked — Badge Mastery In Progress'}
                </h2>
                <span
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                    masterCertificate && masterCertificate.status === 'valid'
                      ? 'bg-[#181818] text-[#FFFFFF]'
                      : 'bg-[#181818] text-[#FFFFFF]'
                  }`}
                >
                  {earnedCount} / {totalAvailable} Badges ({completionPct}%)
                </span>
              </div>
              <p className="mt-1 sm:text-sm text-[#A1A1AA]">
                {masterCertificate && masterCertificate.status === 'valid'
                  ? `Awarded to ${masterCertificate.studentName} on ${masterCertificate.issuedDateFormatted} · ID ${masterCertificate.certificateId}`
                  : allBadgesEarned
                    ? isGuest
                      ? 'Sign in with a verified SCARVEX account to permanently mint and verify your Master Certificate.'
                      : 'All 19 achievement badges are verified! Confirm your full name to generate your official PDF and QR code.'
                    : `Earn the remaining ${totalAvailable - earnedCount} achievement ${
                        totalAvailable - earnedCount === 1 ? 'badge' : 'badges'
                      } to automatically unlock your personalized SCARVEX Master Certificate.`}
              </p>
            </div>
          </div>

          <div className="w-full md:w-64 shrink-0">
            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
              <span className="text-[#A1A1AA]">Unlock Progress</span>
              <span className="text-[#D0D0D0]">{completionPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Inline Full Name Completion Alert when required */}
      {needsRealName && !isGuest && (
        <form
          onSubmit={handleSaveFullName}
          className="rounded-3xl border border-[#292929] bg-[#181818] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <UserCheck className="h-5 w-5 shrink-0 text-[#FFFFFF] mt-0.5" />
            <div className="flex-1 space-y-3">
              <div>
                <h3 className="sm:text-base font-bold text-white">
                  Complete Your Full Name for Your Official Certificate
                </h3>
                <p className="mt-0.5 sm:text-sm text-[#FFFFFF]">
                  SCARVEX never prints placeholder names on official credentials. Enter your real full
                  name as you want it printed and verified on your Master Achievement Certificate.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter your full name (e.g., Aarav Sharma)"
                  maxLength={100}
                  className="flex-1 rounded-xl border border-[#292929] bg-[#111111] px-4 py-2.5 text-white focus:border-[#FFFFFF] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingName || certificateIssuing}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-60"
                >
                  {savingName || certificateIssuing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Save Name &amp; Issue Certificate
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Error Banner */}
      {(certificateError || actionError) && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#292929] bg-[#181818] px-4 py-3 sm:text-sm text-[#FFFFFF]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{actionError || certificateError}</span>
        </div>
      )}

      {/* Certificate Generator Settings: Header Font & Decorative Emblem Style */}
      <section
        aria-label="Certificate Generator Settings"
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#D0D0D0] shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                Certificate Generator Settings
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {activeFontMeta.label} · {activeEmblemMeta.label} — applied to live preview, print, and A4 PDF export
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isCustomStyle && (
              <button
                type="button"
                onClick={resetCertificateStyle}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap"
            >
              {settingsOpen ? 'Hide Controls' : 'Customize Style'}
            </button>
          </div>
        </div>

        {settingsOpen && (
          <div className="mt-5 space-y-5 border-t border-[var(--border-hairline)] pt-5">
            {/* 1. Header Font Picker */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Type className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  Header Font
                </span>
                <span className="text-xs text-[var(--text-muted)]">{activeFontMeta.subtitle}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {CERTIFICATE_HEADER_FONT_OPTIONS.map((fontOpt) => {
                  const selected = certificateStyle.headerFont === fontOpt.id;
                  return (
                    <button
                      key={fontOpt.id}
                      type="button"
                      onClick={() => updateCertificateStyle({ headerFont: fontOpt.id })}
                      aria-pressed={selected}
                      className={`group relative rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                        selected
                          ? 'border-[#808080] bg-[#181818]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {fontOpt.label}
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-[#D0D0D0] shrink-0" />}
                      </div>
                      <div
                        style={{
                          fontFamily: fontOpt.fontFamily,
                          letterSpacing: fontOpt.letterSpacing,
                          fontWeight: fontOpt.fontWeight,
                        }}
                        className="mt-2.5 rounded-lg bg-[#111111] border border-white/10 px-2.5 py-2 text-center text-xs text-white truncate"
                      >
                        CERTIFICATE
                      </div>
                      <p className="mt-2 text-[11px] text-[var(--text-muted)] truncate">
                        {fontOpt.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Decorative Emblem Style Picker */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Award className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  Decorative Emblem Style
                </span>
                <span className="text-xs text-[var(--text-muted)]">{activeEmblemMeta.subtitle}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {CERTIFICATE_EMBLEM_OPTIONS.map((emblemOpt) => {
                  const selected = certificateStyle.emblemStyle === emblemOpt.id;
                  return (
                    <button
                      key={emblemOpt.id}
                      type="button"
                      onClick={() => updateCertificateStyle({ emblemStyle: emblemOpt.id })}
                      aria-pressed={selected}
                      className={`group relative rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                        selected
                          ? 'border-[#808080] bg-[#181818]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {emblemOpt.label}
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-[#D0D0D0] shrink-0" />}
                      </div>
                      <div className="mt-2.5 flex items-center justify-center rounded-lg bg-[#111111] border border-white/10 py-2 px-2">
                        <CertificateEmblemSvg style={emblemOpt.id} className="w-20 h-12" />
                      </div>
                      <p className="mt-2 text-[11px] text-[var(--text-muted)] truncate">
                        {emblemOpt.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* MAIN CERTIFICATE STAGE: Unlocked Crisp Certificate OR Blurred Locked Preview */}
      {masterCertificate ? (
        <div className="space-y-4">
          <CertificateArtwork
            studentName={masterCertificate.studentName}
            totalBadgesEarned={masterCertificate.totalBadgesEarned}
            totalBadgesAvailable={masterCertificate.totalBadgesAvailable}
            completionPercent={masterCertificate.completionPercent}
            issuedDateFormatted={masterCertificate.issuedDateFormatted}
            certificateId={masterCertificate.certificateId}
            qrDataUrl={masterCertificate.qrDataUrl}
            status={masterCertificate.status}
            headerFont={certificateStyle.headerFont}
            emblemStyle={certificateStyle.emblemStyle}
            printTarget
          />

          {/* Action Toolbar: Preview, Download PDF, Print, Verify, Copy Link */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#111111] p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 sm:text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                <Eye className="h-4 w-4 text-[#D0D0D0]" />
                Preview Certificate
              </button>

              <button
                type="button"
                onClick={() => handleDownloadPdf(masterCertificate)}
                disabled={
                  downloadingId === masterCertificate.certificateId ||
                  masterCertificate.status === 'revoked'
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-50"
              >
                {downloadingId === masterCertificate.certificateId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download PDF (A4)
              </button>

              <button
                type="button"
                onClick={handlePrint}
                disabled={masterCertificate.status === 'revoked'}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 sm:text-sm font-semibold text-white hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                <Printer className="h-4 w-4 text-[#D0D0D0]" />
                Print Certificate
              </button>

              <button
                type="button"
                onClick={() => onOpenVerify(masterCertificate.certificateId)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#292929] bg-[#181818] px-4 py-2.5 sm:text-sm font-semibold text-[#FFFFFF] hover:bg-[#222222] transition-colors"
              >
                <ExternalLink className="h-4 w-4" />
                Verify Certificate
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleCopyVerifyLink(masterCertificate)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 px-3.5 py-2 font-semibold text-[#D0D0D0] hover:bg-white/5 transition-colors"
            >
              {copiedId === masterCertificate.certificateId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#D0D0D0]" />
                  Verification Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Verify URL
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* BLURRED LOCKED PREVIEW WITH EXACT BADGE PROGRESS OVERLAY + LIVE STYLE INSPECTOR */
        <div className="relative overflow-hidden rounded-2xl">
          <CertificateArtwork
            studentName={isNamePlaceholder ? 'Your Full Name' : currentName}
            totalBadgesEarned={earnedCount}
            totalBadgesAvailable={totalAvailable}
            completionPercent={completionPct}
            issuedDateFormatted="Unlocks at 100%"
            certificateId="SCX-PENDING-VERIFY"
            headerFont={certificateStyle.headerFont}
            emblemStyle={certificateStyle.emblemStyle}
            locked={!inspectLockedStyle}
          />

          <button
            type="button"
            onClick={() => setInspectLockedStyle((v) => !v)}
            className="absolute right-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/75 px-3 py-1.5 text-xs font-medium text-white hover:bg-black/90 transition-colors whitespace-nowrap"
          >
            <Eye className="h-3.5 w-3.5 text-[#D0D0D0]" />
            {inspectLockedStyle ? 'Show Lock Status' : 'Inspect Style'}
          </button>

          {inspectLockedStyle ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-4">
              <div className="rounded-xl border border-white/15 bg-black/80 px-4 py-2 text-xs text-[#FFFFFF] tabular-nums">
                Locked Style Preview · {earnedCount}/{totalAvailable} badges earned ({completionPct}%) · Unlocks at 100%
              </div>
            </div>
          ) : (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-4 sm:p-8">
              <div className="w-full max-w-md rounded-3xl border border-white/30 bg-[#111111] p-5 sm:p-7 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/35 bg-white/10 text-white">
                  <Lock className="h-7 w-7" />
                </div>
                <div className="mt-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#D0D0D0]">
                  Locked Master Credential
                </div>
                <h3 className="mt-1 text-lg sm:text-xl font-extrabold text-white tabular-nums">
                  {earnedCount} / {totalAvailable} Badges Earned ({completionPct}%)
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-[#D0D0D0] leading-relaxed">
                  {allBadgesEarned
                    ? isGuest
                      ? 'Sign in with a verified SCARVEX account to unlock your official personalized certificate.'
                      : 'All badges earned! Complete your profile name or tap Generate Official Certificate above.'
                    : `Unlock ${totalAvailable - earnedCount} more ${
                        totalAvailable - earnedCount === 1 ? 'badge' : 'badges'
                      } to automatically mint your verifiable PDF certificate and QR code.`}
                </p>

                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-white"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {!allBadgesEarned ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('achievements')}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors"
                    >
                      <Sparkles className="h-4 w-4" />
                      Earn Remaining Badges
                    </button>
                  ) : !isGuest && user ? (
                    <button
                      type="button"
                      onClick={() => checkAndIssueMasterCertificate()}
                      disabled={certificateIssuing}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors disabled:opacity-60"
                    >
                      {certificateIssuing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Award className="h-4 w-4" />
                      )}
                      Claim Master Certificate
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Remaining Badges Checklist (when not yet at 100%) */}
      {remainingBadges.length > 0 && (
        <div className="rounded-3xl border border-white/10 bg-[#111111] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-bold text-white">
                Remaining Badges Required ({remainingBadges.length})
              </h3>
              <p className="text-[#A1A1AA]">
                Every badge below must be unlocked before the Master Achievement Certificate activates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('achievements')}
              className="text-xs font-semibold text-[#D0D0D0] hover:underline shrink-0"
            >
              Open All Badges →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {remainingBadges.slice(0, 9).map((item) => (
              <div
                key={item.badge.id}
                className="rounded-2xl border border-white/8 bg-white/[0.03] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white truncate">
                    {item.badge.name}
                  </span>
                  <span className="text-[11px] font-semibold text-[#D0D0D0] shrink-0">
                    {item.current}/{item.target}
                  </span>
                </div>
                <p className="mt-1 text-[#A1A1AA] line-clamp-1">
                  {item.badge.requirement}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#FFFFFF]"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {remainingBadges.length > 9 && (
            <p className="mt-3 text-[#A1A1AA]">
              + {remainingBadges.length - 9} more badges tracked in Achievements.
            </p>
          )}
        </div>
      )}

      {/* Earned Certificate Archive & Registry Management */}
      {certificates.length > 0 && (
        <div className="rounded-3xl border border-white/10 bg-[#111111] p-5 sm:p-6">
          <h3 className="font-bold text-white">
            Issued Certificate Records ({certificates.length})
          </h3>
          <p className="mt-0.5 text-[#A1A1AA]">
            All official credentials permanently linked to your SCARVEX student account.
          </p>

          <div className="mt-4 space-y-3">
            {certificates.map((cert) => (
              <div
                key={cert.certificateId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">
                      {cert.title}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#D0D0D0]">
                      {cert.certificateId}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        cert.status === 'valid'
                          ? 'bg-[#181818] text-[#FFFFFF]'
                          : 'bg-[#181818] text-[#FFFFFF]'
                      }`}
                    >
                      {cert.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[#A1A1AA]">
                    Recipient: <strong className="text-[#FFFFFF]">{cert.studentName}</strong> ·
                    Issued {cert.issuedDateFormatted} · {cert.totalBadgesEarned}/{cert.totalBadgesAvailable} Badges
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenVerify(cert.certificateId)}
                    className="rounded-xl border border-white/12 px-3 py-1.5 font-semibold text-[#FFFFFF] hover:bg-white/10"
                  >
                    Verify
                  </button>
                  {cert.status === 'valid' && (
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(cert)}
                      disabled={downloadingId === cert.certificateId}
                      className="rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                    >
                      {downloadingId === cert.certificateId ? 'Exporting...' : 'PDF'}
                    </button>
                  )}
                  {cert.status === 'valid' && confirmRevokeId !== cert.certificateId && (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeId(cert.certificateId)}
                      className="rounded-xl border border-[#292929] px-3 py-1.5 font-semibold text-[#FFFFFF] hover:bg-[#222222]"
                    >
                      Revoke
                    </button>
                  )}
                  {confirmRevokeId === cert.certificateId && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleConfirmRevoke(cert)}
                        disabled={revokingId === cert.certificateId}
                        className="rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                      >
                        {revokingId === cert.certificateId ? 'Revoking...' : 'Confirm Revoke'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(null)}
                        className="rounded-xl border border-white/15 px-2.5 py-1.5 text-xs text-[#A1A1AA]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full-Screen Preview Modal */}
      {previewOpen && masterCertificate && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-black/88 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Full-Screen Certificate Preview"
        >
          <div className="relative w-full max-w-5xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[#FFFFFF]">
                Official Preview · <span className="font-mono text-[#FFFFFF]">{masterCertificate.certificateId}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(masterCertificate)}
                  disabled={downloadingId === masterCertificate.certificateId}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download A4 PDF
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <CertificateArtwork
              studentName={masterCertificate.studentName}
              totalBadgesEarned={masterCertificate.totalBadgesEarned}
              totalBadgesAvailable={masterCertificate.totalBadgesAvailable}
              completionPercent={masterCertificate.completionPercent}
              issuedDateFormatted={masterCertificate.issuedDateFormatted}
              certificateId={masterCertificate.certificateId}
              qrDataUrl={masterCertificate.qrDataUrl}
              status={masterCertificate.status}
              headerFont={certificateStyle.headerFont}
              emblemStyle={certificateStyle.emblemStyle}
            />
          </div>
        </div>
      )}
    </div>
  );
};
