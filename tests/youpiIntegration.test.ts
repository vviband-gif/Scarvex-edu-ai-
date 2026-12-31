import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  SCARVEX_PAYMENT_PLANS,
  YoupiPaymentStore,
  getYoupiConfig,
  processYoupiWebhookEvent,
  toAmountPaise,
  validateGatewayOrigin,
  verifyYoupiWebhookSignature,
  type YoupiOrderRecord,
  type YoupiRuntimeConfig,
} from '../serverYoupi.ts';

function makeTempStore(): { store: YoupiPaymentStore; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'youpi-test-'));
  return {
    store: new YoupiPaymentStore(dir),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function makeOrder(overrides: Partial<YoupiOrderRecord> = {}): YoupiOrderRecord {
  const now = new Date().toISOString();
  return {
    orderId: 'SCX-TEST-001',
    paymentId: 'pay-uuid-001',
    userId: 'user-123',
    userEmail: 'student@example.com',
    planId: 'scarvex_pro_monthly',
    planName: 'SCARVEX Pro Monthly',
    durationDays: 30,
    amountRupees: '200.00',
    amountPaise: 20000,
    currency: 'INR',
    method: 'UPI',
    status: 'INITIATED',
    settlementState: 'NOT_APPLICABLE',
    verificationLevel: 0,
    verificationTag: 'UNVERIFIED',
    utr: '',
    checkoutUrl: 'https://pay.example.com/checkout/pay-uuid-001',
    returnUrl: 'https://scarvexeduai.ai.studio/complete',
    idempotencyKey: 'idem_test_001',
    subscriptionActivated: false,
    gatewayVerifiedAt: null,
    reconciledBy: null,
    reconciliationNote: '',
    lastEventAction: 'session_created',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeTestConfig(overrides: Partial<YoupiRuntimeConfig> = {}): YoupiRuntimeConfig {
  return {
    apiUrl: 'https://pay.example.com',
    checkoutUrl: 'https://pay.example.com',
    sdkScriptUrl: 'https://pay.example.com/youpi.js',
    merchantId: '00000000-0000-0000-0000-000000000001',
    apiKey: 'test_merchant_api_key_placeholder',
    webhookSecret: 'test_webhook_secret_placeholder',
    returnUrl: 'https://scarvexeduai.ai.studio/complete',
    toleranceMs: 2 * 60 * 60 * 1000,
    allowLocalhost: false,
    requireGatewayRecheck: true,
    isConfiguredForCheckout: true,
    isConfiguredForWebhooks: true,
    missingKeys: [],
    ...overrides,
  };
}

function signWebhook(payloadObj: Record<string, unknown>, secret: string, tsMs = Date.now()) {
  const deliveryId = String(payloadObj.deliveryId || crypto.randomUUID());
  const fullPayload = { ...payloadObj, deliveryId, timestamp: tsMs };
  const rawBody = JSON.stringify(fullPayload);
  const ts = String(tsMs);
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const sigV2 =
    'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  return { rawBody, sig, sigV2, ts, deliveryId };
}

test('Unconfigured YOUPI env reports configured:false honestly with missing keys', () => {
  const cfg = getYoupiConfig({});
  assert.equal(cfg.isConfiguredForCheckout, false);
  assert.equal(cfg.isConfiguredForWebhooks, false);
  assert.ok(cfg.missingKeys.includes('YOUPI_API_URL'));
  assert.ok(cfg.missingKeys.includes('YOUPI_MERCHANT_ID'));
  assert.ok(cfg.missingKeys.includes('YOUPI_MERCHANT_API_KEY'));
  assert.ok(cfg.missingKeys.includes('YOUPI_WEBHOOK_SECRET'));
  assert.equal(SCARVEX_PAYMENT_PLANS[0].amountRupees, '200.00');
  assert.equal(SCARVEX_PAYMENT_PLANS[0].amountPaise, 20000);
});

test('Gateway origin validation enforces HTTPS and blocks SSRF/credentials', () => {
  assert.equal(validateGatewayOrigin('https://pay.example.com/api', false), 'https://pay.example.com');
  assert.equal(validateGatewayOrigin('http://pay.example.com', false), null);
  assert.equal(validateGatewayOrigin('https://user:pass@pay.example.com', false), null);
  assert.equal(validateGatewayOrigin('http://127.0.0.1:6100', false), null);
  assert.equal(validateGatewayOrigin('http://169.254.169.254', true), null);
  assert.equal(validateGatewayOrigin('https://127.0.0.1:6100', false), null);
  assert.equal(validateGatewayOrigin('http://127.0.0.1:6100', true), 'http://127.0.0.1:6100');
});

test('INR minor-unit parser rejects invalid or zero amounts', () => {
  assert.equal(toAmountPaise('200.00'), 20000);
  assert.equal(toAmountPaise('49.5'), 4950);
  assert.equal(toAmountPaise(1999), 199900);
  assert.equal(toAmountPaise('0.00'), null);
  assert.equal(toAmountPaise('-10.00'), null);
  assert.equal(toAmountPaise('200.123'), null);
});

test('verifyYoupiWebhookSignature accepts valid signed payload and rejects tampering/replay', () => {
  const secret = 'whsec_test_123456';
  const now = Date.now();
  const signed = signWebhook(
    {
      event: 'OBSERVED_SUCCESS',
      paymentId: 'pay-1',
      orderId: 'SCX-1',
      amount: '200.00',
      amountPaise: 20000,
      currency: 'INR',
      method: 'UPI',
      settlementState: 'NOT_RECONCILED',
    },
    secret,
    now,
  );

  const ok = verifyYoupiWebhookSignature({
    rawBody: signed.rawBody,
    signatureHeader: signed.sig,
    signatureV2Header: signed.sigV2,
    timestampHeader: signed.ts,
    deliveryIdHeader: signed.deliveryId,
    secret,
    nowMs: now,
  });
  assert.equal(ok.event, 'OBSERVED_SUCCESS');
  assert.equal(ok.amountPaise, 20000);

  // Tampered body must throw
  assert.throws(() =>
    verifyYoupiWebhookSignature({
      rawBody: signed.rawBody.replace('20000', '100'),
      signatureHeader: signed.sig,
      signatureV2Header: signed.sigV2,
      timestampHeader: signed.ts,
      deliveryIdHeader: signed.deliveryId,
      secret,
      nowMs: now,
    }),
  );

  // Replayed stale timestamp must throw
  const old = signWebhook(
    {
      event: 'RECONCILED',
      paymentId: 'pay-1',
      orderId: 'SCX-1',
      amount: '200.00',
      amountPaise: 20000,
      currency: 'INR',
      method: 'UPI',
      settlementState: 'RECONCILED',
    },
    secret,
    now - 4 * 60 * 60 * 1000,
  );
  assert.throws(() =>
    verifyYoupiWebhookSignature({
      rawBody: old.rawBody,
      signatureHeader: old.sig,
      signatureV2Header: old.sigV2,
      timestampHeader: old.ts,
      deliveryIdHeader: old.deliveryId,
      secret,
      nowMs: now,
    }),
  );
});

test('OBSERVED_SUCCESS, MANUAL_REVIEW, and COD SUCCESS never activate subscriptions', async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const cfg = makeTestConfig();
    store.createOrder(makeOrder());
    const noopFetch: typeof fetch = async () => {
      throw new Error('Should not re-check non-reconciled events');
    };

    for (const [eventName, method, settlementState] of [
      ['OBSERVED_SUCCESS', 'UPI', 'NOT_RECONCILED'],
      ['MANUAL_REVIEW', 'UPI', 'MANUAL_REVIEW'],
      ['SUCCESS', 'COD', 'NOT_BANK_SETTLEMENT'],
    ] as const) {
      const signed = signWebhook(
        {
          event: eventName,
          paymentId: 'pay-uuid-001',
          orderId: 'SCX-TEST-001',
          amount: '200.00',
          amountPaise: 20000,
          currency: 'INR',
          method,
          settlementState,
        },
        cfg.webhookSecret,
      );
      const res = await processYoupiWebhookEvent({
        rawBody: signed.rawBody,
        signatureHeader: signed.sig,
        signatureV2Header: signed.sigV2,
        timestampHeader: signed.ts,
        deliveryIdHeader: signed.deliveryId,
        ip: '127.0.0.1',
        cfg,
        store,
        fetchImpl: noopFetch,
      });
      assert.equal(res.httpStatus, 200);
      assert.equal(store.getOrder('SCX-TEST-001')?.subscriptionActivated, false);
      assert.equal(store.getSubscription('user-123'), null);
    }
  } finally {
    cleanup();
  }
});

test('Incorrect amount holds order in MANUAL_REVIEW and blocks activation', async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const cfg = makeTestConfig();
    store.createOrder(makeOrder({ amountPaise: 20000, amountRupees: '200.00' }));

    const signed = signWebhook(
      {
        event: 'RECONCILED',
        paymentId: 'pay-uuid-001',
        orderId: 'SCX-TEST-001',
        amount: '10.00',
        amountPaise: 1000,
        currency: 'INR',
        method: 'UPI',
        settlementState: 'RECONCILED',
      },
      cfg.webhookSecret,
    );

    const res = await processYoupiWebhookEvent({
      rawBody: signed.rawBody,
      signatureHeader: signed.sig,
      signatureV2Header: signed.sigV2,
      timestampHeader: signed.ts,
      deliveryIdHeader: signed.deliveryId,
      ip: '127.0.0.1',
      cfg,
      store,
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });

    assert.equal(res.httpStatus, 200);
    assert.equal(res.body.action, 'held_amount_mismatch');
    assert.equal(store.getOrder('SCX-TEST-001')?.status, 'MANUAL_REVIEW');
    assert.equal(store.getSubscription('user-123'), null);
  } finally {
    cleanup();
  }
});

