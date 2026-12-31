/**
 * Idempotent Admin Bootstrap Script — SCARVEX LABS / SCARVEX EDU AI
 *
 * Reads INITIAL_ADMIN_EMAIL (and optional ADMIN_ALLOWLIST_EMAILS / ADMIN_ALLOWLIST_UIDS)
 * strictly from environment variables. NEVER embeds passwords, tokens, or TOTP secrets.
 *
 * Usage:
 *   INITIAL_ADMIN_EMAIL="admin@example.com" npx tsx scripts/seed-admin.ts
 */
import 'dotenv/config';
import { seedInitialAdminRecord } from '../serverSecurityPanel.ts';

function main(): void {
  const email = (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error(
      'ERROR: Set a valid INITIAL_ADMIN_EMAIL environment variable before running scripts/seed-admin.ts.',
    );
    process.exit(1);
  }

  const uid = (process.env.INITIAL_ADMIN_UID || '').trim() || undefined;
  const result = seedInitialAdminRecord({ email, uid });
  console.log(
    JSON.stringify(
      {
        status: result.status,
        email: result.email,
        credentialsInitialized: result.credentialsInitialized,
        note: result.credentialsInitialized
          ? 'Admin account is already initialized with password & MFA.'
          : 'Admin allowlist entry recorded. Open the configured ADMIN_BASE_PATH URL to set your password and enroll TOTP MFA.',
      },
      null,
      2,
    ),
  );
}

main();
