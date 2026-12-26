import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  META_DISCONNECTED_MESSAGE,
  OPENWA_DISCONNECTED_MESSAGE,
  OPENWA_REPO_URL,
  OPENWA_TARGET_RELEASE,
  createMessagingGatewayStore,
  extractTemplateVariables,
  maskWhatsAppChatId,
  metaCloudAdapter,
  normalizeWhatsAppChatId,
  openWaAdapter,
  renderTemplateBody,
  setRuntimeWhatsAppProvider,
  smsAdapter,
  verifyMetaWebhookSignature,
  verifyOpenWaSignature,
} from '../serverMessagingProvider.ts';

test('OpenWA experimental gate, Meta Cloud API, and SMS adapter report honest disconnected states', async () => {
  const prevUrl = process.env.OPENWA_API_URL;
  const prevKey = process.env.OPENWA_API_KEY;
  const prevExp = process.env.OPENWA_EXPERIMENTAL_ENABLED;
  const prevMetaId = process.env.META_WA_PHONE_NUMBER_ID;
  const prevMetaToken = process.env.META_WA_ACCESS_TOKEN;

  delete process.env.OPENWA_API_URL;
  delete process.env.OPENWA_API_KEY;
  delete process.env.OPENWA_EXPERIMENTAL_ENABLED;
  delete process.env.META_WA_PHONE_NUMBER_ID;
  delete process.env.META_WA_ACCESS_TOKEN;
  openWaAdapter.configureRuntimeEndpoint(null);
  openWaAdapter.setExperimentalAcknowledgement(false);

  try {
    assert.equal(openWaAdapter.channel, 'whatsapp');
    assert.equal(metaCloudAdapter.channel, 'whatsapp');
    assert.equal(smsAdapter.channel, 'sms');

    // OpenWA must stay disabled until experimental risk is acknowledged
    const disabledWa = await openWaAdapter.getHealth();
    assert.equal(disabledWa.configured, false);
    assert.equal(disabledWa.connected, false);
    assert.equal(disabledWa.experimental, true);
    assert.equal(disabledWa.enabled, false);
    assert.ok(disabledWa.statusMessage.toLowerCase().includes('experimental'));

    // Switching to OpenWA without explicit risk acknowledgement must fail
    const deniedSwitch = setRuntimeWhatsAppProvider('openwa', false);
    assert.equal(deniedSwitch.ok, false);

    // Enabling experimental flag reveals honest disconnected OpenWA message
    process.env.OPENWA_EXPERIMENTAL_ENABLED = 'true';
    const enabledWa = await openWaAdapter.getHealth();
    assert.equal(enabledWa.enabled, true);
    assert.equal(enabledWa.statusMessage, OPENWA_DISCONNECTED_MESSAGE);
    assert.equal(enabledWa.repoUrl, OPENWA_REPO_URL);
    assert.equal(enabledWa.releaseVersion, OPENWA_TARGET_RELEASE);

    // Official Meta Cloud API reports unconfigured honestly
    const metaHealth = await metaCloudAdapter.getHealth();
    assert.equal(metaHealth.official, true);
    assert.equal(metaHealth.configured, false);
    assert.equal(metaHealth.connected, false);
    assert.equal(metaHealth.statusMessage, META_DISCONNECTED_MESSAGE);

    // Switching back to Meta Cloud succeeds
    const metaSwitch = setRuntimeWhatsAppProvider('meta_cloud');
    assert.deepEqual(metaSwitch, { ok: true, activeProvider: 'meta_cloud' });

    const smsHealth = await smsAdapter.getHealth();
    assert.equal(smsHealth.channel, 'sms');
    assert.equal(smsHealth.configured, false);
    assert.equal(smsHealth.connected, false);
    assert.ok(smsHealth.statusMessage.toLowerCase().includes('not sms'));
  } finally {
    openWaAdapter.setExperimentalAcknowledgement(false);
    setRuntimeWhatsAppProvider('none');
    if (prevUrl !== undefined) process.env.OPENWA_API_URL = prevUrl;
    if (prevKey !== undefined) process.env.OPENWA_API_KEY = prevKey;
    if (prevExp !== undefined) process.env.OPENWA_EXPERIMENTAL_ENABLED = prevExp;
    else delete process.env.OPENWA_EXPERIMENTAL_ENABLED;
    if (prevMetaId !== undefined) process.env.META_WA_PHONE_NUMBER_ID = prevMetaId;
    if (prevMetaToken !== undefined) process.env.META_WA_ACCESS_TOKEN = prevMetaToken;
  }
});

