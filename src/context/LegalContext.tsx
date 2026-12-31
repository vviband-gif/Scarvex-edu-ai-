import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStudy } from './StudyContext';
import {
  DEFAULT_LEGAL_DOCUMENTS,
  downloadPersonalDataExportJson,
  LEGAL_DOC_ORDER,
  LegalDocId,
  LegalDocumentData,
} from '../lib/legalDocuments';

export type AgeGroup = 'under_13' | '13_to_17' | '18_plus';
export type ConsentActionType =
  | 'registration_consent'
  | 'policy_reacceptance'
  | 'cookie_preferences'
  | 'consent_withdrawal'
  | 'communications_update';

export type PrivacyRequestType =
  | 'data_export'
  | 'data_correction'
  | 'data_deletion'
  | 'account_deactivation'
  | 'account_deletion'
  | 'consent_withdrawal'
  | 'grievance';

export type PrivacyRequestStatus = 'submitted' | 'in_review' | 'completed' | 'cancelled';

export interface CookiePreferences {
  decided: boolean;
  essential: true;
  authentication: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string | null;
}

export interface LegalConsentEntry {
  id: string;
  ownerId: string;
  actionType: ConsentActionType;
  termsAccepted: boolean;
  termsVersion: string;
  privacyAccepted: boolean;
  privacyVersion: string;
  communicationsOptIn: boolean;
  preferenceCookiesOptIn: boolean;
  analyticsCookiesOptIn: boolean;
  ageGroup: AgeGroup;
  parentalConsentRequired: boolean;
  recordedAtIso: string;
}

