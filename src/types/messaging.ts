/**
 * SCARVEX Universal Messaging Gateway / SCARVEX WhatsApp Connect — Shared Types
 *
 * Provider & channel separation invariant:
 * - Official Meta WhatsApp Business Cloud API (`meta_cloud`) is PREFERRED for
 *   production school, student, and parent communication.
 * - Self-hosted OpenWA (`openwa`, https://github.com/rmyndharis/OpenWA, v0.42.0)
 *   uses unofficial WhatsApp Web client integrations and is strictly opt-in
 *   (experimental) after reviewing applicable WhatsApp terms and risks.
 * - Neither WhatsApp provider sends carrier SMS. A separate SMS adapter slot is
 *   preserved for future carrier integration.
 */

export type MessagingChannel = 'whatsapp' | 'sms';

export type WhatsAppProviderKind = 'meta_cloud' | 'openwa' | 'none';

export type MessagingRole = 'admin' | 'operator' | 'viewer';

export type OpenWaSessionStatus =
  | 'created'
  | 'initializing'
  | 'qr_ready'
  | 'authenticating'
  | 'ready'
  | 'disconnected'
  | 'stopped'
  | 'failed';

export type OpenWaWebhookEvent =
  | 'message.received'
  | 'message.ack'
  | 'message.failed'
  | 'session.status'
  | 'session.qr'
  | 'session.connected'
  | 'session.disconnected';

export type MessageDirection = 'inbound' | 'outbound';

export type MessageDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'received';

export type ConsentBasis =
  | 'explicit_opt_in'
  | 'student_registration'
  | 'parent_notice'
  | 'school_notification'
  | 'support_reply';

export type TemplateCategory =
  | 'customer_support'
  | 'school_notification'
  | 'student_registration'
  | 'parent_notification'
  | 'admin_broadcast'
  | 'homework_notification'
  | 'exam_reminder'
  | 'timetable_update'
  | 'educational_resource'
  | 'class_announcement'
  | 'teacher_communication';

export type SourceApp = 'scarvex_labs' | 'scarvex_edu_ai' | 'scarvex_gateway';

export interface MessagingProviderHealth {
  channel: MessagingChannel;
  providerId: string;
  providerName: string;
  official?: boolean;
  experimental?: boolean;
  enabled?: boolean;
  repoUrl?: string;
  releaseVersion?: string;
  configured: boolean;
  connected: boolean;
  statusMessage: string;
  endpointHost?: string;
  webhookSecretConfigured?: boolean;
  lastCheckedAt: string;
  latencyMs?: number;
}

export interface WhatsAppSessionSummary {
  id: string;
  name: string;
  status: OpenWaSessionStatus;
  phoneNumberMasked?: string;
  pushName?: string;
  engine?: string;
  createdAt?: string;
  updatedAt?: string;
  lastError?: string;
}

export interface MessagingMessageRecord {
  id: string;
  externalMessageId?: string;
  sessionId: string;
  channel: MessagingChannel;
  providerId?: WhatsAppProviderKind;
  direction: MessageDirection;
  chatIdMasked: string;
  chatIdHash: string;
  body: string;
  mediaUrl?: string;
  mediaType?: 'document' | 'image';
  templateId?: string;
  consentBasis?: ConsentBasis;
  consentConfirmed: boolean;
  sourceApp: SourceApp;
  status: MessageDeliveryStatus;
  actorUid?: string;
  timestamp: string;
  errorMessage?: string;
}

export interface MessageTemplateRecord {
  id: string;
  name: string;
  category: TemplateCategory;
  channel: MessagingChannel;
  appScope: 'all' | 'scarvex_labs' | 'scarvex_edu_ai';
  body: string;
  variables: string[];
  requiresConsent: boolean;
  isSystemDefault: boolean;
  createdAt: string;
  updatedAt: string;
  usageCount: number;
}

export interface ScheduledNotificationRecord {
  id: string;
  title: string;
  sessionId: string;
  recipientMasked: string;
  recipientHash: string;
  category: TemplateCategory;
  body: string;
  scheduledForIso: string;
  consentBasis: ConsentBasis;
  consentConfirmed: boolean;
  status: 'pending_review' | 'scheduled' | 'cancelled';
  createdByUid?: string;
  createdAt: string;
}

export interface OpenWaWebhookSubscription {
  id: string;
  sessionId: string;
  url: string;
  events: string[];
  secretConfigured: boolean;
  retryCount: number;
  active: boolean;
  createdAt?: string;
}

export interface ScopedApiKeyMetadata {
  id: string;
  name: string;
  prefix: string;
  role: MessagingRole;
  allowedSessions: string[];
  allowedChats: string[];
  active: boolean;
  createdAt?: string;
  lastUsedAt?: string;
}

export interface MessagingAuditLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'security';
  category:
    | 'gateway'
    | 'provider'
    | 'session'
    | 'qr_access'
    | 'message_send'
    | 'ai_draft'
    | 'webhook'
    | 'api_key'
    | 'template'
    | 'consent'
    | 'privacy'
    | 'rbac';
  message: string;
  actorUid?: string;
  actorRole?: MessagingRole;
  sessionId?: string;
  channel?: MessagingChannel;
}

export interface MessagingUsageStats {
  outboundWhatsAppCount: number;
  inboundWhatsAppCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  outboundSmsCount: number;
  optOutCount: number;
  scheduledCount: number;
  webhookEventsReceived: number;
  webhookSignaturesRejected: number;
  activeSessionCount: number;
  totalTemplatesCount: number;
  byCategory: Record<TemplateCategory, number>;
  bySourceApp: Record<SourceApp, number>;
}
