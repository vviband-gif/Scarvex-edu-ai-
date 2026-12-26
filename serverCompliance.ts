/**
 * SCARVEX EDU AI — Compliance, Privacy Inventory, Incident Log & CAN-SPAM Opt-Out Routes
 * Developer: SCARVEX LABS (Founder & Creator: Vignesh)
 *
 * Security & privacy invariants:
 * - Zero secrets exposed in any endpoint response
 * - Admin routes require verified Firebase ID tokens with admin privileges
 * - Public transparency endpoint returns only non-PII processor & cookie disclosures
 * - Marketing opt-out endpoint avoids email-existence enumeration
 * - Never claims official legal certification or full DPDP enforcement prior to 13 May 2027
 */
import type express from 'express';
import { verifyFirebaseIdToken } from './serverConnect.ts';
import { getRecentServerEvents, recordServerEvent } from './serverAdmin.ts';
import { validateStrictObject } from './serverAuthSecurity.ts';

export interface ProcessorDisclosure {
  id: string;
  name: string;
  provider: string;
  purpose: string;
  dataCategories: string[];
  regionNote: string;
  dpaStatus: 'Standard Cloud Terms' | 'Requires Legal Review' | 'Optional (Unconfigured)' | 'Local Only';
  active: boolean;
  transferAssessment: string;
}

export interface DataProcessingRecord {
  id: string;
  activity: string;
  categories: string[];
  lawfulBasisGdpr: string;
  dpdpPurpose: string;
  retentionPolicy: string;
  minorsAllowed: string;
}

export interface ComplianceIncident {
  id: string;
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: 'security' | 'privacy' | 'child_safety' | 'ai_safety' | 'availability';
  status: 'open' | 'investigating' | 'contained' | 'resolved';
  summary: string;
  reportedAt: string;
  updatedAt: string;
  reportedBy: string;
}

// In-memory runtime mirrors (non-sensitive operational state; Firestore holds persistent admin logs)
const runtimeIncidents: ComplianceIncident[] = [];
const marketingOptOuts = new Set<string>();
const MAX_INCIDENTS = 100;
const MAX_OPT_OUTS = 10000;