export interface ParentalConsentState {
  id: string;
  ownerId: string;
  studentAgeGroup: 'under_13' | '13_to_17';
  guardianName: string;
  guardianEmail: string;
  relationship: 'Parent' | 'Legal Guardian';
  verificationMethod: 'guardian_code_declaration' | 'email_declaration';
  verificationCodeHash: string;
  status: 'pending' | 'verified' | 'revoked';
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PrivacyRequestItem {
  id: string;
  ownerId: string;
  requestType: PrivacyRequestType;
  referenceCode: string;
  status: PrivacyRequestStatus;
  subject: string;
  details: string;
  contactEmail?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PendingRegistrationConsent {
  ageGroup: AgeGroup;
  dateOfBirth?: string;
  termsAccepted: boolean;
  privacyAccepted: boolean;
  communicationsOptIn: boolean;
  guardianName?: string;
  guardianEmail?: string;
  guardianRelationship?: 'Parent' | 'Legal Guardian';
  createdAtIso: string;
}

const COOKIE_PREFS_KEY = 'scarvex_cookie_prefs_v1';
const PENDING_REG_CONSENT_KEY = 'scarvex_pending_reg_consent_v1';
const LOCAL_LEGAL_PREFIX = 'scarvex_legal_state_v1_';
const ADMIN_EMAIL = 'vviband@gmail.com';
const GUARDIAN_DOC_ID = 'primary_guardian_consent';

const DEFAULT_COOKIE_PREFS: CookiePreferences = {
  decided: false,
  essential: true,
  authentication: true,
  preferences: false,
  analytics: false,
  updatedAt: null,
};

export function savePendingRegistrationConsent(payload: PendingRegistrationConsent): void {
  try {
    localStorage.setItem(PENDING_REG_CONSENT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function readPendingRegistrationConsent(): PendingRegistrationConsent | null {
  try {
    const raw = localStorage.getItem(PENDING_REG_CONSENT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingRegistrationConsent;
  } catch {
    return null;
  }
}

export function clearPendingRegistrationConsent(): void {
  try {
    localStorage.removeItem(PENDING_REG_CONSENT_KEY);
  } catch {
    // Ignore
  }
}

function makeDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SCX-PRV-${code}`;
}

function makeGuardianVerificationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GRD-${code}`;
}

async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input.trim().toUpperCase());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toIsoDate(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function loadCookiePrefsFromStorage(): CookiePreferences {
  try {
    const raw = localStorage.getItem(COOKIE_PREFS_KEY);
    if (!raw) return DEFAULT_COOKIE_PREFS;
    const parsed = JSON.parse(raw) as Partial<CookiePreferences>;
    return {
      decided: Boolean(parsed.decided),
      essential: true,
      authentication: true,
      preferences: Boolean(parsed.preferences),
      analytics: Boolean(parsed.analytics),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return DEFAULT_COOKIE_PREFS;
  }
}

interface LocalLegalSnapshot {
  consents: LegalConsentEntry[];
  parental: ParentalConsentState | null;
  requests: PrivacyRequestItem[];
  ageGroup: AgeGroup;
}

function readLocalLegalSnapshot(uid: string): LocalLegalSnapshot {
  try {
    const raw = localStorage.getItem(`${LOCAL_LEGAL_PREFIX}${uid}`);
    if (!raw) {
      return { consents: [], parental: null, requests: [], ageGroup: '18_plus' };
    }
    const parsed = JSON.parse(raw) as Partial<LocalLegalSnapshot>;
    return {
      consents: Array.isArray(parsed.consents) ? parsed.consents : [],
      parental: parsed.parental ?? null,
      requests: Array.isArray(parsed.requests) ? parsed.requests : [],
      ageGroup:
        parsed.ageGroup === 'under_13' || parsed.ageGroup === '13_to_17' || parsed.ageGroup === '18_plus'
          ? parsed.ageGroup
          : '18_plus',
    };
  } catch {
    return { consents: [], parental: null, requests: [], ageGroup: '18_plus' };
  }
}

function writeLocalLegalSnapshot(uid: string, snapshot: LocalLegalSnapshot): void {
  try {
    localStorage.setItem(`${LOCAL_LEGAL_PREFIX}${uid}`, JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors
  }
}

interface LegalContextValue {
  legalDocuments: Record<LegalDocId, LegalDocumentData>;
  orderedLegalDocuments: LegalDocumentData[];
  loadingLegal: boolean;
  isAdmin: boolean;

  // Modal reader
  modalDocId: LegalDocId | null;
  openLegalModal: (docId: LegalDocId) => void;
  closeLegalModal: () => void;

  // Cookies & Consent
  cookiePrefs: CookiePreferences;
  ageGroup: AgeGroup;
  latestConsent: LegalConsentEntry | null;
  consentHistory: LegalConsentEntry[];
  hasPendingPolicyUpdate: boolean;
  updateCookiePreferences: (prefs: { preferences: boolean; analytics: boolean }) => Promise<void>;
  acceptAllCookies: () => Promise<void>;
  acceptEssentialCookiesOnly: () => Promise<void>;
  recordPolicyAcceptance: (opts: {
    actionType: ConsentActionType;
    termsAccepted: boolean;
    privacyAccepted: boolean;
    communicationsOptIn: boolean;
    ageGroup?: AgeGroup;
  }) => Promise<void>;
  withdrawOptionalConsent: () => Promise<void>;
  withdrawAllConsent: () => Promise<void>;

  // Child & Student Safety (Under-18 Verifiable Parental Consent)
  parentalConsent: ParentalConsentState | null;
  isMinorAccount: boolean;
  isChildAccountRestricted: boolean;
  activeGuardianChallengeCode: string | null;
  setAccountAgeGroup: (group: AgeGroup) => Promise<void>;
  syncAgeGroupFromServer: (group: AgeGroup) => void;
  initiateParentalConsent: (input: {
    studentAgeGroup: 'under_13' | '13_to_17';
    guardianName: string;
    guardianEmail: string;
    relationship: 'Parent' | 'Legal Guardian';
  }) => Promise<{ verificationCode: string }>;
  verifyParentalConsentCode: (enteredCode: string) => Promise<{ ok: boolean; message: string }>;
  revokeParentalConsent: () => Promise<void>;

  // Privacy Rights & Grievance Redressal
  privacyRequests: PrivacyRequestItem[];
  exportPersonalData: () => Promise<PrivacyRequestItem>;
  submitPrivacyRequest: (input: {
    requestType: PrivacyRequestType;
    subject: string;
    details: string;
    contactEmail?: string;
  }) => Promise<PrivacyRequestItem>;
  cancelPrivacyRequest: (requestId: string) => Promise<void>;

  // Admin Legal Version Manager
  publishLegalDocumentVersion: (input: {
    docId: LegalDocId;
    title: string;
    version: string;
    lastUpdated: string;
    summary: string;
    studentSummary: string;
    bodyMarkdown: string;
  }) => Promise<{ ok: boolean; message: string }>;

  // Feedback banner
  legalFeedback: string | null;
  clearLegalFeedback: () => void;
}

const LegalContext = createContext<LegalContextValue | null>(null);

export const LegalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    isGuest,
    activeUid,
    profile,
    notes,
    decks,
    cardsByDeck,
    quizzes,
    pdfs,
    events,
    userBadges,
    streakHistory,
    certificates,
    notifications,
  } = useStudy();

  const [docOverrides, setDocOverrides] = useState<Partial<Record<LegalDocId, LegalDocumentData>>>({});
  const [loadingLegal, setLoadingLegal] = useState(false);
  const [modalDocId, setModalDocId] = useState<LegalDocId | null>(null);
  const [cookiePrefs, setCookiePrefs] = useState<CookiePreferences>(() => loadCookiePrefsFromStorage());
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('18_plus');
  const [consentHistory, setConsentHistory] = useState<LegalConsentEntry[]>([]);
  const [parentalConsent, setParentalConsent] = useState<ParentalConsentState | null>(null);
  const [privacyRequests, setPrivacyRequests] = useState<PrivacyRequestItem[]>([]);
  const [activeGuardianChallengeCode, setActiveGuardianChallengeCode] = useState<string | null>(null);
  const [legalFeedback, setLegalFeedback] = useState<string | null>(null);

  const committedPendingRef = useRef<string | null>(null);

  const canSyncFirestore = Boolean(user && !isGuest && user.emailVerified);
  const isAdmin = Boolean(user && !isGuest && user.emailVerified && user.email === ADMIN_EMAIL);

  const legalDocuments = useMemo<Record<LegalDocId, LegalDocumentData>>(() => {
    const merged = { ...DEFAULT_LEGAL_DOCUMENTS };
    for (const id of LEGAL_DOC_ORDER) {
      const override = docOverrides[id];
      if (override) {
        merged[id] = {
          ...merged[id],
          ...override,
          docId: id,
        };
      }
    }
    return merged;
  }, [docOverrides]);

  const orderedLegalDocuments = useMemo(
    () => LEGAL_DOC_ORDER.map((id) => legalDocuments[id]),
    [legalDocuments],
  );

  const latestConsent = consentHistory[0] ?? null;
  const isMinorAccount = ageGroup === 'under_13' || ageGroup === '13_to_17';
  const isChildAccountRestricted = isMinorAccount && parentalConsent?.status !== 'verified';

  const hasPendingPolicyUpdate = useMemo(() => {
    if (!latestConsent || !latestConsent.termsAccepted || !latestConsent.privacyAccepted) return false;
    return (
      latestConsent.termsVersion !== legalDocuments.terms.version ||
      latestConsent.privacyVersion !== legalDocuments.privacy.version
    );
  }, [latestConsent, legalDocuments.terms.version, legalDocuments.privacy.version]);

  const persistLocalSnapshot = useCallback(
    (
      uid: string,
      next: {
        consents?: LegalConsentEntry[];
        parental?: ParentalConsentState | null;
        requests?: PrivacyRequestItem[];
        ageGroup?: AgeGroup;
      },
    ) => {
      const current = readLocalLegalSnapshot(uid);
      writeLocalLegalSnapshot(uid, {
        consents: next.consents ?? current.consents,
        parental: next.parental !== undefined ? next.parental : current.parental,
        requests: next.requests ?? current.requests,
        ageGroup: next.ageGroup ?? current.ageGroup,
      });
    },
    [],
  );

  // Load public version-controlled legal document overrides from Firestore
  useEffect(() => {
    let active = true;
    const loadDocs = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'legal_documents'), where('docId', '!=', ''), limit(25)),
        );
        if (!active) return;
        const overrides: Partial<Record<LegalDocId, LegalDocumentData>> = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const docId = data.docId as LegalDocId;
          if (docId && docId in DEFAULT_LEGAL_DOCUMENTS) {
            overrides[docId] = {
              ...DEFAULT_LEGAL_DOCUMENTS[docId],
              docId,
              title: String(data.title || DEFAULT_LEGAL_DOCUMENTS[docId].title),
              version: String(data.version || DEFAULT_LEGAL_DOCUMENTS[docId].version),
              lastUpdated: String(data.lastUpdated || DEFAULT_LEGAL_DOCUMENTS[docId].lastUpdated),
              summary: String(data.summary || DEFAULT_LEGAL_DOCUMENTS[docId].summary),
              studentSummary: String(
                data.studentSummary || DEFAULT_LEGAL_DOCUMENTS[docId].studentSummary,
              ),
              bodyMarkdown: String(data.bodyMarkdown || DEFAULT_LEGAL_DOCUMENTS[docId].bodyMarkdown),
              updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
            };
          }
        });
        setDocOverrides(overrides);
      } catch {
        // Default legal documents remain active if offline or no overrides exist
      }
    };
    void loadDocs();
    return () => {
      active = false;
    };
  }, []);

  // Load per-user consents, parental consent, and privacy requests
  useEffect(() => {
    if (!activeUid) {
      setConsentHistory([]);
      setParentalConsent(null);
      setPrivacyRequests([]);
      setAgeGroup('18_plus');
      return;
    }

    const local = readLocalLegalSnapshot(activeUid);
    setConsentHistory(local.consents);
    setParentalConsent(local.parental);
    setPrivacyRequests(local.requests);
    setAgeGroup(local.ageGroup);

    if (!user || isGuest) return;

    let cancelled = false;
    const loadUserLegalRecords = async () => {
      setLoadingLegal(true);
      try {
        const [consentsSnap, parentalSnap, requestsSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'users', user.uid, 'legal_consents'),
              where('ownerId', '==', user.uid),
              orderBy('recordedAt', 'desc'),
              limit(25),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'users', user.uid, 'parental_consents'),
              where('ownerId', '==', user.uid),
              limit(5),
            ),
          ).catch(() => null),
          getDocs(
            query(
              collection(db, 'users', user.uid, 'privacy_requests'),
              where('ownerId', '==', user.uid),
              orderBy('createdAt', 'desc'),
              limit(25),
            ),
          ).catch(() => null),
        ]);

        if (cancelled) return;

        let nextConsents = local.consents;
        if (consentsSnap && !consentsSnap.empty) {
          nextConsents = consentsSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId || user.uid),
              actionType: (data.actionType || 'registration_consent') as ConsentActionType,
              termsAccepted: Boolean(data.termsAccepted),
              termsVersion: String(data.termsVersion || 'v1.0.0'),
              privacyAccepted: Boolean(data.privacyAccepted),
              privacyVersion: String(data.privacyVersion || 'v1.0.0'),
              communicationsOptIn: Boolean(data.communicationsOptIn),
              preferenceCookiesOptIn: Boolean(data.preferenceCookiesOptIn),
              analyticsCookiesOptIn: Boolean(data.analyticsCookiesOptIn),
              ageGroup: (data.ageGroup || '18_plus') as AgeGroup,
              parentalConsentRequired: Boolean(data.parentalConsentRequired),
              recordedAtIso: toIsoDate(data.recordedAt),
            };
          });
          setConsentHistory(nextConsents);
        }

        let nextParental = local.parental;
        if (parentalSnap && !parentalSnap.empty) {
          const d = parentalSnap.docs[0];
          const data = d.data();
          nextParental = {
            id: d.id,
            ownerId: String(data.ownerId || user.uid),
            studentAgeGroup: data.studentAgeGroup === 'under_13' ? 'under_13' : '13_to_17',
            guardianName: String(data.guardianName || ''),
            guardianEmail: String(data.guardianEmail || ''),
            relationship: data.relationship === 'Legal Guardian' ? 'Legal Guardian' : 'Parent',
            verificationMethod:
              data.verificationMethod === 'email_declaration'
                ? 'email_declaration'
                : 'guardian_code_declaration',
            verificationCodeHash: String(data.verificationCodeHash || ''),
            status:
              data.status === 'verified' || data.status === 'revoked' ? data.status : 'pending',
            createdAtIso: toIsoDate(data.createdAt),
            updatedAtIso: toIsoDate(data.updatedAt),
          };
          setParentalConsent(nextParental);
        }

        let nextRequests = local.requests;
        if (requestsSnap && !requestsSnap.empty) {
          nextRequests = requestsSnap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId || user.uid),
              requestType: (data.requestType || 'grievance') as PrivacyRequestType,
              referenceCode: String(data.referenceCode || 'SCX-PRV-000000'),
              status: (data.status || 'submitted') as PrivacyRequestStatus,
              subject: String(data.subject || 'Privacy Request'),
              details: String(data.details || ''),
              contactEmail: typeof data.contactEmail === 'string' ? data.contactEmail : undefined,
              createdAtIso: toIsoDate(data.createdAt),
              updatedAtIso: toIsoDate(data.updatedAt),
            };
          });
          setPrivacyRequests(nextRequests);
        }

        const derivedAgeGroup: AgeGroup =
          nextParental?.studentAgeGroup ?? nextConsents[0]?.ageGroup ?? local.ageGroup;
        setAgeGroup(derivedAgeGroup);

        writeLocalLegalSnapshot(user.uid, {
          consents: nextConsents,
          parental: nextParental,
          requests: nextRequests,
          ageGroup: derivedAgeGroup,
        });
      } finally {
        if (!cancelled) setLoadingLegal(false);
      }
    };

    void loadUserLegalRecords();
    return () => {
      cancelled = true;
    };
  }, [activeUid, user, isGuest]);

  // Enforce zero analytics cookies whenever account is identified as under-18
  useEffect(() => {
    if (isMinorAccount && cookiePrefs.analytics) {
      const safePrefs: CookiePreferences = {
        ...cookiePrefs,
        analytics: false,
        updatedAt: new Date().toISOString(),
      };
      setCookiePrefs(safePrefs);
      try {
        localStorage.setItem(COOKIE_PREFS_KEY, JSON.stringify(safePrefs));
      } catch {
        // Ignore
      }
    }
  }, [isMinorAccount, cookiePrefs]);

  const appendConsentRecord = useCallback(
    async (entry: Omit<LegalConsentEntry, 'id' | 'ownerId' | 'recordedAtIso'>) => {
      const uid = activeUid || 'guest_local';
      const id = makeDocId('cns');
      const nowIso = new Date().toISOString();
      const safeAnalytics =
        entry.ageGroup === 'under_13' || entry.ageGroup === '13_to_17'
          ? false
          : entry.analyticsCookiesOptIn;

      const record: LegalConsentEntry = {
        ...entry,
        analyticsCookiesOptIn: safeAnalytics,
        id,
        ownerId: uid,
        recordedAtIso: nowIso,
      };

      setConsentHistory((prev) => {
        const updated = [record, ...prev].slice(0, 30);
        persistLocalSnapshot(uid, { consents: updated, ageGroup: entry.ageGroup });
        return updated;
      });
      setAgeGroup(entry.ageGroup);

      if (canSyncFirestore && user) {
        try {
          await setDoc(doc(db, 'users', user.uid, 'legal_consents', id), {
            ownerId: user.uid,
            actionType: record.actionType,
            termsAccepted: record.termsAccepted,
            termsVersion: record.termsVersion,
            privacyAccepted: record.privacyAccepted,
            privacyVersion: record.privacyVersion,
            communicationsOptIn: record.communicationsOptIn,
            preferenceCookiesOptIn: record.preferenceCookiesOptIn,
            analyticsCookiesOptIn: record.analyticsCookiesOptIn,
            ageGroup: record.ageGroup,
            parentalConsentRequired: record.parentalConsentRequired,
            recordedAt: serverTimestamp(),
          });
        } catch {
          // Local audit trail preserved even when offline
        }
      }
    },
    [activeUid, canSyncFirestore, persistLocalSnapshot, user],
  );

  const initiateParentalConsent = useCallback(
    async (input: {
      studentAgeGroup: 'under_13' | '13_to_17';
      guardianName: string;
      guardianEmail: string;
      relationship: 'Parent' | 'Legal Guardian';
    }): Promise<{ verificationCode: string }> => {
      const uid = activeUid || 'guest_local';
      const guardianName = input.guardianName.trim().slice(0, 100);
      const guardianEmail = input.guardianEmail.trim().toLowerCase().slice(0, 160);
      if (guardianName.length < 2) {
        throw new Error('Please enter the parent or legal guardian’s full name.');
      }
      if (!guardianEmail.includes('@') || guardianEmail.length < 5) {
        throw new Error('Please enter a valid parent or guardian email address.');
      }

      const verificationCode = makeGuardianVerificationCode();
      const verificationCodeHash = await sha256Hex(verificationCode);
      const nowIso = new Date().toISOString();
      const existing = parentalConsent;

      const nextState: ParentalConsentState = {
        id: GUARDIAN_DOC_ID,
        ownerId: uid,
        studentAgeGroup: input.studentAgeGroup,
        guardianName,
        guardianEmail,
        relationship: input.relationship,
        verificationMethod: 'guardian_code_declaration',
        verificationCodeHash,
        status: 'pending',
        createdAtIso: existing?.createdAtIso || nowIso,
        updatedAtIso: nowIso,
      };

      setParentalConsent(nextState);
      setAgeGroup(input.studentAgeGroup);
      setActiveGuardianChallengeCode(verificationCode);
      persistLocalSnapshot(uid, { parental: nextState, ageGroup: input.studentAgeGroup });

      if (canSyncFirestore && user) {
        try {
          const ref = doc(db, 'users', user.uid, 'parental_consents', GUARDIAN_DOC_ID);
          if (existing && existing.ownerId === user.uid) {
            await updateDoc(ref, {
              guardianName,
              guardianEmail,
              relationship: input.relationship,
              verificationMethod: 'guardian_code_declaration',
              verificationCodeHash,
              status: 'pending',
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ownerId: user.uid,
              studentAgeGroup: input.studentAgeGroup,
              guardianName,
              guardianEmail,
              relationship: input.relationship,
              verificationMethod: 'guardian_code_declaration',
              verificationCodeHash,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Persisted locally if offline or awaiting email verification
        }
      }

      setLegalFeedback(
        'Guardian consent record created. Have your parent or legal guardian complete the verification code declaration below to unlock restricted study features.',
      );
      return { verificationCode };
    },
    [activeUid, canSyncFirestore, parentalConsent, persistLocalSnapshot, user],
  );

  // Auto-commit pending registration consent after sign-up completes
  useEffect(() => {
    if (!activeUid) return;
    if (committedPendingRef.current === activeUid) return;

    const pending = readPendingRegistrationConsent();
    if (!pending) return;

    committedPendingRef.current = activeUid;
    clearPendingRegistrationConsent();

    const commit = async () => {
      const minor = pending.ageGroup === 'under_13' || pending.ageGroup === '13_to_17';
      await appendConsentRecord({
        actionType: 'registration_consent',
        termsAccepted: pending.termsAccepted,
        termsVersion: legalDocuments.terms.version,
        privacyAccepted: pending.privacyAccepted,
        privacyVersion: legalDocuments.privacy.version,
        communicationsOptIn: minor ? false : pending.communicationsOptIn,
        preferenceCookiesOptIn: cookiePrefs.preferences,
        analyticsCookiesOptIn: minor ? false : cookiePrefs.analytics,
        ageGroup: pending.ageGroup,
        parentalConsentRequired: minor,
      });

      if (minor && pending.guardianName && pending.guardianEmail) {
        await initiateParentalConsent({
          studentAgeGroup: pending.ageGroup as 'under_13' | '13_to_17',
          guardianName: pending.guardianName,
          guardianEmail: pending.guardianEmail,
          relationship: pending.guardianRelationship || 'Parent',
        });
      }
    };

    void commit();
  }, [
    activeUid,
    appendConsentRecord,
    cookiePrefs.analytics,
    cookiePrefs.preferences,
    initiateParentalConsent,
    legalDocuments.privacy.version,
    legalDocuments.terms.version,
  ]);

  const updateCookiePreferences = useCallback(
    async (prefs: { preferences: boolean; analytics: boolean }) => {
      const safeAnalytics = isMinorAccount ? false : Boolean(prefs.analytics);
      const next: CookiePreferences = {
        decided: true,
        essential: true,
        authentication: true,
        preferences: Boolean(prefs.preferences),
        analytics: safeAnalytics,
        updatedAt: new Date().toISOString(),
      };
      setCookiePrefs(next);
      try {
        localStorage.setItem(COOKIE_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }

      if (activeUid) {
        await appendConsentRecord({
          actionType: 'cookie_preferences',
          termsAccepted: latestConsent?.termsAccepted ?? true,
          termsVersion: legalDocuments.terms.version,
          privacyAccepted: latestConsent?.privacyAccepted ?? true,
          privacyVersion: legalDocuments.privacy.version,
          communicationsOptIn: latestConsent?.communicationsOptIn ?? false,
          preferenceCookiesOptIn: next.preferences,
          analyticsCookiesOptIn: next.analytics,
          ageGroup,
          parentalConsentRequired: isMinorAccount,
        });
      }
      setLegalFeedback('Cookie preferences saved and recorded in your consent log.');
    },
    [
      activeUid,
      ageGroup,
      appendConsentRecord,
      isMinorAccount,
      latestConsent,
      legalDocuments.privacy.version,
      legalDocuments.terms.version,
    ],
  );

  const acceptAllCookies = useCallback(async () => {
    await updateCookiePreferences({ preferences: true, analytics: !isMinorAccount });
  }, [isMinorAccount, updateCookiePreferences]);

  const acceptEssentialCookiesOnly = useCallback(async () => {
    await updateCookiePreferences({ preferences: false, analytics: false });
  }, [updateCookiePreferences]);

  const recordPolicyAcceptance = useCallback(
    async (opts: {
      actionType: ConsentActionType;
      termsAccepted: boolean;
      privacyAccepted: boolean;
      communicationsOptIn: boolean;
      ageGroup?: AgeGroup;
    }) => {
      const targetAge = opts.ageGroup ?? ageGroup;
      const minor = targetAge === 'under_13' || targetAge === '13_to_17';
      await appendConsentRecord({
        actionType: opts.actionType,
        termsAccepted: opts.termsAccepted,
        termsVersion: legalDocuments.terms.version,
        privacyAccepted: opts.privacyAccepted,
        privacyVersion: legalDocuments.privacy.version,
        communicationsOptIn: minor ? false : opts.communicationsOptIn,
        preferenceCookiesOptIn: cookiePrefs.preferences,
        analyticsCookiesOptIn: minor ? false : cookiePrefs.analytics,
        ageGroup: targetAge,
        parentalConsentRequired: minor,
      });
      setLegalFeedback('Your legal consent preferences have been recorded.');
    },
    [
      ageGroup,
      appendConsentRecord,
      cookiePrefs.analytics,
      cookiePrefs.preferences,
      legalDocuments.privacy.version,
      legalDocuments.terms.version,
    ],
  );

  const withdrawOptionalConsent = useCallback(async () => {
    const nextCookies: CookiePreferences = {
      decided: true,
      essential: true,
      authentication: true,
      preferences: false,
      analytics: false,
      updatedAt: new Date().toISOString(),
    };
    setCookiePrefs(nextCookies);
    try {
      localStorage.setItem(COOKIE_PREFS_KEY, JSON.stringify(nextCookies));
    } catch {
      // Ignore
    }

    await appendConsentRecord({
      actionType: 'consent_withdrawal',
      termsAccepted: latestConsent?.termsAccepted ?? true,
      termsVersion: legalDocuments.terms.version,
      privacyAccepted: latestConsent?.privacyAccepted ?? true,
      privacyVersion: legalDocuments.privacy.version,
      communicationsOptIn: false,
      preferenceCookiesOptIn: false,
      analyticsCookiesOptIn: false,
      ageGroup,
      parentalConsentRequired: isMinorAccount,
    });
    setLegalFeedback('All optional communications, preference storage, and analytics consents have been withdrawn.');
  }, [
    ageGroup,
    appendConsentRecord,
    isMinorAccount,
    latestConsent,
    legalDocuments.privacy.version,
    legalDocuments.terms.version,
  ]);

  const submitPrivacyRequest = useCallback(
    async (input: {
      requestType: PrivacyRequestType;
      subject: string;
      details: string;
      contactEmail?: string;
    }): Promise<PrivacyRequestItem> => {
      const uid = activeUid || 'guest_local';
      const subject = input.subject.trim().slice(0, 160);
      const details = input.details.trim().slice(0, 2500);
      if (subject.length < 3) {
        throw new Error('Please enter a brief subject (at least 3 characters).');
      }

      const id = makeDocId('prv');
      const referenceCode = makeReferenceCode();
      const nowIso = new Date().toISOString();
      const contactEmail = (input.contactEmail || user?.email || '').trim().slice(0, 160);

      const item: PrivacyRequestItem = {
        id,
        ownerId: uid,
        requestType: input.requestType,
        referenceCode,
        status: 'submitted',
        subject,
        details,
        contactEmail: contactEmail || undefined,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      setPrivacyRequests((prev) => {
        const updated = [item, ...prev].slice(0, 40);
        persistLocalSnapshot(uid, { requests: updated });
        return updated;
      });

      if (canSyncFirestore && user) {
        try {
          const payload: Record<string, unknown> = {
            ownerId: user.uid,
            requestType: item.requestType,
            referenceCode: item.referenceCode,
            status: 'submitted',
            subject: item.subject,
            details: item.details,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (contactEmail) payload.contactEmail = contactEmail;
          await setDoc(doc(db, 'users', user.uid, 'privacy_requests', id), payload);
        } catch {
          // Retained locally if offline
        }
      }

      setLegalFeedback(`Request logged successfully. Tracking Reference: ${referenceCode}`);
      return item;
    },
    [activeUid, canSyncFirestore, persistLocalSnapshot, user],
  );

  const withdrawAllConsent = useCallback(async () => {
    await withdrawOptionalConsent();
    await appendConsentRecord({
      actionType: 'consent_withdrawal',
      termsAccepted: false,
      termsVersion: legalDocuments.terms.version,
      privacyAccepted: false,
      privacyVersion: legalDocuments.privacy.version,
      communicationsOptIn: false,
      preferenceCookiesOptIn: false,
      analyticsCookiesOptIn: false,
      ageGroup,
      parentalConsentRequired: isMinorAccount,
    });
    await submitPrivacyRequest({
      requestType: 'consent_withdrawal',
      subject: 'Full Data Processing Consent Withdrawal',
      details:
        'User exercised DPDP Act 2023 right to withdraw consent for personal data processing. Non-essential processing halted; account review/deletion options available.',
    });
  }, [
    ageGroup,
    appendConsentRecord,
    isMinorAccount,
    legalDocuments.privacy.version,
    legalDocuments.terms.version,
    submitPrivacyRequest,
    withdrawOptionalConsent,
  ]);

  const setAccountAgeGroup = useCallback(
    async (group: AgeGroup) => {
      const uid = activeUid || 'guest_local';
      setAgeGroup(group);
      persistLocalSnapshot(uid, { ageGroup: group });
      await appendConsentRecord({
        actionType: 'policy_reacceptance',
        termsAccepted: latestConsent?.termsAccepted ?? true,
        termsVersion: legalDocuments.terms.version,
        privacyAccepted: latestConsent?.privacyAccepted ?? true,
        privacyVersion: legalDocuments.privacy.version,
        communicationsOptIn: group === '18_plus' ? (latestConsent?.communicationsOptIn ?? false) : false,
        preferenceCookiesOptIn: cookiePrefs.preferences,
        analyticsCookiesOptIn: group === '18_plus' ? cookiePrefs.analytics : false,
        ageGroup: group,
        parentalConsentRequired: group !== '18_plus',
      });
    },
    [
      activeUid,
      appendConsentRecord,
      cookiePrefs.analytics,
      cookiePrefs.preferences,
      latestConsent,
      legalDocuments.privacy.version,
      legalDocuments.terms.version,
      persistLocalSnapshot,
    ],
  );

  const syncAgeGroupFromServer = useCallback(
    (group: AgeGroup) => {
      setAgeGroup((prev) => {
        if (prev === group) return prev;
        if (activeUid) {
          persistLocalSnapshot(activeUid, { ageGroup: group });
        }
        return group;
      });
    },
    [activeUid, persistLocalSnapshot],
  );

  const verifyParentalConsentCode = useCallback(
    async (enteredCode: string): Promise<{ ok: boolean; message: string }> => {
      if (!parentalConsent) {
        return { ok: false, message: 'No pending guardian record found. Submit guardian details first.' };
      }
      const cleaned = enteredCode.trim().toUpperCase();
      if (cleaned.length < 4) {
        return { ok: false, message: 'Enter the full guardian verification code.' };
      }

      const enteredHash = await sha256Hex(cleaned);
      if (enteredHash !== parentalConsent.verificationCodeHash) {
        return {
          ok: false,
          message: 'Verification code does not match the guardian declaration code.',
        };
      }

      if (canSyncFirestore && user) {
        return {
          ok: false,
          message:
            'Cloud accounts require server-verified parent or guardian approval through the Guardian Consent Portal. Send an invitation link to your parent/guardian to complete verification.',
        };
      }

      const uid = activeUid || 'guest_local';
      const nowIso = new Date().toISOString();
      const updated: ParentalConsentState = {
        ...parentalConsent,
        status: 'verified',
        updatedAtIso: nowIso,
      };
      setParentalConsent(updated);
      setActiveGuardianChallengeCode(null);
      persistLocalSnapshot(uid, { parental: updated });

      setLegalFeedback('Local preview guardian declaration recorded. Cloud access requires server-verified guardian approval.');
      return { ok: true, message: 'Local preview declaration completed.' };
    },
    [activeUid, canSyncFirestore, parentalConsent, persistLocalSnapshot, user],
  );

  const revokeParentalConsent = useCallback(async () => {
    if (!parentalConsent) return;
    const uid = activeUid || 'guest_local';
    const nowIso = new Date().toISOString();
    const updated: ParentalConsentState = {
      ...parentalConsent,
      status: 'revoked',
      updatedAtIso: nowIso,
    };
    setParentalConsent(updated);
    persistLocalSnapshot(uid, { parental: updated });

    if (canSyncFirestore && user) {
      try {
        await updateDoc(doc(db, 'users', user.uid, 'parental_consents', GUARDIAN_DOC_ID), {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Local revocation preserved
      }
    }

    setLegalFeedback(
      'Parental consent revoked. Under-18 account restrictions are now immediately active.',
    );
  }, [activeUid, canSyncFirestore, parentalConsent, persistLocalSnapshot, user]);

  const exportPersonalData = useCallback(async (): Promise<PrivacyRequestItem> => {
    const exportPayload = {
      platform: 'SCARVEX EDU AI',
      developer: 'SCARVEX LABS',
      exportedAt: new Date().toISOString(),
      legalBasis: 'Right of Access — Digital Personal Data Protection Act, 2023 (India)',
      account: {
        uid: activeUid || 'guest_local',
        email: user?.email || null,
        emailVerified: user?.emailVerified ?? false,
        mode: isGuest ? 'guest_local' : 'cloud_account',
        ageGroup,
      },
      profile: profile || null,
      legalConsents: consentHistory,
      cookiePreferences: cookiePrefs,
      parentalConsent: parentalConsent
        ? {
            studentAgeGroup: parentalConsent.studentAgeGroup,
            guardianName: parentalConsent.guardianName,
            guardianEmail: parentalConsent.guardianEmail,
            relationship: parentalConsent.relationship,
            status: parentalConsent.status,
            updatedAt: parentalConsent.updatedAtIso,
          }
        : null,
      privacyRequests,
      studyDataSummary: {
        notesCount: notes.length,
        flashcardDecksCount: decks.length,
        quizzesCount: quizzes.length,
        uploadedPdfsCount: pdfs.length,
        plannerEventsCount: events.length,
        unlockedBadgesCount: Object.keys(userBadges).length,
        certificatesCount: certificates.length,
      },
      studyData: {
        notes,
        flashcardDecks: decks,
        flashcardsByDeck: cardsByDeck,
        quizzes,
        pdfs: pdfs.map((p) => ({
          id: p.id,
          title: p.title,
          fileName: p.fileName,
          pageCount: p.pageCount,
          annotationsCount: p.annotations?.length || 0,
        })),
        studyEvents: events,
        unlockedBadges: userBadges,
        streakHistory,
        certificates,
        notifications,
      },
    };

    const stamp = new Date().toISOString().slice(0, 10);
    downloadPersonalDataExportJson(`SCARVEX-EDU-AI-Data-Export-${stamp}.json`, exportPayload);

    return submitPrivacyRequest({
      requestType: 'data_export',
      subject: 'Personal Data Export Downloaded (JSON)',
      details: `Self-service JSON data export generated on ${new Date().toISOString()} covering account profile, study records, certificates, and consent history.`,
    });
  }, [
    activeUid,
    ageGroup,
    cardsByDeck,
    certificates,
    consentHistory,
    cookiePrefs,
    decks,
    events,
    isGuest,
    notes,
    notifications,
    parentalConsent,
    pdfs,
    privacyRequests,
    profile,
    quizzes,
    streakHistory,
    submitPrivacyRequest,
    user?.email,
    user?.emailVerified,
    userBadges,
  ]);

  const cancelPrivacyRequest = useCallback(
    async (requestId: string) => {
      const uid = activeUid || 'guest_local';
      const nowIso = new Date().toISOString();
      setPrivacyRequests((prev) => {
        const updated = prev.map((req) =>
          req.id === requestId && (req.status === 'submitted' || req.status === 'in_review')
            ? { ...req, status: 'cancelled' as const, updatedAtIso: nowIso }
            : req,
        );
        persistLocalSnapshot(uid, { requests: updated });
        return updated;
      });

      if (canSyncFirestore && user) {
        try {
          await updateDoc(doc(db, 'users', user.uid, 'privacy_requests', requestId), {
            status: 'cancelled',
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Local update preserved
        }
      }
      setLegalFeedback('Privacy request cancelled.');
    },
    [activeUid, canSyncFirestore, persistLocalSnapshot, user],
  );

  const publishLegalDocumentVersion = useCallback(
    async (input: {
      docId: LegalDocId;
      title: string;
      version: string;
      lastUpdated: string;
      summary: string;
      studentSummary: string;
      bodyMarkdown: string;
    }): Promise<{ ok: boolean; message: string }> => {
      if (!isAdmin || !user) {
        return { ok: false, message: 'Administrator authorization required to publish legal versions.' };
      }

      const version = input.version.trim();
      if (!/^v[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) {
        return { ok: false, message: 'Version must follow semantic format such as v1.1.0.' };
      }
      if (input.title.trim().length < 3 || input.bodyMarkdown.trim().length < 20) {
        return { ok: false, message: 'Document title and content must be filled out.' };
      }

      const docRef = doc(db, 'legal_documents', input.docId);
      const payload = {
        docId: input.docId,
        title: input.title.trim().slice(0, 140),
        version,
        lastUpdated: input.lastUpdated.trim().slice(0, 20),
        summary: input.summary.trim().slice(0, 600),
        studentSummary: input.studentSummary.trim().slice(0, 600),
        bodyMarkdown: input.bodyMarkdown.trim().slice(0, 60000),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(docRef, payload);
        setDocOverrides((prev) => ({
          ...prev,
          [input.docId]: {
            ...DEFAULT_LEGAL_DOCUMENTS[input.docId],
            docId: input.docId,
            title: payload.title,
            version: payload.version,
            lastUpdated: payload.lastUpdated,
            summary: payload.summary,
            studentSummary: payload.studentSummary,
            bodyMarkdown: payload.bodyMarkdown,
            updatedBy: user.uid,
          },
        }));
        setLegalFeedback(`Published ${payload.title} (${payload.version}) to Firestore.`);
        return { ok: true, message: `Published ${payload.title} (${payload.version}).` };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to publish document.';
        return { ok: false, message: msg };
      }
    },
    [isAdmin, user],
  );

  const openLegalModal = useCallback((docId: LegalDocId) => setModalDocId(docId), []);
  const closeLegalModal = useCallback(() => setModalDocId(null), []);
  const clearLegalFeedback = useCallback(() => setLegalFeedback(null), []);

  const value = useMemo<LegalContextValue>(
    () => ({
      legalDocuments,
      orderedLegalDocuments,
      loadingLegal,
      isAdmin,
      modalDocId,
      openLegalModal,
      closeLegalModal,
      cookiePrefs,
      ageGroup,
      latestConsent,
      consentHistory,
      hasPendingPolicyUpdate,
      updateCookiePreferences,
      acceptAllCookies,
      acceptEssentialCookiesOnly,
      recordPolicyAcceptance,
      withdrawOptionalConsent,
      withdrawAllConsent,
      parentalConsent,
      isMinorAccount,
      isChildAccountRestricted,
      activeGuardianChallengeCode,
      setAccountAgeGroup,
      syncAgeGroupFromServer,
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
    }),
    [
      legalDocuments,
      orderedLegalDocuments,
      loadingLegal,
      isAdmin,
      modalDocId,
      openLegalModal,
      closeLegalModal,
      cookiePrefs,
      ageGroup,
      latestConsent,
      consentHistory,
      hasPendingPolicyUpdate,
      updateCookiePreferences,
      acceptAllCookies,
      acceptEssentialCookiesOnly,
      recordPolicyAcceptance,
      withdrawOptionalConsent,
      withdrawAllConsent,
      parentalConsent,
      isMinorAccount,
      isChildAccountRestricted,
      activeGuardianChallengeCode,
      setAccountAgeGroup,
      syncAgeGroupFromServer,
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
    ],
  );

  return <LegalContext.Provider value={value}>{children}</LegalContext.Provider>;
};

export function useLegal(): LegalContextValue {
  const ctx = useContext(LegalContext);
  if (!ctx) {
    throw new Error('useLegal must be used within a LegalProvider');
  }
  return ctx;
}
