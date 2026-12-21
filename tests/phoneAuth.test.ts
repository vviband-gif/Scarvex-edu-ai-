import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  maskPhoneNumber,
  validateAndNormalizePhone,
} from '../src/lib/phoneCountries';
import {
  createPhoneAuthEngine,
  resolvePhoneAuthConfig,
} from '../serverPhoneAuth';

test('Phone country defaults to India (+91) and normalizes/validates international formats', () => {
  assert.equal(DEFAULT_PHONE_COUNTRY_ISO, 'IN');

  // India 10-digit variations
  const inLocal = validateAndNormalizePhone('98765 43210', 'IN');
  assert.equal(inLocal.valid, true);
  if (inLocal.valid) {
    assert.equal(inLocal.e164, '+919876543210');
    assert.equal(inLocal.country.iso2, 'IN');
    assert.equal(inLocal.masked, maskPhoneNumber('+919876543210'));
  }

  const inTrunkZero = validateAndNormalizePhone('09876543210', 'IN');
  assert.equal(inTrunkZero.valid, true);
  if (inTrunkZero.valid) {
    assert.equal(inTrunkZero.e164, '+919876543210');
  }

  const inWithDialNoPlus = validateAndNormalizePhone('919876543210', 'IN');
  assert.equal(inWithDialNoPlus.valid, true);
  if (inWithDialNoPlus.valid) {
    assert.equal(inWithDialNoPlus.e164, '+919876543210');
  }

  // Invalid Indian number starting with '1' or too short
  assert.equal(validateAndNormalizePhone('1234567890', 'IN').valid, false);
  assert.equal(validateAndNormalizePhone('98765', 'IN').valid, false);

  // US & UK formatting
  const usValid = validateAndNormalizePhone('415 555 2671', 'US');
  assert.equal(usValid.valid, true);
  if (usValid.valid) assert.equal(usValid.e164, '+14155552671');

  const ukValid = validateAndNormalizePhone('07700900123', 'GB');
  assert.equal(ukValid.valid, true);
  if (ukValid.valid) assert.equal(ukValid.e164, '+447700900123');
});

test('Unconfigured SMS provider exposes honest Coming Soon state and never simulates OTP delivery', async () => {
  const cfg = resolvePhoneAuthConfig({});
  assert.equal(cfg.configured, false);
  assert.equal(cfg.comingSoon, true);
  assert.equal(cfg.activeProvider, 'none');

  const engine = createPhoneAuthEngine({
    env: {},
    persistenceFilePath: null,
  });

  const sendRes = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'signup',
    clientIp: '203.0.113.10',
  });

  assert.equal(sendRes.status, 503);
  assert.equal(sendRes.body.ok, false);
  assert.equal(sendRes.body.comingSoon, true);
  assert.equal(sendRes.body.configured, false);
});