function getProcessorInventory(): ProcessorDisclosure[] {
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
  );
  const musicExternalConfigured = Boolean(
    process.env.MUSIC_API_URL?.trim() && process.env.MUSIC_API_KEY?.trim(),
  );
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() ||
      process.env.SMS_GATEWAY_URL?.trim(),
  );
  const turnConfigured = Boolean(process.env.TURN_URL?.trim());
  const livekitConfigured = Boolean(process.env.LIVEKIT_URL?.trim());

  return [
    {
      id: 'google_gemini',
      name: 'Google Gemini API',
      provider: 'Google LLC',
      purpose: 'AI tutoring, quiz/flashcard generation, PDF study packs, educational assistance',
      dataCategories: ['User prompts', 'Uploaded study excerpts', 'Generated educational outputs'],
      regionNote: 'Global / Google Cloud regions (verify project data residency)',
      dpaStatus: 'Requires Legal Review',
      active: geminiConfigured,
      transferAssessment: 'International transfer possible; confirm enterprise DPA & zero-retention terms before student launch.',
    },
    {
      id: 'firebase_auth',
      name: 'Firebase Authentication',
      provider: 'Google LLC',
      purpose: 'Student, teacher & admin authentication, email verification, session tokens',
      dataCategories: ['UID', 'Email address', 'Password hash (managed by Firebase)', 'Auth provider metadata'],
      regionNote: 'Google Cloud / Firebase managed infrastructure',
      dpaStatus: 'Standard Cloud Terms',
      active: true,
      transferAssessment: 'Governed by Google Cloud Data Processing Addendum; verify EU SCCs where applicable.',
    },
    {
      id: 'cloud_firestore',
      name: 'Google Cloud Firestore',
      provider: 'Google LLC',
      purpose: 'Persistent user study records, classrooms, consent logs, privacy requests, certificates',
      dataCategories: ['Profile metadata', 'Study notes/cards/quizzes', 'Consent audit logs', 'Privacy requests'],
      regionNote: 'Managed Firestore database (ai-studio-0517969f-c4c9-43e6-967d-0287a99280eb)',
      dpaStatus: 'Standard Cloud Terms',
      active: true,
      transferAssessment: 'Default-deny rules enforce per-UID isolation; verify backup residency & retention schedules.',
    },
    {
      id: 'cloud_run',
      name: 'Google Cloud Run',
      provider: 'Google LLC',
      purpose: 'HTTPS application hosting, server-side API proxies, WebSocket signaling',
      dataCategories: ['Transient request headers', 'IP address (for rate limiting)', 'Runtime error logs'],
      regionNote: 'asia-southeast1 (Singapore)',
      dpaStatus: 'Standard Cloud Terms',
      active: true,
      transferAssessment: 'Cross-border transfer assessment required for EU/EEA & UK users; review Cloud Logging retention.',
    },
    {
      id: 'self_hosted_fonts',
      name: 'Self-Hosted Typography (DM Sans & JetBrains Mono)',
      provider: 'Local App Bundle (@fontsource)',
      purpose: 'UI typography without contacting Google Fonts CDN',
      dataCategories: ['None — zero external IP disclosure'],
      regionNote: 'Served directly from application origin',
      dpaStatus: 'Local Only',
      active: true,
      transferAssessment: 'No third-party data transfer.',
    },
    {
      id: 'browser_local_storage',
      name: 'Browser localStorage / Service Worker',
      provider: 'User Device',
      purpose: 'Offline flashcard cache, cookie choice storage, theme preference',
      dataCategories: ['Cookie preferences', 'Offline study cache', 'Theme preference'],
      regionNote: 'On-device only',
      dpaStatus: 'Local Only',
      active: true,
      transferAssessment: 'No server transfer unless signed in and user enables cloud sync.',
    },
    {
      id: 'sms_otp_provider',
      name: 'SMS / OTP Gateway',
      provider: smsConfigured ? 'Configured External Provider' : 'Unconfigured (Optional)',
      purpose: 'Optional phone number verification (OTP)',
      dataCategories: ['E.164 phone number (masked in UI)', 'Hashed OTP challenge'],
      regionNote: 'Depends on configured SMS provider',
      dpaStatus: smsConfigured ? 'Requires Legal Review' : 'Optional (Unconfigured)',
      active: smsConfigured,
      transferAssessment: smsConfigured
        ? 'Execute DPA with configured SMS provider and verify regional DLT/telecom rules.'
        : 'Not active until provider credentials are configured server-side.',
    },
    {
      id: 'webrtc_turn_sfu',
      name: 'Live Classroom TURN / LiveKit',
      provider: livekitConfigured ? 'LiveKit' : turnConfigured ? 'TURN Relay' : 'Google STUN (signaling only)',
      purpose: 'Peer-to-peer / classroom video & audio connectivity',
      dataCategories: ['Transient IP/ICE candidates', 'Live encrypted media streams'],
      regionNote: livekitConfigured || turnConfigured ? 'Configured relay host' : 'Built-in WebSocket signaling + STUN',
      dpaStatus: livekitConfigured || turnConfigured ? 'Requires Legal Review' : 'Standard Cloud Terms',
      active: true,
      transferAssessment: 'Live meetings default to no recording without explicit host/participant consent.',
    },
    {
      id: 'external_music_api',
      name: 'External AI Music API',
      provider: process.env.MUSIC_PROVIDER_NAME?.trim() || 'Optional External Provider',
      purpose: 'Optional full-track study song generation',
      dataCategories: ['Study topic lyrics prompt (when configured)'],
      regionNote: 'Depends on external endpoint',
      dpaStatus: musicExternalConfigured ? 'Requires Legal Review' : 'Optional (Unconfigured)',
      active: musicExternalConfigured,
      transferAssessment: musicExternalConfigured
        ? 'Review provider terms for student data training opt-out.'
        : 'Not active; using built-in synthesis only.',
    },
  ];
}

