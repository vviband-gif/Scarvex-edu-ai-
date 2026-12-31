# Security & Admin Command Panel Guide

SCARVEX LABS / SCARVEX EDU AI includes a strictly admin-only Security & Command Panel protected behind a hidden URL path, server-side allowlist, password hashing (`scrypt`), mandatory TOTP multi-factor authentication, CSRF tokens, short-lived `HttpOnly` / `SameSite=Strict` cookies, and a hash-chained append-only audit log.

## 1. Required Environment Variables

Add these variables in your server environment / hosting secrets panel (never commit real values to Git or `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `ADMIN_BASE_PATH` | Yes (recommended) | Non-obvious URL path for the panel, e.g. `/ops-scarvex-ctrl` (never `/admin`). |
| `INITIAL_ADMIN_EMAIL` | Yes | Primary administrator email used for first-run setup and `scripts/seed-admin.ts`. |
| `ADMIN_ALLOWLIST_EMAILS` | Recommended | Comma-separated list of additional verified admin emails. |
| `ADMIN_ALLOWLIST_UIDS` | Optional | Comma-separated list of verified Firebase UIDs. |
| `ADMIN_SESSION_SECRET` | Recommended | Random 32+ byte secret used to HMAC-hash session tokens (ephemeral if unset). |
| `ADMIN_PASSCODE_HASH` | Optional | Pre-hashed `saltHex:derivedKeyHex` scrypt password hash to skip first-run claim. |
| `ADMIN_TOTP_SECRET` | Optional | Pre-provisioned Base32 RFC 6238 TOTP secret. |
| `ADMIN_IDLE_TIMEOUT_MINUTES` | Optional | Automatic idle logout window (default `15`). |
| `ADMIN_MAX_FAILED_LOGINS` | Optional | Failed attempts before lockout (default `5`). |
| `ADMIN_LOCKOUT_MINUTES` | Optional | Temporary lockout duration (default `15`). |
| `WAF_TRUSTED_HEADERS` | Optional | Set `true` **only** behind SafeLine WAF or Cloudflare so real client IPs are read from trusted headers. |

## 2. First-Run Setup

1. Configure `INITIAL_ADMIN_EMAIL` (and optionally `ADMIN_BASE_PATH`).
2. Seed the initial allowlist entry (contains zero hardcoded passwords):
   ```bash
   INITIAL_ADMIN_EMAIL="admin@yourdomain.com" npx tsx scripts/seed-admin.ts
   ```
3. Start the server and open `https://<your-domain><ADMIN_BASE_PATH>` in a **dedicated top-level browser tab** (note: embedded cross-site preview iframes may restrict `SameSite=Strict` cookies).
4. Set a unique 12+ character password, scan the QR code with an authenticator app (Google Authenticator, Authy, 1Password), enter the 6-digit code, and store the one-time recovery codes offline.

## 3. Edge WAF Integration (SafeLine / Cloudflare)

- The built-in Express middleware blocks known probe paths (`.env`, `/wp-admin`, `webshell`, `/.git/`, `/phpinfo`, `.sql`/`.bak`, `/.aws/`, `/admin`, `../`, `%2e%2e`, null-byte injection) before static/SPA fallbacks and logs sanitized metadata to `.data/security-panel/state.json`.
- When deploying behind **SafeLine WAF** or **Cloudflare**, restrict direct origin access to your WAF IP ranges and set `WAF_TRUSTED_HEADERS="true"`.
- Audit logs are written append-only to `.data/security-panel/audit_logs.jsonl` with SHA-256 hash chaining.
- A canonical PostgreSQL schema migration is available at `migrations/001_admin_security_panel.sql` for dedicated SQL deployments.

## 4. Credential & MFA Rotation

- **Rotate Password / TOTP**: Delete `.data/security-panel/state.json`'s `adminCredentials` entry (or set new `ADMIN_PASSCODE_HASH` / `ADMIN_TOTP_SECRET` env vars), restart the server, and re-enroll MFA immediately.
- **Rotate Session Secret**: Update `ADMIN_SESSION_SECRET` and restart — all active admin sessions are instantly invalidated.
- **Revoke Access**: Remove the email from `ADMIN_ALLOWLIST_EMAILS` / `INITIAL_ADMIN_EMAIL` and restart.

## 5. Periodic Security Scans

- **OWASP ZAP (DAST baseline)** against staging:
  ```bash
  docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t "$APP_URL"
  ```
- **MobSF (Android APK static/dynamic scan)**:
  ```bash
  docker run --rm -p 8000:8000 opensecurity/mobile-security-framework-mobsf:latest
  ```
