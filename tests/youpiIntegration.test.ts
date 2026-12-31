import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createYoupiService,
  evaluateSettlementDecision,
  getYoupiConfigStatus,
  parseInrAmountToPaise,
  validateGatewayOrigin,
  verifyYoupiWebhookSignature,
} from '../serverYoupi.ts';

function signHmac(body: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
}

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'youpi-test-'));
}

test('getYoupiConfigStatus honestly reports unconfigured state with missing secrets', () => {
  const cfg = getYoupiConfigStatus({});
  assert.equal(cfg.configured, false);
  assert.deepEqual(cfg.missingVars, [
    'YOUPI_API_URL',
    'YOUPI_CHECKOUT_URL',
    'YOUPI_MERCHANT_ID',
    'YOUPI_MERCHANT_API_KEY',
    'YOUPI_WEBHOOK_SECRET',
  ]);
  assert.equal(cfg.apiOrigin, null);
  assert.equal(cfg.checkoutOrigin, null);
});

test('validateGatewayOrigin blocks SSRF, metadata endpoints even with allowLocalhost=true, and non-HTTPS', () => {
  // Always blocked even when allowLocalhost = true
  assert.equal(validateGatewayOrigin('http://169.254.169.254/latest/meta-data', true).ok, false);
  assert.equal(validateGatewayOrigin('https://169.254.169.254', true).ok, false);
  assert.equal(validateGatewayOrigin('http://169.254.1.2', true).ok, false);
  assert.equal(validateGatewayOrigin('http://metadata.google.internal', true).ok, false);
  assert.equal(validateGatewayOrigin('https://metadata.google.internal/computeMetadata', true).ok, false);
  assert.equal(validateGatewayOrigin('http://10.0.0.1:6100', true).ok, false);
  assert.equal(validateGatewayOrigin('http://192.168.1.5:6100', true).ok, false);
  assert.equal(validateGatewayOrigin('https://user:pass@pay.example.com', false).ok, false);

  // Localhost blocked by default, permitted only when explicitly opted in
  assert.equal(validateGatewayOrigin('http://localhost:6100', false).ok, false);
  assert.equal(validateGatewayOrigin('http://127.0.0.1:6100', false).ok, false);
  assert.equal(validateGatewayOrigin('http://localhost:6100', true).ok, true);
  assert.equal(validateGatewayOrigin('http://127.0.0.1:6100', true).ok, true);

  // Valid HTTPS gateway allowed
  const okRes = validateGatewayOrigin('https://pay.scarvex.in/api', false);
  assert.equal(okRes.ok, true);
  if (okRes.ok) assert.equal(okRes.origin, 'https://pay.scarvex.in');
});

test('parseInrAmountToPaise parses rupee strings and exact minor units without float drift', () => {
  assert.equal(parseInrAmountToPaise('200.00'), 20000n);
  assert.equal(parseInrAmountToPaise('1999'), 199900n);
  assert.equal(parseInrAmountToPaise('4999.5'), 499950n);
  assert.equal(parseInrAmountToPaise('19.99'), 1999n);
  assert.equal(parseInrAmountToPaise('20000', { isMinorUnits: true }), 20000n);
  assert.equal(parseInrAmountToPaise('0'), null);
  assert.equal(parseInrAmountToPaise('-100'), null);
  assert.equal(parseInrAmountToPaise('19.999'), null);
  assert.equal(parseInrAmountToPaise('abc'), null);
});

test('verifyYoupiWebhookSignature validates v1/v2 HMAC and rejects tampering and stale replays', () => {
  const secret = 'test-webhook-secret-xyz-123';
  const now = 1_750_000_000_000;
  const payload = JSON.stringify({
    event: 'youpi.payment_reconciled',
    deliveryId: 'dlv_001',
    timestamp: now - 5_000,
    orderId: 'SCX-ORDER-1',
    paymentId: 'pay_001',
    status: 'RECONCILED',
  });

  const sigV1 = signHmac(payload, secret);
  const sigV2 = signHmac(`${now - 5_000}.${payload}`, secret);

  const ok = verifyYoupiWebhookSignature({
    rawBody: payload,
    signatureHeader: sigV1,
    signatureV2Header: sigV2,
    timestampHeader: String(now - 5_000),
    deliveryIdHeader: 'dlv_001',
    webhookSecret: secret,
    nowMs: now,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.signatureVersion, 'both');
    assert.equal(ok.deliveryId, 'dlv_001');
  }

  // Tampered payload rejected
  const tampered = payload.replace('RECONCILED', 'FAILED');
  assert.equal(
    verifyYoupiWebhookSignature({
      rawBody: tampered,
      signatureHeader: sigV1,
      timestampHeader: String(now - 5_000),
      webhookSecret: secret,
      nowMs: now,
    }).ok,
    false,
  );

  // Stale timestamp rejected
  assert.equal(
    verifyYoupiWebhookSignature({
      rawBody: payload,
      signatureHeader: sigV1,
      timestampHeader: String(now - 5_000),
      webhookSecret: secret,
      toleranceMs: 1000,
      nowMs: now,
    }).ok,
    false,
  );

  // Mismatched deliveryId rejected
  assert.equal(
    verifyYoupiWebhookSignature({
      rawBody: payload,
      signatureHeader: sigV1,
      timestampHeader: String(now - 5_000),
      deliveryIdHeader: 'dlv_tampered',
      webhookSecret: secret,
      nowMs: now,
    }).ok,
    false,
  );
});