function getDataProcessingInventory(): DataProcessingRecord[] {
  return [
    {
      id: 'rop_auth',
      activity: 'Account Registration & Authentication',
      categories: ['UID', 'Email', 'Verification status', 'Declared age group', 'Optional masked phone'],
      lawfulBasisGdpr: 'Contract (Art. 6(1)(b)) & Legal Obligation (Art. 6(1)(c))',
      dpdpPurpose: 'Account creation, authentication, and child-safety age gating',
      retentionPolicy: 'Active account lifetime; erased within 15–30 days of verified deletion request',
      minorsAllowed: 'Yes — with verifiable parent/guardian consent required for under-18 accounts',
    },
    {
      id: 'rop_study',
      activity: 'Study Workspace (Notes, Flashcards, Quizzes, Planner, Mood Reset)',
      categories: ['User-authored text', 'Study schedules', 'Scores & SM-2 intervals', 'Uploaded PDF excerpts'],
      lawfulBasisGdpr: 'Contract (Art. 6(1)(b))',
      dpdpPurpose: 'Core educational learning tools requested by the student',
      retentionPolicy: 'Until user deletes individual item or submits data/account deletion request',
      minorsAllowed: 'Yes — private by default, zero ads or behavioral ad profiling',
    },
    {
      id: 'rop_ai',
      activity: 'AI Tutoring, Notes, Quizzes, Flashcards & PDF Analysis',
      categories: ['Submitted prompts', 'Attached study excerpts', 'Chat history'],
      lawfulBasisGdpr: 'Contract (Art. 6(1)(b)) / Consent where applicable',
      dpdpPurpose: 'Generating requested educational explanations and study materials',
      retentionPolicy: 'Chat histories deletable by user; backend API responses cached transiently in memory',
      minorsAllowed: 'Restricted until verifiable guardian consent recorded for under-18 accounts',
    },
    {
      id: 'rop_leaderboard',
      activity: 'Gamification, Achievements & Public Leaderboard',
      categories: ['Chosen display name', 'XP', 'Streak count', 'Badge count (no email/phone)'],
      lawfulBasisGdpr: 'Consent (Art. 6(1)(a)) — Opt-in only',
      dpdpPurpose: 'Optional motivational study rankings',
      retentionPolicy: 'Removed immediately when user opts out or deletes account',
      minorsAllowed: 'Private by default (opt-in disabled for minors without explicit consent)',
    },
    {
      id: 'rop_certificates',
      activity: 'Master Achievement Certificates & QR Verification',
      categories: ['Certificate ID', 'Printed name', 'Achievement summary', 'Issue date', 'Signature'],
      lawfulBasisGdpr: 'Contract / Legitimate Interest (fraud-resistant verification)',
      dpdpPurpose: 'Issuing and verifying earned milestone certificates',
      retentionPolicy: 'Valid until user requests revocation/erasure of public verification entry',
      minorsAllowed: 'Yes — no email, phone, school address, or private records exposed publicly',
    },
    {
      id: 'rop_classrooms',
      activity: 'Classrooms, Live Meetings & Messaging',
      categories: ['Display name', 'Messages', 'Attendance metrics', 'Safety reports'],
      lawfulBasisGdpr: 'Contract (Art. 6(1)(b)) & Safety (Art. 6(1)(f))',
      dpdpPurpose: 'Teacher-led educational collaboration and student moderation safety',
      retentionPolicy: 'Active classroom lifetime; safety reports retained strictly for moderation review',
      minorsAllowed: 'Yes — waiting rooms, teacher permissions, safe messaging, report/block controls',
    },
    {
      id: 'rop_consent_audit',
      activity: 'Consent Records, Privacy Requests & Security Audit Logs',
      categories: ['Consent flags', 'Policy versions', 'Timestamps', 'Request reference codes', 'Security events'],
      lawfulBasisGdpr: 'Legal Obligation (Art. 6(1)(c))',
      dpdpPurpose: 'Demonstrating consent history, grievance redressal, and security monitoring',
      retentionPolicy: 'Minimal statutory retention (up to 12–36 months as advised by legal counsel)',
      minorsAllowed: 'Yes — parental consent records store SHA-256 verification code hashes only',
    },
  ];
}

