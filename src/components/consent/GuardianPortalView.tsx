import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { AuthCardForm } from '../AuthCardForm';
import {
  fetchGuardianPortal,
  type GuardianPortalResponse,
  type InviteValidationResponse,
  submitGuardianDecision,
  validateInvitationToken,
  verifyGuardianIdentity,
  withdrawGuardianConsent,
} from '../../lib/consentApi';
import { getGuardianInviteTokenFromUrl } from '../../context/ConsentContext';

interface GuardianPortalViewProps {
  onReturnToApp: () => void;
}

const PURPOSE_LABELS: Record<string, string> = {
  core_educational_workspace: 'Core educational workspace (notes, quizzes, flashcards, syllabus tools)',
  cloud_study_sync: 'Secure cloud sync of learner progress across devices',
  ai_tutoring_assistance: 'Age-appropriate educational AI tutoring & explanations',
  safety_and_abuse_prevention: 'Account security, rate limiting, and child safety protection',
};

const PROHIBITED_LABELS: Record<string, string> = {
  targeted_advertising: 'Targeted advertising to children',
  behavioral_monitoring_for_profiling: 'Behavioral tracking or commercial profiling',
  third_party_ad_tracking: 'Third-party advertising cookies or SDK trackers',
};

export const GuardianPortalView: React.FC<GuardianPortalViewProps> = ({ onReturnToApp }) => {
  const { user, isGuest, authReady } = useStudy();
  const inviteToken = getGuardianInviteTokenFromUrl();

  const [preview, setPreview] = useState<InviteValidationResponse | null>(null);
  const [portal, setPortal] = useState<GuardianPortalResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!inviteToken) return;
    void validateInvitationToken(inviteToken).then((res) => setPreview(res));
  }, [inviteToken]);

  const loadPortal = useCallback(async () => {
    if (!user || isGuest) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchGuardianPortal(inviteToken || undefined);
      setPortal(data);
      if (data.newlyLinkedMessage) setMessage(data.newlyLinkedMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Guardian Portal.');
    } finally {
      setLoading(false);
    }
  }, [user, isGuest, inviteToken]);

  useEffect(() => {
    if (authReady && user && !isGuest) {
      void loadPortal();
    }
  }, [authReady, user, isGuest, loadPortal]);

  const handleVerifyIdentity = async (requestId: string) => {
    setBusyId(`verify:${requestId}`);
    setError(null);
    setMessage(null);
    try {
      const res = await verifyGuardianIdentity({ requestId });
      setMessage(res.note);
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification request failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (requestId: string, decision: 'APPROVED' | 'REJECTED') => {
    setBusyId(`${decision}:${requestId}`);
    setError(null);
    setMessage(null);
    try {
      await submitGuardianDecision({
        requestId,
        decision,
        reason: reasonMap[requestId]?.trim() || undefined,
      });
      setMessage(
        decision === 'APPROVED'
          ? 'Verifiable guardian consent approved.'
          : 'Consent request rejected. Restricted minor processing remains paused.',
      );
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit decision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async (requestId: string) => {
    setBusyId(`withdraw:${requestId}`);
    setError(null);
    setMessage(null);
    try {
      await withdrawGuardianConsent({
        requestId,
        reason: reasonMap[requestId]?.trim() || 'Withdrawn by parent/guardian via portal.',
      });
      setMessage(
        'Consent withdrawn immediately. Restricted data processing stopped and deletion review initiated.',
      );
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw consent.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-dvh bg-[#000000] text-[#FFFFFF] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#1E1E22] pb-5">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#A1A1AA]">
              SCARVEX EDU AI — Parent &amp; Guardian Portal
            </p>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#FFFFFF]">
              Verifiable Consent &amp; Child Privacy Controls
            </h1>
          </div>
          <button
            type="button"
            onClick={onReturnToApp}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#292929] bg-[#111111] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#52525B]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to App
          </button>
        </div>

        {/* Invitation Preview Banner */}
        {inviteToken && preview && (
          <div
            className={`rounded-2xl border p-4 text-xs ${
              preview.valid
                ? 'border-[#3A3A3E] bg-[#111111]'
                : 'border-[#52525B] bg-[#181818]'
            }`}
          >
            {preview.valid ? (
              <div className="space-y-1">
                <p className="font-semibold text-[#FFFFFF]">
                  Consent Invitation for {preview.studentDisplayName} ({preview.relationship})
                </p>
                <p className="text-[#A1A1AA]">
                  Intended recipient: {preview.guardianEmailMasked} • Expires{' '}
                  {preview.expiresAt ? new Date(preview.expiresAt).toLocaleString() : 'in 72 hours'}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[#E4E4E7]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{preview.error || 'Invitation link is invalid or expired.'}</span>
              </div>
            )}
          </div>
        )}

        {/* Legal / DPDP honesty notice */}
        <div className="rounded-2xl border border-[#222226] bg-[#0B0B0D] p-4 text-[11px] leading-relaxed text-[#A1A1AA] space-y-1">
          <p className="font-semibold text-[#FFFFFF]">
            DPDP Act, 2023 (Section 9) &amp; DPDP Rules, 2025 (Rule 10) Notice
          </p>
          <p>
            No Aadhaar numbers, PAN cards, or identity document scans are collected here. A simple
            email OTP or checkbox is <strong className="text-[#FFFFFF]">not</strong> accepted as
            proof of parent identity. This system supports external approved verification providers
            where configured and does not claim formal legal compliance without qualified Indian
            legal review.
          </p>
        </div>

        {!user || isGuest ? (
          <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-5 sm:p-6 space-y-4">
            <div className="space-y-1 text-xs">
              <h2 className="text-base font-semibold text-[#FFFFFF]">
                Sign in with your Parent or Guardian Account
              </h2>
              <p className="text-[#A1A1AA]">
                Use a separate adult account from the student’s account to view linked students,
                review privacy disclosures, and manage consent.
              </p>
            </div>
            <div className="max-w-md">
              <AuthCardForm
                showBrandHeader={false}
                showInlineRoleSwitcher={false}
                onAuthSuccess={() => void loadPortal()}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {message && (
              <div className="rounded-xl border border-[#3A3A3E] bg-[#141417] px-4 py-3 text-xs text-[#FFFFFF] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-[#52525B] bg-[#181818] px-4 py-3 text-xs text-[#FFFFFF] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Data collection & processing purposes */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-4 space-y-2 text-xs">
                <h2 className="font-semibold text-[#FFFFFF] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  Permitted Educational Processing
                </h2>
                <ul className="space-y-1.5 text-[11px] text-[#A1A1AA] list-disc pl-4">
                  {(portal?.dataPurposes || Object.keys(PURPOSE_LABELS)).map((p) => (
                    <li key={p}>{PURPOSE_LABELS[p] || p}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-4 space-y-2 text-xs">
                <h2 className="font-semibold text-[#FFFFFF] flex items-center gap-2">
                  <Lock className="h-4 w-4" />
                  Strictly Prohibited for Under-18 Learners
                </h2>
                <ul className="space-y-1.5 text-[11px] text-[#A1A1AA] list-disc pl-4">
                  {(portal?.prohibitedMinorPurposes || Object.keys(PROHIBITED_LABELS)).map((p) => (
                    <li key={p}>{PROHIBITED_LABELS[p] || p}</li>
                  ))}
                </ul>
                <p className="pt-1 text-[10px] text-[#71717A]">
                  Read our{' '}
                  <a
                    href="/privacy-policy"
                    className="underline text-[#D0D0D0] hover:text-[#FFFFFF]"
                  >
                    Privacy Policy
                  </a>{' '}
                  for full retention and grievance officer details.
                </p>
              </div>
            </div>

            {/* Linked students list (supports multiple students per guardian) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#FFFFFF]">
                  Linked Students ({portal?.students.length || 0})
                </h2>
                <span className="text-[11px] text-[#A1A1AA]">
                  KYC Provider:{' '}
                  {portal?.kycProviderConfigured
                    ? portal.kycProviderName || 'Configured'
                    : 'Not Configured (PENDING state enforced)'}
                </span>
              </div>

              {loading ? (
                <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-6 text-xs text-[#A1A1AA]">
                  Loading linked student requests...
                </div>
              ) : !portal || portal.students.length === 0 ? (
                <div className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-6 text-xs text-[#A1A1AA]">
                  No student accounts are linked to this guardian account yet. Open a student’s
                  secure invitation link while signed in here to link their account.
                </div>
              ) : (
                portal.students.map((st) => {
                  const req = st.activeRequest;
                  const verified = req?.verificationOutcome === 'VERIFIED_ADULT_GUARDIAN';
                  return (
                    <div
                      key={st.studentUid}
                      className="rounded-2xl border border-[#292929] bg-[#0B0B0D] p-5 space-y-4 text-xs"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[#1E1E22] pb-3">
                        <div>
                          <h3 className="text-base font-semibold text-[#FFFFFF]">
                            {st.studentDisplayName}
                          </h3>
                          <p className="text-[11px] text-[#A1A1AA]">
                            Relationship: {st.relationship} • Age Band:{' '}
                            {st.ageBand === 'under_13'
                              ? 'Under 13'
                              : st.ageBand === '13_to_17'
                                ? '13–17'
                                : st.ageBand}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <span className="rounded-lg border border-[#3A3A3E] bg-[#16161A] px-2.5 py-1 text-[11px] font-semibold text-[#FFFFFF]">
                            Status: {st.consentStatus}
                          </span>
                          {req && (
                            <span className="rounded-lg border border-[#292929] bg-[#111111] px-2.5 py-1 text-[11px] text-[#D0D0D0]">
                              Verification: {req.verificationOutcome}
                            </span>
                          )}
                        </div>
                      </div>

                      {req && (
                        <div className="space-y-3">
                          {req.verificationNote && (
                            <p className="rounded-xl border border-[#222226] bg-[#121215] px-3 py-2 text-[11px] text-[#D0D0D0]">
                              {req.verificationNote}
                            </p>
                          )}

                          <textarea
                            rows={2}
                            value={reasonMap[req.requestId] || ''}
                            onChange={(e) =>
                              setReasonMap((prev) => ({
                                ...prev,
                                [req.requestId]: e.target.value,
                              }))
                            }
                            placeholder="Optional note for rejection or withdrawal (saved in audit history)"
                            className="w-full rounded-xl border border-[#292929] bg-[#121215] px-3 py-2 text-xs text-[#FFFFFF] placeholder:text-[#71717A] focus:border-[#FFFFFF] focus:outline-none"
                          />

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => void handleVerifyIdentity(req.requestId)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#3A3A3E] bg-[#16161A] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#FFFFFF] disabled:opacity-60"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {busyId === `verify:${req.requestId}`
                                ? 'Checking provider...'
                                : 'Run Guardian Verification'}
                            </button>

                            <button
                              type="button"
                              disabled={busyId !== null || !verified || req.status === 'APPROVED'}
                              title={
                                !verified
                                  ? 'Approval requires verified adult guardian identity from an approved provider'
                                  : undefined
                              }
                              onClick={() => void handleDecision(req.requestId, 'APPROVED')}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-40"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve Consent
                            </button>

                            <button
                              type="button"
                              disabled={busyId !== null || req.status === 'REJECTED'}
                              onClick={() => void handleDecision(req.requestId, 'REJECTED')}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#292929] bg-[#111111] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#71717A] disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>

                            {(req.status === 'APPROVED' || req.status === 'PENDING') && (
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void handleWithdraw(req.requestId)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#52525B] bg-[#0B0B0D] px-3.5 py-2 text-xs font-semibold text-[#E4E4E7] hover:border-[#FFFFFF] disabled:opacity-50"
                              >
                                Withdraw Consent
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {st.history.length > 0 && (
                        <div className="space-y-1.5 border-t border-[#1E1E22] pt-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                            Request History
                          </p>
                          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                            {st.history.map((h) => (
                              <div
                                key={h.recordId}
                                className="rounded-lg border border-[#1E1E22] bg-[#111114] px-3 py-2 text-[11px]"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[#FFFFFF]">
                                  <span className="font-semibold">{h.action}</span>
                                  <span className="text-[10px] text-[#71717A]">
                                    {new Date(h.timestamp).toLocaleString()}
                                  </span>
                                </div>
                                <p className="text-[#A1A1AA] mt-0.5">{h.note}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
