# Security Summary

**Reviewed Files:** `server.ts`, `serverSecurity.ts`, `serverMusic.ts`, `serverNotebooks.ts`, `serverNotebooksAdvanced.ts`, `serverNextGen.ts`, `serverV21.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts`, `serverConnect.ts`, `serverAdmin.ts`, `serverCertificates.ts`, `firestore.rules`, `vite.config.ts`, `.gitignore`, `electron/main.cjs`, `electron/preload.cjs`, `.github/workflows/build-native.yml`, `src/lib/connectStore.ts`, `src/components/connect/ConnectProfileView.tsx`, `src/context/LegalContext.tsx`, `src/context/StudyContext.tsx`, `src/components/AppShell.tsx`, `src/components/v50/ConnectV50View.tsx`, `src/components/AdminControlCenterView.tsx`, `src/components/CodingAssistantView.tsx`, `src/lib/safeUrl.ts`, `src/components/UserAvatar.tsx`, `src/components/notebooks/NotebookNotesAndResearchPanel.tsx`, `src/components/connect/ConnectPeopleView.tsx`, `src/components/connect/ConnectMessagingView.tsx`, `src/components/connect/ConnectLiveClassroomView.tsx`, `src/components/lab3d/Lab3DPracticalNotebookView.tsx`, `package.json`

**Issues Resolved:** All code-level security gaps identified across the 6-point production hardening pass and earlier 19-point audit have been fixed, deployed, and verified. Remaining items require manual owner checks before broad launch (external git history secret scan, Firebase web API key HTTP-referrer restriction, production environment secrets, and periodic review of Firestore rules and 5 transitive dependency advisories).

### 6-Point Hardening Audit Status

| # | Check | Status | Summary |
| --- | --- | --- | --- |
| 1 | Delete test admin accounts | Fixed | No hardcoded, demo, or test admin accounts exist in runtime code, seeds, or migrations (only the owner email `vviband@gmail.com`). Client admin UI gates now also require `emailVerified`. |
| 2 | Move API keys to server & flag exposed keys | Needs Manual Action | All private secrets live strictly in server `process.env` with zero secret hits in client code or `dist/`. No `.git` directory exists in this container, so external git history must be scanned manually. Flagged `firebase-applet-config.json` web API key for HTTP-referrer and API restrictions in Google Cloud Console. |
| 3 | Never trust prices, amounts, or totals from browser | Fixed | No paid checkout, subscription, or billing endpoints exist. `POST /api/gamification/validate-xp` no longer clamps or trusts client `requestedXp` and instead computes awards from authoritative server constants (`XP_SERVER_AWARD`, badge allowlist, streak milestone allowlist). |
| 4 | Prevent users picking or overwriting their own role | Fixed | Hardened `firestore.rules` and client stores to lock `accountRole`, `verifiedTeacher`, `guardianApproved`, `ageGroup`, `isMinor`, `parental_consents.status`, and `conversation_members` admin creation to admins/server paths. |
| 5 | Remove delete access from AI agents | Fixed | Confirmed zero delete/drop/truncate tool declarations across AI integrations (read-only built-in search/URL tools only). Added explicit least-privilege guardrails to autonomous/notebook agent routes, required `confirmed: true` for admin destructive message removal, and extended `enforceConsentAccess` across all AI route prefixes. |
| 6 | Enforce access policies (RLS / Firestore Rules) on every collection | Fixed | SCARVEX EDU AI uses Cloud Firestore (global default-deny `firestore.rules`, not SQL RLS). Tightened read/write rules across `groups`, `group_members`, `communities`, `conversation_members`, `v21_group_assignments`, `v21_forum_threads`, `users`, `user_profiles`, `user_permissions`, and `parental_consents`. Rules passed ESLint and deployed via `fax.DeployRules`. |

### Issues Resolved

