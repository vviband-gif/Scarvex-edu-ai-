import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { adminApiRequest, type AdminIdentity, type AuthStatusResponse } from './types';

interface AdminAuthGateProps {
  apiBase: string;
  status: AuthStatusResponse;
  onAuthenticated: (admin: AdminIdentity) => void;
  onRefreshStatus: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  apiBase,
  status,
  onAuthenticated,
  onRefreshStatus,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaStage, setMfaStage] = useState<boolean>(status.mfaPending);
  const [setupQr, setSetupQr] = useState<{ qrDataUrl: string; totpSecret: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [pendingAdmin, setPendingAdmin] = useState<AdminIdentity | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await adminApiRequest<{
      stage: string;
      qrDataUrl?: string;
      totpSecret?: string;
      recoveryCodes?: string[];
      admin?: AdminIdentity;
    }>(apiBase, '/auth/setup', {
      method: 'POST',
      body: {
        email: email.trim(),
        password,
        ...(setupQr ? { confirmTotp: totpCode.trim() } : {}),
      },
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Setup failed.');
      return;
    }
    if (res.data.stage === 'enroll_totp' && res.data.qrDataUrl && res.data.totpSecret) {
      setSetupQr({ qrDataUrl: res.data.qrDataUrl, totpSecret: res.data.totpSecret });
      setTotpCode('');
      return;
    }
    if (res.data.stage === 'complete' && res.data.admin) {
      setPendingAdmin(res.data.admin);
      setRecoveryCodes(res.data.recoveryCodes || []);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await adminApiRequest<{ mfaRequired: boolean }>(apiBase, '/auth/login', {
      method: 'POST',
      body: { email: email.trim(), password },
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
      return;
    }
    setPassword('');
    setMfaStage(true);
    setTotpCode('');
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await adminApiRequest<{ authenticated: boolean; admin: AdminIdentity }>(
      apiBase,
      '/auth/mfa/verify',
      {
        method: 'POST',
        body: { code: totpCode.trim() },
      },
    );
    setSubmitting(false);
    if (!res.ok || !res.data?.admin) {
      setError(res.error || 'Invalid verification code.');
      return;
    }
    onAuthenticated(res.data.admin);
  };

  if (recoveryCodes && pendingAdmin) {
    return (
      <div className="min-h-screen bg-[#0B0D12] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl bg-white text-[#0B0D12] border border-[#E5E7EB] p-6 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#6D28D9]/10 text-[#6D28D9] flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">MFA Enrolled — Save Recovery Codes</h1>
              <p className="text-xs text-slate-500">Shown once only. Store these offline securely.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F8F9FB] border border-[#E5E7EB] p-3 font-mono text-sm">
            {recoveryCodes.map((code) => (
              <div key={code} className="px-2 py-1.5 rounded bg-white border border-[#E5E7EB] text-center tracking-wider">
                {code}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onAuthenticated(pendingAdmin)}
            className="w-full h-10 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-sm font-medium transition-colors"
          >
            Enter Command Panel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center gap-3 justify-center">
          <div className="w-10 h-10 rounded-lg bg-[#6D28D9] flex items-center justify-center shadow-lg">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">SCARVEX Security Command</p>
            <p className="text-xs text-slate-400">Restricted Administrator Access Only</p>
          </div>
        </div>

        <div className="rounded-xl bg-white text-[#0B0D12] border border-[#E5E7EB] p-6 shadow-2xl space-y-5">
          {!status.initialized && !status.allowlistConfigured ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-[#D97706]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-amber-900">
                  <p className="font-semibold">Admin Allowlist Not Configured</p>
                  <p>
                    Set <code className="font-mono bg-amber-100 px-1 rounded">INITIAL_ADMIN_EMAIL</code> or{' '}
                    <code className="font-mono bg-amber-100 px-1 rounded">ADMIN_ALLOWLIST_EMAILS</code> in your
                    server environment variables, then restart the server to initialize MFA setup.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onRefreshStatus}
                className="w-full h-10 rounded-lg bg-[#0B0D12] hover:bg-slate-800 text-white text-sm font-medium transition-colors"
              >
                Re-check Server Configuration
              </button>
            </div>
          ) : !status.initialized ? (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#6D28D9]" />
                  {setupQr ? 'Enroll Authenticator App (TOTP)' : 'First-Run Admin Claim'}
                </h1>
                <p className="text-xs text-slate-500">
                  {setupQr
                    ? 'Scan the QR code below with Google Authenticator, Authy, or 1Password, then enter the 6-digit code.'
                    : 'Claim your allowlisted administrator account with a strong password (12+ chars) and mandatory 2FA.'}
                </p>
              </div>

              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}

              {!setupQr ? (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">Allowlisted Admin Email</label>
                    <input
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@yourdomain.com"
                      className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-sm focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">Strong Password (min 12 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={12}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a unique passphrase"
                      className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-sm focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex justify-center p-3 rounded-lg bg-[#F8F9FB] border border-[#E5E7EB]">
                    <img
                      src={setupQr.qrDataUrl}
                      alt="TOTP Authenticator QR Code"
                      className="w-44 h-44 rounded"
                    />
                  </div>
                  <div className="text-center space-y-1">
                    <p className="text-[11px] uppercase tracking-wider text-slate-400">Manual entry key</p>
                    <p className="font-mono text-xs bg-[#F8F9FB] border border-[#E5E7EB] rounded px-2 py-1.5 select-all break-all">
                      {setupQr.totpSecret}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">6-Digit Authenticator Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      autoFocus
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-center font-mono text-base tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                {submitting
                  ? 'Processing...'
                  : setupQr
                    ? 'Verify & Complete Enrollment'
                    : 'Continue to 2FA Enrollment'}
              </button>
            </form>
          ) : mfaStage ? (
            <form onSubmit={handleMfaSubmit} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#6D28D9]" />
                  Two-Factor Verification
                </h1>
                <p className="text-xs text-slate-500">
                  Enter the 6-digit code from your authenticator app or a single-use recovery code.
                </p>
              </div>
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">Verification Code</label>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456 or XXXXX-XXXXX"
                  className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-center font-mono text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                {submitting ? 'Verifying...' : 'Verify & Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMfaStage(false);
                  setError('');
                }}
                className="w-full text-xs text-slate-500 hover:text-slate-700"
              >
                Back to password step
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1">
                <h1 className="text-base font-semibold flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#6D28D9]" />
                  Administrator Sign In
                </h1>
                <p className="text-xs text-slate-500">
                  All attempts are logged to the immutable security audit trail.
                </p>
              </div>
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#DC2626]">
                  {error}
                </div>
              )}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-sm focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#E5E7EB] bg-[#F8F9FB] text-sm focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/30 focus:border-[#6D28D9]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-lg bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-sm font-medium transition-colors"
              >
                {submitting ? 'Authenticating...' : 'Continue to 2FA'}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500">
          HttpOnly · SameSite=Strict · {status.idleTimeoutMinutes}-min idle timeout · CSRF protected
        </p>
      </div>
    </div>
  );
};
