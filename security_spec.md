# SCARVEX CONNECT — Security Specification & Dirty Dozen TDD

## Data Invariants
1. **Zero Teacher Self-Escalation**: A student cannot write `role: 'teacher'`, `role: 'admin'`, `verifiedTeacher: true`, `canCreateClassrooms: true`, or `canStartLiveClasses: true` on `/user_permissions/{userId}` or `/user_profiles/{userId}`. Only an admin (`vviband@gmail.com` or `/admins/{uid}`) may grant verified teacher roles.
2. **Zero PII Leakage**: `/user_profiles/{userId}` strictly forbids `email`, `phone`, `address`, or `location` fields via `hasOnly()`. Private profiles (`visibility == 'private'`) are readable only by the owner or admin.
3. **Minor-Safe Defaults**: Minors (`isMinor == true`) default to `visibility: 'private'`, `discoverable: false`, and `allowDirectMessagesFrom: 'teachers_only'`.
4. **Case-Insensitive Username Uniqueness**: `/usernames/{usernameLower}` enforces `^[a-z0-9_]{3,24}$`, blocks reserved handles (`admin`, `scarvex`, `support`, `moderator`, `system`, `teacher`, `root`), and prevents hijacking existing reservations.
5. **Conversation Isolation**: Messages (`/messages/{messageId}`) and attachments (`/message_attachments/{attachmentId}`) are readable and writable ONLY by verified members of the parent `/conversations/{conversationId}` (Master Gate via `get()`).
6. **Meeting Recording Safety**: Creating a `/live_meetings/{meetingId}` MUST have `recordingEnabled == false` by default and `recordingConsentRequired == true`. Only verified teachers/admins may create classrooms, teacher announcements, or classroom-linked live meetings.
7. **Recipient-Scoped Notifications**: `/notifications/{notificationId}` list queries strictly enforce `resource.data.recipientId == request.auth.uid`.
8. **Block & Report Integrity**: `/blocked_users/{blockDocId}` is strictly owned by `blockerId == request.auth.uid`; `/reports/{reportId}` can only be created with `status == 'open'` and `reporterId == request.auth.uid`, and can only be triaged by admins/verified teachers.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Promote to Teacher (`user_permissions`)**: Student writes `{ role: "teacher", verifiedTeacher: true, canCreateClassrooms: true }` -> DENIED.
2. **Shadow PII Injection (`user_profiles`)**: User adds `{ email: "leak@example.com", phone: "+123456789" }` -> DENIED (`hasOnly`).
3. **Reserved Username Squatting (`usernames/admin`)**: Student attempts to reserve `usernames/admin` -> DENIED.
4. **Hijack Taken Username (`usernames/alice`)**: User B attempts to overwrite User A's username doc -> DENIED.
5. **Non-Teacher Classroom Creation (`classrooms`)**: Regular student attempts to create a classroom -> DENIED (`isVerifiedTeacher()`).
6. **Non-Member Message Read (`messages`)**: Outsider attempts to read or list messages from a conversation they do not belong to -> DENIED (Master Gate).
7. **Sender Spoofing (`messages`)**: Member A attempts to send a message with `senderId: "userB"` -> DENIED.
8. **Default-On Recording (`live_meetings`)**: Host attempts to create a meeting with `recordingEnabled: true` -> DENIED.
9. **Other User Notification Scraping (`notifications`)**: User A queries `notifications` without `recipientId == uid` -> DENIED.
10. **Unverified Teacher Announcement (`teacher_announcements`)**: Student attempts to post an announcement -> DENIED.
11. **Report Status Forgery (`reports`)**: Reporter attempts to create a report with `status: "resolved"` -> DENIED.
12. **Client Timestamp Tampering (`community_posts`)**: User sends client-backdated `createdAt` instead of `serverTimestamp()` -> DENIED (`incoming().createdAt == request.time`).
