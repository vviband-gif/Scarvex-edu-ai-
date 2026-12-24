import React, { useEffect, useState } from 'react';
import {
  Scale,
  ShieldCheck,
  Cookie,
  Download,
  Printer,
  FileJson,
  Trash2,
  UserX,
  MessageSquareWarning,
  Baby,
  CheckCircle2,
  AlertTriangle,
  Lock,
  BookOpen,
  History,
  Settings2,
  X,
} from 'lucide-react';
import {
  AgeGroup,
  PrivacyRequestType,
  useLegal,
} from '../context/LegalContext';
import { useStudy } from '../context/StudyContext';
import {
  downloadLegalDocument,
  LEGAL_REVIEW_NOTICE,
  LegalDocId,
  printLegalDocument,
} from '../lib/legalDocuments';
import { LegalMarkdownBody } from './LegalDocumentModal';
import { AiDisclaimerNotice } from './AiDisclaimerNotice';
import { StudentConsentPanel } from './consent/StudentConsentPanel';

type LegalTab = 'policies' | 'privacy_cookies' | 'child_safety' | 'grievance_admin';

interface LegalCenterViewProps {
  initialTab?: LegalTab;
}

const REQUEST_TYPE_LABELS: Record<PrivacyRequestType, string> = {
  data_export: 'Data Export (JSON)',
  data_correction: 'Data Correction',
  data_deletion: 'Data Deletion',
  account_deactivation: 'Account Deactivation',
  account_deletion: 'Account Deletion',
  consent_withdrawal: 'Consent Withdrawal',
  grievance: 'Grievance Redressal',
};

const AGE_GROUP_LABELS: Record<AgeGroup, string> = {
  under_13: 'Under 13 years (Child Protection Mode)',
  '13_to_17': '13 to 17 years (Under-18 Minor Mode)',
  '18_plus': '18 years and older (Adult Learner)',
};

