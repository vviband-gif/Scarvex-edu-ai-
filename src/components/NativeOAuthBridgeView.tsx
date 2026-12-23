import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import {
  appleProvider,
  auth,
  GoogleAuthProvider,
  googleProvider,
  OAuthProvider,
  signInWithPopup,
} from '../lib/firebase';

const STATE_RE = /^[a-f0-9]{32}$/;

export function isNativeOAuthBridgeUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('native_auth') === '1';
}

export function NativeOAuthBridgeView() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const provider = params.get('provider') === 'apple' ? 'apple' : 'google';
  const state = (params.get('state') || '').trim().toLowerCase();
  const platform = params.get('platform') === 'windows' ? 'windows' : 'android';
  const validState = STATE_RE.test(state);

  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(
    validState ? null : 'This sign-in link is invalid or incomplete. Please return to the app and retry.',
  );

  const providerLabel = provider === 'apple' ? 'Apple' : 'Google';
  const appDeepLink = 'scarvex://app?auth_complete=1';

  const handleContinue = async () => {
    if (!validState) return;
    setBusy(true);
    setError(null);
    try {
      const cred = await signInWithPopup(
        auth,
        provider === 'apple' ? appleProvider : googleProvider,
      );

      let idToken = '';
      let accessToken = '';
      if (provider === 'google') {
        const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
        idToken = oauthCred?.idToken || '';
        accessToken = oauthCred?.accessToken || '';
      } else {
        const oauthCred = OAuthProvider.credentialFromResult(cred);
        idToken = oauthCred?.idToken || '';
        accessToken = oauthCred?.accessToken || '';
      }

      if (!idToken && !accessToken) {
        throw new Error(`Could not retrieve ${providerLabel} credential. Please try again.`);
      }

      const firebaseIdToken = await cred.user.getIdToken();
      const resp = await fetch('/api/auth/native/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state,
          provider,
          firebaseIdToken,
          idToken,
          accessToken,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Could not complete sign-in handoff.');
      }

      setCompleted(true);
      if (platform === 'android') {
        window.setTimeout(() => {
          window.location.href = appDeepLink;
        }, 450);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError(`${providerLabel} sign-in window was closed. Tap the button below to try again.`);
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the sign-in popup. Please allow popups and tap the button again.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          `${providerLabel} Sign-In is not enabled in Firebase Console yet. Use Email/Password or Google sign-in instead.`,
        );
      } else if (code === 'auth/unauthorized-domain') {
        setError('This domain is not authorized in Firebase Authentication settings yet.');
      } else {
        setError(err instanceof Error ? err.message : `${providerLabel} sign-in failed.`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh w-full flex items-center justify-center p-5 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <section className="scarvex-clay-glass w-full max-w-md rounded-2xl border border-[var(--border-hairline)] p-6 text-center space-y-5">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logo.png"
            alt="SCARVEX EDU AI"
            className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-hairline)]"
          />
          <div>
            <h1 className="font-display text-lg font-semibold tracking-tight">SCARVEX EDU AI</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {platform === 'windows' ? 'Windows Desktop Sign-In' : 'Android App Sign-In'}
            </p>
          </div>
        </div>

        {completed ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-7 h-7 text-[var(--accent-blue)]" />
              <p className="text-sm font-semibold">Signed in with {providerLabel}</p>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {platform === 'android'
                  ? 'Returning to the SCARVEX EDU AI app automatically. If it does not switch back, tap the button below.'
                  : 'You can safely close this browser tab and return to the SCARVEX EDU AI desktop app.'}
              </p>
            </div>

            {platform === 'android' && (
              <a
                href={appDeepLink}
                className="studio-btn-primary w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-xl"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Return to SCARVEX App</span>
              </a>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Sign in securely with {providerLabel} in your browser. Your account will sync back to
              your {platform === 'windows' ? 'Windows desktop' : 'Android'} app automatically.
            </p>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-left text-xs flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!validState || busy}
              onClick={handleContinue}
              className="studio-btn-primary w-full min-h-[46px] inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-xl disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {busy
                  ? `Connecting to ${providerLabel}...`
                  : `Continue with ${providerLabel}`}
              </span>
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
