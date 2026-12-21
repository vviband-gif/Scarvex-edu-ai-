# SCARVEX EDU AI — Version 5.0 Infinity Database Migration & Rollback Plan

- **Target Database**: Firestore Enterprise (`ai-studio-0517969f-c4c9-43e6-967d-0287a99280eb`)
- **Migration Mode**: Strict Non-Destructive Additive Expansion
- **Pre-Upgrade Manifest**: `migrations/v5_0_pre_upgrade_manifest.json` (SHA-256 verified)

## 1. Preserved Existing Collections (Zero Schema Breaking Changes)

All existing student, teacher, and platform data remains untouched and backward-compatible:
- `users/{userId}` (profiles, XP, streaks, preferences)
- `users/{userId}/notes/{noteId}`
- `users/{userId}/decks/{deckId}` & `cards/{cardId}`
- `users/{userId}/quizzes/{quizId}`
- `users/{userId}/pdfs/{pdfId}`
- `users/{userId}/chats/{chatId}`
- `users/{userId}/studyEvents/{eventId}`
- `users/{userId}/records/{recordId}`
- `users/{userId}/songs/{songId}`
- `users/{userId}/user_badges/{badgeId}`, `xp_transactions/{txId}`, `learning_streaks/{dateKey}`
- `users/{userId}/certificates/{certKey}` & `certificate_verifications/{certificateId}`
- `users/{userId}/notifications/{notifId}`, `legal_consents/{consentId}`, `parental_consents/{recordId}`

## 2. Additive V5.0 Storage Strategy

- **User-Scoped Client Storage (`scarvex_v50_store_<uid>`)**: Isolated per Firebase UID for Brain shared agent memories, custom agents, workflows, syllabus tracking, research notebook, CAD specs, engineering portfolio, versioned cloud project snapshots, and career/skills logs — zero risk of colliding with existing Firestore security rule constraints or quota caps.
- **Server-Authoritative Real-Time Collaboration (`/ws/v50-connect`)**: In-memory bounded room hub on Express/WebSocket (`Shared Study Workspace`, `Project Rooms`, `Live Collaborative Notes`, `Teacher Office Hours`, `Peer Review`, `Community Moderation`) with idempotent event keys and server-side RBAC checks.
- **Direct Read Integration**: V5.0 Knowledge Search, Cloud Sync, Insights Analytics, and Backup Verification read live data directly from the existing `StudyContext` (Firestore-backed notes, decks, quizzes, PDFs, profile).

## 3. Rollback Procedure

Because V5.0 introduces zero destructive migrations to `firestore.rules`, `firebase-blueprint.json`, or existing Firestore documents:
1. Verify baseline hashes against `migrations/v5_0_pre_upgrade_manifest.json`.
2. Unregister `registerV50Routes` / `attachV50ConnectWebSocket` in `server.ts` and remove `v50_*` entries from `src/App.tsx` and `src/components/AppShell.tsx`.
3. Existing V1–V4.0 data and user accounts continue operating without data loss.
