import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { useConsent } from '../../context/ConsentContext';

interface StudentConsentPanelProps {
  onOpenGuardianPortal?: () => void;
}

export const StudentConsentPanel: React.FC<StudentConsentPanelProps> = ({
  onOpenGuardianPortal,
}) => {
  const { user, isGuest } = useStudy();
  const {
    statusData,
    loading,
    consentStatus,
    latestShareableInviteUrl,
    refreshConsentStatus,
    submitDob,
    sendInvite,
    resendInvite,
    openCameraScreeningModal,
  } = useConsent();

  const [dob, setDob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [relationship, setRelationship] = useState<'Parent' | 'Legal Guardian'>('Parent');
  const [resendEmail, setResendEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!user || isGuest) {
    return (
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 text-xs text-[#A1A1AA]">
        Sign in to manage server-verified age eligibility and Parent/Guardian consent records.
      </div>
    );
  }

  const elig = statusData?.eligibility;
  const latestInvite = statusData?.latestInvite;
  const isMinor = Boolean(elig?.isMinor);
  const hasEvaluatedDob = Boolean(elig && elig.birthYear > 0);

  const handleDobSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy('dob');
    try {
      await submitDob(dob, user.displayName || undefined);
      setNotice(
        'Date of birth evaluated securely on the server. Full birth date was discarded after computing your eligibility status.',
      );
      setDob('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate date of birth.');
    } finally {
      setBusy(null);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy('invite');
    try {
      const res = await sendInvite({
        guardianName: guardianName.trim(),
        guardianEmail: guardianEmail.trim().toLowerCase(),
        relationship,
        studentDisplayName: user.displayName || undefined,
      });
      setNotice(res.message);
      setResendEmail(guardianEmail.trim().toLowerCase());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create guardian invitation.');
    } finally {
      setBusy(null);
    }
  };

  const handleResendInvite = async () => {
    if (!latestInvite) return;
    if (!resendEmail.trim()) {
      setError('Please enter the guardian email address to rotate and resend the invitation.');
      return;
    }
    setError(null);
    setNotice(null);
    setBusy('resend');
    try {
      const res = await resendInvite(latestInvite.inviteId, resendEmail.trim().toLowerCase());
      setNotice(
        res.emailDeliveryStatus === 'sent'
          ? 'Fresh single-use invitation emailed. Previous token was invalidated.'
          : 'Fresh single-use link generated (email provider not configured — copy and share link below).',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend invitation.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyLink = async () => {
    if (!latestShareableInviteUrl) return;
    try {
      await navigator.clipboard.writeText(latestShareableInviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Unable to copy link automatically. Select and copy it manually.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#292929] bg-[#111111] p-5 space-y-4 text-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#1E1E22] pb-3.5">
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
              Server-Verified DPDP Consent System
            </p>
            <h3 className="text-base font-semibold text-[#FFFFFF]">
              Status: {consentStatus}
            </h3>
            {hasEvaluatedDob && elig && (
              <p className="text-[11px] text-[#A1A1AA]">
                Age Band:{' '}
                {elig.ageBand === 'under_13'
                  ? 'Under 13'
                  : elig.ageBand === '13_to_17'
                    ? '13–17 (Minor)'
                    : '18+ (Adult)'}{' '}
                • Stored minimally as {elig.birthYear}-{String(elig.birthMonth).padStart(2, '0')} (full DOB discarded)
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!hasEvaluatedDob && (
              <button
                type="button"
                onClick={openCameraScreeningModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#292929] bg-[#16161A] px-3 py-1.5 text-[11px] font-semibold text-[#FFFFFF] hover:border-[#52525B]"
              >
                <Camera className="h-3.5 w-3.5" />
                Optional Camera Check
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void refreshConsentStatus()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#292929] bg-[#16161A] px-3 py-1.5 text-[11px] font-semibold text-[#FFFFFF] hover:border-[#52525B]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {isMinor && onOpenGuardianPortal && (
              <button
                type="button"
                onClick={onOpenGuardianPortal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-semibold text-[#000000] hover:bg-[#E4E4E7]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Guardian Portal
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-[#3A3A3E] bg-[#16161A] px-3.5 py-2.5 text-[11px] text-[#FFFFFF] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-[#52525B] bg-[#1A1A1E] px-3.5 py-2.5 text-[11px] text-[#FFFFFF] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Verified Adult (18+) Confirmation — Zero Parental Consent Needed */}
        {hasEvaluatedDob && !isMinor && (
          <div className="rounded-xl border border-[#2E4D3A] bg-[#0F1A14] p-4 flex items-start gap-2.5 text-[11px] text-[#D1FAE5]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#34D399]" />
            <div className="space-y-0.5">
              <p className="font-semibold text-white">Adult Account (18+) — No Parental Consent Required</p>
              <p className="text-[#A7F3D0]/90">
                Your age eligibility was confirmed on the server. Parent or guardian details are not collected, and all study features are enabled with standard privacy controls.
              </p>
            </div>
          </div>
        )}

        {/* Step 1: Server-side Date of Birth evaluation */}
        {!hasEvaluatedDob && (
          <form onSubmit={handleDobSubmit} className="rounded-xl border border-[#222226] bg-[#0B0B0D] p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-[#FFFFFF]">
              <ShieldCheck className="h-4 w-4" />
              Confirm Date of Birth (Server-Side Calculation)
            </div>
            <p className="text-[11px] text-[#A1A1AA]">
              Age eligibility is calculated strictly on the server — manual age dropdowns are not trusted.
              Only birth year, birth month, and eligibility outcome are retained.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="date"
                required
                autoComplete="bday"
                max={new Date().toISOString().slice(0, 10)}
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                aria-label="Date of Birth"
                className="flex-1 rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy !== null}
                className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60"
              >
                {busy === 'dob' ? 'Evaluating...' : 'Evaluate Eligibility'}
              </button>
            </div>
          </form>
        )}

        {/* Step 2: Guardian Invitation Workflow (strictly for under-18 accounts) */}
        {isMinor && (
          <div className="grid gap-4 lg:grid-cols-2">
            <form
              onSubmit={handleSendInvite}
              className="rounded-xl border border-[#222226] bg-[#0B0B0D] p-4 space-y-3"
            >
              <h4 className="font-semibold text-[#FFFFFF]">Invite Parent or Legal Guardian</h4>
              <p className="text-[11px] text-[#A1A1AA]">
                Sending an invitation does <strong className="text-[#FFFFFF]">not</strong> unlock restricted
                processing. Consent remains {consentStatus} until verified and approved.
              </p>
              <input
                type="text"
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="Parent / Guardian full name"
                className="w-full rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:border-[#FFFFFF] focus:outline-none"
              />
              <input
                type="email"
                required
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                placeholder="Parent / Guardian email address"
                className="w-full rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:border-[#FFFFFF] focus:outline-none"
              />
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value as 'Parent' | 'Legal Guardian')}
                aria-label="Relationship"
                className="w-full rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="Parent">Parent</option>
                <option value="Legal Guardian">Legal Guardian</option>
              </select>
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {busy === 'invite' ? 'Creating invitation...' : 'Create Secure Invitation'}
              </button>
            </form>

            <div className="rounded-xl border border-[#222226] bg-[#0B0B0D] p-4 space-y-3">
              <h4 className="font-semibold text-[#FFFFFF]">Invitation Status &amp; Resend</h4>
              {latestInvite ? (
                <div className="space-y-2 text-[11px] text-[#D0D0D0]">
                  <p>
                    Recipient: <strong className="text-[#FFFFFF]">{latestInvite.guardianEmailMasked}</strong> ({latestInvite.relationship})
                  </p>
                  <p>
                    Invite Status: <strong className="text-[#FFFFFF]">{latestInvite.status}</strong> •
                    Delivery:{' '}
                    <span className="text-[#FFFFFF]">
                      {latestInvite.emailDeliveryStatus === 'sent'
                        ? 'Email sent'
                        : 'No email provider configured (share link manually)'}
                    </span>
                  </p>
                  <p className="text-[#A1A1AA]">
                    Expires: {new Date(latestInvite.expiresAt).toLocaleString()}
                  </p>

                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <input
                      type="email"
                      value={resendEmail}
                      onChange={(e) => setResendEmail(e.target.value)}
                      placeholder="Re-enter email to rotate & resend"
                      className="flex-1 rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] placeholder:text-[#71717A]"
                    />
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleResendInvite()}
                      className="rounded-xl border border-[#3A3A3E] bg-[#16161A] px-3 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#FFFFFF]"
                    >
                      {busy === 'resend' ? 'Rotating...' : 'Resend'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#A1A1AA]">
                  No guardian invitation created yet. Use the form to generate a single-use expiring
                  Guardian Portal link (valid 72 hours).
                </p>
              )}

              {latestShareableInviteUrl && (
                <div className="space-y-1.5 border-t border-[#1E1E22] pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Secure Single-Use Portal Link
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={latestShareableInviteUrl}
                      className="flex-1 rounded-lg border border-[#292929] bg-[#121215] px-2.5 py-1.5 text-[10px] text-[#D0D0D0]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#3A3A3E] bg-[#16161A] px-2.5 py-1.5 text-[10px] font-semibold text-[#FFFFFF] hover:border-[#FFFFFF]"
                    >
                      <Copy className="h-3 w-3" />
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {statusData && (
          <p className="text-[10px] leading-relaxed text-[#71717A] border-t border-[#1E1E22] pt-3">
            {statusData.dpdpCommencementNotice}
          </p>
        )}
      </div>
    </div>
  );
};