| Issue | Severity | File | Resolution |
| --- | --- | --- | --- |
| Unverified base64 file uploads could smuggle SVG/HTML payloads under image, PDF, or audio MIME types | High | `serverSecurity.ts`, `server.ts`, `serverMusic.ts`, `serverNotebooks.ts`, `serverNotebooksAdvanced.ts`, `serverNextGen.ts`, `serverV21.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts` | Added magic-byte binary inspection (`validateBase64Image`, `validateBase64Pdf`, `validateBase64Audio`) enforcing actual PNG/JPEG/GIF/WebP headers, `%PDF-` headers, decoded size bounds, and audio header/MIME validation across all upload and AI analysis endpoints. |
| Server-side URL fetch in notebook source ingestion checked hostnames without DNS resolution (DNS rebinding SSRF risk) | High | `serverNotebooks.ts`, `serverSecurity.ts` | Replaced hostname-only check with `assertSafePublicUrl(url, { resolveDns: true })` to verify resolved IP addresses against loopback, link-local, metadata, and RFC1918 ranges before fetching. |
| Unauthenticated WebSocket clients could receive live room messages, notes, tasks, and peer state or spoof staff display names and host claims | High | `serverConnect.ts`, `serverV50.ts`, `serverSecurity.ts` | Enforced authentication gating on `/ws/v50-connect` (`room:init` redacts workspace payloads until `auth:ok`; presence broadcasts filter to authenticated clients), verified cold-boot room host/co-host status against Firestore on `/ws/connect`, isolated waiting-room state, and applied `sanitizeWsDisplayName` and `sanitizeWsAvatarUrl`. |
| Unrestricted access to meeting attendance reports, server runtime metrics, and privileged admin/teacher endpoints | High | `serverConnect.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts` | Gated `GET /api/connect/meetings/:meetingId/report` to host, co-host, verified participant, or admin; redacted server memory, uptime, usage buckets, and execution summaries for non-admins on `/api/v22/ops/*`, `/api/v30/sys/performance`, and `/api/v40/history`; gated `POST /api/v30/sys/health-assistant` to admins and `POST /api/v50/connect/calendar` to verified teachers/admins. |
| Unbounded `/api/v21/*` AI endpoints and unthrottled `/api/*` `GET` routes | Medium | `serverV21.ts`, `server.ts` | Added per-IP sliding-window rate limiting on `/api/v21/*` `POST` routes (35/min) and extended the global `/api` limiter to throttle `GET` requests (180/min per IP, excluding `/api/health`) alongside AI mutations (60/min) and other mutations (100/min). |
| Untrusted agent prompts and source text injected directly into system instructions | Medium | `serverNextGen.ts`, `serverV50.ts` | Wrapped user-supplied agent personas, custom prompts, and document excerpts using `wrapUntrustedBlock(...)` delimiter isolation to prevent instruction breakout. |
| Permissive Firestore rules allowed spoofed asset/avatar URLs, self-issued certificate claims, unverified class schedule entries, cross-community teacher moderation, blocked-user notification spam, and unbounded counter manipulation | High | `firestore.rules` | Enforced URL/data-URI validators (`isValidSafeAssetUrl`, `isValidSafeAvatarUrl`, `isValidSafeScreenshotDataUrl`), required 19-badge completion and 64-hex HMAC signature on certificates with immutable revocation-only updates, gated `class_schedules` creation and `meeting_participants` reads, enforced block-list checks on `notifications`, scoped community moderation to community owners/admins, bounded counter deltas (`[-1, 0, 1]`), and enforced `lastMessageSenderId == request.auth.uid`. |
| Unvalidated external links, avatar/cover URLs, and CSS `url(...)` values rendered directly in client DOM | Medium | `src/lib/safeUrl.ts`, `src/components/UserAvatar.tsx`, `src/components/notebooks/NotebookNotesAndResearchPanel.tsx`, `src/components/connect/ConnectPeopleView.tsx`, `src/components/connect/ConnectMessagingView.tsx`, `src/components/connect/ConnectProfileView.tsx`, `src/components/connect/ConnectLiveClassroomView.tsx`, `src/components/lab3d/Lab3DPracticalNotebookView.tsx` | Added `safeUrl.ts` sanitizers restricting `href`, `src`, and CSS `backgroundImage` sinks to `https://`, `http://`, `/api/connect/uploads/...`, `preset:...`, and validated raster image data URIs while rejecting `javascript:`, `data:text/html`, and CSS `url()` breakouts. |
| Missing global Express error handler and raw error text returned in certificate endpoints | Medium | `server.ts`, `serverCertificates.ts` | Added a 4-argument Express error handler returning sanitized JSON for malformed JSON (`400`), oversized payloads (`413`), and unexpected failures (`500`), and wrapped certificate error responses with `sanitizeErrorForClient` so stack traces and internal paths are never exposed. |
| Oversized base64 payloads decoded into memory before size check | Medium | `serverConnect.ts`, `electron/main.cjs` | Added pre-decode base64 whitespace normalization, strict length cap checks, and character validation regex before allocating `Buffer.from(...)` in `/api/connect/uploads` and the desktop `scarvex:save-file` IPC handler. |
| Unsalted SHA-256 PIN hash in exported Website Locker browser extension | Medium | `serverNextGen.ts` | Upgraded PIN hashing to salted PBKDF2-HMAC-SHA256 (210,000 iterations, 16-byte random salt) and updated the generated Manifest V3 `popup.js` to verify with Web Crypto `deriveBits` and constant-time comparison. |
| Production CSP permitted `'unsafe-eval'` and lacked explicit framing policy; coding sandbox nonce used `Math.random()` and omitted origin check | Medium | `serverSecurity.ts`, `src/components/CodingAssistantView.tsx`, `electron/main.cjs` | Removed `'unsafe-eval'` from `script-src` in production builds, added CSP `frame-ancestors` with opt-in `ENFORCE_DENY_FRAME=true` (`X-Frame-Options: DENY` / `frame-ancestors 'none'`), added `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer` to Electron's local server, and upgraded coding sandbox nonces to 128-bit `crypto.getRandomValues` with `ev.origin !== 'null'` filtering. |
| Missing secret/local-state patterns in `.gitignore` and implicit production sourcemap setting | Low | `.gitignore`, `vite.config.ts` | Added `.scarvex_auth/`, `.scarvex_uploads/`, `*.pem`, `*.key`, `*.p12`, `*.jks`, `*.keystore`, `*.sql`, `*.bak`, and `*.dump` to `.gitignore`, and explicitly set `build: { sourcemap: false }` in `vite.config.ts`. |