test('normalizeWhatsAppChatId and maskWhatsAppChatId handle E.164, JIDs, and groups cleanly', () => {
  const phone = normalizeWhatsAppChatId('+91 98765-43210');
  assert.deepEqual(phone, { ok: true, chatId: '919876543210@c.us' });

  const group = normalizeWhatsAppChatId('120363042384@g.us');
  assert.deepEqual(group, { ok: true, chatId: '120363042384@g.us' });

  assert.equal(normalizeWhatsAppChatId('123').ok, false);
  assert.equal(normalizeWhatsAppChatId('bad@invalid.net').ok, false);

  const masked = maskWhatsAppChatId('919876543210@c.us');
  assert.equal(masked.includes('987654'), false);
  assert.ok(masked.startsWith('91') && masked.endsWith('10@c.us'));
});

test('verifyOpenWaSignature and verifyMetaWebhookSignature enforce constant-time HMAC-SHA256', () => {
  const secret = '0123456789abcdef0123456789abcdef';
  const rawBody = Buffer.from('{"event":"message.received","data":{"from":"919876543210@c.us","body":"Hi"}}', 'utf8');
  const validHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(
    verifyOpenWaSignature({
      rawBody,
      signatureHeader: `sha256=${validHex}`,
      secret,
    }).ok,
    true,
  );
  assert.equal(
    verifyMetaWebhookSignature({
      rawBody,
      signatureHeader: `sha256=${validHex}`,
      secret,
    }).ok,
    true,
  );

  // Tampered body (single space added) must FAIL both
  const tamperedBody = Buffer.from(rawBody.toString('utf8') + ' ', 'utf8');
  assert.equal(
    verifyOpenWaSignature({ rawBody: tamperedBody, signatureHeader: `sha256=${validHex}`, secret }).ok,
    false,
  );
  assert.equal(
    verifyMetaWebhookSignature({ rawBody: tamperedBody, signatureHeader: `sha256=${validHex}`, secret }).ok,
    false,
  );

  // Missing prefix / wrong secret / short secret must FAIL
  assert.equal(verifyOpenWaSignature({ rawBody, signatureHeader: validHex, secret }).ok, false);
  assert.equal(
    verifyOpenWaSignature({ rawBody, signatureHeader: `sha256=${validHex}`, secret: 'short' }).ok,
    false,
  );
  assert.equal(
    verifyMetaWebhookSignature({ rawBody, signatureHeader: 'sha256=' + 'a'.repeat(64), secret }).ok,
    false,
  );
});

