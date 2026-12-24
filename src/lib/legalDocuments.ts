export type LegalDocId =
  | 'terms'
  | 'privacy'
  | 'child_safety'
  | 'parental_consent'
  | 'cookies'
  | 'ai_disclaimer'
  | 'data_retention'
  | 'data_deletion'
  | 'security_incident_response'
  | 'acceptable_use'
  | 'third_party_services'
  | 'contact_grievance'
  | 'copyright_ip'
  | 'account_deactivation'
  | 'refund_policy';

export interface LegalDocumentData {
  docId: LegalDocId;
  title: string;
  shortTitle: string;
  version: string;
  lastUpdated: string;
  category: 'Core Legal' | 'Privacy & Data' | 'Safety & AI' | 'Rights & Redressal';
  summary: string;
  studentSummary: string;
  bodyMarkdown: string;
  updatedBy?: string;
}

export const AI_DISCLAIMER_TEXT =
  'SCARVEX EDU AI uses artificial intelligence to support learning. AI-generated information may occasionally be inaccurate or incomplete. Students should verify important information using reliable educational resources. AI assistance is intended to support learning, not replace teachers, textbooks or independent thinking.';

export const DPDP_COMMENCEMENT_NOTICE =
  'India DPDP Act 2023 Timeline: Under notified rules, substantive processing obligations of India’s Digital Personal Data Protection Act, 2023 (including certain parental-consent and Data Principal rights provisions) are scheduled to commence on 13 May 2027. SCARVEX EDU AI adopts privacy-by-design controls ahead of that date and does not claim that the entire statutory framework is already in force today.';

export const LEGAL_REVIEW_NOTICE =
  'Pre-Publication Notice: Built by SCARVEX LABS (Founder & Creator: Vignesh). Bracketed items such as [LEGAL_ENTITY_NAME], [REGISTERED_ADDRESS], [PRIVACY_CONTACT_EMAIL], and [GRIEVANCE_OFFICER_NAME] are operator placeholders. This document is technical readiness guidance—not official legal certification. Qualified legal counsel should review and finalize all entity details before commercial publication.';

export const LEGAL_DOC_ORDER: LegalDocId[] = [
  'privacy',
  'terms',
  'child_safety',
  'parental_consent',
  'cookies',
  'ai_disclaimer',
  'data_retention',
  'data_deletion',
  'security_incident_response',
  'acceptable_use',
  'third_party_services',
  'contact_grievance',
  'copyright_ip',
  'account_deactivation',
  'refund_policy',
];

