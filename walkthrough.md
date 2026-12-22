# Security Summary

**Reviewed Files:** `server.ts`, `serverSecurity.ts`, `serverMusic.ts`, `serverNotebooks.ts`, `serverNotebooksAdvanced.ts`, `serverNextGen.ts`, `serverV21.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts`, `serverConnect.ts`, `serverAdmin.ts`, `serverCertificates.ts`, `firestore.rules`, `src/lib/safeUrl.ts`, `src/components/UserAvatar.tsx`, `src/components/notebooks/NotebookNotesAndResearchPanel.tsx`, `src/components/connect/ConnectPeopleView.tsx`, `src/components/connect/ConnectMessagingView.tsx`, `src/components/connect/ConnectProfileView.tsx`, `src/components/connect/ConnectLiveClassroomView.tsx`, `src/components/lab3d/Lab3DPracticalNotebookView.tsx`, `package.json`

**Issues Resolved:** All identified high, medium, and low security issues across backend APIs, WebSocket hubs, Firestore security rules, and frontend rendering sinks have been fixed and verified. Remaining third-party advisories are transitive build/lint/SDK dependencies (`@grpc/grpc-js@1.9.16`, `glob@11.1.0`, `minimatch`) not executed in client bundles or Express runtime paths.

### Issues Resolved

| Issue | Severity | File | Resolution |
| --- | --- | --- | --- |
| Unverified base64 file uploads could smuggle SVG/HTML payloads under image, PDF, or audio MIME types | High | `serverSecurity.ts`, `server.ts`, `serverMusic.ts`, `serverNotebooks.ts`, `serverNotebooksAdvanced.ts`, `serverNextGen.ts`, `serverV21.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts` | Added magic-byte binary inspection (`validateBase64Image`, `validateBase64Pdf`, `validateBase64Audio`) enforcing actual PNG/JPEG/GIF/WebP headers, `%PDF-` headers, decoded size bounds, and audio header/MIME validation across all upload and AI analysis endpoints. |
| Server-side URL fetch in notebook source ingestion checked hostnames without DNS resolution (DNS rebinding SSRF risk) | High | `serverNotebooks.ts`, `serverSecurity.ts` | Replaced hostname-only check with `assertSafePublicUrl(url, { resolveDns: true })` to verify resolved IP addresses against loopback, link-local, metadata, and RFC1918 ranges before fetching. |
| Unauthenticated WebSocket clients could receive live room messages, notes, tasks, and peer state or spoof staff display names and host claims | High | `serverConnect.ts`, `serverV50.ts`, `serverSecurity.ts` | Enforced authentication gating on `/ws/v50-connect` (`room:init` redacts workspace payloads until `auth:ok`; presence broadcasts filter to authenticated clients), verified cold-boot room host/co-host status against Firestore on `/ws/connect`, isolated waiting-room state, and applied `sanitizeWsDisplayName` and `sanitizeWsAvatarUrl`. |
| Unrestricted access to meeting attendance reports, server runtime metrics, and privileged admin/teacher endpoints | High | `serverConnect.ts`, `serverV22.ts`, `serverV30.ts`, `serverV40.ts`, `serverV50.ts` | Gated `GET /api/connect/meetings/:meetingId/report` to host, co-host, verified participant, or admin; redacted server memory, uptime, usage buckets, and execution summaries for non-admins on `/api/v22/ops/*`, `/api/v30/sys/performance`, and `/api/v40/history`; gated `POST /api/v30/sys/health-assistant` to admins and `POST /api/v50/connect/calendar` to verified teachers/admins. |
| Unbounded `/api/v21/*` AI endpoints lacked rate throttling | Medium | `serverV21.ts` | Added per-IP sliding-window rate limiting (`checkV21RateLimit`, 35 requests/minute) on `/api/v21/*` `POST` routes. |
| Untrusted agent prompts and source text injected directly into system instructions | Medium | `serverNextGen.ts`, `serverV50.ts` | Wrapped user-supplied agent personas, custom prompts, and document excerpts using `wrapUntrustedBlock(...)` delimiter isolation to prevent instruction breakout. |
| Permissive Firestore rules allowed spoofed asset/avatar URLs, self-issued certificate claims, unverified class schedule entries, cross-community teacher moderation, blocked-user notification spam, and unbounded counter manipulation | High | `firestore.rules` | Enforced URL/data-URI validators (`isValidSafeAssetUrl`, `isValidSafeAvatarUrl`, `isValidSafeScreenshotDataUrl`), required 19-badge completion and 64-hex HMAC signature on certificates with immutable revocation-only updates, gated `class_schedules` creation and `meeting_participants` reads, enforced block-list checks on `notifications`, scoped community moderation to community owners/admins, bounded counter deltas (`[-1, 0, 1]`), and enforced `lastMessageSenderId == request.auth.uid`. |
| Unvalidated external links, avatar/cover URLs, and CSS `url(...)` values rendered directly in client DOM | Medium | `src/lib/safeUrl.ts`, `src/components/UserAvatar.tsx`, `src/components/notebooks/NotebookNotesAndResearchPanel.tsx`, `src/components/connect/ConnectPeopleView.tsx`, `src/components/connect/ConnectMessagingView.tsx`, `src/components/connect/ConnectProfileView.tsx`, `src/components/connect/ConnectLiveClassroomView.tsx`, `src/components/lab3d/Lab3DPracticalNotebookView.tsx` | Added `safeUrl.ts` sanitizers restricting `href`, `src`, and CSS `backgroundImage` sinks to `https://`, `http://`, `/api/connect/uploads/...`, `preset:...`, and validated raster image data URIs while rejecting `javascript:`, `data:text/html`, and CSS `url()` breakouts. |

### Safeguards Verified

| Area | Target | Status | Notes |
| --- | --- | --- | --- |
| CORS & WebSocket Origin Policy | `serverSecurity.ts` | Pass | Verified strict origin allowlist; rejects untrusted origins (`null`, phishing domains) while preserving localhost and configured preview hosts. |
| Security Headers & CSP | `serverSecurity.ts` | Pass | Verified `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `object-src 'none'`, and HTTPS HSTS headers. |
| Error Message Redaction | `serverSecurity.ts` | Pass | Verified redaction of Google/OpenAI-style keys, Bearer tokens, and local filesystem paths in client error payloads. |
| TypeScript & Bundle Build | `npm run lint` / `vite build` | Pass | Zero compiler or Vite build errors after final edits. |
| Firestore Rules Lint & Deployment | `firestore.rules` | Pass | `npx eslint firestore.rules` exited with 0 issues and deployed via `DeployRules`. |
| Transitive Dependencies (`bun audit`) | `package.json` | Noted | 6 transitive advisories (`@grpc/grpc-js@1.9.16`, `glob@11.1.0`, `minimatch`) exist in build/tooling or legacy Node gRPC chains outside browser bundle and Express server execution paths. |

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