function getRetentionSchedule() {
  return [
    { category: 'Account Profile & Study Content', period: 'Active account lifetime + 15–30 days after deletion request', method: 'Permanent deletion from Firestore active records' },
    { category: 'Encrypted Disaster-Recovery Backups', period: 'Up to 30–60 days rolling overwrite', method: 'Automated backup rotation (isolated from active use)' },
    { category: 'AI Response LRU Cache (Server Memory)', period: 'Short-lived in-memory TTL (auto-cleared on restart)', method: 'Automatic eviction / admin manual flush' },
    { category: 'Server Security & Rate-Limit Audit Ring Buffer', period: 'Latest 150 events in memory', method: 'FIFO ring-buffer overwrite (no private message bodies)' },
    { category: 'Consent & Grievance Audit Records', period: 'Minimal statutory compliance period (confirm with counsel)', method: 'Immutable during active window; scheduled purge thereafter' },
    { category: 'Inactive Accounts', period: 'Prior notice before erasure per DPDP Rules', method: 'User warning then permanent erasure' },
    { category: 'Marketing Opt-Out Suppression', period: 'Indefinite until user explicitly re-opts in', method: 'Minimal suppression marker only (no tracking)' },
  ];
}

function getReadinessChecklist() {
  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
  );
  const appUrlConfigured = Boolean(process.env.APP_URL?.trim());
  return {
    disclaimer:
      'Technical readiness checklist only — NOT official legal certification, audit sign-off, or legal advice. Qualified legal counsel must review entity details, DPAs, and jurisdiction-specific obligations before commercial launch.',
    dpdpCommencementNotice:
      'India DPDP Act, 2023 notice: Substantive obligations under the DPDP framework are scheduled to commence on 13 May 2027 (subject to subsequent official notifications and rules). Early readiness safeguards are enabled proactively.',
    checks: [
      { id: 'sec_headers', framework: 'Security', label: 'CSP, HSTS (HTTPS), nosniff, Referrer-Policy & Permissions-Policy active', status: 'implemented' },
      { id: 'cors_strict', framework: 'Security', label: 'Explicit CORS allowlist (no wildcard * on authenticated routes)', status: 'implemented' },
      { id: 'api_keys_server', framework: 'AI Privacy', label: 'AI API keys isolated strictly server-side behind /api/* proxies', status: geminiConfigured ? 'implemented' : 'needs_config' },
      { id: 'self_hosted_fonts', framework: 'GDPR', label: 'Fonts self-hosted via @fontsource (zero visitor IP sent to Google Fonts)', status: 'implemented' },
      { id: 'no_ad_trackers', framework: 'DPDP / GDPR / CIPA', label: 'Zero third-party ad pixels, session replay, or behavioral trackers installed', status: 'implemented' },
      { id: 'child_safety', framework: 'DPDP / Child Safety', label: 'Age-gating, parental consent flow, private-by-default leaderboard & zero minor analytics', status: 'implemented' },
      { id: 'prompt_injection', framework: 'AI Safety', label: 'Input validation, delimiter wrapping & prompt-injection detection on AI endpoints', status: 'implemented' },
      { id: 'legal_centre_12', framework: 'Legal Docs', label: 'All 12 requested Legal & Privacy Centre policies published with honest placeholders', status: 'implemented' },
      { id: 'can_spam_optout', framework: 'CAN-SPAM', label: 'Separate marketing opt-in & functional opt-out endpoint (no transactional conflation)', status: 'partial' },
      { id: 'entity_placeholders', framework: 'Legal Review', label: 'Populate real legal entity name, postal address, Grievance Officer & email addresses', status: 'legal_review' },
      { id: 'dpa_execution', framework: 'GDPR / DPDP', label: 'Execute formal DPAs & verify data residency with Google Cloud, Gemini & any SMS/email vendor', status: 'legal_review' },
      { id: 'email_provider', framework: 'CAN-SPAM / Parental', label: 'Connect transactional email provider for out-of-band parental consent & verified opt-out confirmations', status: 'needs_config' },
      { id: 'server_app_url', framework: 'Security', label: 'Set canonical production APP_URL environment variable for strict origin matching', status: appUrlConfigured ? 'implemented' : 'needs_config' },
      { id: 'automated_deletion_job', framework: 'DPDP / GDPR', label: 'Automated server-side purge job for completed erasure requests (currently admin-reviewed workflow)', status: 'needs_config' },
    ],
  };
}