export const DEFAULT_LEGAL_DOCUMENTS: Record<LegalDocId, LegalDocumentData> = {
  terms: {
    docId: 'terms',
    title: 'Terms and Conditions',
    shortTitle: 'Terms',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Core Legal',
    summary:
      'Governs access to SCARVEX EDU AI, student account responsibilities, AI educational tools, uploaded study materials, intellectual property, and Indian governing law.',
    studentSummary:
      'Use SCARVEX EDU AI honestly to learn. Keep your password safe, ask a parent or guardian if you are under 18, double-check AI answers against your textbooks, and do not copy or misuse other people’s work.',
    bodyMarkdown: `## 1. Platform Introduction and Acceptance
Welcome to **SCARVEX EDU AI**, an educational learning platform developed under **SCARVEX LABS** and operated by [LEGAL_ENTITY_NAME] ("we", "us", or "SCARVEX"). By creating an account, accessing, or using SCARVEX EDU AI (including its web interface, AI learning assistants, flashcards, quizzes, study planner, PDF study tools, leaderboard, badges, and certificate system), you agree to be bound by these Terms and Conditions ("Terms") together with our Privacy Policy, Cookie Policy, Acceptable Use Policy, AI Usage and Disclaimer Policy, and Child and Student Safety Policy. If you do not agree to these Terms, you must not use the platform.

## 2. Account Creation and Eligibility
To access personalized learning features, cloud progress sync, leaderboards, and Master Achievement Certificates, you must create an account with accurate, current, and complete information. You represent that all registration details provided are truthful. Guest/local preview modes may provide limited offline study tools without cloud persistence.

## 3. Student Account Responsibilities
You are responsible for all activity occurring under your account. You agree to use SCARVEX EDU AI solely for lawful personal, academic, and educational purposes, to keep your profile information accurate, and to respect other learners on shared surfaces such as leaderboards.

## 4. Parent or Guardian Consent Where Legally Required
Under applicable Indian law, including the Digital Personal Data Protection Act, 2023 ("DPDP Act") and the Digital Personal Data Protection Rules, 2025 ("DPDP Rules"), individuals under 18 years of age are legally classified as children. Students under 18 must obtain verifiable parent or legal guardian consent before unrestricted data processing, AI tutoring sessions, or optional features are enabled. Where guardian consent is pending or revoked, affected features remain restricted until verifiable consent is completed.

## 5. Account Security
You must safeguard your login credentials, authentication tokens, and devices. Do not share your account password or verification codes with anyone. Notify us promptly at [SUPPORT_EMAIL] if you suspect unauthorized access or a security compromise affecting your account.

## 6. Educational Tools and AI Features
SCARVEX EDU AI provides interactive learning modules including AI tutoring, PDF study packs, quizzes, spaced-repetition flashcards, focus timers, study planners, progress analytics, gamified badges, and Master Achievement Certificates. These tools are educational study aids and do not constitute formal school accreditation, degree conferral, or guaranteed exam outcomes.

## 7. AI-Generated Answers and Possible Inaccuracies
${AI_DISCLAIMER_TEXT}
AI outputs are generated probabilistically and may contain factual, mathematical, citation, or reasoning errors. You must independently verify important facts, formulas, dates, and exam material against authoritative textbooks, syllabi, and qualified teachers.

## 8. User-Uploaded PDFs, Images, Notes and Documents
You may upload or create study notes, flashcards, PDFs, images, and practice prompts. You confirm that you have the legal right to upload such materials and that they do not infringe third-party copyrights, contain unlawful or harmful content, or include sensitive personal data of others without permission.

## 9. User-Generated Content Ownership
You retain ownership of the original notes, flashcards, and study documents you author or upload. To operate SCARVEX EDU AI, you grant SCARVEX a limited, non-exclusive, revocable license to host, process, parse, store, and transmit your uploaded study content solely as necessary to provide platform features (including generating AI study aids you request) and maintain service security.

## 10. Intellectual Property and SCARVEX Branding
All platform software, interface designs, workflows, typography, badges, certificate templates, trademarks, logos, and the names **SCARVEX**, **SCARVEX LABS**, and **SCARVEX EDU AI** are the intellectual property of [LEGAL_ENTITY_NAME] or its licensors. Except as explicitly permitted for personal educational use or legitimate certificate verification, you may not copy, reverse-engineer, redistribute, resell, or create derivative works from platform assets without written permission.

## 11. Prohibited Activities and Misuse
You agree not to:
- Attempt to forge, tamper with, or duplicate XP, streaks, badges, leaderboard rankings, or Master Achievement Certificates.
- Bypass security controls, Firestore access boundaries, rate limits, or parental consent restrictions.
- Upload malware, automated scrapers, abusive material, or content violating applicable laws.
- Misuse AI features to generate harmful, illegal, harassing, or deceptive content.

## 12. Academic Integrity
SCARVEX EDU AI is built to strengthen genuine understanding, not to facilitate academic dishonesty. You must follow your school, college, university, or examination board rules regarding AI study tools and must not submit AI-generated outputs as unaided exam work where prohibited.

## 13. Platform Availability and Maintenance
We strive for reliable service availability but do not guarantee uninterrupted, error-free, or permanently available access. Scheduled maintenance, infrastructure upgrades, third-party outages, or security updates may temporarily limit certain features.

## 14. Third-Party Services and Integrations
SCARVEX EDU AI relies on third-party infrastructure providers—specifically Google Gemini API (AI study responses), Firebase Authentication (sign-in), Google Cloud Firestore (database storage), and Google Cloud Run (application hosting). Availability and processing by these providers are also subject to their respective service terms and privacy safeguards.

## 15. Account Suspension and Termination
We may restrict, suspend, or terminate accounts that materially breach these Terms or the Acceptable Use Policy, engage in certificate or leaderboard manipulation, jeopardize child safety, or create legal/security risks. You may also request account deactivation or permanent deletion at any time through the Legal & Privacy Center.

## 16. Data Deletion
Upon a verified data or account deletion request, personal data is removed in accordance with our Data Deletion Policy and applicable Indian data protection law, subject to minimal statutory retention obligations or legitimate fraud-prevention records where permitted by law.

## 17. Limitation of Liability
To the maximum extent permitted by applicable Indian law (including the Consumer Protection Act, 2019), SCARVEX EDU AI is provided on an "as is" and "as available" basis. Neither [LEGAL_ENTITY_NAME] nor SCARVEX LABS shall be liable for indirect, incidental, special, or consequential damages, exam scores, or reliance on unverified AI-generated outputs. Nothing in these Terms excludes liability that cannot legally be excluded under Indian law.

## 18. Changes to the Terms
We may update these Terms from time to time to reflect legal, technical, or product changes. Updated versions carry a new semantic version number and effective date. Material changes will be notified within the application and may require fresh acknowledgement where legally required.

## 19. Applicable Law and Dispute Resolution
These Terms are governed by the laws of the Republic of India. Subject to mandatory consumer protection forums, courts located in [JURISDICTION_CITY_STATE_INDIA] shall have jurisdiction over disputes arising from these Terms. Before initiating formal proceedings, we encourage contacting our Grievance Officer to resolve concerns amicably.

## 20. Contact and Grievance Procedures
For questions regarding these Terms or to lodge a formal grievance, please use the in-app Grievance Redressal tool in the Legal & Privacy Center or contact:
- Legal Entity: [LEGAL_ENTITY_NAME]
- Registered Address: [REGISTERED_ADDRESS]
- General Support: [SUPPORT_EMAIL]
- Grievance Officer: [GRIEVANCE_OFFICER_NAME] ([GRIEVANCE_OFFICER_EMAIL])`,
  },

  privacy: {
    docId: 'privacy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Privacy & Data',
    summary:
      'Explains what student data SCARVEX EDU AI collects, why we process it, actual third-party providers used, security safeguards, and your rights under India’s DPDP Act, 2023.',
    studentSummary:
      'We only collect the info needed to run your study account, save your notes, track XP/badges, and issue your certificate. We never sell your data or show targeted ads to students, and you can export or delete your data anytime.',
    bodyMarkdown: `## 1. Overview and Multi-Jurisdictional Framework
This Privacy Policy explains how **SCARVEX EDU AI** (created by **Vignesh**, made by **SCARVEX LABS**, operated by [LEGAL_ENTITY_NAME]) collects, uses, stores, protects, and shares personal data.

- **India (DPDP Act 2023)**: Designed around India’s Digital Personal Data Protection Act, 2023 and notified DPDP Rules. ${DPDP_COMMENCEMENT_NOTICE}
- **European Union (GDPR)**: Transparent processing notices, documented lawful bases (consent, contract performance, and legitimate security interest), data minimization, access/rectification/erasure/portability controls, and explicit opt-in cookie controls.
- **California (CIPA & Privacy)**: We do **not** run third-party session replay, keystroke loggers, hidden call/chat wiretapping, or advertising pixels. Passwords, auth tokens, private student messages, and uploaded documents are excluded from operational logs. Counsel should verify any future third-party chat or analytics widgets prior to activation.
- **United States (CAN-SPAM)**: Transactional emails (security alerts, password resets, consent notices) are strictly separated from optional promotional updates. Promotional emails require explicit opt-in, display accurate sender identity, include a valid postal address placeholder ([REGISTERED_ADDRESS]) once finalized, and honor functional one-click unsubscribe/opt-out requests.

## 2. Information Collected
Depending on how you use SCARVEX EDU AI, we collect and store the following categories of personal data:
- **Name and Profile Information**: Display name, preferred language, study goals, and age-group classification (for under-18 parental consent compliance).
- **Email Address & Optional Phone Status**: Used for account login, email verification, optional SMS OTP verification (HMAC-hashed when configured), guardian consent records, and privacy/grievance notices.
- **Account Authentication Information**: Firebase Auth user ID (UID), authentication provider metadata (email/password, Google, or phone sign-in status), and email verification status. We never store plaintext passwords.
- **Learning Progress**: Daily study goals, focus session progress, flashcards, SM-2 spaced-repetition intervals, study planner events, and saved notes.
- **XP, Badges and Achievements**: Verified XP transaction logs, daily learning streak records, unlocked badges, and opt-in public leaderboard scores (display name and study metrics only—never your email address). Leaderboards are **private by default** until you explicitly opt in.
- **Quiz Results and Certificates**: Practice quiz attempts, scores, Master Achievement Certificate records, unique Certificate IDs, and public verification records containing your certificate name and badge completion status.
- **Uploaded Learning Materials**: Study notes, flashcards, images, audio, and PDF text/annotations you choose to save in your workspace, as well as prompts submitted to the AI Tutor.
- **User Preferences**: Theme settings, offline mode preference, certificate style preferences, cookie choices, and optional communication consent flags.
- **Device and Technical Information**: Browser type, viewport/device class (mobile, tablet, desktop) for responsive layout switching, and basic request metadata necessary to deliver the web application.
- **Font Hosting**: Fonts (**DM Sans** and **JetBrains Mono**) are **self-hosted locally** inside the application bundle so visitor IP addresses are not leaked to external font CDNs.
- **Necessary Application Logs**: Server health, redacted error diagnostics, rate-limit events, and security audit logs (including immutable consent timestamps) required to keep the platform reliable and secure.

## 3. Lawful Basis & How Information Is Used
- **Contract / Service Delivery**: Creating accounts, saving notes/flashcards/study plans, running virtual 3D lab reports, issuing earned certificates, and delivering requested AI study explanations.
- **Explicit Consent**: Optional analytics storage, optional preference cookies, public leaderboard participation, promotional/newsletter communications, and verifiable parent/guardian consent for learners under 18.
- **Legitimate Security Interest / Legal Obligation**: Rate limiting, fraud prevention, immutable consent logs, security incident detection, abuse reporting, and responding to lawful grievance requests.

## 4. Data Protection and Security Safeguards
We implement layered technical and organizational measures proportionate to student data sensitivity:
- **Encryption in Transit and at Rest**: Traffic uses HTTPS/TLS in transit; Google Cloud / Firebase encrypts stored cloud records at rest where supported.
- **Self-Hosted Webfonts & Hardened CSP**: Strict Content Security Policy blocks unexpected external script/font origins and prevents visitor IP disclosure to Google Fonts CDN.
- **Role-Based Access Control (RBAC)**: Least-privilege Firestore security rules isolate private student records by authenticated UID and restrict administrative dashboards, policy publishing, and incident registers to verified admins.
- **Server-Side AI Proxy & Key Protection**: AI API keys remain strictly server-side in environment variables and are never sent to browser clients.
- **Prompt-Injection & File Isolation**: User inputs and uploaded document excerpts are validated, size-limited, sanitized, and wrapped in untrusted-data delimiters before reaching AI models.
- **Database Security & Logging**: Strict schema validation, immutable consent logs, deduplicated XP transactions, default-deny Firestore security rules, and redacted error responses.

## 5. Actual Third-Party Services & International Transfers
SCARVEX EDU AI does **not** sell student personal data. Core infrastructure providers are documented in our dedicated **Third-Party Services Disclosure** policy (Google Gemini API, Firebase Authentication, Google Cloud Firestore, Google Cloud Run, and optional user-configured SMS OTP providers). Cross-border processing by cloud providers is governed by provider Data Processing Agreements (DPAs) and Standard Contractual Clauses where applicable; formal Transfer Impact Assessments remain subject to operator legal review before commercial launch.

## 6. Public Surfaces vs. Private Data
- **Public Certificate Verification**: Displays only certificate status, Certificate ID, printed student name, achievement statement, badge completion percentage, and issue date. Emails, phone numbers, and private study logs are never exposed.
- **Leaderboard**: **Private (opted out) by default.** Only opted-in learners appear with chosen display name and study metrics—never email addresses, phone numbers, or private records.

## 7. Children’s and Students’ Data
We do not knowingly engage in behavioral tracking, behavioral monitoring, or targeted advertising directed at children under 18. Profiles are private by default and under-18 accounts require verifiable parent or legal guardian consent in accordance with our **Child Safety Policy** and **Parental Consent Policy**.

## 8. Your Privacy Rights
You have the right to:
- **Access & Data Portability**: Download a machine-readable JSON export of your account and study records in **Profile & Settings → Privacy & Security** or the **Legal & Privacy Center**.
- **Correct Inaccurate Information**: Edit profile fields directly or submit a **Data Correction** request (\`SCX-PRV-XXXXXX\`).
- **Withdraw Consent & Unsubscribe**: Withdraw cookie, leaderboard, or promotional communication consent (CAN-SPAM opt-out) anytime with equal ease as opting in.
- **Request Data or Account Deletion**: Submit a Data Deletion, Account Deactivation, or Account Deletion request directly inside the app.
- **Grievance Redressal**: Contact our Privacy Team at [PRIVACY_CONTACT_EMAIL] or Grievance Officer at [GRIEVANCE_OFFICER_EMAIL], and escalate unresolved complaints to the relevant supervisory authority (such as the Data Protection Board of India once operational, or applicable EU Data Protection Authorities).

## 9. Retention and Contact
Retention windows are detailed in our **Data Retention Policy**. Contact: [PRIVACY_CONTACT_EMAIL] | SCARVEX LABS (Founder: Vignesh) | [LEGAL_ENTITY_NAME], [REGISTERED_ADDRESS].`,
  },

  cookies: {
    docId: 'cookies',
    title: 'Cookie Policy',
    shortTitle: 'Cookies',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Privacy & Data',
    summary:
      'Details essential, authentication, preference, and strictly opt-in analytics browser storage used by SCARVEX EDU AI, with granular consent controls.',
    studentSummary:
      'Essential storage keeps you signed in and saves offline flashcards. Optional analytics stay OFF unless you explicitly turn them on, and you can change your mind anytime.',
    bodyMarkdown: `## 1. What Are Cookies and Browser Storage?
Cookies, localStorage, and sessionStorage are small data files stored in your browser so web applications can keep you signed in, remember preferences, and operate offline study features cleanly.

## 2. Categories of Cookies & Storage We Use

### A. Essential Cookies & Storage (Always Active)
Strictly necessary for SCARVEX EDU AI to function securely. These cannot be disabled through the preference panel without breaking core features:
- Security and CSRF/session protection.
- Recording your cookie consent decision so the banner does not repeatedly interrupt you.
- Local offline flashcard deck cache and temporary study session state.

### B. Authentication Storage (Always Active for Signed-In Accounts)
Used by Firebase Authentication to maintain your verified login session, protect against unauthorized access, and keep your private study workspace isolated to your account.

### C. Preference Storage (Optional — User Controlled)
Remembers non-essential personalization choices such as preferred study language, theme preferences, and certificate header/emblem styling settings.

### D. Optional Analytics (Strictly Disabled Until Explicit Consent)
SCARVEX EDU AI does **not** activate optional analytics before you give clear, affirmative opt-in consent. We never run third-party advertising cookies, cross-site retargeting pixels, or behavioral tracking on student accounts (especially accounts under 18).

## 3. Managing and Withdrawing Cookie Preferences
You can review, customize, or withdraw your non-essential cookie preferences at any time by:
1. Opening **Legal & Privacy Center → Privacy & Cookies** inside SCARVEX EDU AI.
2. Toggling **Preference Storage** or **Optional Analytics** off and saving (which records an updated consent log).
3. Clearing cookies and site storage through your browser settings (note that clearing authentication storage will sign you out).

## 4. Consent Logging
Each time you update or withdraw cookie choices while signed in, SCARVEX EDU AI records an immutable timestamped consent entry under your account so you have a transparent audit trail of your choices.

## 5. Contact
Questions about cookies or browser storage may be sent to [PRIVACY_CONTACT_EMAIL].`,
  },

  acceptable_use: {
    docId: 'acceptable_use',
    title: 'Community Guidelines',
    shortTitle: 'Community',
    version: 'v1.1.0',
    lastUpdated: '2026-12-21',
    category: 'Safety & AI',
    summary:
      'Sets respectful behavior, anti-bullying, safe messaging, reporting/moderation, technical security, and academic integrity standards across SCARVEX EDU AI.',
    studentSummary:
      'Be kind and respectful, study honestly, never bully or share private info in chats or forums, and report unsafe content right away.',
    bodyMarkdown: `## 1. Purpose
These **Community Guidelines** (Acceptable Use Policy) protect students, teachers, and the integrity of **SCARVEX EDU AI**. They apply to every user in personal workspaces, study rooms, classrooms, forums, messages, leaderboards, and live meetings.

## 2. Respectful Conduct & Safe Messaging
- Treat classmates, teachers, and moderators with respect. Harassment, bullying, hate speech, threats, impersonation, or sexualized content are strictly prohibited.
- Do not ask minors for phone numbers, home addresses, school IDs, financial details, passwords, or private photos.
- Use **Block** and **Report** tools immediately if someone makes you feel unsafe. Reports are logged in our moderation queue (\`reports\`) for review by verified educators and administrators.

## 3. Permitted Educational Use
- Study academic subjects, practice quizzes, build spaced-repetition flashcard decks, and collaborate honestly in classrooms and study rooms.
- Summarize and analyze personal study notes and lawfully obtained PDFs.
- Earn badges, streaks, and Master Achievement Certificates through genuine effort.

## 4. Prohibited Technical & Security Misuse
You must **not**:
- Probe, scan, reverse-engineer, or attempt to bypass authentication, Firestore security rules, server-side rate limits, or API protections.
- Manipulate XP transactions, badge records, streak counters, leaderboard scores, or certificate verification records.
- Deploy automated bots, scrapers, or bulk query scripts against SCARVEX EDU AI or public verification endpoints.
- Upload malware, executable scripts, corrupted payloads, or prompt-injection attacks aimed at forcing AI features to produce harmful or unsafe outputs.

## 5. Academic Integrity
- Use AI explanations to understand concepts—not to cheat on restricted exams or graded assessments where AI tools are prohibited.
- Never misrepresent a SCARVEX EDU AI Master Achievement Certificate as a government-accredited degree or university transcript.

## 6. Moderation & Enforcement
Violations may result in content removal, message restrictions, XP or certificate revocation, temporary suspension, or permanent account termination, and—where legally required—reporting to appropriate safety or law-enforcement authorities. Report abuse via the in-app **Report** button, **Grievance Redressal**, or [SUPPORT_EMAIL].`,
  },

  ai_disclaimer: {
    docId: 'ai_disclaimer',
    title: 'AI Transparency Policy',
    shortTitle: 'AI Transparency',
    version: 'v1.1.0',
    lastUpdated: '2026-12-21',
    category: 'Safety & AI',
    summary:
      'Explains how SCARVEX EDU AI uses Google Gemini behind server-side protections, input validation, prompt-injection safeguards, file-content isolation, retention review, and student accuracy disclaimers.',
    studentSummary:
      'AI is a study helper, not a teacher or textbook. Your prompts go through our secure server (keys never touch your browser), uploaded files are isolated as untrusted data, and you should always verify important answers.',
    bodyMarkdown: `## 1. Mandatory AI Learning Disclaimer
${AI_DISCLAIMER_TEXT}

## 2. How AI Features Work & Server-Side Key Protection
SCARVEX EDU AI connects to the **Google Gemini API** exclusively through server-side Express proxy routes (\`/api/*\`). Private API keys are stored only in server environment variables and are **never** exposed in browser bundles or local storage.

## 3. Input Validation, Prompt-Injection & File-Content Isolation
To reduce misuse and model manipulation:
- **Length & Type Validation**: Prompts, notes, and uploaded file types (verified via magic bytes for images, PDFs, and audio) are strictly validated and rate-limited server-side.
- **Prompt-Injection Defenses**: Input guards detect and neutralize instruction-override patterns before prompts reach the model.
- **File-Content Isolation**: Uploaded PDF excerpts, notes, and external study text are wrapped inside explicit untrusted-data boundaries so embedded text cannot hijack system instructions.
- **Output Safety Checks**: Generated outputs are rendered safely via React escaping (no raw unsanitized HTML injection) and subject to model safety filters.

## 4. Data Retention Review for AI Prompts
Prompts and study excerpts submitted to the AI Tutor are transmitted solely to produce your requested study response. Commercial API data-retention and training opt-out guarantees depend on the active **Google Gemini API** billing tier configured by the operator; operators should verify paid/enterprise zero-training API terms prior to scaling with student data. Do not enter government IDs, banking info, passwords, or medical records into AI prompts.

## 5. Known Limitations & Responsible Use
- Generative AI can occasionally produce inaccurate formulas, dates, citations, or reasoning ("hallucinations").
- AI outputs must **never** be relied upon as medical, mental-health, legal, financial, or emergency advice.
- Cross-check important exam facts against approved textbooks, official syllabi, and qualified teachers.

## 6. Child Safety & AI Controls
For accounts marked under 18 years of age, AI features remain gated behind verifiable parent or legal guardian consent controls in line with our **Child Safety Policy** and **Parental Consent Policy**.`,
  },

  copyright_ip: {
    docId: 'copyright_ip',
    title: 'Copyright and Intellectual Property Policy',
    shortTitle: 'Copyright & IP',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Core Legal',
    summary:
      'Defines SCARVEX LABS ownership of platform assets, student ownership of personal notes, and copyright takedown procedures under Indian law.',
    studentSummary:
      'You own the notes and flashcards you write. SCARVEX owns the app, logo, and certificate designs. Do not upload pirated books or copyrighted exam papers.',
    bodyMarkdown: `## 1. SCARVEX LABS Intellectual Property
All rights, title, and interest in **SCARVEX EDU AI**—including source code, interface architecture, visual design, educational workflows, gamification badges, the SCARVEX EDU AI logo, Master Achievement Certificate templates, and brand marks—belong to [LEGAL_ENTITY_NAME] / **SCARVEX LABS** or its licensors and are protected under the Indian Copyright Act, 1957, the Trade Marks Act, 1999, and international treaties.

## 2. Limited License to Students
Subject to compliance with our Terms, we grant you a personal, non-exclusive, non-transferable, revocable license to access SCARVEX EDU AI for personal learning and to download, print, and share your legitimately earned Master Achievement Certificates for verification.

## 3. Student Content Ownership
You retain full ownership of the original notes, flashcards, outlines, and documents you create or lawfully upload. By uploading content, you confirm you hold the necessary rights or statutory fair-dealing permissions for personal private study and grant SCARVEX a limited operational license solely to store, index, display, and process that material inside your private workspace.

## 4. Respecting Third-Party Copyrights
You must not upload pirated textbooks, unauthorized commercial coaching materials, copyrighted examination papers, or protected third-party media in violation of copyright law.

## 5. Reporting Copyright Infringement
If you believe material hosted on SCARVEX EDU AI infringes your copyright under the Indian Copyright Act, 1957, please send a written notice to [GRIEVANCE_OFFICER_EMAIL] or [PRIVACY_CONTACT_EMAIL] containing:
1. Identification of the copyrighted work claimed to be infringed.
2. Specific description of the allegedly infringing material and where it appears.
3. Your full name, contact address, email, and telephone number.
4. A good-faith statement that the disputed use is unauthorized by the copyright owner, agent, or law.
5. A statement that the notice information is accurate and that you are authorized to act on behalf of the copyright owner.

Upon receiving a valid notice, we will review and act promptly in accordance with applicable Indian intermediary and copyright rules.`,
  },

  data_deletion: {
    docId: 'data_deletion',
    title: 'Data Deletion Policy',
    shortTitle: 'Data Deletion',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Privacy & Data',
    summary:
      'Explains how students or guardians can request erasure of personal study records, processing timelines, backup purging, and statutory exceptions.',
    studentSummary:
      'You can request deletion of your study data or full account anytime from the Legal & Privacy Center. We verify your identity and erase eligible data promptly.',
    bodyMarkdown: `## 1. Right to Erasure
In alignment with India’s **Digital Personal Data Protection Act, 2023 (DPDP Act)**, students (and parents/legal guardians acting on behalf of minors under 18) have the right to request deletion of personal data that is no longer necessary for the educational purpose for which it was collected, or upon withdrawing consent.

## 2. What Can Be Deleted
You may request deletion of:
- **Specific Study Data**: Notes, flashcard decks, uploaded PDF text/annotations, AI chat histories, study planner events, and quiz records.
- **Full Account & Associated Personal Data**: Your profile, authentication record, leaderboard entry, learning streaks, badges, and notifications.
- **Public Certificate Verification Records**: Upon request, an issued certificate’s public verification entry can be revoked or removed so your name no longer appears on public verification lookups (note: revoking a certificate permanently invalidates its QR code).

## 3. How to Submit a Data Deletion Request
1. **In-App (Fastest)**: Open **Legal & Privacy Center → Privacy & Cookies → Data & Account Actions** and submit a **Data Deletion** or **Account Deletion** request. A unique tracking reference (\`SCX-PRV-XXXXXX\`) is generated immediately.
2. **Email / Guardian Request**: Send your request from your registered email address (or verified guardian email for under-18 accounts) to [PRIVACY_CONTACT_EMAIL].
3. **Local Browser Data**: You can clear offline flashcards and local preferences immediately using the local data clearing option or your browser settings.

## 4. Verification and Timelines
- **Identity Verification**: Requests submitted while signed in are linked to your verified account UID. Email requests require identity verification to prevent unauthorized deletion.
- **Acknowledgement**: Logged immediately in-app or within 72 hours for email requests.
- **Completion Window**: Active database records are scheduled for permanent erasure within **15 to 30 days** of verification, subject to Indian DPDP Rules timelines.
- **Encrypted Backups**: Residual copies in automated disaster-recovery backups are automatically overwritten within standard backup rotation cycles (typically up to 30–60 days) and are isolated from active use in the interim.

## 5. Limited Statutory Retention Exceptions
Certain minimal records may be retained only where legally required under Indian law—for example, security incident logs, fraud-prevention records, or statutory consent/grievance audit logs required to demonstrate compliance—after which they are securely purged.`,
  },

  account_deactivation: {
    docId: 'account_deactivation',
    title: 'Account Deactivation Policy',
    shortTitle: 'Deactivation',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Rights & Redressal',
    summary:
      'Explains temporary account deactivation versus permanent deletion, how deactivation affects streaks, leaderboards, and certificates, and how to reactivate.',
    studentSummary:
      'Need a break? Account deactivation pauses your account without permanently wiping your learning history, while account deletion permanently erases everything.',
    bodyMarkdown: `## 1. Deactivation vs. Permanent Deletion
SCARVEX EDU AI distinguishes clearly between **temporary deactivation** and **permanent deletion**:
- **Account Deactivation (Reversible Pause)**: Temporarily suspends active use of your account, hides you from optional social/leaderboard surfaces once processed, and pauses optional communications while preserving your study notes, badges, and certificates during the cooling-off period.
- **Account Deletion (Permanent & Irreversible)**: Permanently removes your account profile, study records, and personal data in accordance with our Data Deletion Policy.

## 2. Effects of Account Deactivation
When your account deactivation request is processed:
- Active login access and AI study sessions are paused.
- Optional communications and non-essential processing stop immediately.
- Your daily study streak counter pauses during inactivity.
- Valid Master Achievement Certificates remain verifiable unless you explicitly request certificate revocation.

## 3. How to Request Account Deactivation
1. Open **Legal & Privacy Center → Privacy & Cookies → Data & Account Actions**.
2. Choose **Account Deactivation** and provide an optional reason.
3. Receive an immediate tracking code (\`SCX-PRV-XXXXXX\`) and monitor status directly in your Privacy Request History.
4. You may cancel a pending deactivation request before completion directly from your request log, or email [SUPPORT_EMAIL].

## 4. Reactivation Window & Inactive Accounts
- Deactivated accounts may be reactivated within **90 days** by verifying your account identity with [SUPPORT_EMAIL].
- If an account remains deactivated or inactive beyond applicable statutory inactivity periods under India’s DPDP Rules, we will provide prior notice before permanently erasing personal data in line with our Data Deletion Policy.

## 5. Guardian-Initiated Deactivation
A parent or legal guardian of a student under 18 may request immediate account deactivation or revoke parental consent at any time via the Child & Student Safety tab or by contacting [PRIVACY_CONTACT_EMAIL].`,
  },

  child_safety: {
    docId: 'child_safety',
    title: 'Child and Student Safety Policy',
    shortTitle: 'Child Safety',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Safety & AI',
    summary:
      'Protects learners under 18 under India’s DPDP Act, 2023 with age-appropriate onboarding, verifiable parental consent, zero targeted ads, and zero child behavioral tracking.',
    studentSummary:
      'Students under 18 need a parent or guardian to approve their account. We never show targeted ads or track kids for advertising, and guardians can revoke permission anytime.',
    bodyMarkdown: `## 1. Our Commitment to Student & Child Protection
**SCARVEX EDU AI** is built for learners across school, college, and self-study stages. Protecting children and young learners is a foundational engineering and legal commitment, aligned with **Section 9 of India’s Digital Personal Data Protection Act, 2023 (DPDP Act)** and the **DPDP Rules, 2025**.

## 2. Age-Appropriate Onboarding
During account registration, every learner selects their age category:
- **Under 13 years** (Strict child protection mode + mandatory verifiable parent/guardian consent).
- **13 to 17 years** (Minor student mode + verifiable parent/guardian consent required under Indian DPDP Act, 2023).
- **18 years and older** (Standard adult learner onboarding).

We do not use deceptive prompts or pre-checked boxes to collect age or consent details.

## 3. Verifiable Parent or Legal Guardian Consent
For every student account under 18:
- A parent or legal guardian must provide their full name, relationship (\`Parent\` or \`Legal Guardian\`), contact email, and complete the verifiable guardian consent declaration and verification code confirmation inside the **Child & Student Safety** workflow.
- **Restricted Mode Before Verification**: Until verifiable parent or guardian consent is completed, minor accounts remain in restricted safety mode—AI Tutor sessions, optional analytics, and optional communications are blocked.
- **Guardian Control & Revocation**: Parents or legal guardians can view consent status, revoke consent at any time (immediately re-enabling account restrictions), export the student’s data, or request full deletion of the student’s account.

## 4. Strict Prohibitions on Child Data (Zero Ads & Zero Behavioral Tracking)
In strict compliance with Indian law and child-safety best practices, SCARVEX EDU AI enforces:
- **No Targeted Advertising**: We never serve targeted or personalized advertisements to students or children.
- **No Behavioral Tracking or Profiling**: Optional analytics cookies are permanently disabled for under-18 accounts, and we never track children across websites or build commercial behavioral profiles.
- **No Detrimental Processing**: We never process student data in ways likely to cause emotional, academic, or physical harm.
- **Minimal Public Exposure**: Public leaderboards and QR certificates never reveal email addresses, school addresses, phone numbers, or private study logs.

## 5. Plain-Language Explanation for Students
> **Student Promise:** SCARVEX EDU AI is here to help you study safely. We do not spy on you for ads, we do not sell your profile, and if you are under 18, your parent or guardian stays in control of your privacy settings. If anything ever feels unsafe or confusing, tell a trusted adult and report it to our team right away.

## 6. Safety Reporting & Escalation
Parents, guardians, teachers, or students can report any child-safety concern, inappropriate AI response, or unauthorized minor account immediately via the in-app **Grievance Redressal** form or by contacting:
- Privacy & Child Safety Team: [PRIVACY_CONTACT_EMAIL]
- Grievance Officer: [GRIEVANCE_OFFICER_NAME] ([GRIEVANCE_OFFICER_EMAIL])`,
  },

  contact_grievance: {
    docId: 'contact_grievance',
    title: 'Contact and Grievance Redressal Policy',
    shortTitle: 'Grievance',
    version: 'v1.0.0',
    lastUpdated: '2026-05-01',
    category: 'Rights & Redressal',
    summary:
      'Provides official contact channels, Grievance Officer details, resolution timelines, and statutory escalation rights under Indian DPDP and IT regulations.',
    studentSummary:
      'Have a privacy, safety, or account complaint? Submit a Grievance ticket inside the Legal Center to get a tracking ID and timely follow-up.',
    bodyMarkdown: `## 1. Platform Operator Information
**SCARVEX EDU AI** is developed under **SCARVEX LABS** and operated by:
- **Legal Entity Name**: [LEGAL_ENTITY_NAME]
- **Registered Office Address**: [REGISTERED_ADDRESS]
- **Jurisdiction**: [JURISDICTION_CITY_STATE_INDIA]
- **General Support Email**: [SUPPORT_EMAIL]
- **Privacy & Data Protection Email**: [PRIVACY_CONTACT_EMAIL]

*(Operator Note: Replace all bracketed placeholders with verified company details before public launch.)*

## 2. Grievance Officer (India DPDP Act, 2023 & IT Rules)
In accordance with the Digital Personal Data Protection Act, 2023, the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, and the Consumer Protection (E-Commerce) Rules, 2020 where applicable, you may direct formal privacy, safety, content, or legal complaints to our designated Grievance Officer:
- **Name**: [GRIEVANCE_OFFICER_NAME]
- **Designation**: Grievance Officer & Data Protection Contact
- **Email**: [GRIEVANCE_OFFICER_EMAIL]
- **Phone**: [GRIEVANCE_OFFICER_PHONE]
- **Postal Address**: [REGISTERED_ADDRESS]
- **Working Hours**: Monday to Friday, 10:00 AM – 6:00 PM IST (excluding Indian public holidays)

## 3. How to Submit a Grievance
1. **In-App Grievance Form (Recommended)**: Open **Legal & Privacy Center → Grievance & Admin**, complete the structured form, and receive an instant reference code (\`SCX-PRV-XXXXXX\`) tracked in your account history.
2. **Direct Email**: Email [GRIEVANCE_OFFICER_EMAIL] with your full name, registered email address, category of concern, and supporting details.

## 4. Resolution Timelines
- **Acknowledgement**: Immediate reference code in-app, or written acknowledgement within **48 hours** for email submissions.
- **Urgent Child Safety / Security Incidents**: Prioritized immediately upon receipt.
- **Standard Resolution**: Resolved expeditiously and within **15 days** (IT Rules) / **30 days** (DPDP Rules), or within shorter statutory windows where mandated.

## 5. Escalation to Supervisory Authorities
Under Section 13 of India’s Digital Personal Data Protection Act, 2023 (${DPDP_COMMENCEMENT_NOTICE}), you should first exhaust our internal Grievance Redressal mechanism. If your concern remains unresolved within applicable timelines, you may escalate to the **Data Protection Board of India** (once constituted and operational), your relevant EU/EEA Data Protection Authority, or competent consumer protection forums.`,
  },

  refund_policy: {
    docId: 'refund_policy',
    title: 'Refund and Cancellation Policy',
    shortTitle: 'Refunds',
    version: 'v1.0.0',
    lastUpdated: '2026-12-24',
    category: 'Core Legal',
    summary:
      'Confirms SCARVEX EDU AI is currently free with no active payments, and defines cancellation, refund window, and billing-dispute rules if paid plans are introduced later.',
    studentSummary:
      'SCARVEX EDU AI is free right now—we do not ask for card or UPI details. If paid plans are ever added later, prices and refund rules will always be shown clearly before you pay.',
    bodyMarkdown: `## 1. Current Status: Free Educational Platform
**SCARVEX EDU AI** (operated by **SCARVEX LABS** / [LEGAL_ENTITY_NAME]) is currently offered free of charge. No payment details, subscriptions, or auto-renewals are collected for access to the current platform.

## 2. Policy If Paid Plans or Purchases Are Introduced Later
Before introducing any paid plan, subscription, or institutional license, SCARVEX LABS will display total pricing (inclusive of applicable GST), renewal cadence, and cancellation terms clearly prior to checkout in accordance with India’s **Consumer Protection Act, 2019** and **Consumer Protection (E-Commerce) Rules, 2020**:
- **No Surprise Charges**: Free accounts will never be auto-converted into paid plans without explicit user consent and payment authorization.
- **Subscription Cancellations**: Paid subscriptions may be cancelled anytime prior to the next billing date to stop future charges; access remains active until the end of the current paid period.
- **Duplicate or Failed-Debit Refunds**: Verified duplicate charges or debits without service activation will be refunded in full to the original payment method within **7 to 10 business days**.
- **Purchase Refund Window**: Future paid plans will publish an explicit refund window (at least 7 days from initial purchase unless clearly disclosed prior to checkout for bespoke institutional agreements or instant consumables).

## 3. Billing Inquiries & Grievance Escalation
For any billing question or suspected unauthorized charge using the SCARVEX name, contact [SUPPORT_EMAIL] or our Grievance Officer at [GRIEVANCE_OFFICER_EMAIL] (or \`/privacy-policy#grievance\`). Never share card PINs or banking OTPs.`,
  },

  parental_consent: {
    docId: 'parental_consent',
    title: 'Parental Consent Policy',
    shortTitle: 'Parental Consent',
    version: 'v1.0.0',
    lastUpdated: '2026-12-21',
    category: 'Safety & AI',
    summary:
      'Explains how parents and legal guardians verify, manage, and revoke consent for under-18 learners on SCARVEX EDU AI, noting DPDP Act 2023’s 13 May 2027 commencement timeline.',
    studentSummary:
      'If you are under 18, your parent or legal guardian can verify consent in the Child Safety tab and turn permission off anytime.',
    bodyMarkdown: `## 1. Purpose & Legal Timeline
This **Parental Consent Policy** explains how **SCARVEX EDU AI** (made by **SCARVEX LABS**, Founder: **Vignesh**) handles consent for learners under 18 years of age.
${DPDP_COMMENCEMENT_NOTICE}

## 2. When Parental or Legal Guardian Consent Applies
- **Under 13 years**: Strict child-protection mode; verifiable parent/guardian consent required before AI tutoring or optional features are unlocked.
- **13 to 17 years**: Under-18 minor mode aligned with DPDP Act 2023; verifiable parent/guardian consent required, optional analytics permanently disabled, and leaderboard **private by default**.
- **18 years and older**: Standard adult learner controls (still private by default on leaderboards until opted in).

## 3. How Verification Works Today & Production Upgrade Note
In the current application build, parents/guardians complete a structured declaration inside **Legal & Privacy Center → Child Safety**, generating a SHA-256 hashed verification code (\`verificationCodeHash\`) stored under \`users/{uid}/parental_consents\`. **Honest Readiness Note:** Full independent identity verification (such as verified guardian email OTP delivery or government-approved digital identity tokens where mandated by law) requires an operator-configured email/identity gateway before full commercial enforcement.

## 4. Guardian Rights & Instant Revocation
Parents and legal guardians may at any time:
- Inspect recorded consent status and timestamp.
- **Revoke consent immediately**, re-enabling restricted safety mode on the student account.
- Export the student’s personal study records in JSON format.
- Submit a **Data Correction**, **Data Deletion**, **Account Deactivation**, or **Account Deletion** request.

## 5. Contact for Guardians
Questions or urgent guardian revocation requests may be submitted via the in-app **Grievance Redressal** form or emailed to [PRIVACY_CONTACT_EMAIL] / [GRIEVANCE_OFFICER_EMAIL].`,
  },

  data_retention: {
    docId: 'data_retention',
    title: 'Data Retention Policy',
    shortTitle: 'Retention',
    version: 'v1.0.0',
    lastUpdated: '2026-12-21',
    category: 'Privacy & Data',
    summary:
      'Documents how long SCARVEX EDU AI retains account records, study notes, consent logs, privacy requests, safety reports, server audit logs, and backups.',
    studentSummary:
      'We only keep your study data while your account is active (or as needed to keep consent records and certificates verifiable). You can export or request deletion anytime.',
    bodyMarkdown: `## 1. Guiding Principle
**SCARVEX EDU AI** retains personal data only for as long as needed to deliver educational features, honor user requests, preserve platform safety, or meet statutory compliance obligations.

## 2. Retention Schedule by Data Category
- **Active Account & Study Records** (\`users/{uid}\`, notes, flashcards, quizzes, study planner, 3D lab reports, notebooks): Retained while your account remains active, or until deleted by you or via a verified deletion request.
- **Leaderboard Entries** (\`leaderboard/{uid}\`, opt-in only): Retained only while opted in; removed upon opt-out or account deletion.
- **Legal & Parental Consent Logs** (\`legal_consents\`, \`parental_consents\`): Immutable audit trail retained for the life of the account and minimum statutory accountability window to prove consent history and withdrawals.
- **Privacy & Grievance Requests** (\`privacy_requests\`): Retained until resolved plus statutory audit period (typically up to 3 years).
- **Safety & Abuse Reports** (\`reports\`): Retained during moderation review plus safety/legal accountability period.
- **Security & Compliance Incident Logs** (\`compliance_incidents\`): Retained for security investigation, CERT-In / regulatory compliance review, and audit defense.
- **Marketing Opt-Out / CAN-SPAM Suppression List**: Minimal record kept in memory/suppression store as required to ensure unsubscribed addresses are not accidentally emailed again.
- **Server Runtime & Audit Logs**: Short-lived in-memory ring buffer (capped, redacted—never stores raw passwords, API keys, or full student messages) plus managed hosting rotation cycles.
- **Encrypted Cloud Backups**: Managed cloud disaster-recovery snapshots expire automatically on standard rotation cycles (typically 30–60 days).

## 3. Inactive Accounts & Erasure
Before permanently erasing inactive accounts due to statutory inactivity periods under India’s DPDP Rules (${DPDP_COMMENCEMENT_NOTICE}), advance notice will be sent where contact details remain valid. Active deletions follow the timelines in our **Data Deletion Policy**.`,
  },

  security_incident_response: {
    docId: 'security_incident_response',
    title: 'Security and Incident Response Policy',
    shortTitle: 'Security & Incidents',
    version: 'v1.0.0',
    lastUpdated: '2026-12-21',
    category: 'Safety & AI',
    summary:
      'Outlines SCARVEX EDU AI’s technical security controls, vulnerability reporting channel, incident classification, containment workflow, and statutory breach-notification principles.',
    studentSummary:
      'We protect student accounts with encryption, strict database rules, server-side API keys, and fast incident response if a security issue ever occurs.',
    bodyMarkdown: `## 1. Technical Security Baseline
**SCARVEX EDU AI** implements defense-in-depth safeguards:
- **Transport & Storage Encryption**: HTTPS/TLS in transit; managed encryption at rest in Google Cloud / Firebase.
- **Access Control**: Default-deny Firestore security rules, owner-isolated student subcollections, verified-email admin checks, and zero client-side role escalation.
- **HTTP Hardening**: Strict Content Security Policy (self-hosted fonts), strict CORS origin allowlisting, \`X-Content-Type-Options: nosniff\`, \`Referrer-Policy\`, \`Permissions-Policy\`, and \`trust proxy\`-aware rate limiting.
- **Secret Isolation**: Server-side \`GEMINI_API_KEY\` and SMS gateway secrets never enter browser bundles.
- **Upload & SSRF Protection**: Magic-byte validation for uploaded media/PDFs and public-URL SSRF checks for external fetches.

## 2. Incident Response Lifecycle
1. **Detection & Logging**: Alerts from rate limits, auth failures, user reports, or security monitoring are logged in the admin-only **Compliance & Privacy** incident register (\`compliance_incidents\`, ID format \`INC-*\`).
2. **Triage & Severity Classification**: Classified as \`low\`, \`medium\`, \`high\`, or \`critical\` across security, privacy, child safety, AI safety, or availability.
3. **Containment & Eradication**: Rotate exposed credentials, revoke compromised sessions, tighten rules/rate limits, or temporarily disable affected modules.
4. **Notification**: Where required by applicable law (including CERT-In directions, India DPDP Act 2023 once substantive provisions commence on 13 May 2027, or GDPR 72-hour breach reporting where applicable), affected users and competent authorities are notified promptly without unnecessary delay.
5. **Post-Incident Review**: Root-cause summary, regression test addition, and control hardening.

## 3. Responsible Security Reporting
If you discover a vulnerability or suspect unauthorized access, do not access other users’ data or run destructive tests against production. Report details privately to [SECURITY_CONTACT_EMAIL] or [GRIEVANCE_OFFICER_EMAIL].`,
  },

  third_party_services: {
    docId: 'third_party_services',
    title: 'Third-Party Services Disclosure',
    shortTitle: 'Third-Party Services',
    version: 'v1.0.0',
    lastUpdated: '2026-12-21',
    category: 'Privacy & Data',
    summary:
      'Transparent inventory of every actual infrastructure, AI, database, hosting, and optional communication service used by SCARVEX EDU AI—with DPA and transfer notes.',
    studentSummary:
      'Here is the exact list of cloud services that power SCARVEX EDU AI. We use zero ad networks, zero session-replay trackers, and self-hosted fonts.',
    bodyMarkdown: `## 1. Active Core Processors
SCARVEX EDU AI shares only the minimum data required to operate with the following actual providers:

- **Google Gemini API (Google LLC)** — *Purpose*: Generates AI Tutor replies, quizzes, flashcards, and study summaries via server-side proxy routes. *Data*: User-submitted study prompts and selected PDF/note excerpts. *Ads/Tracking*: No.
- **Firebase Authentication (Google LLC)** — *Purpose*: Sign-in, session tokens, email verification, and password resets. *Data*: UID, email, display name, auth provider metadata, optional verified phone number.
- **Google Cloud Firestore (Google LLC)** — *Purpose*: Primary cloud database storing profiles, notes, flashcards, quizzes, XP, certificates, consent logs, privacy requests, reports, and incidents. *Data*: Account & learning data isolated under owner-only Firestore rules.
- **Google Cloud Run (Google Cloud)** — *Purpose*: Hosts the Node.js/Express application server, serves HTTPS traffic, and runs rate-limiting/compliance endpoints. *Data*: Request metadata and redacted operational logs.
- **Browser Local Storage (On-Device)** — *Purpose*: Offline flashcards, theme/language preferences, cookie choices, and local preview state. *Third-Party Sharing*: None.

## 2. Optional / Disabled Integrations
- **Optional SMS OTP Provider (Twilio / Configurable Gateway)** — *Status*: Only active if the operator configures server credentials; otherwise phone OTP remains in honest "Coming Soon" mode.
- **Self-Hosted Webfonts (\`@fontsource/dm-sans\`, \`@fontsource/jetbrains-mono\`)** — *Status*: Served locally from the app bundle. **Zero requests are sent to Google Fonts CDN.**
- **Third-Party Advertising Networks / Pixels** — *Status*: **None active.**
- **Session Replay / Screen Recording (e.g. Hotjar, Clarity, PostHog)** — *Status*: **None active.**

## 3. Data Processing Agreements (DPAs) & Cross-Border Transfers
Because Google Cloud and Firebase operate globally distributed infrastructure, student data may be processed outside India or the EEA. Operator legal counsel should verify active **Data Processing Agreements (DPAs)**, **Standard Contractual Clauses (SCCs)**, region pinning options, and Transfer Impact Assessments prior to commercial launch. We never claim external certifications (e.g., SOC 2 / ISO 27001) on behalf of SCARVEX LABS unless independently audited and awarded.`,
  },
};