test('RECONCILED UPI activates subscription only after independent gateway recheck and deduplicates retries', async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const cfg = makeTestConfig({ requireGatewayRecheck: true });
    store.createOrder(makeOrder());

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          paymentId: 'pay-uuid-001',
          orderId: 'SCX-TEST-001',
          amount: '200.00',
          amountPaise: '20000',
          currency: 'INR',
          status: 'RECONCILED',
          settlementState: 'RECONCILED',
          method: 'UPI',
          utr: '431298765432',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const signed = signWebhook(
      {
        event: 'RECONCILED',
        paymentId: 'pay-uuid-001',
        orderId: 'SCX-TEST-001',
        amount: '200.00',
        amountPaise: 20000,
        currency: 'INR',
        method: 'UPI',
        settlementState: 'RECONCILED',
        utr: '431298765432',
      },
      cfg.webhookSecret,
    );

    const first = await processYoupiWebhookEvent({
      rawBody: signed.rawBody,
      signatureHeader: signed.sig,
      signatureV2Header: signed.sigV2,
      timestampHeader: signed.ts,
      deliveryIdHeader: signed.deliveryId,
      ip: '127.0.0.1',
      cfg,
      store,
      fetchImpl: mockFetch,
    });
    assert.equal(first.httpStatus, 200);
    assert.equal(first.body.action, 'subscription_activated');

    const sub = store.getSubscription('user-123');
    assert.ok(sub);
    assert.equal(sub.status, 'active');
    assert.equal(sub.lastUtr, '431298765432');
    const firstExpiry = sub.expiresAt;

    // Duplicate retry must be ignored idempotently
    const second = await processYoupiWebhookEvent({
      rawBody: signed.rawBody,
      signatureHeader: signed.sig,
      signatureV2Header: signed.sigV2,
      timestampHeader: signed.ts,
      deliveryIdHeader: signed.deliveryId,
      ip: '127.0.0.1',
      cfg,
      store,
      fetchImpl: mockFetch,
    });
    assert.equal(second.httpStatus, 200);
    assert.equal(second.body.duplicate, true);
    assert.equal(store.getSubscription('user-123')?.expiresAt, firstExpiry);
  } finally {
    cleanup();
  }
});

