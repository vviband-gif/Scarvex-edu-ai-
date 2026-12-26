import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bot,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  FileText,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  QrCode,
  RefreshCw,
  ScrollText,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { useStudy } from '../../context/StudyContext';
import { auth } from '../../lib/firebase';
import { getApiBaseUrl } from '../../lib/nativeBridge';
import type { NavSection } from '../../types/study';
import type {
  ConsentBasis,
  MessageTemplateRecord,
  MessagingAuditLogEntry,
  MessagingMessageRecord,
  MessagingProviderHealth,
  MessagingRole,
  MessagingUsageStats,
  OpenWaWebhookSubscription,
  ScheduledNotificationRecord,
  ScopedApiKeyMetadata,
  SourceApp,
  TemplateCategory,
  WhatsAppProviderKind,
  WhatsAppSessionSummary,
} from '../../types/messaging';

type DashboardTab =
  | 'overview'
  | 'connections'
  | 'sessions'
  | 'conversations'
  | 'ai_assistant'
  | 'templates'
  | 'webhooks'
  | 'api_config'
  | 'security'
  | 'logs'
  | 'usage';

type AiTask = 'draft' | 'faq' | 'summarize' | 'translate';
type AiAudience = 'student' | 'parent' | 'teacher' | 'class' | 'support';

const ADMIN_EMAIL = 'vviband@gmail.com';
const OPENWA_REPO = 'https://github.com/rmyndharis/OpenWA';

const DASHBOARD_TABS: Array<{
  id: DashboardTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  operatorOk?: boolean;
}> = [
  { id: 'overview', label: 'Overview', icon: Activity, operatorOk: true },
  { id: 'connections', label: 'WhatsApp Connections', icon: Link2, adminOnly: true },
  { id: 'sessions', label: 'Sessions', icon: Smartphone, operatorOk: true },
  { id: 'conversations', label: 'Conversations', icon: MessageSquare, operatorOk: true },
  { id: 'ai_assistant', label: 'AI Message Assistant', icon: Bot, operatorOk: true },
  { id: 'templates', label: 'Message Templates', icon: FileText, operatorOk: true },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook, adminOnly: true },
  { id: 'api_config', label: 'API Configuration', icon: Code2, adminOnly: true },
  { id: 'security', label: 'Security', icon: ShieldCheck, adminOnly: true },
  { id: 'logs', label: 'Logs', icon: ScrollText, adminOnly: true },
  { id: 'usage', label: 'Usage Statistics', icon: BarChart3, operatorOk: true },
];

const WEBHOOK_EVENTS = [
  'message.received',
  'message.ack',
  'message.failed',
  'session.status',
  'session.qr',
  'session.connected',
  'session.disconnected',
] as const;

const CONSENT_BASES: Array<{ value: ConsentBasis; label: string }> = [
  { value: 'explicit_opt_in', label: 'Explicit Opt-In' },
  { value: 'student_registration', label: 'Student Registration Confirmation' },
  { value: 'parent_notice', label: 'Parent / Guardian Notification' },
  { value: 'school_notification', label: 'Expected School Notification' },
  { value: 'support_reply', label: 'Customer Support Reply' },
];

const TEMPLATE_CATEGORIES: Array<{ value: TemplateCategory; label: string }> = [
  { value: 'homework_notification', label: 'Homework Notification' },
  { value: 'exam_reminder', label: 'Exam Reminder' },
  { value: 'timetable_update', label: 'Timetable Update' },
  { value: 'educational_resource', label: 'Educational Resource' },
  { value: 'class_announcement', label: 'Class Announcement' },
  { value: 'student_registration', label: 'Student Registration' },
  { value: 'parent_notification', label: 'Parent Notification' },
  { value: 'teacher_communication', label: 'Teacher Communication' },
  { value: 'school_notification', label: 'School Notification' },
  { value: 'customer_support', label: 'Customer Support' },
  { value: 'admin_broadcast', label: 'Admin Announcement' },
];

const SECTION_PRESETS: Partial<
  Record<
    NavSection,
    {
      tab: DashboardTab;
      heading: string;
      subtitle: string;
      consentBasis?: ConsentBasis;
      templateCategory?: TemplateCategory;
      audience?: AiAudience;
    }
  >
> = {
  comm_whatsapp_connect: {
    tab: 'sessions',
    heading: 'SCARVEX WhatsApp Connect',
    subtitle: 'Manage provider-switchable WhatsApp connectivity, sessions, and pairing safely.',
  },
  comm_student_notifications: {
    tab: 'conversations',
    heading: 'Student Notifications',
    subtitle: 'Send consented homework, exam, timetable, and study reminders to students.',
    consentBasis: 'student_registration',
    templateCategory: 'homework_notification',
    audience: 'student',
  },
  comm_parent_communication: {
    tab: 'conversations',
    heading: 'Parent Communication',
    subtitle: 'Share consented attendance, progress, and school updates with guardians.',
    consentBasis: 'parent_notice',
    templateCategory: 'parent_notification',
    audience: 'parent',
  },
  comm_teacher_communication: {
    tab: 'conversations',
    heading: 'Teacher Communication',
    subtitle: 'Coordinate schedules, exam updates, and faculty notices with teachers.',
    consentBasis: 'school_notification',
    templateCategory: 'teacher_communication',
    audience: 'teacher',
  },
  comm_class_announcements: {
    tab: 'conversations',
    heading: 'Class Announcements',
    subtitle: 'Share verified announcements and educational resource links with classes.',
    consentBasis: 'school_notification',
    templateCategory: 'class_announcement',
    audience: 'class',
  },
  comm_ai_assistant: {
    tab: 'ai_assistant',
    heading: 'AI Message Assistant',
    subtitle: 'Draft, translate, summarize, and prepare FAQ replies. AI never sends autonomously.',
  },
  comm_templates: {
    tab: 'templates',
    heading: 'Message Templates',
    subtitle: 'Reusable, consent-ready templates for students, parents, teachers, and support.',
  },
  comm_history: {
    tab: 'usage',
    heading: 'Communication History',
    subtitle: 'Delivery statuses, usage breakdown, and admin audit events.',
  },
  comm_settings: {
    tab: 'connections',
    heading: 'Connection Settings',
    subtitle: 'Switch between official Meta Cloud API and experimental self-hosted OpenWA v0.42.0.',
  },
  messaging_gateway: {
    tab: 'overview',
    heading: 'Universal Messaging Gateway',
    subtitle:
      'Provider-switchable WhatsApp messaging (Meta Cloud API recommended, OpenWA v0.42.0 experimental).',
  },
};

interface OverviewPayload {
  actorRole: MessagingRole;
  activeProvider: WhatsAppProviderKind;
  channels: {
    whatsapp: MessagingProviderHealth;
    metaCloud?: MessagingProviderHealth;
    openwa?: MessagingProviderHealth;
    sms: MessagingProviderHealth;
  };
  sessionsCount: number;
  defaultSession: string | null;
  templatesCount: number;
  usage: MessagingUsageStats;
  supportedWebhookEvents: string[];
  architecture: string[];
}

interface SecurityPayload {
  activeProvider?: WhatsAppProviderKind;
  env: Record<string, boolean>;
  controls: Array<{ id: string; label: string; active: boolean; detail: string }>;
}

