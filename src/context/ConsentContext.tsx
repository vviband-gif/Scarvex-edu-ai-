import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useStudy } from './StudyContext';
import {
  clearPendingRegistrationConsent,
  readPendingRegistrationConsent,
} from './LegalContext';
import {
  clearPendingDobForServer,
  readPendingDobForServer,
} from '../lib/ageEligibility';
import {
  type ConsentStatus,
  createGuardianInvitation,
  fetchConsentStatus,
  recordCameraScreeningStatus,
  resendGuardianInvitation,
  type ScreeningStatus,
  type StudentConsentStatusResponse,
  submitDateOfBirthEligibility,
} from '../lib/consentApi';

const SCREENING_DISMISSED_PREFIX = 'scarvex_age_screen_done_v1_';

interface ConsentContextValue {
  statusData: StudentConsentStatusResponse | null;
  loading: boolean;
  consentStatus: ConsentStatus | 'UNVERIFIED';
  isBackendRestricted: boolean;
  isVerifiedAdult: boolean;
  isVerifiedMinor: boolean;
  latestShareableInviteUrl: string | null;
  cameraModalOpen: boolean;
  openCameraScreeningModal: () => void;
  closeCameraScreeningModal: () => void;
  refreshConsentStatus: () => Promise<void>;
  submitDob: (dateOfBirth: string, studentDisplayName?: string) => Promise<void>;
  sendInvite: (payload: {
    guardianName: string;
    guardianEmail: string;
    relationship: 'Parent' | 'Legal Guardian';
    studentDisplayName?: string;
  }) => Promise<{ portalUrl: string; emailDeliveryStatus: string; message: string }>;
  resendInvite: (inviteId: string, guardianEmail: string) => Promise<{ portalUrl: string; emailDeliveryStatus: string }>;
  completeCameraScreening: (screeningStatus: ScreeningStatus, estimate?: string) => Promise<void>;
  clearShareableInviteUrl: () => void;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

export function isGuardianPortalUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('guardian_portal') === '1' || window.location.pathname === '/guardian-portal';
}

export function getGuardianInviteTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const token = (params.get('token') || '').trim();
  return /^[a-f0-9]{64}$/i.test(token) ? token : '';
}