test('evaluateSettlementDecision blocks OBSERVED_SUCCESS, MANUAL_REVIEW, COD SUCCESS, and amount mismatches', () => {
  const order = {
    orderId: 'SCX-ORD-100',
    paymentId: 'pay_100',
    amountPaise: '199900',
    currency: 'INR' as const,
  };

  const obs = evaluateSettlementDecision({
    payload: { orderId: 'SCX-ORD-100', paymentId: 'pay_100', status: 'OBSERVED_SUCCESS', method: 'UPI', currency: 'INR', amountPaise: '199900' },
    order,
    gatewaySnapshot: null,
    requireGatewayRecheck: true,
  });
  assert.equal(obs.shouldActivate, false);
  assert.equal(obs.nextStatus, 'OBSERVED_SUCCESS');

  const review = evaluateSettlementDecision({
    payload: { orderId: 'SCX-ORD-100', paymentId: 'pay_100', status: 'MANUAL_REVIEW', method: 'UPI', currency: 'INR', amountPaise: '199900' },
    order,
    gatewaySnapshot: null,
    requireGatewayRecheck: true,
  });
  assert.equal(review.shouldActivate, false);
  assert.equal(review.nextStatus, 'MANUAL_REVIEW');

  const cod = evaluateSettlementDecision({
    payload: { orderId: 'SCX-ORD-100', paymentId: 'pay_100', status: 'SUCCESS', method: 'COD', currency: 'INR', amountPaise: '199900' },
    order,
    gatewaySnapshot: null,
    requireGatewayRecheck: true,
  });
  assert.equal(cod.shouldActivate, false);
  assert.equal(cod.nextStatus, 'COD_NOT_ACCEPTED');

  const mismatch = evaluateSettlementDecision({
    payload: { orderId: 'SCX-ORD-100', paymentId: 'pay_100', status: 'RECONCILED', method: 'UPI', currency: 'INR', amountPaise: '20000' },
    order,
    gatewaySnapshot: { orderId: 'SCX-ORD-100', paymentId: 'pay_100', status: 'RECONCILED', method: 'UPI', currency: 'INR', amountPaise: '20000' },
    requireGatewayRecheck: true,
  });
  assert.equal(mismatch.shouldActivate, false);
  assert.equal(mismatch.nextStatus, 'HOLD_MISMATCH');
});

test('evaluateSettlementDecision activates only when RECONCILED UPI matches server order and gateway re-check', () => {
  const order = {
    orderId: 'SCX-ORD-200',
    paymentId: 'pay_200',
    amountPaise: '20000',
    currency: 'INR' as const,
  };
  const validSnapshot = {
    orderId: 'SCX-ORD-200',
    paymentId: 'pay_200',
    status: 'RECONCILED',
    settlementState: 'RECONCILED',
    method: 'UPI',
    currency: 'INR',
    amountPaise: '20000',
  };

  // Without gateway snapshot when re-check required -> held
  const held = evaluateSettlementDecision({
    payload: validSnapshot,
    order,
    gatewaySnapshot: null,
    requireGatewayRecheck: true,
  });
  assert.equal(held.shouldActivate, false);

  // With mismatched gateway snapshot -> held
  const gwMismatch = evaluateSettlementDecision({
    payload: validSnapshot,
    order,
    gatewaySnapshot: { ...validSnapshot, status: 'MANUAL_REVIEW' },
    requireGatewayRecheck: true,
  });
  assert.equal(gwMismatch.shouldActivate, false);
  assert.equal(gwMismatch.nextStatus, 'MANUAL_REVIEW');

  // With matching reconciled snapshot -> activated!
  const active = evaluateSettlementDecision({
    payload: validSnapshot,
    order,
    gatewaySnapshot: validSnapshot,
    requireGatewayRecheck: true,
  });
  assert.equal(active.shouldActivate, true);
  assert.equal(active.nextStatus, 'RECONCILED');
});

