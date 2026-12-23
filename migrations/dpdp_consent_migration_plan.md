# SCARVEX EDU AI — Parent & Guardian Consent System Migration Plan

**Scope:** Non-destructive addition of the Parent & Guardian Consent Management System and Universal AI Camera Age Screening grounded in India's Digital Personal Data Protection (DPDP) Act, 2023 (Section 9) and DPDP Rules, 2025 (Rule 10).

> **Legal Notice:** This engineering implementation is designed to support DPDP Act 2023 / Rules 2025 readiness (note: key child-consent obligations have scheduled commencement dates up to 13 May 2027). It does **not** constitute legal advice or official legal certification. Obtain qualified Indian legal counsel review before production launch.

## 1. Existing Architecture Preserved
- **Firebase Project:** `earnest-strength-0smzh`
- **Firestore Database ID:** `ai-studio-0517969f-c4c9-43e6-967d-0287a99280eb`
- **Auth Providers:** Email/Password, Google OAuth, Native OAuth Bridge, Phone OTP (when SMS gateway configured).
- **Existing Collections Preserved Untouched:** All 57 existing entities/collections (including `users/{userId}/legal_consents`, `users/{userId}/parental_consents`, `users/{userId}/privacy_requests`, `legal_documents`, and `compliance_incidents`). No existing student documents are overwritten or deleted.
- **Legacy Notice:** Existing client-side `guardian_code_declaration` entries in `users/{userId}/parental_consents` remain readable for audit continuity, but **simple codes or email OTP do NOT qualify as verifiable proof of parent identity** under this system.

## 2. Hosting & Starter-Tier Constraint
- This project runs on a Starter Tier Firebase environment without deployed Cloud Functions or IAM Admin SDK service account keys.
- All server-authoritative validation, age calculation, SHA-256 token verification, rate limiting, and AI consent enforcement run inside the existing Express backend (`server.ts` + `serverParentalConsent.ts`) using REST-based Firebase ID token verification (`verifyFirebaseIdToken` in `serverConnect.ts`).
- When migrating to a dedicated GCP/Blaze project in the future, move `serverParentalConsent.ts` handlers behind Cloud Functions / Cloud Run backed by Admin SDK Firestore transactions without changing any frontend API contract.

## 3. Additive Firestore Collections (6 New Collections)
All existing 57 rules remain intact; the following collections are appended to `firebase-blueprint.json` and `firestore.rules`:

| Collection | Access Model | Purpose |
| --- | --- | --- |
| `consent_eligibility/{userId}` | Owner read; server/admin controlled write (client cannot forge `isMinor` or `consentStatus`) | Minimal age-eligibility metadata (`birthYear`, `birthMonth`, `isMinor`, `ageBand`, `screeningStatus`, `consentStatus`). Full DOB is **not** retained. |
| `guardian_invitations/{inviteId}` | Student owner read (masked email); zero public listing | Expiring single-use invitation records containing **only SHA-256 `tokenHash`** (never plaintext tokens). |
| `guardian_links/{linkId}` | Linked guardian & student read only | Many-to-many active/revoked links supporting multiple students per guardian. |
| `consent_requests/{requestId}` | Linked student, linked guardian, or admin read | Tracks `NOT_REQUIRED`, `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `EXPIRED` states, purposes, notice version, and verification provider outcome. |
| `consent_records/{recordId}` | Immutable snapshot (update/delete forbidden) | Historical record of each approval, rejection, or withdrawal event. |
| `consent_audit_logs/{logId}` | Immutable append-only (admin read; update/delete forbidden) | Minimized security & compliance audit trail containing zero guardian ID documents or raw DOBs. |

## 4. Data Minimization & Biometric Rules
- Full `YYYY-MM-DD` Date of Birth is used transiently in RAM on the server to compute exact age, then immediately discarded after storing `birthYear`, `birthMonth`, `isMinor`, `ageBand`, and an HMAC-SHA256 digest (`dobDigest`).
- Camera age screening processes a single frame purely in RAM on the backend (optional Gemini check when `GEMINI_API_KEY` is configured), returns an **uncertain coarse estimate only**, and immediately discards the frame. No images, video streams, facial recognition embeddings, or biometric templates are written to disk, logs, or Firestore.
- No Aadhaar numbers, PAN cards, or identity documents are collected or stored.

## 5. External Verification & Email Provider Dependencies
- `GUARDIAN_KYC_PROVIDER`, `GUARDIAN_KYC_API_URL`, `GUARDIAN_KYC_API_KEY`: Optional server-side hook for an approved DigiLocker / KYC / age-assurance provider. When unset, `/api/consent/guardian/verify` honestly returns `PROVIDER_NOT_CONFIGURED` and keeps consent `PENDING` (approval is blocked until verified).
- `TRANSACTIONAL_EMAIL_PROVIDER`, `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM_ADDRESS`: Optional server-side hook for email delivery. When unset, `/api/consent/invitations` honestly returns `emailDeliveryStatus: 'provider_not_configured'` and provides the secure copyable link.

## 6. Backup & Rollback Plan
1. Export existing Firestore database snapshot before major production changes using `gcloud firestore export` (or Firebase Console backups on Blaze).
2. Because all changes are strictly additive:
   - Removing `registerParentalConsentRoutes` and `enforceConsentAccess` from `server.ts` cleanly disables enforcement without touching user study data.
   - Reverting the 6 appended blocks in `firestore.rules` and redeploying restores the exact prior security ruleset.
   - No destructive schema migrations or table drops are performed.