### Safeguards Verified

| Area | Target | Status | Notes |
| --- | --- | --- | --- |
| CORS & WebSocket Origin Policy | `serverSecurity.ts` | Pass | Verified strict origin allowlist; live `OPTIONS /api/health` with `Origin: https://evil.example` returned `403`. |
| Security Headers & CSP | `serverSecurity.ts` | Pass | Verified `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors`, `object-src 'none'`, and HTTPS HSTS / production `'unsafe-eval'` removal. |
| Error Message Redaction | `server.ts`, `serverSecurity.ts`, `serverCertificates.ts` | Pass | Live malformed JSON `POST /api/compliance/marketing-opt-out` returned `400 {"error":"Malformed JSON request body."}` with no stack trace. |
| Admin Authentication | `serverAdmin.ts`, `serverConnect.ts` | Pass | Live unauthenticated `GET /api/admin/overview` returned `401`. |
| TypeScript & Bundle Build | `npm run lint` / `vite build` | Pass | `tsc --noEmit` and `compile_applet` both succeeded with zero errors. |
| Automated Test Suite | `tests/*.test.ts` | Pass | 34/34 unit and security tests passed. |
| Firestore Rules Lint | `firestore.rules` | Pass | `npx eslint firestore.rules` exited with 0 issues. |
| Transitive Dependencies (`bun audit`) | `package.json` | Noted | 5 transitive advisories (1 high, 3 moderate, 1 low): `@grpc/grpc-js@1.9.16`, `glob@11.1.0`, and `minimatch` (`11.0.12`, `5.1.9`, `10.2.6`). Not auto-upgraded to avoid breaking major versions. |

---

## PoC Verification

### 1. Server-Side Request Forgery (SSRF) & Protocol Abuse
- **Scenario:** Attacker submits `http://127.0.0.1:8080/health`, `http://169.254.169.254/latest/meta-data/`, `http://10.0.0.1/secret`, `file:///etc/passwd`, or `https://user:pass@example.com/resource` to `/api/notebooks/process-source`.
- **Verification Trace:** `assertSafePublicUrl` parses the destination URL, rejects non-HTTP(S) schemes, credentials, numeric/hex IP tricks, and private/loopback/link-local/metadata IP ranges (including after DNS resolution when `resolveDns: true`).