test('OTP generation uses hashed storage, single-use consumption, attempt lockout, expiry, and signed proof integrity', async () => {
  let currentNow = 1_750_000_000_000;
  const dispatchedPayloads: Array<{ to: string; code: string; message: string }> = [];

  const mockFetch: typeof fetch = async (_url, init) => {
    const parsed = JSON.parse(String(init?.body || '{}')) as {
      to: string;
      code: string;
      message: string;
    };
    dispatchedPayloads.push(parsed);
    return new Response(JSON.stringify({ queued: true }), { status: 200 });
  };

  const engine = createPhoneAuthEngine({
    env: {
      SMS_GATEWAY_URL: 'https://sms.example.org/send',
      SMS_GATEWAY_API_KEY: 'test-gateway-key',
      PHONE_OTP_EXPIRES_SEC: '120',
      PHONE_OTP_RESEND_COOLDOWN_SEC: '30',
      PHONE_OTP_MAX_ATTEMPTS: '3',
    },
    signingSecret: 'unit-test-hmac-secret-32-chars-minimum',
    fetchFn: mockFetch,
    nowFn: () => currentNow,
    persistenceFilePath: null,
    resendCooldownMs: 30_000,
    otpExpiresInMs: 120_000,
    maxVerifyAttempts: 3,
    maxSendsPerWindow: 3,
  });

  const config = engine.getPublicConfig();
  assert.equal(config.configured, true);
  assert.equal(config.comingSoon, false);
  assert.equal(config.activeProvider, 'http_gateway');

  // 1. Dispatch OTP
  const send1 = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'signup',
    clientIp: '203.0.113.20',
  });
  assert.equal(send1.status, 200);
  assert.equal(send1.body.ok, true);
  assert.equal(dispatchedPayloads.length, 1);

  const sentCode = dispatchedPayloads[0].code;
  assert.match(sentCode, /^\d{6}$/);
  // Never expose plaintext OTP in HTTP response or challenge metadata
  assert.equal(JSON.stringify(send1.body).includes(sentCode), false);
  const challengeId = String(send1.body.challengeId);
  const meta = engine._getChallengeMetaForTest(challengeId);
  assert.ok(meta);
  assert.notEqual(meta.codeHash, sentCode);
  assert.equal(meta.codeHash.length, 64);

  // 2. Resend cooldown enforced
  const immediateResend = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'signup',
    clientIp: '203.0.113.20',
  });
  assert.equal(immediateResend.status, 429);

  // 3. Wrong OTP attempts lock after 3 failures
  const wrongCode = sentCode === '000000' ? '111111' : '000000';
  const fail1 = await engine.verifyOtp({
    challengeId,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: wrongCode,
    clientIp: '203.0.113.20',
  });
  assert.equal(fail1.status, 400);
  assert.equal(fail1.body.attemptsRemaining, 2);

  const fail2 = await engine.verifyOtp({
    challengeId,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: wrongCode,
    clientIp: '203.0.113.20',
  });
  assert.equal(fail2.status, 400);
  assert.equal(fail2.body.attemptsRemaining, 1);

  const fail3 = await engine.verifyOtp({
    challengeId,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: wrongCode,
    clientIp: '203.0.113.20',
  });
  assert.equal(fail3.status, 429);
  assert.equal(fail3.body.locked, true);

  // Even correct code cannot verify locked challenge
  const afterLock = await engine.verifyOtp({
    challengeId,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: sentCode,
    clientIp: '203.0.113.20',
  });
  assert.equal(afterLock.status, 410);

  // 4. Expiry enforcement after advancing clock
  currentNow += 31_000;
  const send2 = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'signup',
    clientIp: '203.0.113.20',
  });
  assert.equal(send2.status, 200);
  const challengeId2 = String(send2.body.challengeId);
  const sentCode2 = dispatchedPayloads[1].code;

  currentNow += 125_000; // past 120s expiry
  const expiredRes = await engine.verifyOtp({
    challengeId: challengeId2,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: sentCode2,
    clientIp: '203.0.113.20',
  });
  assert.equal(expiredRes.status, 410);
  assert.equal(expiredRes.body.expired, true);

  // 5. Valid verification + single-use consumption + HMAC proof linking
  currentNow += 31_000;
  const send3 = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'signup',
    clientIp: '203.0.113.20',
  });
  assert.equal(send3.status, 200);
  const challengeId3 = String(send3.body.challengeId);
  const sentCode3 = dispatchedPayloads[2].code;

  const okRes = await engine.verifyOtp({
    challengeId: challengeId3,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: sentCode3,
    clientIp: '203.0.113.20',
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.verified, true);
  const proof = String(okRes.body.verificationProof);
  assert.ok(proof.includes('.'));

  // Replay same OTP rejected
  const replayOtp = await engine.verifyOtp({
    challengeId: challengeId3,
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: sentCode3,
    clientIp: '203.0.113.20',
  });
  assert.equal(replayOtp.status, 410);

  // Tampered proof rejected
  const tamperedProof = `${proof.slice(0, -4)}AAAA`;
  assert.equal(
    engine.consumeVerificationProof({
      verificationProof: tamperedProof,
      uid: 'uid-student-1',
    }).ok,
    false,
  );

  // Mismatched phone rejected
  assert.equal(
    engine.consumeVerificationProof({
      verificationProof: proof,
      uid: 'uid-student-1',
      expectedPhoneE164: '+919876543211',
    }).ok,
    false,
  );

  // Valid proof consumption succeeds once
  const linked = engine.consumeVerificationProof({
    verificationProof: proof,
    uid: 'uid-student-1',
    expectedPhoneE164: '+919876543210',
  });
  assert.equal(linked.ok, true);
  if (linked.ok) {
    assert.equal(linked.phoneE164, '+919876543210');
    assert.equal(engine.getVerifiedPhoneForUid('uid-student-1')?.maskedPhone, linked.record.maskedPhone);
  }

  // Reusing same verificationProof rejected
  const reuseProof = engine.consumeVerificationProof({
    verificationProof: proof,
    uid: 'uid-student-1',
  });
  assert.equal(reuseProof.ok, false);
  if (!reuseProof.ok) assert.equal(reuseProof.status, 409);

  // 6. Sliding window max sends per phone enforced (4th send within 15m window -> 429)
  currentNow += 31_000;
  const blockedRate = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'login',
    clientIp: '203.0.113.20',
  });
  assert.equal(blockedRate.status, 429);
});

test('Twilio Verify adapter dispatches Verifications and VerificationCheck requests cleanly', async () => {
  const calls: Array<{ url: string; body: string }> = [];

  const mockTwilioFetch: typeof fetch = async (url, init) => {
    const urlStr = String(url);
    const bodyStr = String(init?.body || '');
    calls.push({ url: urlStr, body: bodyStr });
    if (urlStr.endsWith('/Verifications')) {
      return new Response(JSON.stringify({ status: 'pending' }), { status: 201 });
    }
    if (urlStr.endsWith('/VerificationCheck')) {
      const valid = bodyStr.includes('Code=654321');
      return new Response(JSON.stringify({ status: valid ? 'approved' : 'pending', valid }), {
        status: 200,
      });
    }
    return new Response('{}', { status: 404 });
  };

  const engine = createPhoneAuthEngine({
    env: {
      PHONE_AUTH_PROVIDER: 'twilio_verify',
      TWILIO_ACCOUNT_SID: 'AC00000000000000000000000000000000',
      TWILIO_AUTH_TOKEN: 'twilio-secret-token-value',
      TWILIO_VERIFY_SERVICE_SID: 'VA00000000000000000000000000000000',
    },
    signingSecret: 'unit-test-hmac-secret-32-chars-minimum',
    fetchFn: mockTwilioFetch,
    persistenceFilePath: null,
  });

  const cfg = engine.getPublicConfig();
  assert.equal(cfg.activeProvider, 'twilio_verify');
  assert.equal(cfg.configured, true);

  const send = await engine.sendOtp({
    phoneInput: '9876543210',
    countryIso: 'IN',
    purpose: 'login',
  });
  assert.equal(send.status, 200);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes('/Verifications'));

  const check = await engine.verifyOtp({
    challengeId: String(send.body.challengeId),
    phoneInput: '9876543210',
    countryIso: 'IN',
    code: '654321',
  });
  assert.equal(check.status, 200);
  assert.equal(check.body.verified, true);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].url.includes('/VerificationCheck'));
});