export function formatLegalDocumentPlainText(doc: LegalDocumentData): string {
  return [
    '====================================================================',
    'SCARVEX EDU AI — OFFICIAL LEGAL & PRIVACY DOCUMENT',
    'Developed under SCARVEX LABS',
    '====================================================================',
    `Document: ${doc.title}`,
    `Version: ${doc.version}`,
    `Last Updated: ${doc.lastUpdated}`,
    `Category: ${doc.category}`,
    '',
    'PLAIN-LANGUAGE SUMMARY:',
    doc.summary,
    '',
    'STUDENT-FRIENDLY SUMMARY:',
    doc.studentSummary,
    '',
    '--------------------------------------------------------------------',
    doc.bodyMarkdown.replace(/\*\*/g, ''),
    '--------------------------------------------------------------------',
    '',
    LEGAL_REVIEW_NOTICE,
    '',
    `Exported from SCARVEX EDU AI on ${new Date().toISOString()}`,
  ].join('\n');
}

export function downloadLegalDocument(doc: LegalDocumentData): void {
  const text = formatLegalDocumentPlainText(doc);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `SCARVEX-EDU-AI-${doc.docId}-${doc.version}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printLegalDocument(doc: LegalDocumentData): void {
  const lines = doc.bodyMarkdown.split('\n');
  const htmlBlocks: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('### ')) {
      htmlBlocks.push(`<h3>${escapeHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      htmlBlocks.push(`<h2>${escapeHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('- ')) {
      htmlBlocks.push(`<p style="margin-left:16px;">&bull; ${escapeHtml(trimmed.slice(2).replace(/\*\*/g, ''))}</p>`);
    } else if (trimmed.startsWith('> ')) {
      htmlBlocks.push(`<blockquote>${escapeHtml(trimmed.slice(2).replace(/\*\*/g, ''))}</blockquote>`);
    } else {
      htmlBlocks.push(`<p>${escapeHtml(trimmed.replace(/\*\*/g, ''))}</p>`);
    }
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!frameDoc) {
    document.body.removeChild(iframe);
    return;
  }

  frameDoc.open();
  frameDoc.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.title)} — SCARVEX EDU AI</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #141414; background: #FFFFFF; margin: 32px; line-height: 1.6; }
  header { border-bottom: 2px solid #D0D0D0; padding-bottom: 14px; margin-bottom: 20px; }
  .brand { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #808080; font-weight: 700; }
  h1 { font-size: 22px; margin: 6px 0 4px; }
  .meta { font-size: 12px; color: #303030; }
  h2 { font-size: 15px; margin-top: 20px; margin-bottom: 6px; color: #141414; }
  h3 { font-size: 13px; margin-top: 14px; margin-bottom: 4px; color: #303030; }
  p { font-size: 12.5px; margin: 6px 0; }
  blockquote { border-left: 3px solid #D0D0D0; padding: 8px 12px; margin: 12px 0; background: #FFFFFF; font-size: 12.5px; }
  footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #D0D0D0; font-size: 11px; color: #303030; }
</style>
</head>
<body>
  <header>
    <div class="brand">SCARVEX EDU AI · SCARVEX LABS</div>
    <h1>${escapeHtml(doc.title)}</h1>
    <div class="meta">Version ${escapeHtml(doc.version)} &bull; Last Updated ${escapeHtml(doc.lastUpdated)} &bull; ${escapeHtml(doc.category)}</div>
  </header>
  ${htmlBlocks.join('\n')}
  <footer>${escapeHtml(LEGAL_REVIEW_NOTICE)}</footer>
</body>
</html>`);
  frameDoc.close();

  window.setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  }, 150);
}

export function downloadPersonalDataExportJson(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