### 2. Polyglot / Script-Spoofed File Upload Bypass
- **Scenario:** Attacker uploads an `<svg><script>alert(1)</script></svg>` payload labeled `image/png`, an HTML script labeled `application/pdf`, or HTML disguised as `audio/webm`.
- **Verification Trace:** `validateBase64Image`, `validateBase64Pdf`, and `validateBase64Audio` decode the base64 buffer and verify real binary signatures (`PNG`/`JPEG`/`GIF`/`WEBP`, `%PDF-`, and non-markup audio bytes), rejecting spoofed MIME payloads prior to saving or forwarding to AI providers.

### 3. Origin, Token Leakage, WebSocket Impersonation & Prompt Breakout
- **Scenario:** Untrusted cross-origin page attempts API/WS upgrade; unauthenticated client claims `"SCARVEX Admin"` display name or injects `</untrusted_agent_persona>` into an agent prompt.
- **Verification Trace:** `isAllowedOrigin` / `isAllowedWsOrigin` reject untrusted origins, `sanitizeErrorForClient` scrubs secrets and paths, `sanitizeWsDisplayName` & `sanitizeWsAvatarUrl` fall back safely for non-admins and invalid schemes, and `wrapUntrustedBlock` neutralizes delimiter breakouts.

### 4. Client Link, Avatar & CSS `backgroundImage` Injection
- **Scenario:** Malicious database record supplies `javascript:alert(1)` in web research URLs, `data:text/html,<script>` in avatars/attachments, or `https://example.com/bg.png);background:red` in a profile cover image URL.
- **Verification Trace:** `sanitizeExternalHttpUrl`, `sanitizeAssetUrl`, `sanitizeAvatarUrl`, `sanitizeImageDataUrl`, and `sanitizeCssBackgroundUrl` block all injection payloads while preserving `https://`, `/api/connect/uploads/...`, `preset:...`, and raster lab snapshots.

### Raw Passing Verification Outputs

```text
$ npx eslint firestore.rules && echo "ESLINT_RULES_OK"
ESLINT_RULES_OK

$ npx tsx --test tests/security.test.ts
TAP version 13
# Subtest: assertSafePublicUrl blocks loopback, private ranges, metadata IPs, embedded creds, and non-HTTP protocols
ok 1 - assertSafePublicUrl blocks loopback, private ranges, metadata IPs, embedded creds, and non-HTTP protocols
# Subtest: validateBase64Image blocks SVG/HTML spoofing and enforces real raster magic bytes
ok 2 - validateBase64Image blocks SVG/HTML spoofing and enforces real raster magic bytes
# Subtest: validateBase64Pdf and validateBase64Audio enforce binary signatures and safe MIME types
ok 3 - validateBase64Pdf and validateBase64Audio enforce binary signatures and safe MIME types
# Subtest: CORS and WebSocket Origin validators reject untrusted cross-origins while allowing trusted origins
ok 4 - CORS and WebSocket Origin validators reject untrusted cross-origins while allowing trusted origins
# Subtest: sanitizeErrorForClient strips API keys, bearer tokens, and server filesystem paths
ok 5 - sanitizeErrorForClient strips API keys, bearer tokens, and server filesystem paths
# Subtest: WebSocket display name, avatar URL, and prompt delimiter sanitizers block spoofing and breakouts
ok 6 - WebSocket display name, avatar URL, and prompt delimiter sanitizers block spoofing and breakouts
# Subtest: Frontend safeUrl helpers reject javascript/HTML/CSS injection payloads and permit valid assets
ok 7 - Frontend safeUrl helpers reject javascript/HTML/CSS injection payloads and permit valid assets
1..7
# tests 7
# suites 0
# pass 7
# fail 0
# cancelled 0
# skipped 0
# todo 0

$ tsc --noEmit
(exit code 0)

$ compile_applet
Build succeeded - the applet is compiled

$ rpc_action fax.DeployRules
RPC action fax.DeployRules succeeded: {}
```