export const LegalCenterView: React.FC<LegalCenterViewProps> = ({
  initialTab = 'policies',
}) => {
  const { user, isGuest } = useStudy();
  const {
    legalDocuments,
    orderedLegalDocuments,
    isAdmin,
    cookiePrefs,
    ageGroup,
    latestConsent,
    consentHistory,
    hasPendingPolicyUpdate,
    updateCookiePreferences,
    recordPolicyAcceptance,
    withdrawOptionalConsent,
    withdrawAllConsent,
    parentalConsent,
    isMinorAccount,
    isChildAccountRestricted,
    activeGuardianChallengeCode,
    setAccountAgeGroup,
    initiateParentalConsent,
    verifyParentalConsentCode,
    revokeParentalConsent,
    privacyRequests,
    exportPersonalData,
    submitPrivacyRequest,
    cancelPrivacyRequest,
    publishLegalDocumentVersion,
    legalFeedback,
    clearLegalFeedback,
  } = useLegal();

  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);
  const [selectedDocId, setSelectedDocId] = useState<LegalDocId>('terms');
  const [showStudentSummary, setShowStudentSummary] = useState(false);

  // Cookie toggles
  const [prefCookies, setPrefCookies] = useState(cookiePrefs.preferences);
  const [analyticsCookies, setAnalyticsCookies] = useState(cookiePrefs.analytics);
  const [commsOptIn, setCommsOptIn] = useState(latestConsent?.communicationsOptIn ?? false);

  // Privacy Request form
  const [reqType, setReqType] = useState<PrivacyRequestType>('data_deletion');
  const [reqSubject, setReqSubject] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [reqConsent, setReqConsent] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqSubmitting, setReqSubmitting] = useState(false);

  // Child safety / Parental consent form
  const [guardianName, setGuardianName] = useState(parentalConsent?.guardianName || '');
  const [guardianEmail, setGuardianEmail] = useState(parentalConsent?.guardianEmail || '');
  const [guardianRelation, setGuardianRelation] = useState<'Parent' | 'Legal Guardian'>(
    parentalConsent?.relationship || 'Parent',
  );
  const [guardianDeclarationChecked, setGuardianDeclarationChecked] = useState(false);
  const [guardianCodeInput, setGuardianCodeInput] = useState('');
  const [guardianStatusMsg, setGuardianStatusMsg] = useState<string | null>(null);
  const [guardianError, setGuardianError] = useState<string | null>(null);

  // Grievance form
  const [grievanceCategory, setGrievanceCategory] = useState('Privacy & Data Protection');
  const [grievanceSubject, setGrievanceSubject] = useState('');
  const [grievanceDetails, setGrievanceDetails] = useState('');
  const [grievanceEmail, setGrievanceEmail] = useState(user?.email || '');
  const [grievanceConsent, setGrievanceConsent] = useState(false);
  const [grievanceError, setGrievanceError] = useState<string | null>(null);
  const [grievanceSubmitting, setGrievanceSubmitting] = useState(false);

  // Admin Legal Document Editor
  const [adminDocId, setAdminDocId] = useState<LegalDocId>('terms');
  const [adminTitle, setAdminTitle] = useState(legalDocuments.terms.title);
  const [adminVersion, setAdminVersion] = useState(legalDocuments.terms.version);
  const [adminUpdatedDate, setAdminUpdatedDate] = useState(legalDocuments.terms.lastUpdated);
  const [adminSummary, setAdminSummary] = useState(legalDocuments.terms.summary);
  const [adminStudentSummary, setAdminStudentSummary] = useState(legalDocuments.terms.studentSummary);
  const [adminBody, setAdminBody] = useState(legalDocuments.terms.bodyMarkdown);
  const [adminResult, setAdminResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [adminSaving, setAdminSaving] = useState(false);

  useEffect(() => {
    setPrefCookies(cookiePrefs.preferences);
    setAnalyticsCookies(isMinorAccount ? false : cookiePrefs.analytics);
  }, [cookiePrefs.preferences, cookiePrefs.analytics, isMinorAccount]);

  useEffect(() => {
    setCommsOptIn(latestConsent?.communicationsOptIn ?? false);
  }, [latestConsent?.communicationsOptIn]);

  useEffect(() => {
    const doc = legalDocuments[adminDocId];
    setAdminTitle(doc.title);
    setAdminVersion(doc.version);
    setAdminUpdatedDate(doc.lastUpdated);
    setAdminSummary(doc.summary);
    setAdminStudentSummary(doc.studentSummary);
    setAdminBody(doc.bodyMarkdown);
    setAdminResult(null);
  }, [adminDocId, legalDocuments]);

  const activeDoc = legalDocuments[selectedDocId];

  const handleSavePrivacyChoices = async () => {
    await updateCookiePreferences({
      preferences: prefCookies,
      analytics: isMinorAccount ? false : analyticsCookies,
    });
    await recordPolicyAcceptance({
      actionType: 'communications_update',
      termsAccepted: latestConsent?.termsAccepted ?? true,
      privacyAccepted: latestConsent?.privacyAccepted ?? true,
      communicationsOptIn: isMinorAccount ? false : commsOptIn,
    });
  };

  const handleSubmitDataRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError(null);
    if (!reqConsent) {
      setReqError('Please agree to the Privacy Policy and Terms & Conditions before submitting.');
      return;
    }
    setReqSubmitting(true);
    try {
      await submitPrivacyRequest({
        requestType: reqType,
        subject:
          reqSubject.trim() || `${REQUEST_TYPE_LABELS[reqType]} Request`,
        details:
          reqDetails.trim() ||
          `Student submitted a ${REQUEST_TYPE_LABELS[reqType]} request via SCARVEX EDU AI Legal & Privacy Center.`,
        contactEmail: user?.email || undefined,
      });
      setReqSubject('');
      setReqDetails('');
      setReqConsent(false);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  const handleCreateGuardianConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardianError(null);
    setGuardianStatusMsg(null);
    if (!isMinorAccount) {
      setGuardianError('Select an Under-13 or 13–17 age group first to configure parental consent.');
      return;
    }
    try {
      const { verificationCode } = await initiateParentalConsent({
        studentAgeGroup: ageGroup as 'under_13' | '13_to_17',
        guardianName,
        guardianEmail,
        relationship: guardianRelation,
      });
      setGuardianStatusMsg(
        `Guardian record saved. Verification Code generated: ${verificationCode}. Have the parent/guardian tick the declaration and confirm below.`,
      );
    } catch (err) {
      setGuardianError(err instanceof Error ? err.message : 'Unable to save guardian record.');
    }
  };

  const handleVerifyGuardianCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardianError(null);
    setGuardianStatusMsg(null);
    if (!guardianDeclarationChecked) {
      setGuardianError('Parent or legal guardian must confirm the consent declaration checkbox first.');
      return;
    }
    const res = await verifyParentalConsentCode(guardianCodeInput);
    if (res.ok) {
      setGuardianStatusMsg(res.message);
      setGuardianCodeInput('');
    } else {
      setGuardianError(res.message);
    }
  };

  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrievanceError(null);
    if (grievanceSubject.trim().length < 3) {
      setGrievanceError('Please enter a grievance subject (at least 3 characters).');
      return;
    }
    if (grievanceDetails.trim().length < 10) {
      setGrievanceError('Please describe your concern (at least 10 characters).');
      return;
    }
    if (!grievanceConsent) {
      setGrievanceError('Please agree to the Privacy Policy and Terms & Conditions before submitting.');
      return;
    }
    setGrievanceSubmitting(true);
    try {
      await submitPrivacyRequest({
        requestType: 'grievance',
        subject: `[${grievanceCategory}] ${grievanceSubject.trim()}`,
        details: grievanceDetails.trim(),
        contactEmail: grievanceEmail.trim() || user?.email || undefined,
      });
      setGrievanceSubject('');
      setGrievanceDetails('');
      setGrievanceConsent(false);
    } catch (err) {
      setGrievanceError(err instanceof Error ? err.message : 'Failed to lodge grievance.');
    } finally {
      setGrievanceSubmitting(false);
    }
  };

  const handleAdminPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminSaving(true);
    setAdminResult(null);
    try {
      const res = await publishLegalDocumentVersion({
        docId: adminDocId,
        title: adminTitle,
        version: adminVersion,
        lastUpdated: adminUpdatedDate,
        summary: adminSummary,
        studentSummary: adminStudentSummary,
        bodyMarkdown: adminBody,
      });
      setAdminResult(res);
    } finally {
      setAdminSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-16 text-white">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-[#292929] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#D0D0D0]">
            <Scale className="h-4 w-4" />
            SCARVEX EDU AI · SCARVEX LABS
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Legal & Privacy Center
          </h1>
          <p className="max-w-2xl text-sm text-[#A1A1AA]">
            Transparent policies, consent audit logs, DPDP Act (India) privacy controls, under-18
            student safety, and formal grievance redressal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
          <span className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 tabular-nums">
            Terms {legalDocuments.terms.version}
          </span>
          <span className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5 tabular-nums">
            Privacy {legalDocuments.privacy.version}
          </span>
          <span className="rounded-lg border border-[#292929] bg-[#111111] px-3 py-1.5">
            {isGuest ? 'Local Guest Mode' : user?.emailVerified ? 'Verified Cloud Sync' : 'Account Active'}
          </span>
        </div>
      </header>

      {/* Feedback & Policy Update Alerts */}
      {legalFeedback && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#808080] bg-[#181818] px-4 py-3 text-sm text-[#FFFFFF]">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D0D0D0]" />
            <span>{legalFeedback}</span>
          </div>
          <button
            type="button"
            onClick={clearLegalFeedback}
            aria-label="Dismiss notification"
            className="text-[#A1A1AA] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {hasPendingPolicyUpdate && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#292929] bg-[#181818] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D0D0D0]" />
            <div className="text-xs leading-relaxed text-[#FFFFFF]">
              <strong className="text-white">Updated Legal Policies Available: </strong>
              Our Terms ({legalDocuments.terms.version}) or Privacy Policy (
              {legalDocuments.privacy.version}) have been updated since your last acceptance.
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void recordPolicyAcceptance({
                actionType: 'policy_reacceptance',
                termsAccepted: true,
                privacyAccepted: true,
                communicationsOptIn: latestConsent?.communicationsOptIn ?? false,
              })
            }
            className="shrink-0 rounded-lg bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
          >
            Acknowledge Updated Policies
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav
        aria-label="Legal center sections"
        className="flex flex-wrap gap-2 border-b border-[#292929] pb-3"
      >
        {(
          [
            { id: 'policies', label: `All Policies (${orderedLegalDocuments.length})`, icon: Scale },
            { id: 'privacy_cookies', label: 'Privacy & Cookies', icon: Cookie },
            { id: 'child_safety', label: 'Child & Student Safety', icon: Baby },
            {
              id: 'grievance_admin',
              label: isAdmin ? 'Grievance & Admin' : 'Grievance Redressal',
              icon: MessageSquareWarning,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[#FFFFFF] bg-[#181818] text-white'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA] hover:border-[#292929] hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#D0D0D0]' : 'text-[#A1A1AA]'}`} />
              {tab.label}
              {tab.id === 'child_safety' && isChildAccountRestricted && (
                <span className="h-2 w-2 rounded-full bg-[#FFFFFF]" aria-label="Action needed" />
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: ALL 10 LEGAL POLICIES */}
      {activeTab === 'policies' && (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          {/* Sidebar list of all 10 legal documents */}
          <aside className="space-y-1.5">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Official Legal Documents ({orderedLegalDocuments.length})
            </p>
            {orderedLegalDocuments.map((doc, idx) => {
              const selected = doc.docId === selectedDocId;
              return (
                <button
                  key={doc.docId}
                  type="button"
                  onClick={() => setSelectedDocId(doc.docId)}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                    selected
                      ? 'border-[#FFFFFF] bg-[#181818] text-white'
                      : 'border-[#292929] bg-[#111111] text-[#D0D0D0] hover:border-[#292929] hover:text-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-snug">
                      {idx + 1}. {doc.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#A1A1AA]">{doc.category}</div>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium tabular-nums text-[#A1A1AA]">
                    {doc.version}
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Document Reader */}
          <article className="min-w-0 rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-7">
            <div className="flex flex-col gap-4 border-b border-[#292929] pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                  <span className="font-semibold text-[#D0D0D0]">{activeDoc.category}</span>
                  <span>•</span>
                  <span className="tabular-nums">Version {activeDoc.version}</span>
                  <span>•</span>
                  <span className="tabular-nums">Last Updated {activeDoc.lastUpdated}</span>
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-white">{activeDoc.title}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowStudentSummary((s) => !s)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    showStudentSummary
                      ? 'border-[#FFFFFF] bg-[#181818] text-[#FFFFFF]'
                      : 'border-[#292929] bg-black text-[#D0D0D0] hover:border-[#292929] hover:text-white'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Student Summary
                </button>
                <button
                  type="button"
                  onClick={() => downloadLegalDocument(activeDoc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B] hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => printLegalDocument(activeDoc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B] hover:text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
              </div>
            </div>

            {showStudentSummary && (
              <div className="mt-5 rounded-xl border border-[#292929] bg-[#181818] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                  Student-Friendly Explanation
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#FFFFFF]">
                  {activeDoc.studentSummary}
                </p>
              </div>
            )}

            {activeDoc.docId === 'ai_disclaimer' && (
              <div className="mt-5">
                <AiDisclaimerNotice />
              </div>
            )}

            <div className="mt-5">
              <LegalMarkdownBody markdown={activeDoc.bodyMarkdown} />
            </div>

            <div className="mt-8 rounded-xl border border-[#292929] bg-black p-4 text-xs leading-relaxed text-[#A1A1AA]">
              {LEGAL_REVIEW_NOTICE}
            </div>
          </article>
        </div>
      )}

      {/* TAB 2: PRIVACY, COOKIES, DATA EXPORT, DELETION & CONSENT LOG */}
      {activeTab === 'privacy_cookies' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Granular Cookie & Communication Preferences */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <Cookie className="h-5 w-5 text-[#D0D0D0]" />
                <h2 className="text-base font-semibold text-white">
                  Cookie & Communication Preferences
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Optional categories are disabled by default until you explicitly enable them. You
                may withdraw consent at any time.
              </p>

              <div className="mt-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#292929] bg-black p-3.5">
                  <div>
                    <p className="font-semibold text-white">Essential & Authentication Storage</p>
                    <p className="mt-0.5 text-[#A1A1AA]">
                      Login security, CSRF protection, and local offline study sync.
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#A1A1AA]">Always Active</span>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#292929] bg-black p-3.5">
                  <div>
                    <p className="font-semibold text-white">Preference Storage (Optional)</p>
                    <p className="mt-0.5 text-[#A1A1AA]">
                      Stores theme variant, preferred language, and certificate style choices.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefCookies}
                    onChange={(e) => setPrefCookies(e.target.checked)}
                    className="h-4 w-4 accent-[#D0D0D0]"
                  />
                </label>

                <label
                  className={`flex items-center justify-between gap-3 rounded-xl border border-[#292929] bg-black p-3.5 ${
                    isMinorAccount ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-white">Optional Analytics</p>
                    <p className="mt-0.5 text-[#A1A1AA]">
                      {isMinorAccount
                        ? 'Locked OFF for under-18 student accounts under India DPDP Act child protections.'
                        : 'Platform performance diagnostics. Never used for targeted ads.'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={isMinorAccount}
                    checked={isMinorAccount ? false : analyticsCookies}
                    onChange={(e) => setAnalyticsCookies(e.target.checked)}
                    className="h-4 w-4 accent-[#D0D0D0]"
                  />
                </label>

                <label
                  className={`flex items-center justify-between gap-3 rounded-xl border border-[#292929] bg-black p-3.5 ${
                    isMinorAccount ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div>
                    <p className="font-semibold text-white">Optional Product Updates & Notices</p>
                    <p className="mt-0.5 text-[#A1A1AA]">
                      {isMinorAccount
                        ? 'Disabled for under-18 student accounts.'
                        : 'Occasional non-essential product updates (opt-in only).'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={isMinorAccount}
                    checked={isMinorAccount ? false : commsOptIn}
                    onChange={(e) => setCommsOptIn(e.target.checked)}
                    className="h-4 w-4 accent-[#D0D0D0]"
                  />
                </label>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleSavePrivacyChoices()}
                  className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                >
                  Save Consent Preferences
                </button>
                <button
                  type="button"
                  onClick={() => void withdrawOptionalConsent()}
                  className="rounded-lg border border-[#292929] bg-black px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B]"
                >
                  Withdraw Optional Consent
                </button>
              </div>
            </section>

            {/* DPDP Privacy Rights: Export, Data Deletion, Deactivation, Deletion */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#D0D0D0]" />
                <h2 className="text-base font-semibold text-white">
                  Your Data Rights (DPDP Act, 2023)
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Download a complete JSON copy of your records or submit a tracked deletion,
                deactivation, or consent-withdrawal request.
              </p>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void exportPersonalData()}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#808080] bg-[#181818] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#222222]"
                >
                  <FileJson className="h-4 w-4 text-[#D0D0D0]" />
                  Export My Data (JSON)
                </button>
                <button
                  type="button"
                  onClick={() => void withdrawAllConsent()}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#808080] bg-black px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:border-[#52525B]"
                >
                  <UserX className="h-4 w-4" />
                  Withdraw All Processing Consent
                </button>
              </div>

              <form onSubmit={handleSubmitDataRequest} className="mt-5 space-y-3 border-t border-[#292929] pt-4">
                <p className="text-xs font-semibold text-white">
                  Submit Data Deletion / Account Deactivation / Account Deletion Request
                </p>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'data_correction', label: 'Data Correction', icon: Settings2 },
                      { id: 'data_deletion', label: 'Data Deletion', icon: Trash2 },
                      { id: 'account_deactivation', label: 'Deactivation', icon: Lock },
                      { id: 'account_deletion', label: 'Account Deletion', icon: UserX },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = reqType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setReqType(item.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#FFFFFF] bg-[#181818] text-white'
                            : 'border-[#292929] bg-black text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={reqSubject}
                  onChange={(e) => setReqSubject(e.target.value)}
                  placeholder={`Subject (e.g., ${REQUEST_TYPE_LABELS[reqType]} for my account)`}
                  maxLength={160}
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                />

                <textarea
                  rows={3}
                  value={reqDetails}
                  onChange={(e) => setReqDetails(e.target.value)}
                  placeholder="Optional details (e.g., specific notes/PDFs to erase, whether to revoke public certificate verification, or reason for deactivation)"
                  maxLength={2500}
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                />

                <label className="flex items-start gap-2 text-[11px] text-[#D0D0D0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reqConsent}
                    onChange={(e) => setReqConsent(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
                  />
                  <span className="leading-snug">
                    I agree to the{' '}
                    <a href="/privacy-policy" className="text-white underline hover:opacity-80">
                      Privacy Policy
                    </a>{' '}
                    and{' '}
                    <a href="/terms" className="text-white underline hover:opacity-80">
                      Terms &amp; Conditions
                    </a>
                    , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
                  </span>
                </label>

                {reqError && <p className="text-xs text-[#D0D0D0]">{reqError}</p>}

                <button
                  type="submit"
                  disabled={reqSubmitting}
                  className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#181818] disabled:opacity-50"
                >
                  {reqSubmitting ? 'Logging Request...' : `Submit ${REQUEST_TYPE_LABELS[reqType]} Request`}
                </button>
              </form>
            </section>
          </div>

          {/* Consent Audit Log & Privacy Request Tracker */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#D0D0D0]" />
                  <h3 className="text-sm font-semibold text-white">Policy Consent Audit Trail</h3>
                </div>
                <span className="text-xs tabular-nums text-[#A1A1AA]">
                  {consentHistory.length} record{consentHistory.length === 1 ? '' : 's'}
                </span>
              </div>

              {consentHistory.length === 0 ? (
                <p className="mt-4 text-xs text-[#A1A1AA]">
                  No consent records logged yet for this session. Save preferences above or review
                  and accept policies to create an immutable timestamped record.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {consentHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-[#292929]/80 bg-black p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold capitalize text-white">
                          {entry.actionType.replace(/_/g, ' ')}
                        </span>
                        <span className="tabular-nums text-[11px] text-[#A1A1AA]">
                          {new Date(entry.recordedAtIso).toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#A1A1AA]">
                        <span>Terms: {entry.termsAccepted ? `Accepted (${entry.termsVersion})` : 'Withdrawn'}</span>
                        <span>Privacy: {entry.privacyAccepted ? `Accepted (${entry.privacyVersion})` : 'Withdrawn'}</span>
                        <span>Analytics: {entry.analyticsCookiesOptIn ? 'On' : 'Off'}</span>
                        <span>Comms: {entry.communicationsOptIn ? 'On' : 'Off'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">Privacy & Grievance Requests</h3>
                <span className="text-xs tabular-nums text-[#A1A1AA]">
                  {privacyRequests.length} logged
                </span>
              </div>

              {privacyRequests.length === 0 ? (
                <p className="mt-4 text-xs text-[#A1A1AA]">
                  No privacy, export, deletion, or grievance requests submitted yet.
                </p>
              ) : (
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {privacyRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-[#292929]/80 bg-black p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#FFFFFF]">
                          {req.referenceCode}
                        </span>
                        <span className="text-[11px] capitalize text-[#D0D0D0]">{req.status.replace('_', ' ')}</span>
                      </div>
                      <p className="mt-1 font-medium text-white">{req.subject}</p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                        <span>{REQUEST_TYPE_LABELS[req.requestType]}</span>
                        {(req.status === 'submitted' || req.status === 'in_review') && (
                          <button
                            type="button"
                            onClick={() => void cancelPrivacyRequest(req.id)}
                            className="text-[#A1A1AA] underline hover:text-white"
                          >
                            Cancel Request
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: CHILD & STUDENT SAFETY (INDIA DPDP ACT SECTION 9) */}
      {activeTab === 'child_safety' && (
        <div className="space-y-6">
          <StudentConsentPanel
            onOpenGuardianPortal={() => {
              window.location.assign('/?guardian_portal=1');
            }}
          />

          {/* Status Banner */}
          <div
            className={`rounded-2xl border p-5 ${
              isChildAccountRestricted
                ? 'border-[#808080] bg-[#181818]'
                : 'border-[#292929] bg-[#111111]'
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                  Student Safety & DPDP Act Child Protection Status
                </p>
                <h2 className="text-lg font-semibold text-white">
                  {isChildAccountRestricted
                    ? 'Restricted Minor Mode — Verifiable Parent/Guardian Consent Pending'
                    : isMinorAccount
                      ? 'Minor Account Verified by Parent / Legal Guardian'
                      : 'Adult Learner Account (18+)'}
                </h2>
                <p className="text-xs leading-relaxed text-[#D0D0D0]">
                  SCARVEX EDU AI enforces zero targeted advertising, zero behavioral tracking, and
                  mandatory verifiable parent or legal guardian consent for learners under 18.
                </p>
              </div>
              <span className="shrink-0 rounded-lg border border-[#292929] bg-black px-3 py-1.5 text-xs font-semibold text-white">
                {AGE_GROUP_LABELS[ageGroup]}
              </span>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Age Category & Guardian Setup */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-white">1. Student Age Group</h3>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Under India’s Digital Personal Data Protection Act, 2023, students under 18 require
                verifiable parent or legal guardian consent.
              </p>

              <div className="mt-3 grid gap-2">
                {(['under_13', '13_to_17', '18_plus'] as AgeGroup[]).map((group) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => void setAccountAgeGroup(group)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                      ageGroup === group
                        ? 'border-[#FFFFFF] bg-[#181818] text-white'
                        : 'border-[#292929] bg-black text-[#D0D0D0] hover:border-[#292929]'
                    }`}
                  >
                    <span>{AGE_GROUP_LABELS[group]}</span>
                    {ageGroup === group && <CheckCircle2 className="h-4 w-4 text-[#D0D0D0]" />}
                  </button>
                ))}
              </div>

              {isMinorAccount && (
                <form onSubmit={handleCreateGuardianConsent} className="mt-5 space-y-3 border-t border-[#292929] pt-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#FFFFFF]">
                    2. Parent / Legal Guardian Details
                  </h4>
                  <input
                    type="text"
                    required
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Parent or Legal Guardian Full Name"
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                    placeholder="Parent or Legal Guardian Email Address"
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                  <select
                    value={guardianRelation}
                    onChange={(e) =>
                      setGuardianRelation(e.target.value as 'Parent' | 'Legal Guardian')
                    }
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    <option value="Parent">Parent</option>
                    <option value="Legal Guardian">Legal Guardian</option>
                  </select>

                  <button
                    type="submit"
                    className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                  >
                    Generate Guardian Verification Code
                  </button>
                </form>
              )}
            </section>

            {/* Guardian Verification & Revocation */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-white">
                Parent / Guardian Verification & Control
              </h3>

              {!isMinorAccount ? (
                <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#D0D0D0]">
                  <p>
                    Your account is currently registered as 18 years or older. If this account is
                    used by a learner under 18, switch the age group on the left to activate
                    verifiable parental consent controls immediately.
                  </p>
                  <div className="rounded-xl border border-[#292929] bg-black p-4">
                    <p className="font-semibold text-white">Student-Friendly Privacy Promise</p>
                    <p className="mt-1.5 text-[#A1A1AA]">
                      {legalDocuments.child_safety.studentSummary}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 space-y-4 text-xs">
                  {parentalConsent && (
                    <div className="rounded-xl border border-[#292929] bg-black p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {parentalConsent.guardianName} ({parentalConsent.relationship})
                        </span>
                        <span
                          className={`font-semibold uppercase ${
                            parentalConsent.status === 'verified'
                              ? 'text-[#D0D0D0]'
                              : parentalConsent.status === 'revoked'
                                ? 'text-[#D0D0D0]'
                                : 'text-[#D0D0D0]'
                          }`}
                        >
                          {parentalConsent.status}
                        </span>
                      </div>
                      <p className="text-[#A1A1AA]">{parentalConsent.guardianEmail}</p>
                      <p className="text-[11px] text-[#A1A1AA]">
                        Verification Hash stored (SHA-256) • Updated{' '}
                        {new Date(parentalConsent.updatedAtIso).toLocaleString()}
                      </p>
                    </div>
                  )}

                  {activeGuardianChallengeCode && (
                    <div className="rounded-xl border border-[#808080] bg-[#181818] p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                        Active Guardian Verification Code
                      </p>
                      <p className="mt-1 font-mono text-base font-bold tracking-widest text-white">
                        {activeGuardianChallengeCode}
                      </p>
                      <p className="mt-1 text-[11px] text-[#D0D0D0]">
                        Share this code with the parent or legal guardian to complete the verifiable
                        consent declaration below.
                      </p>
                    </div>
                  )}

                  {parentalConsent && parentalConsent.status !== 'verified' && (
                    <form onSubmit={handleVerifyGuardianCode} className="space-y-3">
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#292929] bg-black p-3">
                        <input
                          type="checkbox"
                          checked={guardianDeclarationChecked}
                          onChange={(e) => setGuardianDeclarationChecked(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[#D0D0D0]"
                        />
                        <span className="leading-relaxed text-[#D0D0D0]">
                          I confirm that I am the parent or legal guardian of this under-18 student
                          and give verifiable consent under India’s DPDP Act, 2023 for educational
                          use of SCARVEX EDU AI with zero ads and zero behavioral tracking.
                        </span>
                      </label>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={guardianCodeInput}
                          onChange={(e) => setGuardianCodeInput(e.target.value)}
                          placeholder="Enter guardian code (e.g. GRD-XXXXXX)"
                          className="flex-1 rounded-lg border border-[#292929] bg-black px-3 py-2 font-mono text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7]"
                        >
                          Verify Consent
                        </button>
                      </div>
                    </form>
                  )}

                  {parentalConsent?.status === 'verified' && (
                    <button
                      type="button"
                      onClick={() => void revokeParentalConsent()}
                      className="rounded-lg border border-[#808080] bg-black px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#52525B]"
                    >
                      Revoke Parent / Guardian Consent
                    </button>
                  )}

                  {guardianStatusMsg && (
                    <p className="text-xs text-[#D0D0D0]">{guardianStatusMsg}</p>
                  )}
                  {guardianError && <p className="text-xs text-[#D0D0D0]">{guardianError}</p>}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 4: GRIEVANCE REDRESSAL & ADMIN LEGAL VERSION MANAGER */}
      {activeTab === 'grievance_admin' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Grievance Redressal Submission */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <MessageSquareWarning className="h-5 w-5 text-[#D0D0D0]" />
                <h2 className="text-base font-semibold text-white">
                  Lodge a Privacy, Safety, or Legal Grievance
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                Submit a formal grievance under India’s DPDP Act, 2023 and IT Rules. You will
                receive an instant reference ID for tracking.
              </p>

              <form onSubmit={handleSubmitGrievance} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">Category</label>
                  <select
                    value={grievanceCategory}
                    onChange={(e) => setGrievanceCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                  >
                    <option value="Privacy & Data Protection">Privacy & Data Protection</option>
                    <option value="Child & Student Safety">Child & Student Safety</option>
                    <option value="AI Response / Accuracy Concern">AI Response / Accuracy Concern</option>
                    <option value="Copyright / IP Notice">Copyright / IP Notice</option>
                    <option value="Account / Certificate Dispute">Account / Certificate Dispute</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    value={grievanceEmail}
                    onChange={(e) => setGrievanceEmail(e.target.value)}
                    placeholder="your-email@example.com"
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">Subject</label>
                  <input
                    type="text"
                    required
                    value={grievanceSubject}
                    onChange={(e) => setGrievanceSubject(e.target.value)}
                    placeholder="Brief summary of your grievance"
                    maxLength={140}
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">Details</label>
                  <textarea
                    rows={4}
                    required
                    value={grievanceDetails}
                    onChange={(e) => setGrievanceDetails(e.target.value)}
                    placeholder="Describe the issue, relevant dates, and requested resolution..."
                    maxLength={2400}
                    className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white placeholder-[#808080] focus:border-[#FFFFFF] focus:outline-none"
                  />
                </div>

                <label className="flex items-start gap-2 text-[11px] text-[#D0D0D0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grievanceConsent}
                    onChange={(e) => setGrievanceConsent(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
                  />
                  <span className="leading-snug">
                    I agree to the{' '}
                    <a href="/privacy-policy" className="text-white underline hover:opacity-80">
                      Privacy Policy
                    </a>{' '}
                    and{' '}
                    <a href="/terms" className="text-white underline hover:opacity-80">
                      Terms &amp; Conditions
                    </a>
                    , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
                  </span>
                </label>

                {grievanceError && <p className="text-xs text-[#D0D0D0]">{grievanceError}</p>}

                <button
                  type="submit"
                  disabled={grievanceSubmitting}
                  className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {grievanceSubmitting ? 'Submitting...' : 'Submit Grievance Ticket'}
                </button>
              </form>
            </section>

            {/* Grievance Officer Contact Card */}
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">
                Grievance Officer & Statutory Contact
              </h2>
              <div className="space-y-2.5 rounded-xl border border-[#292929] bg-black p-4 text-xs text-[#D0D0D0]">
                <p>
                  <strong className="text-white">Platform: </strong>SCARVEX EDU AI (SCARVEX LABS)
                </p>
                <p>
                  <strong className="text-white">Legal Entity: </strong>[LEGAL_ENTITY_NAME]
                </p>
                <p>
                  <strong className="text-white">Registered Address: </strong>[REGISTERED_ADDRESS]
                </p>
                <p>
                  <strong className="text-white">Grievance Officer: </strong>[GRIEVANCE_OFFICER_NAME]
                </p>
                <p>
                  <strong className="text-white">Grievance Email: </strong>[GRIEVANCE_OFFICER_EMAIL]
                </p>
                <p>
                  <strong className="text-white">Grievance Phone: </strong>[GRIEVANCE_OFFICER_PHONE]
                </p>
                <p>
                  <strong className="text-white">Working Hours: </strong>Monday to Friday, 10:00 AM – 6:00 PM IST (excluding Indian public holidays)
                </p>
                <p>
                  <strong className="text-white">Response SLA: </strong>Acknowledgement within 48 hours; resolution within 15 days (IT Rules) / 30 days (DPDP Rules)
                </p>
                <p>
                  <strong className="text-white">Privacy Contact: </strong>[PRIVACY_CONTACT_EMAIL]
                </p>
                <p>
                  <strong className="text-white">Jurisdiction: </strong>[JURISDICTION_CITY_STATE_INDIA]
                </p>
              </div>
              <p className="text-xs leading-relaxed text-[#A1A1AA]">
                Unresolved personal data grievances may be escalated to the{' '}
                <strong className="text-[#FFFFFF]">Data Protection Board of India</strong> under the
                Digital Personal Data Protection Act, 2023 once constituted and operational.
              </p>
              <div className="rounded-xl border border-[#292929] bg-black p-3.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                {LEGAL_REVIEW_NOTICE}
              </div>
            </section>
          </div>

          {/* Admin Legal Document Version Manager */}
          {isAdmin && (
            <section className="rounded-2xl border border-[#292929] bg-[#111111] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Settings2 className="h-5 w-5 text-[#D0D0D0]" />
                  <h2 className="text-base font-semibold text-white">
                    Admin Legal Document Version Manager
                  </h2>
                </div>
                <span className="text-xs text-[#FFFFFF]">Verified Administrator Access</span>
              </div>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Publish semantic version updates (e.g. v1.0.1 or v1.1.0) to Firestore. Updating
                Terms or Privacy Policy versions notifies students to review and re-acknowledge.
              </p>

              <form onSubmit={handleAdminPublish} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">Document</label>
                    <select
                      value={adminDocId}
                      onChange={(e) => setAdminDocId(e.target.value as LegalDocId)}
                      className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                    >
                      {orderedLegalDocuments.map((d) => (
                        <option key={d.docId} value={d.docId}>
                          {d.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">
                      Semantic Version
                    </label>
                    <input
                      type="text"
                      value={adminVersion}
                      onChange={(e) => setAdminVersion(e.target.value)}
                      placeholder="v1.1.0"
                      className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 font-mono text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#D0D0D0]">
                      Last Updated (YYYY-MM-DD)
                    </label>
                    <input
                      type="text"
                      value={adminUpdatedDate}
                      onChange={(e) => setAdminUpdatedDate(e.target.value)}
                      className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 font-mono text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={adminTitle}
                  onChange={(e) => setAdminTitle(e.target.value)}
                  placeholder="Document Title"
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                />

                <input
                  type="text"
                  value={adminSummary}
                  onChange={(e) => setAdminSummary(e.target.value)}
                  placeholder="Executive Summary"
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                />

                <input
                  type="text"
                  value={adminStudentSummary}
                  onChange={(e) => setAdminStudentSummary(e.target.value)}
                  placeholder="Student-Friendly Summary"
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 text-xs text-white focus:border-[#FFFFFF] focus:outline-none"
                />

                <textarea
                  rows={8}
                  value={adminBody}
                  onChange={(e) => setAdminBody(e.target.value)}
                  className="w-full rounded-lg border border-[#292929] bg-black px-3 py-2 font-mono text-xs text-[#FFFFFF] focus:border-[#FFFFFF] focus:outline-none"
                />

                {adminResult && (
                  <p className={`text-xs ${adminResult.ok ? 'text-[#D0D0D0]' : 'text-[#D0D0D0]'}`}>
                    {adminResult.message}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={adminSaving}
                  className="rounded-lg bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E4E4E7] disabled:opacity-50"
                >
                  {adminSaving ? 'Publishing Version...' : 'Publish New Legal Document Version'}
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