test('messaging store handles webhooks, STOP opt-out, schedules, contact erasure, and education templates', () => {
  const store = createMessagingGatewayStore({ hashSecret: 'test-msg-secret-key' });

  // Verify education template categories exist
  const tplCategories = new Set(store.listTemplates().map((t) => t.category));
  for (const cat of [
    'homework_notification',
    'exam_reminder',
    'timetable_update',
    'educational_resource',
    'class_announcement',
    'teacher_communication',
  ]) {
    assert.ok(tplCategories.has(cat as never), `Missing education template category: ${cat}`);
  }

  const out = store.recordMessage({
    externalMessageId: 'ext_msg_101',
    sessionId: 'scarvex-main',
    channel: 'whatsapp',
    direction: 'outbound',
    rawChatId: '919876543210@c.us',
    body: 'Registration confirmed',
    templateId: 'tpl_student_reg',
    consentBasis: 'student_registration',
    consentConfirmed: true,
    sourceApp: 'scarvex_edu_ai',
    status: 'sent',
  });
  assert.equal(out.status, 'sent');
  assert.equal(out.chatIdMasked.includes('987654'), false);

  // Schedule & cancel notification
  const sch = store.addSchedule({
    title: 'Physics Exam Reminder',
    sessionId: 'scarvex-main',
    rawChatId: '919876543210@c.us',
    category: 'exam_reminder',
    body: 'Exam begins at 9 AM tomorrow.',
    scheduledForIso: new Date(Date.now() + 86_400_000).toISOString(),
    consentBasis: 'student_registration',
    consentConfirmed: true,
    createdByUid: 'admin-1',
  });
  assert.equal(sch.status, 'scheduled');
  const pendingSch = store.addSchedule({
    title: 'Pending Notice',
    sessionId: 'scarvex-main',
    rawChatId: '919876543210@c.us',
    category: 'class_announcement',
    body: 'Needs review before scheduling.',
    scheduledForIso: new Date(Date.now() + 86_400_000).toISOString(),
    consentBasis: 'school_notification',
    consentConfirmed: false,
    createdByUid: 'admin-1',
  });
  assert.equal(pendingSch.status, 'pending_review');
  assert.equal(store.cancelSchedule(sch.id), true);

  // Delivery ACK -> read
  store.processOpenWaWebhookEvent({
    event: 'message.ack',
    payload: { sessionId: 'scarvex-main', data: { messageId: 'ext_msg_101', ack: 3 } },
  });
  assert.equal(store.listMessages(5)[0].status, 'read');

  // Session QR event must NOT log raw QR content
  store.processOpenWaWebhookEvent({
    event: 'session.qr',
    payload: { sessionId: 'scarvex-main', data: { qr: 'SUPER_SECRET_QR_TOKEN_123' } },
  });
  const logsText = JSON.stringify(store.listLogs(10));
  assert.equal(logsText.includes('SUPER_SECRET_QR_TOKEN_123'), false);

  // Inbound STOP message auto-suppresses recipient
  store.processOpenWaWebhookEvent({
    event: 'message.received',
    payload: {
      sessionId: 'scarvex-main',
      data: { id: 'in_1', from: '919876543210@c.us', body: 'STOP' },
    },
  });
  assert.equal(store.isOptedOut('919876543210@c.us'), true);

  // Template variable extraction & rendering
  const vars = extractTemplateVariables('Hello {{studentName}}, code {{code}}');
  assert.deepEqual(vars, ['studentName', 'code']);
  assert.equal(
    renderTemplateBody('Hello {{studentName}}', { studentName: 'Aarav' }),
    'Hello Aarav',
  );

  const stats = store.getUsageStats();
  assert.equal(stats.outboundWhatsAppCount, 1);
  assert.equal(stats.inboundWhatsAppCount, 1);
  assert.equal(stats.readCount, 1);
  assert.equal(stats.optOutCount, 1);
  assert.equal(stats.outboundSmsCount, 0);

  // Privacy contact erasure removes messages and schedules for that chatIdHash
  const erased = store.deleteContactData(out.chatIdHash);
  assert.equal(erased.deletedMessages, 2);
  assert.equal(erased.deletedSchedules, 2);
  assert.equal(store.listMessages(5).length, 0);
});

test('OpenWA v0.42.0 Docker package, Communication Hub nav, and upgraded dashboard exist', () => {
  const compose = fs.readFileSync(path.resolve(process.cwd(), 'openwa-gateway/docker-compose.yml'), 'utf8');
  assert.ok(compose.includes('rmyndharis/openwa:v0.42.0'));
  assert.ok(compose.includes('postgres:16-alpine'));
  assert.ok(compose.includes('redis:7-alpine'));
  assert.ok(compose.includes('openwa-sessions-data:/app/data'));
  assert.ok(compose.includes('127.0.0.1:'));
  assert.ok(compose.includes('healthcheck:'));

  for (const rel of [
    'openwa-gateway/.env.example',
    'openwa-gateway/Caddyfile',
    'openwa-gateway/README.md',
    'openwa-gateway/scripts/bootstrap-openwa.sh',
    'openwa-gateway/scripts/backup.sh',
    'openwa-gateway/scripts/restore.sh',
  ]) {
    assert.equal(fs.existsSync(path.resolve(process.cwd(), rel)), true, `Missing ${rel}`);
  }

  const nav = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/navigationConfig.ts'), 'utf8');
  assert.ok(nav.includes('SCARVEX Communication Hub'));
  for (const label of [
    'WhatsApp Connect',
    'Student Notifications',
    'Parent Communication',
    'Teacher Communication',
    'Class Announcements',
    'AI Message Assistant',
    'Message Templates',
    'Communication History',
    'Connection Settings',
  ]) {
    assert.ok(nav.includes(label), `Navigation missing sub-item: ${label}`);
  }

  const ui = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/messaging/MessagingGatewayView.tsx'),
    'utf8',
  );
  assert.ok(ui.includes('../../lib/nativeBridge'));
  assert.equal(ui.includes('../../lib/apiClient'), false);
  for (const label of [
    'Overview',
    'WhatsApp Connections',
    'Sessions',
    'Conversations',
    'AI Message Assistant',
    'Message Templates',
    'Webhooks',
    'API Configuration',
    'Security',
    'Logs',
    'Usage Statistics',
  ]) {
    assert.ok(ui.includes(label), `Dashboard missing section: ${label}`);
  }
});