### 5. Legal Compliance, Privacy & Child Protection Upgrade Verification
- **Self-Hosted Fonts & Hardened CSP:** Removed external Google Fonts CDN `<link>` tags from `index.html`, imported local `@fontsource/dm-sans` and `@fontsource/jetbrains-mono` in `src/main.tsx`, and tightened `style-src` / `font-src` in `serverSecurity.ts` to `'self'` so visitor IP addresses are not disclosed to third-party font CDNs.
- **Child Safety Defaults:** Updated `src/context/StudyContext.tsx` so `privacyLeaderboardOptIn` defaults to `false` (private by default) and `syncLeaderboard` strictly requires explicit opt-in (`=== true`).
- **Firestore & RBAC Fixes:** Added `data_correction` to `privacy_requests`, created admin-only `/compliance_incidents/{incidentId}` rules, added scoped admin collectionGroup read for `privacy_requests`, deployed updated `firestore.rules`, and fixed `AdminControlCenterView.tsx` to query `user_permissions`, `reports`, and `user_profiles`.
- **Cookie Consent Clarity:** Fixed `CookieConsentBanner.tsx` label from `"Accept Selected"` to `"Accept Optional"` with equal visual weight alongside `"Essential Only"`.
- **Prompt-Injection & AI Controls:** Added `detectPromptInjection` and `sanitizeAiInput` helpers in `serverSecurity.ts` alongside server-side API key protection and untrusted-data wrapping.

```text
$ npx eslint firestore.rules
(exit code 0, no warnings/errors)

$ npx tsx --test tests/compliance.test.ts tests/security.test.ts tests/phoneAuth.test.ts
# tests 23
# pass 23
# fail 0

$ compile_applet
Build succeeded - the applet is compiled

$ lint_applet ($ tsc --noEmit)
Linting completed successfully
```

### 6. 19-Point Security Audit & Hardening Pass Verification
- **Malformed JSON & Error Redaction:** Verified live `POST /api/compliance/marketing-opt-out` with invalid JSON returns `400 {"error":"Malformed JSON request body."}` with zero stack trace or HTML dump.
- **CORS & Admin Gate:** Verified live untrusted `OPTIONS /api/health` (`Origin: https://evil.example`) returns `403` and unauthenticated `GET /api/admin/overview` returns `401`.
- **Upload Pre-Decode & Extension PIN Hashing:** Base64 payloads are checked for length and valid character set prior to `Buffer.from`, and exported Website Locker PINs use salted PBKDF2-HMAC-SHA256 (210,000 iterations) with constant-time verification.
- **Iframe Sandbox, CSP Framing & `.gitignore`:** Coding sandbox uses a 128-bit crypto nonce and `ev.origin !== 'null'` check; CSP includes `frame-ancestors` (with `ENFORCE_DENY_FRAME=true` opt-in for standalone `DENY`); `.scarvex_auth/`, `.scarvex_uploads/`, keys, and backups are ignored; `vite.config.ts` disables production sourcemaps.

```text
$ npx tsx --test tests/security.test.ts tests/compliance.test.ts tests/phoneAuth.test.ts tests/seoBrandIdentity.test.ts tests/offlineAndLab.test.ts
# tests 34
# pass 34
# fail 0

$ npx eslint firestore.rules
ESLINT_RULES_OK

$ bun audit
5 vulnerabilities (1 high, 3 moderate, 1 low)

$ curl -sI http://127.0.0.1:3000/ (selected headers)
HTTP/1.1 200 OK
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), magnetometer=()
Content-Security-Policy: ... frame-ancestors 'self' https://aistudio.google.com https://*.google.com; object-src 'none'; base-uri 'self'; form-action 'self'

$ curl -X POST /api/compliance/marketing-opt-out -d '{bad'
{"error":"Malformed JSON request body."} (HTTP 400)

$ curl -X OPTIONS /api/health -H "Origin: https://evil.example"
{"error":"Cross-origin request blocked by server CORS policy."} (HTTP 403)

$ curl /api/admin/overview
{"error":"Authentication required for admin endpoints."} (HTTP 401)
```