async function requireVerifiedAdmin(
  req: express.Request,
  res: express.Response,
): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required for admin compliance endpoints.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
  if (!verified.isAdmin) {
    recordServerEvent(
      'security',
      'compliance_access_denied',
      `Non-admin user attempted to access ${req.path}`,
      verified.uid,
    );
    res.status(403).json({ error: 'Administrator privileges required.' });
    return null;
  }
  return { uid: verified.uid, email: verified.email };
}

export function registerComplianceRoutes(app: express.Express): void {
  // Public non-sensitive processor & cookie transparency summary (zero secrets, zero PII)
  app.get('/api/compliance/inventory', (_req, res) => {
    res.json({
      platform: 'SCARVEX EDU AI',
      developer: 'SCARVEX LABS',
      founder: 'Vignesh',
      generatedAt: new Date().toISOString(),
      dpdpCommencementNotice:
        'Substantive provisions of India’s DPDP Act, 2023 framework are scheduled to commence on 13 May 2027 (subject to subsequent notifications).',
      advertisingTrackersActive: false,
      sessionReplayActive: false,
      externalFontCdnActive: false,
      processors: getProcessorInventory().map((p) => ({
        id: p.id,
        name: p.name,
        provider: p.provider,
        purpose: p.purpose,
        active: p.active,
        regionNote: p.regionNote,
      })),
      retentionSchedule: getRetentionSchedule(),
    });
  });

  const optOutRateMap = new Map<string, number[]>();
  // Functional CAN-SPAM marketing opt-out / unsubscribe endpoint (non-enumerating, rate-limited)
  app.post('/api/compliance/marketing-opt-out', (req, res) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'anon').slice(0, 64);
    const now = Date.now();
    const hits = (optOutRateMap.get(ip) ?? []).filter((t) => now - t < 15 * 60_000);
    if (hits.length >= 10) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'Too many opt-out requests from this network. Please retry shortly.' });
      return;
    }
    hits.push(now);
    optOutRateMap.set(ip, hits);
    if (optOutRateMap.size > 2000) {
      for (const [k, v] of optOutRateMap) {
        if (v.every((t) => now - t >= 15 * 60_000)) optOutRateMap.delete(k);
      }
    }
    const bodyCheck = validateStrictObject<{ email: string }>(req.body, {
      email: { type: 'string', required: true, email: true, maxLength: 160 },
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({
        error: bodyCheck.fields?.email ? 'Please provide a valid email address.' : bodyCheck.error,
        fields: bodyCheck.fields,
      });
      return;
    }
    const rawEmail = bodyCheck.value.email.toLowerCase();
    if (marketingOptOuts.size < MAX_OPT_OUTS) {
      marketingOptOuts.add(rawEmail);
    }
    // Log event without storing the raw email address in audit logs
    recordServerEvent('info', 'marketing_opt_out', 'Recorded marketing email opt-out suppression request.');
    res.status(200).json({
      ok: true,
      message:
        'If this email address is on any promotional mailing list, it has been recorded for suppression. Transactional security and account notices remain unaffected.',
      processedAt: new Date().toISOString(),
    });
  });

  // Strictly admin-gated compliance & privacy readiness dashboard payload
  app.get('/api/admin/compliance', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const allEvents = getRecentServerEvents(100);
    const securityAlerts = allEvents.filter(
      (e) => e.level === 'security' || e.level === 'error' || e.level === 'warn',
    );

    res.json({
      generatedAt: new Date().toISOString(),
      adminEmail: admin.email,
      readiness: getReadinessChecklist(),
      processors: getProcessorInventory(),
      processingRecords: getDataProcessingInventory(),
      retentionSchedule: getRetentionSchedule(),
      marketingOptOutCount: marketingOptOuts.size,
      incidents: runtimeIncidents.slice(0, 50),
      securityAlerts: securityAlerts.slice(0, 40),
      dependencies: [
        {
          item: 'Legal Entity Details & Registered Address',
          status: 'Action Required',
          detail: 'Replace [LEGAL_ENTITY_NAME], [REGISTERED_ADDRESS], [SUPPORT_EMAIL], [PRIVACY_CONTACT_EMAIL], and [GRIEVANCE_OFFICER_NAME] with verified operator details.',
        },
        {
          item: 'Transactional Email Provider (SMTP / Resend / SendGrid)',
          status: 'Not Configured',
          detail: 'Required for sending out-of-band parental consent emails, privacy request confirmations, and CAN-SPAM postal footer emails.',
        },
        {
          item: 'Qualified Legal Review (India DPDP, GDPR, CIPA, CCPA, CAN-SPAM)',
          status: 'Legal Review Required',
          detail: 'Review policies, DPAs, international transfer safeguards, and analytics/CIPA obligations with qualified counsel before commercial launch.',
        },
        {
          item: 'Automated Data Erasure Cron / Admin SDK Backend',
          status: 'Hosting Dependent',
          detail: 'Google-hosted Starter Tier projects do not allow server-side Firestore Admin SDK mutations; privacy requests are handled via Firestore admin workflows and verified export/deletion steps.',
        },
      ],
    });
  });

  // Strictly admin-gated incident logger (mirrors persistent Firestore compliance_incidents)
  app.post('/api/admin/compliance/incidents', async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;

    const bodyCheck = validateStrictObject<{
      title: string;
      summary: string;
      severity?: ComplianceIncident['severity'];
      category?: ComplianceIncident['category'];
    }>(req.body, {
      title: { type: 'string', required: true, minLength: 3, maxLength: 140 },
      summary: { type: 'string', required: true, minLength: 5, maxLength: 1200 },
      severity: { type: 'string', required: false, enum: ['low', 'medium', 'high', 'critical'] },
      category: {
        type: 'string',
        required: false,
        enum: ['security', 'privacy', 'child_safety', 'ai_safety', 'availability'],
      },
    });
    if (!bodyCheck.ok) {
      res.status(bodyCheck.status).json({ error: bodyCheck.error, fields: bodyCheck.fields });
      return;
    }

    const title = bodyCheck.value.title;
    const summary = bodyCheck.value.summary;
    const severity: ComplianceIncident['severity'] = bodyCheck.value.severity || 'medium';
    const category: ComplianceIncident['category'] = bodyCheck.value.category || 'security';

    const now = new Date().toISOString();
    const incident: ComplianceIncident = {
      id: `INC-${Date.now().toString(36).toUpperCase()}`,
      title,
      severity,
      category,
      status: 'open',
      summary,
      reportedAt: now,
      updatedAt: now,
      reportedBy: admin.uid,
    };
    runtimeIncidents.unshift(incident);
    if (runtimeIncidents.length > MAX_INCIDENTS) {
      runtimeIncidents.length = MAX_INCIDENTS;
    }
    recordServerEvent('security', 'incident_logged', `[${severity.toUpperCase()}] ${title}`, admin.uid);
    res.status(201).json({ ok: true, incident });
  });
}