function DeliveryStatusIcon({ status }: { status: MessagingMessageRecord['status'] }) {
  if (status === 'read') return <CheckCheck className="w-3.5 h-3.5 text-[#0A7AFF]" />;
  if (status === 'delivered') return <CheckCheck className="w-3.5 h-3.5 text-[var(--text-primary)]" />;
  if (status === 'sent') return <Check className="w-3.5 h-3.5 text-[var(--text-secondary)]" />;
  if (status === 'failed') return <AlertCircle className="w-3.5 h-3.5 text-[var(--text-primary)]" />;
  return <Clock className="w-3.5 h-3.5 text-[var(--text-muted)]" />;
}

export function MessagingGatewayView({ initialSection = 'messaging_gateway' }: { initialSection?: NavSection }) {
  const { user, isGuest } = useStudy();
  const isVerifiedAdmin = Boolean(
    user && !isGuest && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL,
  );
  const preset = SECTION_PRESETS[initialSection] ?? SECTION_PRESETS.messaging_gateway!;

  const [tab, setTab] = useState<DashboardTab>(preset.tab);
  const [actorRole, setActorRole] = useState<MessagingRole | null>(isVerifiedAdmin ? 'admin' : null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [sessions, setSessions] = useState<WhatsAppSessionSummary[]>([]);
  const [messages, setMessages] = useState<MessagingMessageRecord[]>([]);
  const [schedules, setSchedules] = useState<ScheduledNotificationRecord[]>([]);
  const [templates, setTemplates] = useState<MessageTemplateRecord[]>([]);
  const [webhooks, setWebhooks] = useState<OpenWaWebhookSubscription[]>([]);
  const [webhookSecretConfigured, setWebhookSecretConfigured] = useState(false);
  const [apiKeys, setApiKeys] = useState<ScopedApiKeyMetadata[]>([]);
  const [security, setSecurity] = useState<SecurityPayload | null>(null);
  const [logs, setLogs] = useState<MessagingAuditLogEntry[]>([]);

  // Provider switch state
  const [openWaRiskAck, setOpenWaRiskAck] = useState(false);

  // Connection config form
  const [connectUrl, setConnectUrl] = useState('');
  const [defaultSessionInput, setDefaultSessionInput] = useState('');

  // Session creation + QR modal
  const [newSessionName, setNewSessionName] = useState('');
  const [qrModal, setQrModal] = useState<{
    sessionId: string;
    available: boolean;
    qrDataUrl?: string;
    message?: string;
  } | null>(null);

  // Composer form (text or media/document)
  const [composeMode, setComposeMode] = useState<'text' | 'media'>('text');
  const [composeSession, setComposeSession] = useState('');
  const [composeRecipient, setComposeRecipient] = useState('');
  const [composeText, setComposeText] = useState('');
  const [composeMediaUrl, setComposeMediaUrl] = useState('');
  const [composeMediaType, setComposeMediaType] = useState<'document' | 'image'>('document');
  const [composeFilename, setComposeFilename] = useState('');
  const [composeConsentBasis, setComposeConsentBasis] = useState<ConsentBasis>(
    preset.consentBasis ?? 'support_reply',
  );
  const [composeConsentChecked, setComposeConsentChecked] = useState(false);
  const [composeSourceApp, setComposeSourceApp] = useState<SourceApp>('scarvex_edu_ai');
  const [composeTemplateId, setComposeTemplateId] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TemplateCategory | 'all'>('all');
  const [optOutInput, setOptOutInput] = useState('');

  // Schedule form
  const [schTitle, setSchTitle] = useState('');
  const [schDateTime, setSchDateTime] = useState('');
  const [schCategory, setSchCategory] = useState<TemplateCategory>(
    preset.templateCategory ?? 'homework_notification',
  );

  // AI Message Assistant (draft-only)
  const [aiTask, setAiTask] = useState<AiTask>('draft');
  const [aiAudience, setAiAudience] = useState<AiAudience>(preset.audience ?? 'student');
  const [aiLanguage, setAiLanguage] = useState('English');
  const [aiContext, setAiContext] = useState('');
  const [aiDraft, setAiDraft] = useState('');

  // Template creation
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<TemplateCategory>('homework_notification');
  const [tplScope, setTplScope] = useState<'all' | 'scarvex_labs' | 'scarvex_edu_ai'>('scarvex_edu_ai');
  const [tplBody, setTplBody] = useState('');

  // Webhook creation
  const [whSessionId, setWhSessionId] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>([
    'message.received',
    'message.ack',
    'session.status',
    'session.qr',
  ]);

  // Scoped API Key creation
  const [keyName, setKeyName] = useState('');
  const [keyRole, setKeyRole] = useState<MessagingRole>('operator');
  const [keySessions, setKeySessions] = useState('');
  const [keyChats, setKeyChats] = useState('');
  const [oneTimeKey, setOneTimeKey] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<
    'all' | 'security' | 'webhook' | 'session' | 'message_send' | 'consent' | 'ai_draft' | 'privacy'
  >('all');

  useEffect(() => {
    const nextPreset = SECTION_PRESETS[initialSection] ?? SECTION_PRESETS.messaging_gateway!;
    if (initialSection === 'comm_history' && isVerifiedAdmin) {
      setTab('logs');
    } else {
      setTab(nextPreset.tab);
    }
    if (nextPreset.consentBasis) setComposeConsentBasis(nextPreset.consentBasis);
    if (nextPreset.templateCategory) setSchCategory(nextPreset.templateCategory);
    if (nextPreset.audience) setAiAudience(nextPreset.audience);
    setError(null);
    setNotice(null);
  }, [initialSection, isVerifiedAdmin]);

  const apiFetch = useCallback(async (path: string, init?: RequestInit) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Sign in with an authorized account to access SCARVEX Communication Hub.');
    const base = getApiBaseUrl();
    const resp = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers || {}),
      },
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data };
  }, []);

  const loadAll = useCallback(async () => {
    if (!user || isGuest || !auth.currentUser) {
      setActorRole(null);
      return;
    }
    setLoading(true);
    setError(null);
    setAccessDeniedMessage(null);
    try {
      const ovRes = await apiFetch('/api/v1/messaging/overview');
      if (ovRes.status === 401 || ovRes.status === 403) {
        setActorRole(null);
        setAccessDeniedMessage(
          ovRes.data?.error ||
            'Your account does not have an assigned messaging role. Ask an administrator to add your email to MESSAGING_OPERATOR_EMAILS or MESSAGING_VIEWER_EMAILS.',
        );
        return;
      }
      if (!ovRes.ok) {
        setError(ovRes.data?.error || 'Failed to load SCARVEX Communication Hub overview.');
        return;
      }

      const ov = ovRes.data as OverviewPayload;
      setOverview(ov);
      setActorRole(ov.actorRole);
      if (ov.defaultSession) {
        setComposeSession((prev) => prev || ov.defaultSession || '');
        setWhSessionId((prev) => prev || ov.defaultSession || '');
        setDefaultSessionInput((prev) => prev || ov.defaultSession || '');
      }

      const canOperate = ov.actorRole === 'admin' || ov.actorRole === 'operator';
      const isAdmin = ov.actorRole === 'admin';

      const [sesRes, tplRes, convRes, schRes, whRes, keyRes, secRes, logRes] = await Promise.all([
        apiFetch('/api/v1/messaging/sessions'),
        apiFetch('/api/v1/messaging/templates'),
        canOperate ? apiFetch('/api/v1/messaging/conversations') : Promise.resolve(null),
        canOperate ? apiFetch('/api/v1/messaging/schedules') : Promise.resolve(null),
        isAdmin ? apiFetch('/api/v1/messaging/webhooks') : Promise.resolve(null),
        isAdmin ? apiFetch('/api/v1/messaging/api-keys') : Promise.resolve(null),
        isAdmin ? apiFetch('/api/v1/messaging/security') : Promise.resolve(null),
        isAdmin ? apiFetch('/api/v1/messaging/logs') : Promise.resolve(null),
      ]);

      if (sesRes.ok) {
        const list = Array.isArray(sesRes.data?.sessions)
          ? (sesRes.data.sessions as WhatsAppSessionSummary[])
          : [];
        setSessions(list);
        if (list[0]?.id) {
          setComposeSession((prev) => prev || list[0].id);
          setWhSessionId((prev) => prev || list[0].id);
        }
      }
      if (tplRes.ok) setTemplates(Array.isArray(tplRes.data?.templates) ? tplRes.data.templates : []);
      if (convRes?.ok) setMessages(Array.isArray(convRes.data?.messages) ? convRes.data.messages : []);
      if (schRes?.ok) setSchedules(Array.isArray(schRes.data?.schedules) ? schRes.data.schedules : []);
      if (whRes?.ok) {
        setWebhooks(Array.isArray(whRes.data?.webhooks) ? whRes.data.webhooks : []);
        setWebhookSecretConfigured(Boolean(whRes.data?.webhookSecretConfigured));
      }
      if (keyRes?.ok) setApiKeys(Array.isArray(keyRes.data?.keys) ? keyRes.data.keys : []);
      if (secRes?.ok) setSecurity(secRes.data as SecurityPayload);
      if (logRes?.ok) setLogs(Array.isArray(logRes.data?.logs) ? logRes.data.logs : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach SCARVEX Communication Hub.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isGuest, user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const webhookOrigin = getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  const openWaWebhookUrl = `${webhookOrigin}/api/v1/messaging/webhooks/openwa`;
  const metaWebhookUrl = `${webhookOrigin}/api/v1/messaging/webhooks/meta`;

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setNotice(`${label} copied to clipboard.`);
  };

  const handleSwitchProvider = async (provider: WhatsAppProviderKind) => {
    setBusy(`provider:${provider}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/provider', {
        method: 'PATCH',
        body: JSON.stringify({
          provider,
          ...(provider === 'openwa' ? { acknowledgeUnofficialRisk: openWaRiskAck } : {}),
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Could not switch active WhatsApp provider.');
      } else {
        setNotice(
          provider === 'meta_cloud'
            ? 'Active WhatsApp provider set to official Meta WhatsApp Business Cloud API.'
            : provider === 'openwa'
              ? 'Active WhatsApp provider set to OpenWA v0.42.0 (experimental self-hosted).'
              : 'Active WhatsApp provider paused.',
        );
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleConnectProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('connect');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/connect', {
        method: 'POST',
        body: JSON.stringify({
          apiUrl: connectUrl.trim(),
          defaultSession: defaultSessionInput.trim(),
          ...(openWaRiskAck ? { acknowledgeUnofficialRisk: true } : {}),
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || res.data?.health?.statusMessage || 'OpenWA connection check failed.');
      } else {
        setNotice(res.data?.health?.statusMessage || 'OpenWA gateway connection updated.');
      }
      await loadAll();
    } finally {
      setBusy(null);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionName.trim()) return;
    setBusy('create_session');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/sessions', {
        method: 'POST',
        body: JSON.stringify({ name: newSessionName.trim() }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Could not create WhatsApp session.');
      } else {
        setNewSessionName('');
        setNotice(`Session "${res.data?.session?.name || newSessionName}" created in OpenWA.`);
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleSessionAction = async (
    sessionId: string,
    action: 'start' | 'stop' | 'restart' | 'logout' | 'delete',
  ) => {
    setBusy(`${action}:${sessionId}`);
    setError(null);
    setNotice(null);
    try {
      const res =
        action === 'delete'
          ? await apiFetch(`/api/v1/messaging/sessions/${encodeURIComponent(sessionId)}`, {
              method: 'DELETE',
            })
          : await apiFetch(`/api/v1/messaging/sessions/${encodeURIComponent(sessionId)}/${action}`, {
              method: 'POST',
            });
      if (!res.ok) {
        setError(res.data?.error || `Failed to ${action} session "${sessionId}".`);
      } else {
        setNotice(`Session "${sessionId}" ${action} completed.`);
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleFetchQr = async (sessionId: string) => {
    setBusy(`qr:${sessionId}`);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/messaging/sessions/${encodeURIComponent(sessionId)}/qr`);
      if (!res.ok) {
        setError(res.data?.error || 'Unable to retrieve QR code.');
        return;
      }
      setQrModal({
        sessionId,
        available: Boolean(res.data?.available),
        qrDataUrl: typeof res.data?.qrDataUrl === 'string' ? res.data.qrDataUrl : undefined,
        message: res.data?.message,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('send');
    setError(null);
    setNotice(null);
    try {
      const endpoint =
        composeMode === 'media' ? '/api/v1/messaging/messages/send-media' : '/api/v1/messaging/messages/send';
      const payload =
        composeMode === 'media'
          ? {
              sessionId: composeSession.trim(),
              recipient: composeRecipient.trim(),
              mediaUrl: composeMediaUrl.trim(),
              mediaType: composeMediaType,
              ...(composeFilename.trim() ? { filename: composeFilename.trim() } : {}),
              ...(composeText.trim() ? { caption: composeText.trim() } : {}),
              consentBasis: composeConsentBasis,
              consentConfirmed: composeConsentChecked,
              sourceApp: composeSourceApp,
            }
          : {
              channel: 'whatsapp',
              sessionId: composeSession.trim(),
              recipient: composeRecipient.trim(),
              text: composeText.trim(),
              consentBasis: composeConsentBasis,
              consentConfirmed: composeConsentChecked,
              sourceApp: composeSourceApp,
              ...(composeTemplateId ? { templateId: composeTemplateId } : {}),
            };
      const res = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (!res.ok) {
        setError(res.data?.error || 'WhatsApp message was not sent.');
      } else {
        setNotice(
          composeMode === 'media'
            ? 'Consented media/document dispatched via active WhatsApp provider.'
            : 'Consented WhatsApp message dispatched via active WhatsApp provider.',
        );
        setComposeText('');
        setComposeMediaUrl('');
        setComposeFilename('');
        setComposeTemplateId('');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleScheduleNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('schedule');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/schedules', {
        method: 'POST',
        body: JSON.stringify({
          title: schTitle.trim(),
          sessionId: composeSession.trim() || 'scarvex-main',
          recipient: composeRecipient.trim(),
          category: schCategory,
          body: composeText.trim(),
          scheduledForIso: new Date(schDateTime).toISOString(),
          consentBasis: composeConsentBasis,
          consentConfirmed: composeConsentChecked,
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Could not queue scheduled notification.');
      } else {
        setSchTitle('');
        setSchDateTime('');
        setNotice('Notification queued for human review (never auto-sends without authorization).');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleAiDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('ai_draft');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/ai/draft', {
        method: 'POST',
        body: JSON.stringify({
          task: aiTask,
          audience: aiAudience,
          language: aiLanguage.trim() || 'English',
          context: aiContext.trim(),
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Unable to generate AI message draft.');
      } else {
        setAiDraft(String(res.data?.draft || ''));
        setNotice('Draft generated. Review carefully and confirm consent before sending.');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleOptOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!optOutInput.trim()) return;
    setBusy('opt_out');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/consent/opt-out', {
        method: 'POST',
        body: JSON.stringify({ recipient: optOutInput.trim() }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Could not record opt-out suppression.');
      } else {
        setOptOutInput('');
        setNotice('Recipient added to opt-out suppression list.');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleEraseContact = async (chatIdHash: string) => {
    setBusy(`erase:${chatIdHash}`);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/messaging/contacts/${encodeURIComponent(chatIdHash)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setError(res.data?.error || 'Could not erase contact history.');
      } else {
        setNotice(
          `Contact history erased (${res.data?.deletedMessages ?? 0} messages, ${res.data?.deletedSchedules ?? 0} schedules).`,
        );
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('tpl_create');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/templates', {
        method: 'POST',
        body: JSON.stringify({
          name: tplName.trim(),
          category: tplCategory,
          channel: 'whatsapp',
          appScope: tplScope,
          body: tplBody.trim(),
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Unable to save template.');
      } else {
        setTplName('');
        setTplBody('');
        setNotice('Message template saved.');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRegisterWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('wh_create');
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch('/api/v1/messaging/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: whSessionId.trim(),
          url: whUrl.trim() || openWaWebhookUrl,
          events: whEvents,
          retryCount: 3,
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Unable to register OpenWA webhook.');
      } else {
        setNotice('OpenWA webhook subscription registered.');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('key_create');
    setError(null);
    setNotice(null);
    setOneTimeKey(null);
    try {
      const res = await apiFetch('/api/v1/messaging/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: keyName.trim(),
          role: keyRole,
          allowedSessions: keySessions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          allowedChats: keyChats
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      if (!res.ok) {
        setError(res.data?.error || 'Unable to create scoped API key.');
      } else {
        setKeyName('');
        setKeySessions('');
        setKeyChats('');
        if (res.data?.oneTimeKey) setOneTimeKey(String(res.data.oneTimeKey));
        setNotice('Scoped OpenWA API key created.');
        await loadAll();
      }
    } finally {
      setBusy(null);
    }
  };

  if (!user || isGuest || (!loading && !actorRole && accessDeniedMessage)) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
          <Lock className="w-8 h-8 mx-auto text-[var(--text-primary)]" />
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">
            SCARVEX Communication Hub
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
            {accessDeniedMessage ||
              'Sign in with a verified administrator or authorized teacher/operator account to access WhatsApp messaging tools.'}
          </p>
        </div>
      </div>
    );
  }

  const effectiveAdmin = actorRole === 'admin' || isVerifiedAdmin;
  const canOperate = actorRole === 'admin' || actorRole === 'operator';
  const activeProvider = overview?.activeProvider ?? 'none';
  const wa = overview?.channels.whatsapp;
  const metaHealth = overview?.channels.metaCloud;
  const openWaHealth = overview?.channels.openwa;
  const sms = overview?.channels.sms;
  const usage = overview?.usage;
  const filteredLogs = logs.filter((l) => logFilter === 'all' || l.category === logFilter);
  const filteredTemplates = templates.filter(
    (t) => categoryFilter === 'all' || t.category === categoryFilter,
  );
  const visibleTabs = DASHBOARD_TABS.filter((t) => (!t.adminOnly ? true : effectiveAdmin));
  const currentTabRequiresAdmin = Boolean(DASHBOARD_TABS.find((t) => t.id === tab)?.adminOnly);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 text-[var(--text-primary)]">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
            <span>SCARVEX EDU AI</span>
            <span>•</span>
            <span>SCARVEX LABS</span>
            <span>•</span>
            <span>{activeProvider === 'meta_cloud' ? 'Meta Cloud API' : activeProvider === 'openwa' ? 'OpenWA v0.42.0 (Experimental)' : 'Provider Unconfigured'}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{preset.heading}</h1>
          <p className="text-sm text-[var(--text-secondary)]">{preset.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono">
            {wa?.connected
              ? `${activeProvider === 'meta_cloud' ? 'META' : 'OPENWA'}: CONNECTED`
              : 'WHATSAPP: DISCONNECTED'}
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-xs font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav
        aria-label="SCARVEX Communication Hub Sections"
        className="flex flex-wrap gap-1.5 pb-1 border-b border-[var(--border-hairline)]"
      >
        {visibleTabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError(null);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                active
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                  : 'bg-transparent text-[var(--text-secondary)] border-transparent hover:border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Alerts */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0A7AFF]" />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {currentTabRequiresAdmin && !effectiveAdmin && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)] space-y-2">
          <Lock className="w-6 h-6 mx-auto text-[var(--text-primary)]" />
          <p className="font-semibold text-[var(--text-primary)]">Administrator Access Required</p>
          <p>
            Provider credentials, QR pairing codes, webhooks, API keys, and audit logs are restricted to
            verified administrators.
          </p>
        </div>
      )}

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <section className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Active Provider',
                value:
                  activeProvider === 'meta_cloud'
                    ? 'Meta Cloud API'
                    : activeProvider === 'openwa'
                      ? 'OpenWA v0.42.0'
                      : 'Not Selected',
                sub:
                  activeProvider === 'meta_cloud'
                    ? 'Official API (Recommended)'
                    : activeProvider === 'openwa'
                      ? 'Experimental self-hosted'
                      : 'Configure server env vars',
              },
              {
                label: 'Carrier SMS Adapter',
                value: sms?.configured ? 'Configured' : 'Not Configured',
                sub: 'WhatsApp providers do not send SMS',
              },
              {
                label: 'Active Sessions',
                value: String(overview?.sessionsCount ?? 0),
                sub: 'Multi-session OpenWA / Cloud API',
              },
              {
                label: 'Message Templates',
                value: String(overview?.templatesCount ?? templates.length),
                sub: `${usage?.outboundWhatsAppCount ?? 0} sent • ${usage?.scheduledCount ?? schedules.length} queued`,
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-1"
              >
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">{card.label}</p>
                <p className="text-lg font-semibold font-mono">{card.value}</p>
                <p className="text-xs text-[var(--text-secondary)]">{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
              <h2 className="text-sm font-semibold">SCARVEX Messaging Architecture</h2>
              <div className="space-y-2">
                {(
                  overview?.architecture || [
                    'SCARVEX LABS (https://scarvexlabs.ai.studio/)',
                    'SCARVEX EDU AI (https://scarvexeduai.ai.studio/)',
                    'SCARVEX Communication Hub / Messaging Dashboard (RBAC)',
                    'Secure SCARVEX Backend (API keys + HMAC + Rate Limit + Consent Gate)',
                    'Provider Switch: Meta WhatsApp Cloud API (Recommended) | OpenWA v0.42.0 (Experimental)',
                    'WhatsApp',
                  ]
                ).map((step, i) => (
                  <div key={step} className="flex items-center gap-3 text-xs">
                    <span className="w-6 h-6 rounded border border-[var(--border-hairline)] flex items-center justify-center font-mono text-[11px] shrink-0">
                      {i + 1}
                    </span>
                    <span className="text-[var(--text-primary)]">{step}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Provider Policy &amp; SMS Clarification</h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                For production school, student, and parent communication, prefer the{' '}
                <strong>official Meta WhatsApp Business Cloud API</strong>.{' '}
                <a href={OPENWA_REPO} target="_blank" rel="noreferrer" className="text-[#0A7AFF] underline">
                  rmyndharis/OpenWA
                </a>{' '}
                (v0.42.0) uses unofficial WhatsApp Web client integrations and is strictly opt-in
                (experimental) after reviewing applicable terms and risks.
              </p>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Neither Meta Cloud API nor OpenWA sends <strong>carrier SMS</strong>. Every message in
                SCARVEX is strictly labeled <strong>WhatsApp</strong>, and a separate SMS adapter slot is
                preserved for future carrier integration.
              </p>
              <div className="pt-2 border-t border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
                <strong>Self-Hosted Note:</strong> Google AI Studio / Cloud Run cannot maintain
                persistent OpenWA browser sessions. Deploy{' '}
                <span className="font-mono">openwa-gateway/docker-compose.yml</span> on an external Linux
                VPS (2+ vCPU, 4+ GB RAM).
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. WHATSAPP CONNECTIONS (Admin-only Provider Switch + OpenWA Probe) */}
      {tab === 'connections' && effectiveAdmin && (
        <section className="space-y-4">
          {/* Provider Switcher */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Provider-Switchable WhatsApp Engine</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Switch between the official Meta WhatsApp Business Cloud API (recommended for production)
                and experimental self-hosted OpenWA v0.42.0.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div
                className={`rounded-lg border p-4 space-y-3 ${
                  activeProvider === 'meta_cloud'
                    ? 'border-[#0A7AFF] bg-[var(--bg-canvas)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">Meta WhatsApp Business Cloud API</p>
                    <p className="text-[11px] text-[#0A7AFF]">Recommended for Production Schools</p>
                  </div>
                  <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[10px] font-mono">
                    {activeProvider === 'meta_cloud' ? 'ACTIVE' : 'OFFICIAL'}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)]">
                  Status: <span className="font-mono">{metaHealth?.statusMessage || 'Ready for Credentials'}</span>
                </p>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleSwitchProvider('meta_cloud')}
                  className="px-3 py-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
                >
                  {activeProvider === 'meta_cloud' ? 'Active Provider' : 'Use Meta Cloud API'}
                </button>
              </div>

              <div
                className={`rounded-lg border p-4 space-y-3 ${
                  activeProvider === 'openwa'
                    ? 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">OpenWA v0.42.0 (Self-Hosted)</p>
                    <p className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Experimental • Unofficial Client
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[10px] font-mono">
                    {activeProvider === 'openwa' ? 'ACTIVE' : 'OPT-IN'}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)]">
                  Status: <span className="font-mono">{openWaHealth?.statusMessage || 'Disabled pending acknowledgement'}</span>
                </p>
                <label className="flex items-start gap-2 cursor-pointer text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={openWaRiskAck}
                    onChange={(e) => setOpenWaRiskAck(e.target.checked)}
                    className="mt-0.5 accent-[#0A7AFF]"
                  />
                  <span>
                    I acknowledge OpenWA uses unofficial WhatsApp Web automation, carries account
                    restriction risk, and is enabled for experimental/controlled use only.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={busy !== null || (!openWaRiskAck && !openWaHealth?.enabled)}
                  onClick={() => void handleSwitchProvider('openwa')}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] text-[var(--text-primary)] font-semibold disabled:opacity-50"
                >
                  {activeProvider === 'openwa' ? 'Active Provider' : 'Enable OpenWA (Experimental)'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleConnectProbe}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
            >
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">OpenWA v0.42.0 Backend Endpoint Probe</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tests live connectivity to your deployed OpenWA HTTPS API.{' '}
                  <span className="font-mono">OPENWA_API_KEY</span> stays strictly in server environment
                  variables.
                </p>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--text-secondary)]">OpenWA HTTPS Base URL</span>
                <input
                  type="url"
                  value={connectUrl}
                  onChange={(e) => setConnectUrl(e.target.value)}
                  placeholder="https://wa-gateway.yourdomain.com"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-mono"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--text-secondary)]">Default Session ID (optional)</span>
                <input
                  type="text"
                  value={defaultSessionInput}
                  onChange={(e) => setDefaultSessionInput(e.target.value)}
                  placeholder="scarvex-main"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-mono"
                />
              </label>
              <button
                type="submit"
                disabled={busy === 'connect'}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold disabled:opacity-50"
              >
                {busy === 'connect' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Probe &amp; Save Endpoint</span>
              </button>
            </form>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3 text-xs">
              <h2 className="text-sm font-semibold">Live Connection Diagnostics</h2>
              <dl className="space-y-2">
                <div className="flex justify-between py-1.5 border-b border-[var(--border-hairline)]">
                  <dt className="text-[var(--text-muted)]">Active Provider</dt>
                  <dd className="font-mono">{activeProvider}</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--border-hairline)]">
                  <dt className="text-[var(--text-muted)]">OpenWA Engine</dt>
                  <dd className="font-mono">rmyndharis/OpenWA (v0.42.0)</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--border-hairline)]">
                  <dt className="text-[var(--text-muted)]">OpenWA Host</dt>
                  <dd className="font-mono">{openWaHealth?.endpointHost || 'Not set'}</dd>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[var(--border-hairline)]">
                  <dt className="text-[var(--text-muted)]">Meta Webhook Secret</dt>
                  <dd className="font-mono">
                    {security?.env?.META_WA_APP_SECRET ? 'Configured' : 'Missing'}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-[var(--text-muted)]">OpenWA Webhook Secret</dt>
                  <dd className="font-mono">
                    {openWaHealth?.webhookSecretConfigured ? 'Configured (16+ chars)' : 'Missing'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      )}

      {/* 3. SESSIONS & QR */}
      {tab === 'sessions' && (
        <section className="space-y-4">
          {effectiveAdmin && (
            <form
              onSubmit={handleCreateSession}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col sm:flex-row gap-3 sm:items-end"
            >
              <label className="flex-1 space-y-1 text-xs">
                <span className="text-[var(--text-secondary)]">Create New OpenWA WhatsApp Session</span>
                <input
                  type="text"
                  required
                  pattern="[a-zA-Z0-9_-]{2,64}"
                  value={newSessionName}
                  onChange={(e) => setNewSessionName(e.target.value)}
                  placeholder="e.g., scarvex-edu-notices"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-mono"
                />
              </label>
              <button
                type="submit"
                disabled={busy === 'create_session' || !openWaHealth?.connected}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Session</span>
              </button>
            </form>
          )}

          {sessions.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-secondary)] space-y-1">
              <p className="font-medium text-[var(--text-primary)]">
                {activeProvider === 'meta_cloud'
                  ? 'Meta WhatsApp Cloud API does not require QR pairing sessions.'
                  : openWaHealth?.connected
                    ? 'No OpenWA WhatsApp sessions exist yet.'
                    : openWaHealth?.enabled
                      ? 'OpenWA Gateway: Ready for Backend Connection. Deploy openwa-gateway/docker-compose.yml and configure OPENWA_API_URL + OPENWA_API_KEY.'
                      : 'OpenWA is disabled until an administrator acknowledges experimental unofficial-client risk in Connection Settings.'}
              </p>
              <p>
                {activeProvider === 'meta_cloud'
                  ? 'Configure META_WA_PHONE_NUMBER_ID and META_WA_ACCESS_TOKEN on the server to start sending via the official API.'
                  : 'QR pairing codes are strictly admin-only and never cached or exposed publicly.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{s.name}</p>
                      <p className="text-[11px] font-mono text-[var(--text-muted)]">{s.id}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[10px] uppercase font-mono">
                      {s.status}
                    </span>
                  </div>
                  {s.phoneNumberMasked && (
                    <p className="text-xs font-mono text-[var(--text-secondary)]">{s.phoneNumberMasked}</p>
                  )}
                  {effectiveAdmin && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border-hairline)]">
                      <button
                        type="button"
                        onClick={() => void handleFetchQr(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        <QrCode className="w-3 h-3" /> QR
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSessionAction(s.id, 'start')}
                        className="px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSessionAction(s.id, 'restart')}
                        className="px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        Restart
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSessionAction(s.id, 'stop')}
                        className="px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        Stop
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSessionAction(s.id, 'logout')}
                        className="px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        Logout
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSessionAction(s.id, 'delete')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--border-hairline)] text-[11px] hover:border-[var(--border-strong)]"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {qrModal && effectiveAdmin && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-sm rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Pair Session: {qrModal.sessionId}</h3>
                  <button type="button" onClick={() => setQrModal(null)} aria-label="Close QR modal">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {qrModal.available && qrModal.qrDataUrl ? (
                  <div className="space-y-2 text-center">
                    <img
                      src={qrModal.qrDataUrl}
                      alt={`WhatsApp QR code for ${qrModal.sessionId}`}
                      className="w-56 h-56 mx-auto rounded-lg bg-white p-2"
                    />
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Scan via WhatsApp Mobile → Linked Devices → Link a Device. Never share this QR
                      publicly.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {qrModal.message || 'QR code not available.'}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFetchQr(qrModal.sessionId)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] text-xs"
                  >
                    Refresh QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrModal(null)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-medium"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. CONVERSATIONS, MEDIA SEND & SCHEDULING */}
      {tab === 'conversations' && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-4">
            {canOperate ? (
              <>
                <form
                  onSubmit={handleSendMessage}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Send WhatsApp Message</h2>
                    <span className="text-[10px] font-mono border border-[var(--border-hairline)] px-2 py-0.5 rounded">
                      WHATSAPP ONLY
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setComposeMode('text')}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
                        composeMode === 'text'
                          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      Text Notice
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposeMode('media')}
                      className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
                        composeMode === 'media'
                          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Paperclip className="w-3 h-3" /> Resource / Media
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={composeSession}
                    onChange={(e) => setComposeSession(e.target.value)}
                    placeholder="Session ID (e.g., scarvex-main)"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={composeRecipient}
                    onChange={(e) => setComposeRecipient(e.target.value)}
                    placeholder="Recipient digits or JID (919876543210)"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={composeSourceApp}
                      onChange={(e) => setComposeSourceApp(e.target.value as SourceApp)}
                      className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                    >
                      <option value="scarvex_edu_ai">SCARVEX EDU AI</option>
                      <option value="scarvex_labs">SCARVEX LABS</option>
                      <option value="scarvex_gateway">Gateway Admin</option>
                    </select>
                    <select
                      value={composeConsentBasis}
                      onChange={(e) => setComposeConsentBasis(e.target.value as ConsentBasis)}
                      className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                    >
                      {CONSENT_BASES.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {composeMode === 'media' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={composeMediaType}
                          onChange={(e) => setComposeMediaType(e.target.value as 'document' | 'image')}
                          className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                        >
                          <option value="document">Document (PDF/Sheet)</option>
                          <option value="image">Image</option>
                        </select>
                        <input
                          type="text"
                          value={composeFilename}
                          onChange={(e) => setComposeFilename(e.target.value)}
                          placeholder="Filename (optional)"
                          className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                        />
                      </div>
                      <input
                        type="url"
                        required
                        value={composeMediaUrl}
                        onChange={(e) => setComposeMediaUrl(e.target.value)}
                        placeholder="https://example.edu/worksheet.pdf"
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                      />
                    </div>
                  )}
                  <textarea
                    rows={4}
                    required={composeMode === 'text'}
                    maxLength={2000}
                    value={composeText}
                    onChange={(e) => setComposeText(e.target.value)}
                    placeholder={
                      composeMode === 'media'
                        ? 'Optional caption for this resource...'
                        : 'Write a concise, consenting WhatsApp message...'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                  />
                  <label className="flex items-start gap-2 cursor-pointer text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={composeConsentChecked}
                      onChange={(e) => setComposeConsentChecked(e.target.checked)}
                      className="mt-0.5 accent-[#0A7AFF]"
                    />
                    <span>I confirm the recipient has consented or reasonably expects this communication.</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busy === 'send' || !composeConsentChecked}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
                  >
                    {busy === 'send' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Dispatch WhatsApp Message</span>
                  </button>
                </form>

                {/* Schedule notification (review queue — never auto-sends without authorization) */}
                <form
                  onSubmit={handleScheduleNotification}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2.5 text-xs"
                >
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[#0A7AFF]" /> Queue Scheduled Notification
                  </h3>
                  <input
                    type="text"
                    required
                    value={schTitle}
                    onChange={(e) => setSchTitle(e.target.value)}
                    placeholder="Title (e.g., Grade 10 Physics Quiz Reminder)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={schCategory}
                      onChange={(e) => setSchCategory(e.target.value as TemplateCategory)}
                      className="px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                    >
                      {TEMPLATE_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="datetime-local"
                      required
                      value={schDateTime}
                      onChange={(e) => setSchDateTime(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy === 'schedule' || !composeRecipient.trim() || !composeText.trim()}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    Queue Current Draft for Review
                  </button>
                </form>

                <form
                  onSubmit={handleOptOut}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2 text-xs"
                >
                  <h3 className="text-xs font-semibold">Suppress Opted-Out Recipient</h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={optOutInput}
                      onChange={(e) => setOptOutInput(e.target.value)}
                      placeholder="919876543210"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                    />
                    <button
                      type="submit"
                      disabled={busy === 'opt_out'}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    >
                      Suppress
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
                Viewer accounts have read-only access to templates and usage metrics. Sending requires an
                Operator or Admin role.
              </div>
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
              <h2 className="text-sm font-semibold">Recent WhatsApp Activity ({messages.length})</h2>
              {messages.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-8 text-center">
                  No WhatsApp messages recorded in this runtime yet. Inbound messages arrive via
                  HMAC-verified webhooks.
                </p>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px]">
                          {m.direction === 'inbound' ? 'IN' : 'OUT'} • {m.chatIdMasked} • {m.sessionId}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] uppercase font-mono text-[var(--text-muted)]">
                            <DeliveryStatusIcon status={m.status} />
                            {m.status}
                          </span>
                          {effectiveAdmin && (
                            <button
                              type="button"
                              title="Erase contact history (privacy request)"
                              onClick={() => void handleEraseContact(m.chatIdHash)}
                              disabled={busy === `erase:${m.chatIdHash}`}
                              className="p-1 rounded hover:border-[var(--border-strong)] border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[var(--text-primary)] whitespace-pre-wrap">{m.body}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {m.sourceApp} • {m.channel.toUpperCase()} • {new Date(m.timestamp).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canOperate && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2 text-xs">
                <h3 className="text-sm font-semibold">Scheduled Queue ({schedules.length})</h3>
                {schedules.length === 0 ? (
                  <p className="text-[var(--text-secondary)]">No scheduled notifications queued.</p>
                ) : (
                  <div className="space-y-2">
                    {schedules.map((sch) => (
                      <div
                        key={sch.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                      >
                        <div className="space-y-0.5">
                          <p className="font-medium">{sch.title}</p>
                          <p className="text-[10px] font-mono text-[var(--text-muted)]">
                            {sch.recipientMasked} • {sch.category.replace(/_/g, ' ')} •{' '}
                            {new Date(sch.scheduledForIso).toLocaleString()} • {sch.status}
                          </p>
                        </div>
                        {sch.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/v1/messaging/schedules/${encodeURIComponent(sch.id)}`, {
                                method: 'DELETE',
                              });
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[11px] shrink-0"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 5. AI MESSAGE ASSISTANT (Draft-Only — NEVER sends autonomously) */}
      {tab === 'ai_assistant' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <form
            onSubmit={handleAiDraft}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-[#0A7AFF]" /> SCARVEX AI Message Assistant
                </h2>
                <p className="text-[var(--text-secondary)]">
                  Draft educational notices, suggest FAQ replies, summarize threads, or translate messages.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[10px] font-mono shrink-0">
                DRAFT ONLY
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={aiTask}
                onChange={(e) => setAiTask(e.target.value as AiTask)}
                className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              >
                <option value="draft">Draft Notification</option>
                <option value="faq">FAQ Reply Suggestion</option>
                <option value="summarize">Summarize Thread</option>
                <option value="translate">Translate Message</option>
              </select>
              <select
                value={aiAudience}
                onChange={(e) => setAiAudience(e.target.value as AiAudience)}
                className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              >
                <option value="student">Student</option>
                <option value="parent">Parent / Guardian</option>
                <option value="teacher">Teacher</option>
                <option value="class">Entire Class</option>
                <option value="support">Support Inquiry</option>
              </select>
              <input
                type="text"
                value={aiLanguage}
                onChange={(e) => setAiLanguage(e.target.value)}
                placeholder="Language (e.g., Hindi, Spanish)"
                className="px-2.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              />
            </div>
            <textarea
              rows={5}
              required
              minLength={5}
              maxLength={2000}
              value={aiContext}
              onChange={(e) => setAiContext(e.target.value)}
              placeholder="Describe the notice, homework deadline, exam timetable change, or paste a thread to summarize/translate..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
            />
            <button
              type="submit"
              disabled={busy === 'ai_draft' || !canOperate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
            >
              {busy === 'ai_draft' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Generate Draft</span>
            </button>
          </form>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="text-sm font-semibold">Reviewed Draft Output</h2>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 min-h-[160px] whitespace-pre-wrap text-[var(--text-primary)]">
              {aiDraft || 'Generated drafts will appear here. AI never sends messages autonomously.'}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Every draft requires human review, consent confirmation, and explicit authorization before
              dispatching via WhatsApp.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!aiDraft}
                onClick={() => {
                  setComposeText(aiDraft);
                  setComposeMode('text');
                  setTab('conversations');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#0A7AFF] text-white font-semibold disabled:opacity-50"
              >
                Send to Composer
              </button>
              <button
                type="button"
                disabled={!aiDraft}
                onClick={() => copyText(aiDraft, 'Draft')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] disabled:opacity-50"
              >
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 6. MESSAGE TEMPLATES */}
      {tab === 'templates' && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                categoryFilter === 'all'
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              all
            </button>
            {TEMPLATE_CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setCategoryFilter(c.value)}
                className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                  categoryFilter === c.value
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{tpl.name}</p>
                    <p className="text-[10px] uppercase font-mono text-[var(--text-muted)]">
                      {tpl.category.replace(/_/g, ' ')} • {tpl.channel} • {tpl.appScope}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setComposeText(tpl.body);
                      setComposeTemplateId(tpl.id);
                      setComposeMode('text');
                      setTab('conversations');
                    }}
                    className="px-2.5 py-1 rounded border border-[var(--border-hairline)] hover:border-[var(--border-strong)] text-[11px]"
                  >
                    Use
                  </button>
                </div>
                <p className="text-[var(--text-secondary)] bg-[var(--bg-canvas)] rounded-lg p-2.5 border border-[var(--border-hairline)] whitespace-pre-wrap">
                  {tpl.body}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  Variables: {tpl.variables.length ? tpl.variables.map((v) => `{{${v}}}`).join(', ') : 'none'}{' '}
                  • Used {tpl.usageCount}x
                </p>
              </div>
            ))}
          </div>

          {effectiveAdmin && (
            <form
              onSubmit={handleCreateTemplate}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs"
            >
              <h2 className="text-sm font-semibold">Create Custom Template</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Template name"
                  className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                />
                <select
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value as TemplateCategory)}
                  className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  {TEMPLATE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  value={tplScope}
                  onChange={(e) =>
                    setTplScope(e.target.value as 'all' | 'scarvex_labs' | 'scarvex_edu_ai')
                  }
                  className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  <option value="scarvex_edu_ai">SCARVEX EDU AI</option>
                  <option value="scarvex_labs">SCARVEX LABS</option>
                  <option value="all">All Apps</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="Hello {{name}}, ..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              />
              <button
                type="submit"
                disabled={busy === 'tpl_create'}
                className="px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
              >
                Save Template
              </button>
            </form>
          )}
        </section>
      )}

      {/* 7. WEBHOOKS (Admin-only) */}
      {tab === 'webhooks' && effectiveAdmin && (
        <section className="space-y-4 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h2 className="text-sm font-semibold">HMAC-SHA256 Webhook Receivers</h2>
            <div className="space-y-2">
              <p className="text-[11px] font-medium">Meta WhatsApp Cloud API (Official)</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-mono break-all">
                  {metaWebhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(metaWebhookUrl, 'Meta Webhook URL')}
                  className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] hover:border-[var(--border-strong)] inline-flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-medium">OpenWA v0.42.0 (Experimental Self-Hosted)</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-mono break-all">
                  {openWaWebhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(openWaWebhookUrl, 'OpenWA Webhook URL')}
                  className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] hover:border-[var(--border-strong)] inline-flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
            </div>
            <p className="text-[var(--text-secondary)]">
              Verifies <span className="font-mono">X-Hub-Signature-256</span> (Meta) and{' '}
              <span className="font-mono">X-OpenWA-Signature</span> (OpenWA) over exact raw body bytes.
              OpenWA secret: <strong>{webhookSecretConfigured ? 'Configured (16+ chars)' : 'Not Configured'}</strong>.
            </p>
          </div>

          <form
            onSubmit={handleRegisterWebhook}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold">Register OpenWA Session Webhook</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={whSessionId}
                onChange={(e) => setWhSessionId(e.target.value)}
                placeholder="Session ID"
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
              />
              <input
                type="url"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder={openWaWebhookUrl}
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {WEBHOOK_EVENTS.map((ev) => {
                const checked = whEvents.includes(ev);
                return (
                  <label
                    key={ev}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer font-mono text-[11px]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setWhEvents((prev) =>
                          checked ? prev.filter((x) => x !== ev) : [...prev, ev],
                        )
                      }
                    />
                    {ev}
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              disabled={busy === 'wh_create' || !openWaHealth?.connected}
              className="px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
            >
              Register Webhook
            </button>
          </form>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
            <h3 className="text-sm font-semibold">Active OpenWA Subscriptions ({webhooks.length})</h3>
            {webhooks.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No OpenWA webhooks loaded yet.</p>
            ) : (
              webhooks.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  <div>
                    <p className="font-mono">{w.url}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">{w.events.join(', ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(
                        `/api/v1/messaging/webhooks/${encodeURIComponent(w.sessionId)}/${encodeURIComponent(w.id)}`,
                        { method: 'DELETE' },
                      );
                      await loadAll();
                    }}
                    className="px-2.5 py-1 rounded border border-[var(--border-hairline)]"
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* 8. API CONFIGURATION & SCOPED KEYS (Admin-only) */}
      {tab === 'api_config' && effectiveAdmin && (
        <section className="space-y-4 text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
            <h2 className="text-sm font-semibold">Server-Only Environment Variables</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {Object.entries(security?.env || {}).map(([key, configured]) => (
                <div
                  key={key}
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
                >
                  <span className="truncate">{key}</span>
                  <span>{configured ? 'SET' : 'UNSET'}</span>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateKey}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4" /> Provision Least-Privilege OpenWA API Key
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input
                type="text"
                required
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="Key name"
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              />
              <select
                value={keyRole}
                onChange={(e) => setKeyRole(e.target.value as MessagingRole)}
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
              >
                <option value="viewer">Viewer (read-only)</option>
                <option value="operator">Operator (scoped send)</option>
                <option value="admin">Admin (full control)</option>
              </select>
              <input
                type="text"
                value={keySessions}
                onChange={(e) => setKeySessions(e.target.value)}
                placeholder="Allowed sessions (comma-sep)"
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
              />
              <input
                type="text"
                value={keyChats}
                onChange={(e) => setKeyChats(e.target.value)}
                placeholder="Allowed chats (comma-sep)"
                className="px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy === 'key_create' || !openWaHealth?.connected}
              className="px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold disabled:opacity-50"
            >
              Create Scoped Key
            </button>
            {oneTimeKey && (
              <div className="p-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] space-y-1">
                <p className="font-semibold">Store this key immediately — it will not be shown again:</p>
                <code className="block font-mono break-all">{oneTimeKey}</code>
              </div>
            )}
          </form>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
            <h3 className="text-sm font-semibold">OpenWA API Keys ({apiKeys.length})</h3>
            {apiKeys.length === 0 ? (
              <p className="text-[var(--text-secondary)]">No OpenWA keys returned (connect gateway first).</p>
            ) : (
              apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  <div>
                    <p className="font-semibold">
                      {k.name} <span className="font-mono text-[10px] font-normal">({k.role})</span>
                    </p>
                    <p className="font-mono text-[10px] text-[var(--text-muted)]">
                      {k.prefix} • sessions: {k.allowedSessions.join(', ') || 'all'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/v1/messaging/api-keys/${encodeURIComponent(k.id)}`, {
                        method: 'DELETE',
                      });
                      await loadAll();
                    }}
                    className="px-2.5 py-1 rounded border border-[var(--border-hairline)]"
                  >
                    Revoke
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* 9. SECURITY (Admin-only) */}
      {tab === 'security' && effectiveAdmin && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {(security?.controls || []).map((ctrl) => (
            <div
              key={ctrl.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-start gap-3"
            >
              {ctrl.active ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#0A7AFF]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-primary)]" />
              )}
              <div className="space-y-1">
                <p className="font-semibold">{ctrl.label}</p>
                <p className="text-[var(--text-secondary)]">{ctrl.detail}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 10. LOGS (Admin-only) */}
      {tab === 'logs' && effectiveAdmin && (
        <section className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {([
              'all',
              'security',
              'webhook',
              'session',
              'message_send',
              'ai_draft',
              'consent',
              'privacy',
            ] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setLogFilter(cat)}
                className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                  logFilter === cat
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] max-h-[520px] overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <p className="p-6 text-center text-[var(--text-secondary)]">No audit events recorded yet.</p>
            ) : (
              filteredLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                >
                  <div className="space-y-0.5">
                    <p className="text-[var(--text-primary)]">{entry.message}</p>
                    <p className="text-[10px] font-mono text-[var(--text-muted)]">
                      {entry.level.toUpperCase()} • {entry.category}
                      {entry.sessionId ? ` • ${entry.sessionId}` : ''}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                    {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* 11. USAGE STATISTICS */}
      {tab === 'usage' && (
        <section className="space-y-4 text-xs">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'WhatsApp Outbound', value: usage?.outboundWhatsAppCount ?? 0 },
              { label: 'WhatsApp Inbound', value: usage?.inboundWhatsAppCount ?? 0 },
              {
                label: 'Delivered / Read',
                value: `${usage?.deliveredCount ?? 0} / ${usage?.readCount ?? 0}`,
              },
              { label: 'Carrier SMS Sent', value: '0 (N/A)' },
              { label: 'Failed Deliveries', value: usage?.failedCount ?? 0 },
              { label: 'Opt-Out Suppressions', value: usage?.optOutCount ?? 0 },
              { label: 'Webhooks Verified', value: usage?.webhookEventsReceived ?? 0 },
              { label: 'Signatures Rejected', value: usage?.webhookSignaturesRejected ?? 0 },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
              >
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{stat.label}</p>
                <p className="text-xl font-semibold font-mono mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
              <h3 className="text-sm font-semibold">By Template Category</h3>
              {Object.entries(usage?.byCategory || {}).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between py-1 border-b border-[var(--border-hairline)] last:border-b-0"
                >
                  <span className="capitalize">{k.replace(/_/g, ' ')}</span>
                  <span className="font-mono">{v}</span>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2">
              <h3 className="text-sm font-semibold">By Source Application</h3>
              {Object.entries(usage?.bySourceApp || {}).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between py-1 border-b border-[var(--border-hairline)] last:border-b-0"
                >
                  <span className="font-mono">{k}</span>
                  <span className="font-mono">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
