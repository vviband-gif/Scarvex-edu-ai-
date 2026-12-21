import type { SmsProviderKind, OtpPurpose } from '../../serverPhoneAuth';

export interface ClientPhoneConfig {
  configured: boolean;
  comingSoon: boolean;
  activeProvider: SmsProviderKind;
  requirePhoneVerificationOnSignup: boolean;
  otpLength: number;
  expiresInSec: number;
  resendCooldownSec: number;
  maxVerifyAttempts: number;
  providers: {
    firebasePhone: boolean;
    twilioVerify: boolean;
    twilioSms: boolean;
    customGateway: boolean;
  };
}

export interface ClientPhoneStatus {
  loading: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  maskedPhone: string;
  countryIso: string;
  verifiedAtMs: number | null;
  provider: SmsProviderKind | 'none';
  comingSoon: boolean;
}

export const DEFAULT_COMING_SOON_CONFIG: ClientPhoneConfig = {
  configured: false,
  comingSoon: true,
  activeProvider: 'none',
  requirePhoneVerificationOnSignup: false,
  otpLength: 6,
  expiresInSec: 300,
  resendCooldownSec: 45,
  maxVerifyAttempts: 5,
  providers: {
    firebasePhone: false,
    twilioVerify: false,
    twilioSms: false,
    customGateway: false,
  },
};

export async function fetchPhoneAuthConfig(): Promise<ClientPhoneConfig> {
  try {
    const resp = await fetch('/api/auth/phone/config', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!resp.ok) return DEFAULT_COMING_SOON_CONFIG;
    const data = (await resp.json()) as Partial<ClientPhoneConfig>;
    return {
      ...DEFAULT_COMING_SOON_CONFIG,
      ...data,
      configured: Boolean(data.configured),
      comingSoon: data.comingSoon !== undefined ? Boolean(data.comingSoon) : !data.configured,
    };
  } catch {
    return DEFAULT_COMING_SOON_CONFIG;
  }
}

export async function fetchPhoneAccountStatus(idToken: string): Promise<ClientPhoneStatus> {
  try {
    const resp = await fetch('/api/auth/phone/status', {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!resp.ok) {
      throw new Error('Could not check phone verification status.');
    }
    const data = (await resp.json()) as Partial<ClientPhoneStatus>;
    return {
      loading: false,
      emailVerified: Boolean(data.emailVerified),
      phoneVerified: Boolean(data.phoneVerified),
      maskedPhone: String(data.maskedPhone || ''),
      countryIso: String(data.countryIso || ''),
      verifiedAtMs: typeof data.verifiedAtMs === 'number' ? data.verifiedAtMs : null,
      provider: (data.provider as SmsProviderKind) || 'none',
      comingSoon: data.comingSoon !== undefined ? Boolean(data.comingSoon) : true,
    };
  } catch {
    return {
      loading: false,
      emailVerified: false,
      phoneVerified: false,
      maskedPhone: '',
      countryIso: '',
      verifiedAtMs: null,
      provider: 'none',
      comingSoon: true,
    };
  }
}

export interface SendOtpResponse {
  ok: boolean;
  mode?: 'client_firebase_phone';
  challengeId?: string;
  provider?: SmsProviderKind;
  phoneE164?: string;
  countryIso?: string;
  maskedPhone?: string;
  expiresAtMs?: number;
  expiresInSec?: number;
  cooldownSec?: number;
  maxAttempts?: number;
  retryAfterSec?: number;
  configured?: boolean;
  comingSoon?: boolean;
  error?: string;
}

export async function requestPhoneOtp(params: {
  phone: string;
  countryIso: string;
  purpose: OtpPurpose;
  idToken?: string;
}): Promise<{ status: number; data: SendOtpResponse }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) headers.Authorization = `Bearer ${params.idToken}`;
  const resp = await fetch('/api/auth/phone/send-otp', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      phone: params.phone,
      countryIso: params.countryIso,
      purpose: params.purpose,
    }),
  });
  const data = (await resp.json().catch(() => ({ ok: false, error: 'Request failed.' }))) as SendOtpResponse;
  return { status: resp.status, data };
}

export interface VerifyOtpResponse {
  ok: boolean;
  verified?: boolean;
  verificationProof?: string;
  phoneE164?: string;
  countryIso?: string;
  maskedPhone?: string;
  purpose?: OtpPurpose;
  provider?: SmsProviderKind;
  verifiedAtMs?: number;
  attemptsRemaining?: number;
  locked?: boolean;
  expired?: boolean;
  retryAfterSec?: number;
  error?: string;
}

export async function submitPhoneOtpVerification(params: {
  challengeId: string;
  phone: string;
  countryIso: string;
  code: string;
  idToken?: string;
}): Promise<{ status: number; data: VerifyOtpResponse }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.idToken) headers.Authorization = `Bearer ${params.idToken}`;
  const resp = await fetch('/api/auth/phone/verify-otp', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      challengeId: params.challengeId,
      phone: params.phone,
      countryIso: params.countryIso,
      code: params.code,
    }),
  });
  const data = (await resp.json().catch(() => ({ ok: false, error: 'Verification failed.' }))) as VerifyOtpResponse;
  return { status: resp.status, data };
}

export async function linkVerifiedPhoneToAccount(params: {
  idToken: string;
  verificationProof: string;
  phoneE164?: string;
}): Promise<{ ok: boolean; maskedPhone?: string; error?: string }> {
  const resp = await fetch('/api/auth/phone/link-account', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      verificationProof: params.verificationProof,
      phoneE164: params.phoneE164,
    }),
  });
  return (await resp.json().catch(() => ({ ok: false, error: 'Could not link phone number.' }))) as {
    ok: boolean;
    maskedPhone?: string;
    error?: string;
  };
}

export async function completeFirebasePhoneLink(params: {
  idToken: string;
  countryIso: string;
}): Promise<{ ok: boolean; maskedPhone?: string; error?: string }> {
  const resp = await fetch('/api/auth/phone/complete-firebase', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({ countryIso: params.countryIso }),
  });
  return (await resp.json().catch(() => ({ ok: false, error: 'Could not complete phone verification.' }))) as {
    ok: boolean;
    maskedPhone?: string;
    error?: string;
  };
}
