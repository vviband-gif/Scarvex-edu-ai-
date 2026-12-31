import React, { useEffect, useId, useRef, useState } from 'react';
import { ConfirmationResult } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  School,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  appleProvider,
  auth,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  googleProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  updateProfile,
} from '../lib/firebase';
import {
  closeSystemBrowser,
  detectScarvexRuntime,
  isNativeApp,
  openSystemBrowser,
} from '../lib/nativeBridge';
import {
  readLastLoginPortalRole,
  savePendingAccountRole,
  useStudy,
} from '../context/StudyContext';
import {
  AgeGroup,
  savePendingRegistrationConsent,
  useLegal,
} from '../context/LegalContext';
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  validateAndNormalizePhone,
} from '../lib/phoneCountries';
import {
  calculateAgeFromDob,
  savePendingDobForServer,
} from '../lib/ageEligibility';
import {
  type ClientPhoneConfig,
  completeFirebasePhoneLink,
  DEFAULT_COMING_SOON_CONFIG,
  fetchPhoneAuthConfig,
  linkVerifiedPhoneToAccount,
  requestPhoneOtp,
  submitPhoneOtpVerification,
} from '../lib/phoneAuthApi';
import type { AccountRole } from '../types/study';
import {
  AuthAnimatedField,
  AuthLogoReveal,
  AuthRippleButton,
  OtpCodeBoxes,
  PasswordStrengthMeter,
  PhoneInputWithCountry,
  ProfileSetupPreview,
  ScarvexAuthLoader,
} from './AuthMotionPrimitives';
import { BouncyCheckmark } from './BouncyCheckmark';
import { AuthCreatorCredit } from './BrandAttribution';

export const SCARVEX_LOGO = '/logo.png';

type CardMode = 'login' | 'signup' | 'forgot' | 'phone';

function formatFirebaseAuthError(err: unknown, contextLabel = 'Sign-in'): string {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (/disallowed_useragent/i.test(rawMessage)) {
    return `${contextLabel} must open in your device browser. Please tap the button again to continue safely.`;
  }

  switch (code) {
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
      return `${contextLabel} window was closed before finishing. Tap the button to try again.`;
    case 'auth/cancelled-popup-request':
      return `Another ${contextLabel.toLowerCase()} window was opened. Please try again.`;
    case 'auth/unauthorized-domain':
      return 'This app domain is not authorized in Firebase Authentication settings yet. Please add it or sign in via the web app.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with your original method first.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your details and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'Unable to create an account with these details. If you already have an account, sign in or reset your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters with a mix of letters and numbers.';
    case 'auth/user-disabled':
      return 'Unable to sign in to this account. Please contact support for assistance.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait before trying again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return `${contextLabel} is not enabled in Firebase Console → Authentication → Sign-in method yet. Use another sign-in option or Guest.`;
    default:
      return rawMessage && rawMessage.trim() ? rawMessage : `${contextLabel} failed. Please try again.`;
  }
}

type AuthThrottleScope = 'login' | 'signup' | 'forgot' | 'otp';

interface AttemptThrottleResponse {
  ok?: boolean;
  locked?: boolean;
  failedAttempts?: number;
  remainingAttempts?: number;
  retryAfterSec?: number;
  error?: string;
}

const GENERIC_RESET_CONFIRMATION =
  'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';

function formatCooldownTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

async function fetchAttemptStatus(
  email: string,
  scope: AuthThrottleScope,
): Promise<AttemptThrottleResponse> {
  try {
    const resp = await fetch('/api/auth/attempt/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, scope }),
    });
    const data = (await resp.json().catch(() => ({}))) as AttemptThrottleResponse;
    if (resp.status === 429) {
      return {
        ...data,
        ok: false,
        locked: true,
        retryAfterSec: Math.max(1, Number(data.retryAfterSec) || 60),
      };
    }
    return data;
  } catch {
    return { ok: true, locked: false };
  }
}

async function reportAttemptFailure(
  email: string,
  scope: AuthThrottleScope,
  providerRateLimited = false,
): Promise<AttemptThrottleResponse> {
  try {
    const resp = await fetch('/api/auth/attempt/record-failure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        scope,
        ...(providerRateLimited ? { providerRateLimited: true } : {}),
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as AttemptThrottleResponse;
    if (resp.status === 429) {
      return {
        ...data,
        ok: false,
        locked: true,
        retryAfterSec: Math.max(1, Number(data.retryAfterSec) || 900),
      };
    }
    return data;
  } catch {
    return { ok: true, locked: false };
  }
}

async function clearAttemptCounter(
  idToken: string,
  email: string,
  scope: AuthThrottleScope,
): Promise<void> {
  try {
    await fetch('/api/auth/attempt/clear', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ email, scope }),
    });
  } catch {
    // non-fatal cleanup
  }
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

interface AuthCardFormProps {
  /** Compact spacing for fitting cleanly inside mobile onboarding screen */
  compact?: boolean;
  /** Whether to show the brand header inside the card (hidden when parent shows brand header) */
  showBrandHeader?: boolean;
  /** Controlled Student or Teacher login portal role */
  portalRole?: AccountRole;
  /** Callback when role is changed inline */
  onPortalRoleChange?: (role: AccountRole) => void;
  /** Show inline Student | Teacher switcher at top of card (defaults to true when portalRole is uncontrolled) */
  showInlineRoleSwitcher?: boolean;
  /** Called when authentication or guest access succeeds */
  onAuthSuccess?: () => void;
  /** Optional action to revisit the welcome tour */
  onRevisitTour?: () => void;
}

