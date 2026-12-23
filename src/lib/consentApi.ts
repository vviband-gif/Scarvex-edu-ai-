import { auth } from './firebase';

export type ConsentStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'EXPIRED';

export type AgeBand = 'under_13' | '13_to_17' | '18_plus';

export type VerificationOutcome =
  | 'NOT_STARTED'
  | 'PENDING_PROVIDER'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'VERIFIED_ADULT_GUARDIAN'
  | 'FAILED';

export type ScreeningStatus =
  | 'not_started'
  | 'completed_likely_minor'
  | 'completed_uncertain'
  | 'completed_likely_adult'
  | 'skipped_to_dob'
  | 'camera_unavailable'
  | 'provider_unavailable';

export interface ConsentEligibilityDto {
  userId: string;
  birthYear: number;
  birthMonth: number;
  ageBand: AgeBand;
  isMinor: boolean;
  consentStatus: ConsentStatus;
  dpdpNoticeVersion: string;
  screeningStatus: ScreeningStatus;
  screeningEstimate?: string;
  screeningCompletedAt?: string;
  restrictedReason?: string;
  deletionWorkflowStatus?: 'none' | 'requested_on_withdrawal';
  createdAt: string;
  updatedAt: string;
}

export interface ConsentRequestDto {
  requestId: string;
  studentUid: string;
  studentDisplayName: string;
  guardianUid?: string;
  guardianEmailMasked?: string;
  relationship?: 'Parent' | 'Legal Guardian';
  status: ConsentStatus;
  purposes: string[];
  noticeVersion: string;
  verificationMethod: string;
  verificationOutcome: VerificationOutcome;
  verificationProvider?: string;
  verificationRef?: string;
  verificationNote?: string;
  decisionAt?: string;
  withdrawnAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsentHistoryDto {
  recordId: string;
  requestId: string;
  studentUid: string;
  guardianUid?: string;
  action: string;
  verificationMethod: string;
  verificationOutcome: VerificationOutcome;
  noticeVersion: string;
  timestamp: string;
  note: string;
}

export interface ConsentInvitePreviewDto {
  inviteId: string;
  requestId: string;
  guardianEmailMasked: string;
  guardianNameHint: string;
  relationship: 'Parent' | 'Legal Guardian';
  status: 'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED';
  emailDeliveryStatus: 'sent' | 'provider_not_configured' | 'failed';
  expiresAt: string;
  createdAt: string;
  resentCount: number;
}

export interface StudentConsentStatusResponse {
  dpdpNoticeVersion: string;
  dpdpCommencementNotice: string;
  eligibility: ConsentEligibilityDto | null;
  consentStatus: ConsentStatus | 'UNVERIFIED';
  isRestricted: boolean;
  restrictedReason: string | null;
  activeRequest: ConsentRequestDto | null;
  latestInvite: ConsentInvitePreviewDto | null;
  history: ConsentHistoryDto[];
  providers: {
    guardianKycConfigured: boolean;
    guardianKycProvider: string | null;
    emailDeliveryConfigured: boolean;
  };
  prohibitedMinorPurposes: string[];
  permittedCorePurposes: string[];
}

export interface GuardianPortalStudentDto {
  studentUid: string;
  studentDisplayName: string;
  relationship: 'Parent' | 'Legal Guardian';
  linkedAt: string;
  ageBand: AgeBand | 'unknown';
  consentStatus: ConsentStatus;
  activeRequest: ConsentRequestDto | null;
  history: ConsentHistoryDto[];
}

export interface GuardianPortalResponse {
  guardianUid: string;
  guardianEmailMasked: string;
  newlyLinkedMessage: string | null;
  dpdpNoticeVersion: string;
  kycProviderConfigured: boolean;
  kycProviderName: string | null;
  dataPurposes: string[];
  prohibitedMinorPurposes: string[];
  students: GuardianPortalStudentDto[];
}

export interface AdminConsentOverviewResponse {
  generatedAt: string;
  dpdpNoticeVersion: string;
  counts: {
    totalRequests: number;
    pendingVerification: number;
    pendingConsent: number;
    approved: number;
    rejected: number;
    withdrawn: number;
    expired: number;
    notRequiredAdults: number;
    withdrawalDeletionsQueued: number;
  };
  auditLogs: Array<{
    logId: string;
    timestamp: string;
    eventType: string;
    actorRole: string;
    outcome: string;
    detail: string;
  }>;
  privacyGuarantee: string;
}

export interface InviteValidationResponse {
  valid: boolean;
  inviteId?: string;
  requestId?: string;
  studentDisplayName?: string;
  relationship?: 'Parent' | 'Legal Guardian';
  guardianEmailMasked?: string;
  expiresAt?: string;
  noticeVersion?: string;
  purposes?: string[];
  prohibitedMinorPurposes?: string[];
  verificationOutcome?: VerificationOutcome;
  status?: string;
  error?: string;
}

export interface CameraAnalyzeResponse {
  estimate: 'likely_under_18' | 'uncertain_range' | 'likely_18_plus';
  lightingOk: boolean;
  confidenceNote: string;
  isVerifiedAge: false;
  biometricDataRetained: false;
  frameDiscardedImmediately: true;
  providerUsed: string;
}

async function getBearerHeader(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) return {};
  try {
    const token = await currentUser.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function consentFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getBearerHeader();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...((init.headers as Record<string, string> | undefined) || {}),
  };
  const resp = await fetch(path, { ...init, headers });
  const data = (await resp.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!resp.ok) {
    const err = new Error(data?.error || `Request failed (${resp.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = resp.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

export function fetchConsentStatus(): Promise<StudentConsentStatusResponse> {
  return consentFetch<StudentConsentStatusResponse>('/api/consent/status', { method: 'GET' });
}

export function submitDateOfBirthEligibility(payload: {
  dateOfBirth: string;
  studentDisplayName?: string;
}): Promise<{
  eligibility: ConsentEligibilityDto;
  consentStatus: ConsentStatus;
  isMinor: boolean;
  status: StudentConsentStatusResponse;
}> {
  return consentFetch('/api/consent/check-age-eligibility', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createGuardianInvitation(payload: {
  guardianName: string;
  guardianEmail: string;
  relationship: 'Parent' | 'Legal Guardian';
  studentDisplayName?: string;
}): Promise<{
  inviteId: string;
  requestId: string;
  portalUrl: string;
  expiresAt: string;
  guardianEmailMasked: string;
  emailDeliveryStatus: 'sent' | 'provider_not_configured' | 'failed';
  message: string;
  status: StudentConsentStatusResponse;
}> {
  return consentFetch('/api/consent/invitations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resendGuardianInvitation(payload: {
  inviteId: string;
  guardianEmail: string;
}): Promise<{
  inviteId: string;
  portalUrl: string;
  expiresAt: string;
  emailDeliveryStatus: 'sent' | 'provider_not_configured' | 'failed';
  status: StudentConsentStatusResponse;
}> {
  return consentFetch('/api/consent/invitations/resend', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function validateInvitationToken(token: string): Promise<InviteValidationResponse> {
  const resp = await fetch(`/api/consent/invitations/validate?token=${encodeURIComponent(token)}`);
  return (await resp.json().catch(() => ({ valid: false, error: 'Unable to validate invitation link.' }))) as InviteValidationResponse;
}

export function fetchGuardianPortal(token?: string): Promise<GuardianPortalResponse> {
  const q = token ? `?token=${encodeURIComponent(token)}` : '';
  return consentFetch<GuardianPortalResponse>(`/api/consent/guardian/portal${q}`, { method: 'GET' });
}

export function verifyGuardianIdentity(payload: {
  requestId: string;
  providerAssertion?: string;
}): Promise<{
  configured: boolean;
  verified: boolean;
  verificationOutcome: VerificationOutcome;
  provider: string;
  note: string;
  request: ConsentRequestDto;
}> {
  return consentFetch('/api/consent/guardian/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitGuardianDecision(payload: {
  requestId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
}): Promise<{ ok: boolean; status: ConsentStatus; request: ConsentRequestDto }> {
  return consentFetch('/api/consent/guardian/decision', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function withdrawGuardianConsent(payload: {
  requestId: string;
  reason?: string;
}): Promise<{
  ok: boolean;
  status: ConsentStatus;
  deletionWorkflowStatus: string;
  request: ConsentRequestDto;
}> {
  return consentFetch('/api/consent/guardian/withdraw', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminConsentOverview(): Promise<AdminConsentOverviewResponse> {
  return consentFetch<AdminConsentOverviewResponse>('/api/consent/admin/overview', {
    method: 'GET',
  });
}

export function analyzeCameraFrameEphemeral(payload: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}): Promise<CameraAnalyzeResponse> {
  return consentFetch<CameraAnalyzeResponse>('/api/consent/camera-screening/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function recordCameraScreeningStatus(payload: {
  screeningStatus: ScreeningStatus;
  estimate?: string;
}): Promise<{ ok: boolean; screeningStatus: ScreeningStatus; completedAt: string }> {
  return consentFetch('/api/consent/camera-screening/record', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