test('end-to-end order creation, webhook dedup, and independent gateway re-check work cleanly', async () => {
  const dir = makeTempDir();
  const now = 1_750_000_000_000;
  const secret = 'e2e-webhook-secret';
  let capturedPaymentId = '';
  let capturedOrderId = '';
  let gatewayMode: 'RECONCILED' | 'OBSERVED_SUCCESS' = 'RECONCILED';

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/v1/payments') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { orderId: string; amount: string };
      capturedOrderId = body.orderId;
      capturedPaymentId = 'pay_e2e_001';
      assert.equal(body.amount, '200.00');
      return new Response(
        JSON.stringify({
          paymentId: capturedPaymentId,
          orderId: capturedOrderId,
          status: 'PENDING',
          checkoutUrl: `https://checkout.scarvex.test/pay/${capturedPaymentId}`,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/v1/payments/pay_e2e_001')) {
      return new Response(
        JSON.stringify({
          paymentId: capturedPaymentId,
          orderId: capturedOrderId,
          status: gatewayMode,
          settlementState: gatewayMode === 'RECONCILED' ? 'RECONCILED' : 'NOT_RECONCILED',
          method: 'UPI',
          currency: 'INR',
          amountPaise: '20000',
          utr: 'UTR123456789',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('not found', { status: 404 });
  };

  const service = createYoupiService({
    dataDir: dir,
    fetchImpl: mockFetch,
    nowMs: () => now,
    env: {
      YOUPI_API_URL: 'https://api.scarvex.test',
      YOUPI_CHECKOUT_URL: 'https://checkout.scarvex.test',
      YOUPI_MERCHANT_ID: 'm_test',
      YOUPI_MERCHANT_API_KEY: 'mk_test',
      YOUPI_WEBHOOK_SECRET: secret,
      YOUPI_REQUIRE_GATEWAY_RECHECK: 'true',
      YOUPI_ALLOW_LOCALHOST: 'false',
    },
  });

  const created = await service.createOrderForUser({
    userId: 'uid_alice',
    userEmail: 'alice@example.com',
    planId: 'scholar_monthly',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  // Send webhook claiming RECONCILED while gateway still reports OBSERVED_SUCCESS
  gatewayMode = 'OBSERVED_SUCCESS';
  const body1 = JSON.stringify({
    event: 'youpi.payment_reconciled',
    deliveryId: 'dlv_e2e_1',
    timestamp: now,
    orderId: created.order.orderId,
    paymentId: capturedPaymentId,
    status: 'RECONCILED',
    method: 'UPI',
    currency: 'INR',
    amountPaise: '20000',
  });
  const wh1 = await service.handleWebhook({
    rawBody: body1,
    signatureHeader: signHmac(body1, secret),
    timestampHeader: String(now),
    deliveryIdHeader: 'dlv_e2e_1',
  });
  assert.equal(wh1.ok, true);
  if (wh1.ok) assert.equal(wh1.activated, false);
  assert.equal(service.getUserBillingSnapshot('uid_alice').subscription, null);

  // Duplicate delivery is ignored idempotently
  const dup = await service.handleWebhook({
    rawBody: body1,
    signatureHeader: signHmac(body1, secret),
    timestampHeader: String(now),
    deliveryIdHeader: 'dlv_e2e_1',
  });
  assert.equal(dup.ok, true);
  if (dup.ok) assert.equal(dup.duplicate, true);

  // Now gateway confirms RECONCILED on a new delivery -> activates subscription
  gatewayMode = 'RECONCILED';
  const body2 = JSON.stringify({
    event: 'youpi.payment_reconciled',
    deliveryId: 'dlv_e2e_2',
    timestamp: now,
    orderId: created.order.orderId,
    paymentId: capturedPaymentId,
    status: 'RECONCILED',
    method: 'UPI',
    currency: 'INR',
    amountPaise: '20000',
  });
  const wh2 = await service.handleWebhook({
    rawBody: body2,
    signatureHeader: signHmac(body2, secret),
    timestampHeader: String(now),
    deliveryIdHeader: 'dlv_e2e_2',
  });
  assert.equal(wh2.ok, true);
  if (wh2.ok) assert.equal(wh2.activated, true);

  const sub = service.getUserBillingSnapshot('uid_alice').subscription;
  assert.ok(sub);
  assert.equal(sub.status, 'ACTIVE');
  assert.equal(sub.planId, 'scholar_monthly');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('terminal states FAILED, EXPIRED, and CANCELLED never activate access', () => {
  const order = {
    orderId: 'SCX-ORD-300',
    paymentId: 'pay_300',
    amountPaise: '499900',
    currency: 'INR' as const,
  };
  for (const status of ['FAILED', 'EXPIRED', 'CANCELLED'] as const) {
    const decision = evaluateSettlementDecision({
      payload: { orderId: 'SCX-ORD-300', paymentId: 'pay_300', status, method: 'UPI', currency: 'INR', amountPaise: '499900' },
      order,
      gatewaySnapshot: null,
      requireGatewayRecheck: false,
    });
    assert.equal(decision.shouldActivate, false);
    assert.equal(decision.nextStatus, status);
  }
});

test('unconfigured service refuses checkout honestly with 503', async () => {
  const dir = makeTempDir();
  const service = createYoupiService({ dataDir: dir, env: {} });
  const result = await service.createOrderForUser({
    userId: 'uid_bob',
    userEmail: 'bob@example.com',
    planId: 'pro_yearly',
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 503);
    assert.match(result.error, /not connected/i);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