export function AuthCardForm({
  compact = false,
  showBrandHeader = true,
  portalRole,
  onPortalRoleChange,
  showInlineRoleSwitcher = true,
  onAuthSuccess,
  onRevisitTour,
}: AuthCardFormProps) {
  const { enterGuestMode, refreshPhoneStatus } = useStudy();
  const { openLegalModal } = useLegal();
  const prefersReducedMotion = useReducedMotion();
  const instanceId = useId();

  const [internalRole, setInternalRole] = useState<AccountRole>(() => readLastLoginPortalRole());
  const activeRole: AccountRole = portalRole ?? internalRole;
  const isTeacher = activeRole === 'teacher';

  const handleSelectRole = (nextRole: AccountRole) => {
    setInternalRole(nextRole);
    onPortalRoleChange?.(nextRole);
    setError(null);
    setInfo(null);
    if (nextRole === 'teacher') {
      setDateOfBirth('');
    }
  };

  const [mode, setMode] = useState<CardMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Teacher-specific signup metadata
  const [institutionName, setInstitutionName] = useState('');
  const [subjectSpecialty, setSubjectSpecialty] = useState('');

  // Registration consent & under-18 child safety (DOB evaluated authoritatively on server; NEVER pre-checked)
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState<'Parent' | 'Legal Guardian'>('Parent');
  const [termsChecked, setTermsChecked] = useState(false);
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [authConsentChecked, setAuthConsentChecked] = useState(false);
  const [commsChecked, setCommsChecked] = useState(false);

  // Mobile Phone OTP & SMS Provider Config (Default India +91)
  const [phoneConfig, setPhoneConfig] = useState<ClientPhoneConfig>(DEFAULT_COMING_SOON_CONFIG);
  const [phoneCountryIso, setPhoneCountryIso] = useState<string>(DEFAULT_PHONE_COUNTRY_ISO);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpMaskedPhone, setOtpMaskedPhone] = useState('');
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [verifiedPhoneProof, setVerifiedPhoneProof] = useState<{
    verificationProof: string;
    phoneE164: string;
    maskedPhone: string;
  } | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const [loadingBtn, setLoadingBtn] = useState<string | null>(null);
  const [loadingStage, setLoadingStage] = useState<string>('Authenticating...');
  const [loadingProgress, setLoadingProgress] = useState<number>(35);
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [nativeAuthUrl, setNativeAuthUrl] = useState<string | null>(null);
  const [nativeAuthProvider, setNativeAuthProvider] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const [lockoutRemainingSec, setLockoutRemainingSec] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);

  const nativePollTimerRef = useRef<number | null>(null);
  const nativeAuthSessionRef = useRef<{ state: string; pollToken: string } | null>(null);
  const nativePollAbortRef = useRef<boolean>(false);

  // Deterministic UTC age calculation shared across Web, Android, and Windows (server remains authoritative).
  const dobCalc =
    !isTeacher && /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
      ? calculateAgeFromDob(dateOfBirth)
      : null;
  const derivedUiAgeGroup: AgeGroup =
    isTeacher || !dobCalc?.valid || !dobCalc.ageBand ? '18_plus' : dobCalc.ageBand;
  const isMinorSignup = !isTeacher && Boolean(dobCalc?.valid && dobCalc.isMinor);
  const isAdultSignup = !isTeacher && Boolean(dobCalc?.valid && dobCalc.isAdult);

  useEffect(() => {
    let active = true;
    fetchPhoneAuthConfig().then((cfg) => {
      if (active) setPhoneConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (lockoutRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setLockoutRemainingSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockoutRemainingSec]);

  const clearNativePolling = () => {
    nativePollAbortRef.current = true;
    if (nativePollTimerRef.current !== null) {
      window.clearTimeout(nativePollTimerRef.current);
      nativePollTimerRef.current = null;
    }
    setNativeAuthUrl(null);
    setNativeAuthProvider(null);
  };

  const cancelNativeAuth = (silent = false) => {
    const active = nativeAuthSessionRef.current;
    nativeAuthSessionRef.current = null;
    clearNativePolling();
    if (active) {
      fetch('/api/auth/native/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${active.pollToken}`,
        },
        body: JSON.stringify({ state: active.state }),
      }).catch(() => {});
    }
    if (!silent) {
      setLoadingBtn(null);
      setInfo('Browser sign-in cancelled.');
    }
  };

  useEffect(() => {
    return () => {
      nativePollAbortRef.current = true;
      if (nativePollTimerRef.current !== null) {
        window.clearTimeout(nativePollTimerRef.current);
        nativePollTimerRef.current = null;
      }
    };
  }, []);

  const raiseError = (msg: string) => {
    setOauthError(null);
    setError(msg);
    setErrorSeq((s) => s + 1);
  };

  const raiseOAuthError = (msg: string) => {
    setError(null);
    setOauthError(msg);
    setErrorSeq((s) => s + 1);
  };

  const persistRoleBeforeAuth = () => {
    savePendingAccountRole({
      accountRole: activeRole,
      institutionName: isTeacher ? institutionName.trim() : undefined,
      subjectSpecialty: isTeacher ? subjectSpecialty.trim() : undefined,
    });
  };

  const applySelectedPersistence = async () => {
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence,
      );
    } catch {
      // ignore fallback persistence errors
    }
  };

  const switchMode = (next: CardMode) => {
    setMode(next);
    setError(null);
    setOauthError(null);
    setInfo(null);
    setRemainingAttempts(null);
    setAuthConfirmed(false);
    setOtpSent(false);
    setOtpCode('');
    setOtpChallengeId('');
  };

  const linkPendingPhoneIfAny = async (user: { getIdToken: () => Promise<string> }) => {
    if (!verifiedPhoneProof) return;
    const idToken = await user.getIdToken();
    await linkVerifiedPhoneToAccount({
      idToken,
      verificationProof: verifiedPhoneProof.verificationProof,
      phoneE164: verifiedPhoneProof.phoneE164,
    }).catch(() => {});
    await refreshPhoneStatus().catch(() => {});
  };

  const runNativeBrowserOAuth = async (provider: 'google' | 'apple') => {
    const providerLabel = provider === 'apple' ? 'Apple' : 'Google';
    cancelNativeAuth(true);
    nativePollAbortRef.current = false;

    const platform =
      detectScarvexRuntime() === 'windows-electron' ? 'windows' : 'android';

    setLoadingStage(`Preparing secure ${providerLabel} browser sign-in...`);
    setLoadingProgress(35);

    const startResp = await fetch('/api/auth/native/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, platform }),
    });
    const startData = (await startResp.json().catch(() => ({}))) as {
      ok?: boolean;
      state?: string;
      pollToken?: string;
      authUrl?: string;
      expiresAtMs?: number;
      error?: string;
    };

    if (startResp.status === 404) {
      throw new Error(
        `The live server does not have the native ${providerLabel} sign-in endpoint yet (HTTP 404). Publish the updated web app, then try again.`,
      );
    }

    if (
      !startResp.ok ||
      !startData.ok ||
      !startData.state ||
      !startData.pollToken ||
      !startData.authUrl ||
      !isSafeHttpsUrl(startData.authUrl)
    ) {
      throw new Error(
        startData.error ||
          `Could not start ${providerLabel} browser sign-in. Please ensure the app server is reachable.`,
      );
    }

    const session = { state: startData.state, pollToken: startData.pollToken };
    const authUrl = startData.authUrl;
    const deadlineMs =
      typeof startData.expiresAtMs === 'number'
        ? startData.expiresAtMs
        : Date.now() + 5 * 60 * 1000;

    nativeAuthSessionRef.current = session;
    setNativeAuthUrl(authUrl);
    setNativeAuthProvider(provider);

    const opened = await openSystemBrowser(authUrl);
    setLoadingStage(
      opened
        ? `Finish ${providerLabel} sign-in in your browser...`
        : `Tap "Open browser to sign in" below`,
    );
    setLoadingProgress(62);
    setInfo(
      opened
        ? `${providerLabel} opened in your browser. Complete sign-in there and return to SCARVEX automatically.`
        : `Tap "Open browser to sign in" below to finish signing in with ${providerLabel}.`,
    );

    let consecutiveNetworkErrors = 0;

    const pollOnce = async (): Promise<void> => {
      if (nativePollAbortRef.current || nativeAuthSessionRef.current?.state !== session.state) {
        return;
      }
      if (Date.now() >= deadlineMs) {
        cancelNativeAuth(true);
        setLoadingBtn(null);
        raiseError(`${providerLabel} sign-in timed out. Please try again.`);
        return;
      }

      try {
        const pollResp = await fetch(
          `/api/auth/native/poll?state=${encodeURIComponent(session.state)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${session.pollToken}` },
            cache: 'no-store',
          },
        );
        consecutiveNetworkErrors = 0;
        const pollData = (await pollResp.json().catch(() => ({}))) as {
          ok?: boolean;
          status?: string;
          provider?: 'google' | 'apple';
          idToken?: string | null;
          accessToken?: string | null;
          error?: string;
        };

        if (nativePollAbortRef.current || nativeAuthSessionRef.current?.state !== session.state) {
          return;
        }

        if (pollResp.status === 404 || pollData.status === 'expired') {
          cancelNativeAuth(true);
          setLoadingBtn(null);
          raiseOAuthError(pollData.error || 'Sign-in session expired. Please try again.');
          return;
        }

        if (pollResp.status === 403 || pollResp.status === 400) {
          cancelNativeAuth(true);
          setLoadingBtn(null);
          raiseOAuthError(pollData.error || 'Sign-in session was rejected. Please try again.');
          return;
        }

        if (pollData.status === 'failed') {
          cancelNativeAuth(true);
          setLoadingBtn(null);
          raiseOAuthError(pollData.error || `${providerLabel} sign-in failed in browser.`);
          return;
        }

        if (pollData.status === 'completed' && pollData.ok) {
          nativeAuthSessionRef.current = null;
          clearNativePolling();
          setLoadingStage('Completing encrypted session...');
          setLoadingProgress(88);

          const credential =
            provider === 'google'
              ? GoogleAuthProvider.credential(
                  pollData.idToken || null,
                  pollData.accessToken || null,
                )
              : appleProvider.credential({
                  idToken: pollData.idToken || undefined,
                  accessToken: pollData.accessToken || undefined,
                });

          const cred = await signInWithCredential(auth, credential);
          await closeSystemBrowser();
          if (cred.user) {
            await linkPendingPhoneIfAny(cred.user);
          }
          setAuthConfirmed(true);
          setInfo(null);
          setLoadingStage('Authentication confirmed');
          setLoadingProgress(100);
          setLoadingBtn(null);
          onAuthSuccess?.();
          return;
        }
      } catch (err) {
        if (nativePollAbortRef.current || nativeAuthSessionRef.current?.state !== session.state) {
          return;
        }
        // Only abort immediately on Firebase credential errors; tolerate brief network pauses while browser is foregrounded
        const code = (err as { code?: string })?.code || '';
        if (code.startsWith('auth/')) {
          cancelNativeAuth(true);
          setLoadingBtn(null);
          raiseOAuthError(formatFirebaseAuthError(err, `${providerLabel} Sign-In`));
          return;
        }
        consecutiveNetworkErrors += 1;
        if (consecutiveNetworkErrors >= 10) {
          cancelNativeAuth(true);
          setLoadingBtn(null);
          raiseOAuthError('Lost connection while waiting for browser sign-in. Check your internet and try again.');
          return;
        }
      }

      if (!nativePollAbortRef.current && nativeAuthSessionRef.current?.state === session.state) {
        nativePollTimerRef.current = window.setTimeout(() => {
          void pollOnce();
        }, 1500);
      }
    };

    nativePollTimerRef.current = window.setTimeout(() => {
      void pollOnce();
    }, 1500);
  };

  const handleOAuthSignIn = async (provider: 'google' | 'apple') => {
    const providerLabel = provider === 'apple' ? 'Apple' : 'Google';
    setError(null);
    setOauthError(null);
    setInfo(null);
    setAuthConfirmed(false);
    setLoadingBtn(provider);
    setLoadingStage(`Connecting with ${providerLabel}...`);
    setLoadingProgress(40);
    persistRoleBeforeAuth();

    let keptLoadingForNativePoll = false;
    try {
      await applySelectedPersistence();

      if (isNativeApp()) {
        await runNativeBrowserOAuth(provider);
        keptLoadingForNativePoll = true;
        return;
      }

      setLoadingStage(`Awaiting ${providerLabel} verification...`);
      setLoadingProgress(70);
      const cred = await signInWithPopup(
        auth,
        provider === 'apple' ? appleProvider : googleProvider,
      );
      if (cred.user) {
        await linkPendingPhoneIfAny(cred.user);
      }
      setAuthConfirmed(true);
      setLoadingStage('Authentication confirmed');
      setLoadingProgress(100);
      onAuthSuccess?.();
    } catch (err) {
      cancelNativeAuth(true);
      raiseOAuthError(formatFirebaseAuthError(err, `${providerLabel} Sign-In`));
    } finally {
      if (!keptLoadingForNativePoll) {
        setLoadingBtn(null);
      }
    }
  };

  const handleGoogle = async () => {
    await handleOAuthSignIn('google');
  };

  const handleApple = async () => {
    await handleOAuthSignIn('apple');
  };

  const dispatchOtpCode = async (purpose: 'signup' | 'login'): Promise<boolean> => {
    const validated = validateAndNormalizePhone(phoneNumber, phoneCountryIso);
    if (!validated.valid) {
      raiseError(validated.error);
      return false;
    }

    if (phoneConfig.comingSoon || !phoneConfig.configured) {
      raiseError('Mobile Verification Coming Soon — SMS provider is not active yet. Use Email, Google, or Guest.');
      return false;
    }

    if (resendCooldownSec > 0) {
      raiseError(`Please wait ${resendCooldownSec}s before requesting another OTP.`);
      return false;
    }

    setLoadingBtn('otp');
    setLoadingStage('Sending 6-digit verification code...');
    setLoadingProgress(48);

    try {
      const { status, data } = await requestPhoneOtp({
        phone: phoneNumber,
        countryIso: phoneCountryIso,
        purpose,
      });

      if (!data.ok) {
        if (typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setResendCooldownSec(data.retryAfterSec);
        }
        raiseError(data.error || `Unable to send OTP (status ${status}).`);
        return false;
      }

      if (data.mode === 'client_firebase_phone') {
        if (!recaptchaRef.current) {
          recaptchaRef.current = new RecaptchaVerifier(auth, 'scarvex-recaptcha', {
            size: 'invisible',
          });
        }
        confirmationRef.current = await signInWithPhoneNumber(
          auth,
          validated.e164,
          recaptchaRef.current,
        );
      }

      setOtpChallengeId(data.challengeId || '');
      setOtpMaskedPhone(data.maskedPhone || validated.masked);
      setOtpSent(true);
      setResendCooldownSec(data.cooldownSec || phoneConfig.resendCooldownSec || 45);
      setLoadingProgress(100);
      setInfo(`6-digit verification code sent to ${data.maskedPhone || validated.masked}.`);
      return true;
    } catch (err) {
      raiseError(formatFirebaseAuthError(err, 'Phone Verification'));
      return false;
    } finally {
      setLoadingBtn(null);
    }
  };

  const verifySignupOtpStep = async (): Promise<{
    verificationProof: string;
    phoneE164: string;
    maskedPhone: string;
  } | null> => {
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      raiseError('Enter the complete 6-digit verification code sent to your mobile.');
      return null;
    }

    setLoadingBtn('otp');
    setLoadingStage('Verifying 6-digit mobile code...');
    setLoadingProgress(64);
    try {
      const { data } = await submitPhoneOtpVerification({
        challengeId: otpChallengeId,
        phone: phoneNumber,
        countryIso: phoneCountryIso,
        code: cleanCode,
      });
      if (!data.ok || !data.verificationProof || !data.phoneE164) {
        raiseError(data.error || 'Invalid or expired OTP code.');
        return null;
      }
      const verified = {
        verificationProof: data.verificationProof,
        phoneE164: data.phoneE164,
        maskedPhone: data.maskedPhone || otpMaskedPhone,
      };
      setVerifiedPhoneProof(verified);
      setOtpSent(false);
      setInfo(`Mobile number ${verified.maskedPhone} verified.`);
      return verified;
    } catch {
      raiseError('Could not verify OTP due to a network issue. Please try again.');
      return null;
    } finally {
      setLoadingBtn(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setAuthConfirmed(false);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      raiseError('Enter a valid email address.');
      return;
    }

    if (!authConsentChecked && (mode === 'login' || mode === 'forgot')) {
      raiseError('Please agree to the Privacy Policy and Terms & Conditions before continuing.');
      return;
    }

    if (lockoutRemainingSec > 0) {
      raiseError(
        `Too many failed attempts. Please wait ${formatCooldownTime(lockoutRemainingSec)} before trying again.`,
      );
      return;
    }

    const activeScope: AuthThrottleScope =
      mode === 'forgot' ? 'forgot' : mode === 'signup' ? 'signup' : 'login';

    // Authoritative server-side pre-flight check (per-IP & HMAC-hashed account lockout)
    const preflight = await fetchAttemptStatus(trimmedEmail, activeScope);
    if (preflight.locked) {
      const waitSec = Math.max(1, Number(preflight.retryAfterSec) || 900);
      setLockoutRemainingSec(waitSec);
      setRemainingAttempts(0);
      raiseError(
        `Too many failed attempts. Please wait ${formatCooldownTime(waitSec)} before trying again.`,
      );
      return;
    }
    if (typeof preflight.remainingAttempts === 'number') {
      setRemainingAttempts(preflight.remainingAttempts);
    }

    if (mode === 'forgot') {
      setLoadingBtn('submit');
      setLoadingStage('Sending secure reset link...');
      setLoadingProgress(58);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        await reportAttemptFailure(trimmedEmail, 'forgot', false);
        setLoadingProgress(100);
        setInfo(GENERIC_RESET_CONFIRMATION);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const failureMeta = await reportAttemptFailure(
          trimmedEmail,
          'forgot',
          code === 'auth/too-many-requests',
        );
        if (failureMeta.locked) {
          const waitSec = Math.max(1, Number(failureMeta.retryAfterSec) || 900);
          setLockoutRemainingSec(waitSec);
          setRemainingAttempts(0);
          raiseError(
            `Too many reset requests. Please wait ${formatCooldownTime(waitSec)} before trying again.`,
          );
        } else if (code === 'auth/user-not-found') {
          // Never reveal whether an email address is registered on password reset
          setLoadingProgress(100);
          setInfo(GENERIC_RESET_CONFIRMATION);
        } else {
          raiseError(formatFirebaseAuthError(err, 'Password Reset'));
        }
      } finally {
        setLoadingBtn(null);
      }
      return;
    }

    if (password.length < 6) {
      raiseError('Password must be at least 6 characters.');
      return;
    }

    let activeProof = verifiedPhoneProof;

    if (mode === 'signup') {
      if (!name.trim()) {
        raiseError(isTeacher ? 'Please enter your educator full name.' : 'Please enter your full name.');
        return;
      }
      if (isTeacher && institutionName.trim().length < 2) {
        raiseError('Please enter your school, college, or institution name.');
        return;
      }
      if (!termsChecked || !privacyChecked) {
        raiseError('Please accept both the Terms and Conditions and the Privacy Policy to create an account.');
        return;
      }
      if (!isTeacher) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
          raiseError('Please enter your date of birth so we can apply the right age-based privacy protections.');
          return;
        }
        if (!dobCalc?.valid) {
          raiseError(dobCalc?.error || 'Please enter a valid date of birth.');
          return;
        }
      }
      if (isMinorSignup) {
        const cleanGuardianEmail = guardianEmail.trim().toLowerCase();
        if (guardianName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanGuardianEmail)) {
          raiseError('Students under 18 require a parent or legal guardian name and valid email under India’s DPDP Act, 2023.');
          return;
        }
        if (cleanGuardianEmail === trimmedEmail.toLowerCase()) {
          raiseError('Parent or guardian email must be different from your student account email.');
          return;
        }
      }

      // Validate mobile number if required or entered
      const requiresPhoneOtp =
        phoneConfig.configured &&
        phoneConfig.requirePhoneVerificationOnSignup &&
        phoneConfig.activeProvider !== 'firebase_phone';

      if (phoneNumber.trim().length > 0 || requiresPhoneOtp) {
        const phoneCheck = validateAndNormalizePhone(phoneNumber, phoneCountryIso);
        if (!phoneCheck.valid) {
          raiseError(phoneCheck.error);
          return;
        }

        if (requiresPhoneOtp && (!activeProof || activeProof.phoneE164 !== phoneCheck.e164)) {
          if (!otpSent) {
            await dispatchOtpCode('signup');
            return;
          }
          const verifiedNow = await verifySignupOtpStep();
          if (!verifiedNow) return;
          activeProof = verifiedNow;
        }
      }
    }

    setLoadingBtn('submit');
    setLoadingStage(mode === 'signup' ? 'Creating your encrypted profile...' : 'Verifying credentials...');
    setLoadingProgress(45);
    persistRoleBeforeAuth();

    try {
      await applySelectedPersistence();
      if (mode === 'signup') {
        if (!isTeacher && dobCalc?.valid) {
          savePendingDobForServer({
            dateOfBirth,
            guardianName: isMinorSignup ? guardianName.trim() : undefined,
            guardianEmail: isMinorSignup ? guardianEmail.trim().toLowerCase() : undefined,
            guardianRelationship: isMinorSignup ? guardianRelationship : undefined,
            createdAtIso: new Date().toISOString(),
          });
        }
        savePendingRegistrationConsent({
          ageGroup: isTeacher ? '18_plus' : derivedUiAgeGroup,
          dateOfBirth: isTeacher ? undefined : dateOfBirth,
          termsAccepted: termsChecked,
          privacyAccepted: privacyChecked,
          communicationsOptIn: isMinorSignup ? false : commsChecked,
          guardianName: isMinorSignup ? guardianName.trim() : undefined,
          guardianEmail: isMinorSignup ? guardianEmail.trim().toLowerCase() : undefined,
          guardianRelationship: isMinorSignup ? guardianRelationship : undefined,
          createdAtIso: new Date().toISOString(),
        });

        setLoadingStage('Registering SCARVEX account...');
        setLoadingProgress(75);
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
        sendEmailVerification(cred.user).catch(() => {});
        const signupToken = await cred.user.getIdToken();
        void clearAttemptCounter(signupToken, trimmedEmail, 'signup');
        setLockoutRemainingSec(0);
        setRemainingAttempts(null);

        if (activeProof) {
          setLoadingStage('Binding verified mobile number...');
          const linkRes = await linkVerifiedPhoneToAccount({
            idToken: signupToken,
            verificationProof: activeProof.verificationProof,
            phoneE164: activeProof.phoneE164,
          });
          if (!linkRes.ok) {
            raiseError(linkRes.error || 'Account created, but mobile number binding failed.');
          }
          await refreshPhoneStatus().catch(() => {});
        }
      } else {
        setLoadingStage('Securing session...');
        setLoadingProgress(78);
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (cred.user) {
          const loginToken = await cred.user.getIdToken();
          void clearAttemptCounter(loginToken, trimmedEmail, 'login');
          setLockoutRemainingSec(0);
          setRemainingAttempts(null);
          if (activeProof) {
            await linkVerifiedPhoneToAccount({
              idToken: loginToken,
              verificationProof: activeProof.verificationProof,
              phoneE164: activeProof.phoneE164,
            }).catch(() => {});
            await refreshPhoneStatus().catch(() => {});
          }
        }
      }
      setAuthConfirmed(true);
      setLoadingStage('Authentication confirmed');
      setLoadingProgress(100);
      onAuthSuccess?.();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const isThrottleTrigger =
        code === 'auth/too-many-requests' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/email-already-in-use';

      if (isThrottleTrigger) {
        const failureMeta = await reportAttemptFailure(
          trimmedEmail,
          activeScope,
          code === 'auth/too-many-requests',
        );
        if (failureMeta.locked) {
          const waitSec = Math.max(1, Number(failureMeta.retryAfterSec) || 900);
          setLockoutRemainingSec(waitSec);
          setRemainingAttempts(0);
          raiseError(
            `Too many failed attempts. Please wait ${formatCooldownTime(waitSec)} before trying again.`,
          );
          return;
        }
        if (typeof failureMeta.remainingAttempts === 'number') {
          setRemainingAttempts(failureMeta.remainingAttempts);
        }
      }
      raiseError(
        formatFirebaseAuthError(
          err,
          mode === 'signup' ? 'Account Creation' : 'Email/Password Sign-In',
        ),
      );
    } finally {
      setLoadingBtn(null);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setAuthConfirmed(false);
    if (!authConsentChecked) {
      raiseError('Please agree to the Privacy Policy and Terms & Conditions before continuing.');
      return;
    }
    persistRoleBeforeAuth();
    await dispatchOtpCode('login');
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAuthConfirmed(false);
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      raiseError('Enter the 6-digit verification code.');
      return;
    }

    setLoadingBtn('otp');
    setLoadingStage('Verifying 6-digit code...');
    setLoadingProgress(65);
    persistRoleBeforeAuth();
    try {
      await applySelectedPersistence();
      if (phoneConfig.activeProvider === 'firebase_phone') {
        if (!confirmationRef.current) {
          raiseError('Verification session expired. Request a new OTP code.');
          return;
        }
        const cred = await confirmationRef.current.confirm(cleanCode);
        if (cred.user) {
          const idToken = await cred.user.getIdToken();
          await completeFirebasePhoneLink({
            idToken,
            countryIso: phoneCountryIso,
          }).catch(() => {});
          await refreshPhoneStatus().catch(() => {});
        }
        setAuthConfirmed(true);
        setLoadingStage('Phone verification confirmed');
        setLoadingProgress(100);
        onAuthSuccess?.();
        return;
      }

      const { data } = await submitPhoneOtpVerification({
        challengeId: otpChallengeId,
        phone: phoneNumber,
        countryIso: phoneCountryIso,
        code: cleanCode,
      });

      if (!data.ok || !data.verificationProof || !data.phoneE164) {
        raiseError(data.error || 'Invalid or expired OTP code.');
        return;
      }

      setVerifiedPhoneProof({
        verificationProof: data.verificationProof,
        phoneE164: data.phoneE164,
        maskedPhone: data.maskedPhone || otpMaskedPhone,
      });
      setOtpSent(false);
      setOtpCode('');
      setLoadingProgress(100);
      setInfo(
        `Mobile number ${data.maskedPhone || otpMaskedPhone} verified! Complete sign-in with Email or Google below to link your verified phone.`,
      );
      setMode('login');
    } catch (err) {
      raiseError(formatFirebaseAuthError(err, 'OTP Verification'));
    } finally {
      setLoadingBtn(null);
    }
  };

  const handleGuest = () => {
    onAuthSuccess?.();
    enterGuestMode(activeRole, {
      institutionName: isTeacher ? institutionName.trim() : undefined,
      subjectSpecialty: isTeacher ? subjectSpecialty.trim() : undefined,
    });
  };

  const inputHeight = compact ? 'min-h-[38px]' : 'min-h-[42px]';
  const btnHeight = compact ? 'min-h-[40px]' : 'min-h-[44px]';
  const roleLabel = isTeacher ? 'Teacher' : 'Student';
  const rolePillId = `scarvex-portal-pill-${instanceId}`;
  const modePillId = `scarvex-mode-pill-${instanceId}`;

  const staggerMotion = (idx: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { delay: idx * 0.045, duration: 0.2, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={`scarvex-auth-glass w-full rounded-2xl border border-[var(--border-hairline)] text-[var(--text-primary)] ${
        compact ? 'px-4 py-3' : 'px-5 py-5 sm:px-6 sm:py-5'
      }`}
    >
      <div id="scarvex-recaptcha" className="hidden" />

      {/* Inline Student / Teacher Portal Switcher with sliding pill */}
      {showInlineRoleSwitcher && (
        <div
          role="tablist"
          aria-label="Login portal role"
          className={`grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] ${
            compact ? 'mb-2.5' : 'mb-3.5'
          }`}
        >
          {(
            [
              { id: 'student', label: 'Student Login', icon: GraduationCap },
              { id: 'teacher', label: 'Teacher Login', icon: School },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeRole === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectRole(item.id)}
                className={`relative min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] ${
                  active ? 'text-[#000000]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={rolePillId}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#FFFFFF]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {showBrandHeader && (
        <div className={`flex flex-col items-center text-center ${compact ? 'mb-2.5' : 'mb-4'}`}>
          <div className="mb-2.5">
            <AuthLogoReveal
              logoSrc={SCARVEX_LOGO}
              role={activeRole}
              compact={compact}
              showRoleBadge={true}
            />
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--text-muted)] mb-0.5">
            {isTeacher ? 'Educator Portal' : 'Learner Portal'}
          </span>
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeRole}-${mode}`}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
                {mode === 'login'
                  ? `${roleLabel} Sign In`
                  : mode === 'signup'
                    ? `Create ${roleLabel} Account`
                    : mode === 'forgot'
                      ? `Reset ${roleLabel} Password`
                      : `${roleLabel} Phone Sign In`}
              </h2>
              {!compact && (
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {mode === 'forgot'
                    ? 'Receive a secure verification link to recover access'
                    : isTeacher
                      ? 'Manage live classrooms, auto-grade papers & build AI lessons'
                      : 'Sync flashcards, notes, quizzes, 3D labs & AI Tutor across devices'}
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Single-Screen Sign In / Sign Up Segmented Control with smooth sliding indicator */}
      {(mode === 'login' || mode === 'signup') && (
        <div
          role="tablist"
          aria-label="Authentication mode"
          className={`grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] ${
            compact ? 'mb-2.5' : 'mb-3.5'
          }`}
        >
          {(
            [
              { id: 'login', label: 'Sign In' },
              { id: 'signup', label: 'Create Account' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(tab.id)}
                className={`relative min-h-[34px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={modePillId}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* OAuth Row: Google + Apple + Phone OTP */}
      {mode !== 'forgot' && (
        <div className={compact ? 'space-y-1.5 mb-2.5' : 'space-y-2 mb-3'}>
          <AuthRippleButton
            type="button"
            disabled={loadingBtn !== null}
            onClick={handleGoogle}
            rippleColor="rgba(0, 0, 0, 0.18)"
            className={`w-full ${btnHeight} px-4 rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] font-semibold text-xs sm:text-sm flex items-center justify-center disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]`}
          >
            {loadingBtn === 'google' ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.47-1.71 4.3-5.27 4.3-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.05 14.68 3.1 12.17 3.1 7.12 3.1 3.03 7.19 3.03 12.25s4.09 9.15 9.14 9.15c5.27 0 8.77-3.71 8.77-8.94 0-.6-.06-1.06-.14-1.36z"
                />
              </svg>
            )}
            <span>Continue with Google ({roleLabel})</span>
          </AuthRippleButton>

          <div className="grid grid-cols-2 gap-2">
            <AuthRippleButton
              type="button"
              disabled={loadingBtn !== null}
              onClick={handleApple}
              rippleColor="rgba(255, 255, 255, 0.14)"
              className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
            >
              {loadingBtn === 'apple' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <svg
                  className="w-3.5 h-3.5 shrink-0"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M16.36 12.63c-.02-2.06 1.68-3.05 1.76-3.1-.96-1.4-2.46-1.59-2.99-1.61-1.27-.13-2.48.75-3.13.75-.65 0-1.64-.73-2.7-.71-1.39.02-2.67.81-3.39 2.06-1.45 2.52-.37 6.25 1.04 8.29.69 1 1.51 2.12 2.59 2.08 1.04-.04 1.43-.67 2.69-.67 1.25 0 1.61.67 2.7.65 1.12-.02 1.82-1.02 2.5-2.02.79-1.16 1.12-2.29 1.14-2.35-.03-.01-2.18-.84-2.21-3.37zM14.32 6.59c.57-.69.96-1.65.85-2.61-.82.03-1.82.55-2.41 1.24-.52.61-.98 1.59-.86 2.53.92.07 1.85-.47 2.42-1.16z" />
                </svg>
              )}
              <span>Apple</span>
            </AuthRippleButton>

            <AuthRippleButton
              type="button"
              disabled={loadingBtn !== null}
              onClick={() => switchMode(mode === 'phone' ? 'login' : 'phone')}
              rippleColor={mode === 'phone' ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 255, 255, 0.14)'}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] ${
                mode === 'phone'
                  ? 'bg-[#FFFFFF] text-[#000000] border-[#FFFFFF]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{mode === 'phone' ? 'Use Email' : 'Mobile OTP'}</span>
            </AuthRippleButton>
          </div>
        </div>
      )}

      {/* Custom SCARVEX Authentication Orbital Loader (Only active during real Firebase auth calls) */}
      <AnimatePresence>
        {(loadingBtn !== null || authConfirmed) && (
          <div className="mb-2.5 space-y-2">
            <ScarvexAuthLoader
              label={loadingStage}
              sublabel={
                authConfirmed
                  ? 'Preparing your study workspace'
                  : nativeAuthUrl
                    ? 'Waiting for secure browser handoff'
                    : 'Encrypted Firebase session check'
              }
              confirmed={authConfirmed}
              progress={loadingProgress}
              logoSrc={SCARVEX_LOGO}
            />

            {nativeAuthUrl && !authConfirmed && (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => {
                    void openSystemBrowser(nativeAuthUrl);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-[11px] font-semibold text-[#000000] hover:bg-[#E4E4E7] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Open browser to sign in
                    {nativeAuthProvider ? ` (${nativeAuthProvider === 'apple' ? 'Apple' : 'Google'})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => cancelNativeAuth(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
                >
                  <X className="w-3 h-3 shrink-0" />
                  <span>Cancel</span>
                </button>
              </div>
            )}
          </div>
        )}
      </AnimatePresence>

      {/* Immediate OAuth error feedback directly below Google/Apple/OTP buttons */}
      <AnimatePresence mode="wait">
        {oauthError && (
          <motion.p
            key={`oauth-err-${errorSeq}`}
            role="alert"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -6 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, x: [0, -5, 5, -3, 3, 0] }
            }
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="mb-2.5 flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-lg px-2.5 py-2 leading-snug"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{oauthError}</span>
          </motion.p>
        )}
      </AnimatePresence>

      {/* Animated Card Switch: Login / Sign Up / Forgot Password / Mobile OTP */}
      <AnimatePresence mode="wait">
        {mode === 'phone' ? (
          <motion.form
            key="phone"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}
            className="space-y-2.5"
          >
            {(phoneConfig.comingSoon || !phoneConfig.configured) && (
              <div className="rounded-xl border border-[#292929] bg-[#111111] px-3 py-2.5 flex items-start gap-2.5 text-left">
                <Clock className="w-4 h-4 text-[#D0D0D0] shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-[11px]">
                  <p className="font-semibold text-[#FFFFFF]">Mobile Verification Coming Soon</p>
                  <p className="text-[#A1A1AA] leading-snug">
                    SMS OTP gateway is not configured on this server yet. Please use Email, Google, or Guest Sign In.
                  </p>
                </div>
              </div>
            )}

            <PhoneInputWithCountry
              countryIso={phoneCountryIso}
              onCountryChange={(iso) => {
                setPhoneCountryIso(iso);
                setOtpSent(false);
                setOtpCode('');
                setError(null);
                setInfo(null);
              }}
              phoneInput={phoneNumber}
              onPhoneInputChange={(val) => {
                setPhoneNumber(val);
                if (otpSent) {
                  setOtpSent(false);
                  setOtpCode('');
                }
              }}
              required
              heightClass={inputHeight}
              ariaLabel="Mobile number for OTP login"
              disabled={loadingBtn !== null}
            />

            <AnimatePresence>
              {otpSent && (
                <motion.div
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden space-y-2 pt-0.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] px-0.5 gap-2">
                    <span className="truncate">
                      OTP sent to <strong className="text-[#FFFFFF] font-mono">{otpMaskedPhone || phoneNumber}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setInfo(null);
                        setError(null);
                      }}
                      className="text-[var(--text-muted)] hover:text-[#FFFFFF] underline transition-colors shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  <OtpCodeBoxes
                    value={otpCode}
                    onChange={setOtpCode}
                    disabled={loadingBtn !== null}
                    autoFocus={true}
                  />

                  <div className="flex items-center justify-between text-[11px] px-0.5">
                    <span className="text-[var(--text-muted)] inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3 h-3" />
                      {resendCooldownSec > 0 ? `Resend in ${resendCooldownSec}s` : 'Code ready to resend'}
                    </span>
                    <button
                      type="button"
                      disabled={resendCooldownSec > 0 || loadingBtn !== null}
                      onClick={() => {
                        setError(null);
                        setInfo(null);
                        void dispatchOtpCode('login');
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[#FFFFFF] hover:underline disabled:opacity-45 disabled:no-underline transition-opacity"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Resend OTP</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {error && (
                <motion.p
                  key={`err-${errorSeq}`}
                  role="alert"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -6 }}
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, x: [0, -5, 5, -3, 3, 0] }
                  }
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28 }}
                  className="flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-lg px-2.5 py-2 leading-snug"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.p>
              )}
              {info && (
                <motion.p
                  key={`info-${info}`}
                  role="status"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[#52525B] rounded-lg px-2.5 py-2 leading-snug"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{info}</span>
                </motion.p>
              )}
            </AnimatePresence>

            <label className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={authConsentChecked}
                onChange={(e) => setAuthConsentChecked(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
              />
              <span className="leading-snug">
                I agree to the{' '}
                <button
                  type="button"
                  onClick={() => openLegalModal('privacy')}
                  className="text-[var(--text-primary)] underline hover:opacity-80"
                >
                  Privacy Policy
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => openLegalModal('terms')}
                  className="text-[var(--text-primary)] underline hover:opacity-80"
                >
                  Terms &amp; Conditions
                </button>
                , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
              </span>
            </label>

            <AuthRippleButton
              type="submit"
              disabled={loadingBtn !== null || phoneConfig.comingSoon || !phoneConfig.configured}
              rippleColor="rgba(0, 0, 0, 0.2)"
              className={`w-full ${btnHeight} rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-sm font-semibold flex items-center justify-center disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]`}
            >
              {loadingBtn === 'otp' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span>
                {phoneConfig.comingSoon || !phoneConfig.configured
                  ? 'Mobile Verification Coming Soon'
                  : otpSent
                    ? `Verify OTP & Sign In (${roleLabel})`
                    : 'Send 6-Digit OTP'}
              </span>
            </AuthRippleButton>
          </motion.form>
        ) : (
          <motion.form
            key={`${activeRole}-${mode}`}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleEmailSubmit}
            className="space-y-2"
          >
            {/* Animated Forgot Password Hero */}
            {mode === 'forgot' && (
              <motion.div
                {...staggerMotion(0)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 flex items-center gap-3 mb-1"
              >
                <div className="relative w-10 h-10 rounded-xl bg-[#181818] border border-[#52525B] flex items-center justify-center shrink-0">
                  <span
                    aria-hidden="true"
                    className={`absolute -inset-1 rounded-xl border border-[#292929] ${
                      prefersReducedMotion ? '' : 'scarvex-auth-orbit'
                    }`}
                  />
                  <KeyRound className="w-4 h-4 text-[#FFFFFF]" />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-xs font-semibold text-[#FFFFFF]">Password Recovery</p>
                  <p className="text-[11px] text-[#A1A1AA] leading-snug">
                    Enter your registered email to receive a secure Firebase password reset link.
                  </p>
                </div>
              </motion.div>
            )}

            {/* Profile Setup Live Preview in Signup Mode */}
            {mode === 'signup' && (
              <motion.div {...staggerMotion(0)}>
                <ProfileSetupPreview
                  name={name}
                  role={activeRole}
                  institutionName={institutionName}
                  subjectSpecialty={subjectSpecialty}
                  compact={compact}
                />
              </motion.div>
            )}

            {mode === 'signup' && (
              <motion.div {...staggerMotion(1)}>
                <AuthAnimatedField
                  icon={UserIcon}
                  type="text"
                  required
                  ariaLabel={isTeacher ? 'Educator full name' : 'Student full name'}
                  value={name}
                  onChange={setName}
                  placeholder={
                    isTeacher ? 'Educator full name (e.g. Prof. Meera Nair)' : 'Student full name'
                  }
                  autoComplete="name"
                  heightClass={inputHeight}
                  disabled={loadingBtn !== null}
                />
              </motion.div>
            )}

            {mode === 'signup' && isTeacher && (
              <motion.div
                {...staggerMotion(2)}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                <AuthAnimatedField
                  icon={Building2}
                  type="text"
                  required
                  maxLength={120}
                  ariaLabel="School or Institution Name"
                  value={institutionName}
                  onChange={setInstitutionName}
                  placeholder="School / Institution"
                  heightClass={inputHeight}
                  textSizeClass="text-xs sm:text-sm"
                  disabled={loadingBtn !== null}
                />
                <AuthAnimatedField
                  icon={BookOpen}
                  type="text"
                  maxLength={120}
                  ariaLabel="Primary Teaching Subject"
                  value={subjectSpecialty}
                  onChange={setSubjectSpecialty}
                  placeholder="Subject (e.g. Physics)"
                  heightClass={inputHeight}
                  textSizeClass="text-xs sm:text-sm"
                  disabled={loadingBtn !== null}
                />
              </motion.div>
            )}

            <motion.div {...staggerMotion(mode === 'signup' ? (isTeacher ? 3 : 2) : 0)}>
              <AuthAnimatedField
                icon={Mail}
                type="email"
                required
                ariaLabel="Email address"
                value={email}
                onChange={setEmail}
                placeholder={isTeacher ? 'Educator email address' : 'Student email address'}
                autoComplete="email"
                heightClass={inputHeight}
                disabled={loadingBtn !== null}
              />
            </motion.div>

            {mode !== 'forgot' && (
              <motion.div {...staggerMotion(mode === 'signup' ? (isTeacher ? 4 : 3) : 1)}>
                <AuthAnimatedField
                  icon={Lock}
                  type="password"
                  required
                  minLength={6}
                  ariaLabel="Password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  heightClass={inputHeight}
                  enablePasswordToggle={true}
                  disabled={loadingBtn !== null}
                />
              </motion.div>
            )}

            {/* Animated Password Strength Indicator in Signup Mode */}
            <AnimatePresence>
              {mode === 'signup' && password.length > 0 && (
                <PasswordStrengthMeter password={password} />
              )}
            </AnimatePresence>

            {/* Mobile Number & OTP Verification in Signup Mode */}
            {mode === 'signup' && (
              <motion.div
                {...staggerMotion(isTeacher ? 5 : 4)}
                className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Mobile Number{' '}
                    {phoneConfig.configured && phoneConfig.requirePhoneVerificationOnSignup
                      ? '(OTP Required)'
                      : '(Optional)'}
                  </span>
                  {verifiedPhoneProof ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#181818] border border-[#FFFFFF]/40 text-[#FFFFFF] font-mono text-[10px]">
                      <ShieldCheck className="w-3 h-3" />
                      Verified
                    </span>
                  ) : phoneConfig.comingSoon || !phoneConfig.configured ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#181818] border border-[#292929] text-[#A1A1AA] font-mono text-[10px]">
                      <Clock className="w-3 h-3" />
                      Coming Soon
                    </span>
                  ) : null}
                </div>

                <PhoneInputWithCountry
                  countryIso={phoneCountryIso}
                  onCountryChange={(iso) => {
                    setPhoneCountryIso(iso);
                    setVerifiedPhoneProof(null);
                    setOtpSent(false);
                    setOtpCode('');
                  }}
                  phoneInput={phoneNumber}
                  onPhoneInputChange={(val) => {
                    setPhoneNumber(val);
                    if (verifiedPhoneProof) setVerifiedPhoneProof(null);
                    if (otpSent) {
                      setOtpSent(false);
                      setOtpCode('');
                    }
                  }}
                  required={phoneConfig.configured && phoneConfig.requirePhoneVerificationOnSignup}
                  heightClass={inputHeight}
                  ariaLabel="Mobile number with country code"
                  disabled={loadingBtn !== null}
                />

                {verifiedPhoneProof && (
                  <p className="text-[11px] text-[#FFFFFF] inline-flex items-center gap-1.5 px-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Mobile {verifiedPhoneProof.maskedPhone} verified for account activation.</span>
                  </p>
                )}

                {!verifiedPhoneProof && (phoneConfig.comingSoon || !phoneConfig.configured) && (
                  <p className="text-[10px] text-[#A1A1AA] leading-snug px-0.5">
                    Mobile Verification Coming Soon — SMS OTP delivery activates once an SMS gateway is configured.
                  </p>
                )}

                {!verifiedPhoneProof &&
                  phoneConfig.configured &&
                  phoneConfig.activeProvider !== 'firebase_phone' &&
                  phoneNumber.trim().length > 0 && (
                    <div className="space-y-2 pt-0.5">
                      {!otpSent ? (
                        <button
                          type="button"
                          disabled={loadingBtn !== null}
                          onClick={() => {
                            setError(null);
                            setInfo(null);
                            void dispatchOtpCode('signup');
                          }}
                          className="w-full min-h-[36px] px-3 rounded-lg bg-[#181818] hover:border-[#FFFFFF] border border-[#292929] text-xs font-medium text-[#FFFFFF] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          {loadingBtn === 'otp' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Phone className="w-3.5 h-3.5" />
                          )}
                          <span>Send 6-Digit Verification OTP</span>
                        </button>
                      ) : (
                        <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                            <span className="truncate">
                              Code sent to <strong className="text-[#FFFFFF] font-mono">{otpMaskedPhone}</strong>
                            </span>
                            <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums shrink-0">
                              {resendCooldownSec > 0 ? `Resend ${resendCooldownSec}s` : 'Ready'}
                            </span>
                          </div>
                          <OtpCodeBoxes
                            value={otpCode}
                            onChange={setOtpCode}
                            disabled={loadingBtn !== null}
                            autoFocus={true}
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={loadingBtn !== null || otpCode.replace(/\D/g, '').length !== 6}
                              onClick={() => {
                                setError(null);
                                void verifySignupOtpStep();
                              }}
                              className="flex-1 min-h-[34px] px-3 rounded-lg bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Confirm OTP</span>
                            </button>
                            <button
                              type="button"
                              disabled={resendCooldownSec > 0 || loadingBtn !== null}
                              onClick={() => {
                                setError(null);
                                setInfo(null);
                                void dispatchOtpCode('signup');
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-[#181818] border border-[#292929] text-[11px] text-[#FFFFFF] inline-flex items-center gap-1 disabled:opacity-45"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Resend</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
              </motion.div>
            )}

            {/* Functional Remember Me Toggle & Consent Checkbox in Login / Forgot Mode */}
            {mode === 'login' && (
              <motion.div
                {...staggerMotion(2)}
                className="flex items-center justify-between pt-0.5 px-0.5"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={rememberMe}
                  onClick={() => setRememberMe((v) => !v)}
                  className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[#FFFFFF] transition-colors py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] rounded-md"
                >
                  <BouncyCheckmark checked={rememberMe} variant="rounded" size="sm" />
                  <span>Remember me on this device</span>
                </button>
              </motion.div>
            )}

            {(mode === 'login' || mode === 'forgot') && (
              <label className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={authConsentChecked}
                  onChange={(e) => setAuthConsentChecked(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
                />
                <span className="leading-snug">
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegalModal('privacy')}
                    className="text-[var(--text-primary)] underline hover:opacity-80"
                  >
                    Privacy Policy
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => openLegalModal('terms')}
                    className="text-[var(--text-primary)] underline hover:opacity-80"
                  >
                    Terms &amp; Conditions
                  </button>
                  , and consent to SCARVEX LABS contacting me regarding my account or inquiry.
                </span>
              </label>
            )}

            {mode === 'signup' && (
              <motion.div
                {...staggerMotion(isTeacher ? 5 : 4)}
                className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-[11px]"
              >
                {!isTeacher && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-dob"
                      className="block font-medium text-[var(--text-secondary)]"
                    >
                      Date of Birth
                    </label>
                    <input
                      id="signup-dob"
                      type="date"
                      required
                      autoComplete="bday"
                      aria-describedby="signup-dob-hint"
                      max={new Date().toISOString().slice(0, 10)}
                      value={dateOfBirth}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDateOfBirth(val);
                        const checked = calculateAgeFromDob(val);
                        if (checked.valid && checked.isMinor) {
                          setCommsChecked(false);
                        }
                      }}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    {isAdultSignup && dobCalc?.exactAge !== undefined ? (
                      <p
                        id="signup-dob-hint"
                        role="status"
                        className="flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-500"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Age {dobCalc.exactAge} · Adult account (18+). No parental consent required.
                        </span>
                      </p>
                    ) : isMinorSignup && dobCalc?.exactAge !== undefined ? (
                      <p
                        id="signup-dob-hint"
                        role="status"
                        className="text-[10.5px] font-medium text-amber-500"
                      >
                        Age {dobCalc.exactAge} · Under 18. Verifiable parent/guardian consent required (zero targeted ads &amp; zero tracking).
                      </p>
                    ) : dobCalc && !dobCalc.valid ? (
                      <p
                        id="signup-dob-hint"
                        role="alert"
                        className="text-[10px] text-rose-400"
                      >
                        {dobCalc.error}
                      </p>
                    ) : (
                      <p id="signup-dob-hint" className="text-[10px] text-[var(--text-muted)]">
                        Only birth year, birth month, and eligibility outcome are stored. Full birth date is discarded immediately after server verification.
                      </p>
                    )}
                  </div>
                )}

                <AnimatePresence>
                  {isMinorSignup && (
                    <motion.div
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden space-y-1.5 border-t border-[var(--border-hairline)] pt-2"
                    >
                      <p className="text-[10px] leading-snug text-[var(--text-secondary)]">
                        Verifiable parent/guardian consent is required for under-18 learners. Zero
                        targeted ads &amp; zero behavioral tracking enforced.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          required
                          aria-label="Parent or Guardian Full Name"
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value)}
                          placeholder="Parent / Guardian full name"
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                        />
                        <select
                          aria-label="Guardian Relationship"
                          value={guardianRelationship}
                          onChange={(e) =>
                            setGuardianRelationship(e.target.value as 'Parent' | 'Legal Guardian')
                          }
                          className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#FFFFFF]"
                        >
                          <option value="Parent">Parent</option>
                          <option value="Legal Guardian">Legal Guardian</option>
                        </select>
                      </div>
                      <input
                        type="email"
                        required
                        aria-label="Parent or Guardian Email"
                        value={guardianEmail}
                        onChange={(e) => setGuardianEmail(e.target.value)}
                        placeholder="Parent / Guardian email address"
                        className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#FFFFFF]"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <div
                  className={`space-y-1.5 ${
                    !isTeacher ? 'border-t border-[var(--border-hairline)] pt-2' : ''
                  } text-[11px] text-[var(--text-secondary)]`}
                >
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termsChecked && privacyChecked}
                      onChange={(e) => {
                        setTermsChecked(e.target.checked);
                        setPrivacyChecked(e.target.checked);
                      }}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#FFFFFF]"
                    />
                    <span className="leading-snug">
                      I agree to the{' '}
                      <button
                        type="button"
                        onClick={() => openLegalModal('privacy')}
                        className="text-[var(--text-primary)] underline hover:opacity-80"
                      >
                        Privacy Policy
                      </button>{' '}
                      and{' '}
                      <button
                        type="button"
                        onClick={() => openLegalModal('terms')}
                        className="text-[var(--text-primary)] underline hover:opacity-80"
                      >
                        Terms &amp; Conditions
                      </button>
                      , and consent to SCARVEX LABS contacting me regarding my account or inquiry.{' '}
                      <span className="text-[var(--text-primary)]">*</span>{' '}
                      (Includes{' '}
                      <button
                        type="button"
                        onClick={() => openLegalModal('ai_disclaimer')}
                        className="text-[var(--text-primary)] underline hover:opacity-80"
                      >
                        AI Disclaimer
                      </button>
                      )
                    </span>
                  </label>

                  <label
                    className={`flex items-start gap-2 ${
                      isMinorSignup ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isMinorSignup}
                      checked={isMinorSignup ? false : commsChecked}
                      onChange={(e) => setCommsChecked(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-[#FFFFFF]"
                    />
                    <span className="leading-snug">
                      Optional: Receive occasional SCARVEX EDU AI product updates
                      {!isTeacher ? ' (disabled for under-18 accounts)' : ''}.
                    </span>
                  </label>
                </div>
              </motion.div>
            )}

            <AnimatePresence mode="wait">
              {lockoutRemainingSec > 0 && (
                <motion.div
                  key="auth-lockout-banner"
                  role="alert"
                  aria-live="polite"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-lg px-2.5 py-2 leading-snug"
                >
                  <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0A7AFF]" />
                  <span>
                    Too many failed attempts. Please wait{' '}
                    <strong className="font-mono tabular-nums">
                      {formatCooldownTime(lockoutRemainingSec)}
                    </strong>{' '}
                    before trying again.
                  </span>
                </motion.div>
              )}
              {lockoutRemainingSec === 0 && error && (
                <motion.p
                  key={`err-${errorSeq}`}
                  role="alert"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -6 }}
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, x: [0, -5, 5, -3, 3, 0] }
                  }
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28 }}
                  className="flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[var(--border-strong)] rounded-lg px-2.5 py-2 leading-snug"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {error}
                    {remainingAttempts !== null &&
                    remainingAttempts > 0 &&
                    remainingAttempts <= 2 &&
                    mode === 'login'
                      ? ` (${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining before a 15-minute cooldown.)`
                      : ''}
                  </span>
                </motion.p>
              )}
              {info && (
                <motion.p
                  key={`info-${info}`}
                  role="status"
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2 text-[11px] text-[#FFFFFF] bg-[var(--bg-canvas)] border border-[#52525B] rounded-lg px-2.5 py-2 leading-snug"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{info}</span>
                </motion.p>
              )}
            </AnimatePresence>

            <AuthRippleButton
              type="submit"
              disabled={loadingBtn !== null || lockoutRemainingSec > 0}
              rippleColor="rgba(0, 0, 0, 0.2)"
              className={`w-full ${btnHeight} rounded-xl bg-[#FFFFFF] text-[#000000] hover:bg-[#E4E4E7] text-sm font-semibold flex items-center justify-center disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF]`}
            >
              {loadingBtn === 'submit' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              {lockoutRemainingSec > 0 && <Clock className="w-4 h-4 shrink-0" />}
              <span className={lockoutRemainingSec > 0 ? 'font-mono tabular-nums' : ''}>
                {lockoutRemainingSec > 0
                  ? `Locked (${formatCooldownTime(lockoutRemainingSec)})`
                  : mode === 'login'
                    ? `Sign In as ${roleLabel}`
                    : mode === 'signup'
                      ? `Create ${roleLabel} Account`
                      : 'Send Reset Link'}
              </span>
            </AuthRippleButton>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Mode Switch Links */}
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mt-2.5 px-0.5">
        {mode === 'login' ? (
          <>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className="hover:text-[var(--text-primary)] font-medium transition-colors"
            >
              Need a {roleLabel.toLowerCase()} account?
            </button>
            <button
              type="button"
              onClick={() => switchMode('forgot')}
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Forgot password?
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="hover:text-[var(--text-primary)] font-medium mx-auto transition-colors"
          >
            Back to {roleLabel} Sign In
          </button>
        )}
      </div>

      {/* Continue as Guest + Optional Tour Revisit */}
      <div
        className={`${
          compact ? 'mt-2 pt-2' : 'mt-2.5 pt-2.5'
        } border-t border-[var(--border-hairline)] space-y-1.5`}
      >
        <AuthRippleButton
          type="button"
          onClick={handleGuest}
          rippleColor="rgba(255, 255, 255, 0.14)"
          className="w-full min-h-[38px] rounded-xl bg-transparent hover:bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
        >
          Continue as {roleLabel} guest (offline-ready)
        </AuthRippleButton>

        {onRevisitTour && (
          <button
            type="button"
            onClick={onRevisitTour}
            className="w-full text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors py-0.5"
          >
            Explore SCARVEX intro tour
          </button>
        )}

        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 pt-1 text-[10px] text-[var(--text-muted)]">
          <button
            type="button"
            onClick={() => openLegalModal('terms')}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Terms
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openLegalModal('privacy')}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Privacy
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openLegalModal('cookies')}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Cookies
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openLegalModal('child_safety')}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Child Safety
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openLegalModal('ai_disclaimer')}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            AI Disclaimer
          </button>
        </div>

        <div className="pt-0.5">
          <AuthCreatorCredit compact={compact} />
        </div>
      </div>
    </motion.div>
  );
}