### 7. 6-Point Production Hardening Pass Verification
- **Role & Consent Privilege Lock:** `firestore.rules` blocks non-admin writes to `accountRole`, `guardianApproved`, `ageGroup`, `isMinor`, self-verified `parental_consents.status`, and arbitrary `conversation_members` admin claims (preserving atomic creator-admin batch setup via `existsAfter`/`getAfter`). Client flows (`StudyContext.tsx`, `LegalContext.tsx`, `connectStore.ts`, `ConnectProfileView.tsx`) match these constraints, and admin UI gates (`AppShell.tsx`, `ConnectV50View.tsx`, `AdminControlCenterView.tsx`) check `user.emailVerified`.
- **Private Group/Community Scoping & Non-Shrinking Guardrails:** Restricted `groups`, `group_members`, and `communities` reads so private join codes and membership lists are not exposed; added non-shrinking array guards to `v21_group_assignments` submissions and `v21_forum_threads` replies.
- **Server-Side Amounts & AI Least-Privilege:** `POST /api/gamification/validate-xp` ignores client `requestedXp` and awards fixed server-defined values after Bearer token authentication. AI agent routes (`/api/v50/brain/run-agent`, `/api/notebooks/agent-run`, `/api/v40/ai/autonomous-agent`) carry explicit read/create/suggest-only guardrails, `/api/v50/connect/moderation` requires `confirmed: true` before destructive removal, and `enforceConsentAccess` spans `/api/ai`, `/api/notebooks`, `/api/lab`, `/api/music`, `/api/nextgen`, `/api/v21`, `/api/v22`, `/api/v30`, `/api/v40`, and `/api/v50`.
- **Live HTTP Verification & Rules Deployment:**

```text
$ curl -s -o /dev/null -w "health:%{http_code}\n" http://127.0.0.1:3000/api/health
health:200

$ curl -s -w "\nhttp_code:%{http_code}\n" -X POST -H "Content-Type: application/json" \
  -d '{"userId":"test_user_1","actionType":"quiz_complete","requestedXp":99999}' \
  http://127.0.0.1:3000/api/gamification/validate-xp
{"valid":false,"error":"Authentication required to validate XP awards."}
http_code:401

$ curl -s -o /dev/null -w "admin_overview_unauth:%{http_code}\n" http://127.0.0.1:3000/api/admin/overview
admin_overview_unauth:401

$ curl -s -o /dev/null -w "cors_evil_origin:%{http_code}\n" -X OPTIONS \
  -H "Origin: https://evil.example" -H "Access-Control-Request-Method: GET" \
  http://127.0.0.1:3000/api/health
cors_evil_origin:403

$ npx eslint firestore.rules
(exit code 0)

$ npx tsx --test tests/*.test.ts
# tests 37 / pass 37 / fail 0

$ rpc_action fax.DeployRules
RPC action fax.DeployRules succeeded: {}
```

### Flagged Keys & Pre-Launch Manual Checklist
- **No private secrets in client code or `dist/`** — all server API keys remain in server `process.env`.
- **Firebase Web Client API key (`firebase-applet-config.json`)** — public client identifier by design, not a private server secret. Restrict it by HTTP referrer and allowed APIs in Google Cloud Console (rotate only if abused).
- **Test-only dummy strings** — `tests/security.test.ts` and `tests/compliance.test.ts` contain fake regex test strings for redaction unit tests (not real keys).
- **External git history scan** — this container has no `.git` directory; scan the external repository history (e.g., `gitleaks` or `trufflehog`) and immediately revoke/rotate any secret that was ever committed.
- **Production environment variables** — configure `CERT_SIGNING_SECRET`, `UPLOAD_SIGNING_SECRET`, `CONSENT_HMAC_SECRET`, `ALLOWED_ORIGINS`, and verification/email provider credentials.
- **Ongoing review** — verify `vviband@gmail.com` stays email-verified with 2FA enabled, periodically review `firestore.rules` before broad launch, and plan upgrades for the 5 transitive `bun audit` advisories (`@grpc/grpc-js@1.9.16`, `glob@11.1.0`, `minimatch`).