test('RECONCILED webhook is held in MANUAL_REVIEW if independent gateway recheck disagrees', async () => {
  const { store, cleanup } = makeTempStore();
  try {
    const cfg = makeTestConfig({ requireGatewayRecheck: true });
    store.createOrder(makeOrder());

    const mismatchFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          paymentId: 'pay-uuid-001',
          orderId: 'SCX-TEST-001',
          amount: '200.00',
          amountPaise: '20000',
          currency: 'INR',
          status: 'OBSERVED_SUCCESS',
          settlementState: 'NOT_RECONCILED',
          method: 'UPI',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const signed = signWebhook(
      {
        event: 'RECONCILED',
        paymentId: 'pay-uuid-001',
        orderId: 'SCX-TEST-001',
        amount: '200.00',
        amountPaise: 20000,
        currency: 'INR',
        method: 'UPI',
        settlementState: 'RECONCILED',
      },
      cfg.webhookSecret,
    );

    const res = await processYoupiWebhookEvent({
      rawBody: signed.rawBody,
      signatureHeader: signed.sig,
      signatureV2Header: signed.sigV2,
      timestampHeader: signed.ts,
      deliveryIdHeader: signed.deliveryId,
      ip: '127.0.0.1',
      cfg,
      store,
      fetchImpl: mismatchFetch,
    });

    assert.equal(res.httpStatus, 200);
    assert.equal(res.body.action, 'reconciled_held_gateway_recheck_mismatch');
    assert.equal(store.getOrder('SCX-TEST-001')?.status, 'MANUAL_REVIEW');
    assert.equal(store.getSubscription('user-123'), null);
  } finally {
    cleanup();
  }
});

test('FAILED, EXPIRED, and CANCELLED events update status without unlocking subscription', async () => {
  for (const terminal of ['FAILED', 'EXPIRED', 'CANCELLED'] as const) {
    const { store, cleanup } = makeTempStore();
    try {
      const cfg = makeTestConfig();
      store.createOrder(makeOrder());
      const signed = signWebhook(
        {
          event: terminal,
          paymentId: 'pay-uuid-001',
          orderId: 'SCX-TEST-001',
          amount: '200.00',
          amountPaise: 20000,
          currency: 'INR',
          method: 'UPI',
          settlementState: 'NOT_APPLICABLE',
        },
        cfg.webhookSecret,
      );
      const res = await processYoupiWebhookEvent({
        rawBody: signed.rawBody,
        signatureHeader: signed.sig,
        signatureV2Header: signed.sigV2,
        timestampHeader: signed.ts,
        deliveryIdHeader: signed.deliveryId,
        ip: '127.0.0.1',
        cfg,
        store,
        fetchImpl: async () => new Response('{}', { status: 200 }),
      });
      assert.equal(res.httpStatus, 200);
      assert.equal(store.getOrder('SCX-TEST-001')?.status, terminal);
      assert.equal(store.getSubscription('user-123'), null);
    } finally {
      cleanup();
    }
  }
});