export const ConsentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, authReady } = useStudy();
  const [statusData, setStatusData] = useState<StudentConsentStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [latestShareableInviteUrl, setLatestShareableInviteUrl] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const evaluatedUidRef = useRef<string | null>(null);

  const isSignedInAccount = Boolean(authReady && user && !isGuest && user.uid);

  const refreshConsentStatus = useCallback(async () => {
    if (!isSignedInAccount) {
      setStatusData(null);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchConsentStatus();
      setStatusData(data);

      // Do NOT repeatedly scan returning users who already have server-evaluated eligibility or screening completion
      const localKey = `${SCREENING_DISMISSED_PREFIX}${user!.uid}`;
      let locallyCompleted = false;
      try {
        locallyCompleted = localStorage.getItem(localKey) === '1';
      } catch {
        locallyCompleted = false;
      }

      const hasServerEligibility = Boolean(data.eligibility && data.eligibility.birthYear > 0);
      const hasServerScreening = Boolean(
        data.eligibility && data.eligibility.screeningStatus !== 'not_started',
      );
      if (hasServerEligibility || hasServerScreening) {
        try {
          localStorage.setItem(localKey, '1');
        } catch {
          // ignore
        }
      }
    } catch {
      // Non-blocking fallback when offline or backend unreachable
    } finally {
      setLoading(false);
    }
  }, [isSignedInAccount, user]);

  useEffect(() => {
    if (!isSignedInAccount || !user?.uid) {
      evaluatedUidRef.current = null;
      setStatusData(null);
      setCameraModalOpen(false);
      return;
    }
    if (evaluatedUidRef.current === user.uid) return;
    evaluatedUidRef.current = user.uid;

    void (async () => {
      // Flush pending Date of Birth submitted during registration straight to server-side calculation
      const dedicatedPending = readPendingDobForServer();
      const legacyPending = readPendingRegistrationConsent();
      const pending = dedicatedPending || (legacyPending?.dateOfBirth ? {
        dateOfBirth: legacyPending.dateOfBirth,
        guardianName: legacyPending.guardianName,
        guardianEmail: legacyPending.guardianEmail,
        guardianRelationship: legacyPending.guardianRelationship,
      } : null);

      if (pending?.dateOfBirth) {
        try {
          const result = await submitDateOfBirthEligibility({
            dateOfBirth: pending.dateOfBirth,
            studentDisplayName: user.displayName || undefined,
          });
          setStatusData(result.status);
          try {
            localStorage.setItem(`${SCREENING_DISMISSED_PREFIX}${user.uid}`, '1');
          } catch {
            // ignore
          }
          // Only minors (<18) ever initiate a guardian invitation; adults (18+) skip straight through
          if (result.isMinor && pending.guardianEmail && pending.guardianName) {
            try {
              const inv = await createGuardianInvitation({
                guardianName: pending.guardianName,
                guardianEmail: pending.guardianEmail,
                relationship: pending.guardianRelationship || 'Parent',
                studentDisplayName: user.displayName || undefined,
              });
              setLatestShareableInviteUrl(inv.portalUrl);
              setStatusData(inv.status);
            } catch {
              // Student can re-enter guardian details inside Child Safety tab
            }
          }
          clearPendingDobForServer();
          clearPendingRegistrationConsent();
          return;
        } catch {
          // Fall through to status fetch so user can retry cleanly
        }
      }
      await refreshConsentStatus();
    })();
  }, [isSignedInAccount, user, refreshConsentStatus]);

  const submitDob = useCallback(
    async (dateOfBirth: string, studentDisplayName?: string) => {
      const res = await submitDateOfBirthEligibility({
        dateOfBirth,
        studentDisplayName: studentDisplayName || user?.displayName || undefined,
      });
      setStatusData(res.status);
      if (user?.uid) {
        try {
          localStorage.setItem(`${SCREENING_DISMISSED_PREFIX}${user.uid}`, '1');
        } catch {
          // ignore
        }
      }
      setCameraModalOpen(false);
    },
    [user],
  );

  const sendInvite = useCallback(
    async (payload: {
      guardianName: string;
      guardianEmail: string;
      relationship: 'Parent' | 'Legal Guardian';
      studentDisplayName?: string;
    }) => {
      const res = await createGuardianInvitation(payload);
      setLatestShareableInviteUrl(res.portalUrl);
      setStatusData(res.status);
      return {
        portalUrl: res.portalUrl,
        emailDeliveryStatus: res.emailDeliveryStatus,
        message: res.message,
      };
    },
    [],
  );

  const resendInvite = useCallback(async (inviteId: string, guardianEmail: string) => {
    const res = await resendGuardianInvitation({ inviteId, guardianEmail });
    setLatestShareableInviteUrl(res.portalUrl);
    setStatusData(res.status);
    return {
      portalUrl: res.portalUrl,
      emailDeliveryStatus: res.emailDeliveryStatus,
    };
  }, []);

  const completeCameraScreening = useCallback(
    async (screeningStatus: ScreeningStatus, estimate?: string) => {
      if (user?.uid) {
        try {
          localStorage.setItem(`${SCREENING_DISMISSED_PREFIX}${user.uid}`, '1');
        } catch {
          // ignore
        }
      }
      try {
        await recordCameraScreeningStatus({ screeningStatus, estimate });
      } catch {
        // Non-blocking
      }
      setCameraModalOpen(false);
      await refreshConsentStatus();
    },
    [user, refreshConsentStatus],
  );

  const hasEvaluatedBirthYear = Boolean(
    statusData?.eligibility && statusData.eligibility.birthYear > 0,
  );
  const isVerifiedAdult = Boolean(hasEvaluatedBirthYear && !statusData?.eligibility?.isMinor);
  const isVerifiedMinor = Boolean(hasEvaluatedBirthYear && statusData?.eligibility?.isMinor);
  // Adults (18+) and unscreened returning accounts are never blocked by parental consent checks.
  const isBackendRestricted = Boolean(isVerifiedMinor && statusData?.isRestricted);

  return (
    <ConsentContext.Provider
      value={{
        statusData,
        loading,
        consentStatus: statusData?.consentStatus || 'UNVERIFIED',
        isBackendRestricted,
        isVerifiedAdult,
        isVerifiedMinor,
        latestShareableInviteUrl,
        cameraModalOpen,
        openCameraScreeningModal: () => setCameraModalOpen(true),
        closeCameraScreeningModal: () => setCameraModalOpen(false),
        refreshConsentStatus,
        submitDob,
        sendInvite,
        resendInvite,
        completeCameraScreening,
        clearShareableInviteUrl: () => setLatestShareableInviteUrl(null),
      }}
    >
      {children}
    </ConsentContext.Provider>
  );
};

export function useConsent(): ConsentContextValue {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    throw new Error('useConsent must be used within ConsentProvider');
  }
  return ctx;
}
