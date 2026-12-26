import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUTH_LOCKOUT_DURATION_MS,
  AUTH_LOCKOUT_MAX_ATTEMPTS,
  createAuthLockoutEngine,
  validateStrictObject,
} from '../serverAuthSecurity.ts';

test('validateStrictObject accepts valid payloads and trims strings', () => {
  const result = validateStrictObject<{ email: string; scope: string; age?: number; accept?: boolean }>(
    { email: '  student@example.com  ', scope: 'login', age: 20, accept: true },
    {
      email: { type: 'string', required: true, email: true, maxLength: 254 },
      scope: { type: 'string', required: true, enum: ['login', 'signup', 'forgot', 'otp'] },
      age: { type: 'number', required: false, integer: true, min: 13, max: 120 },
      accept: { type: 'boolean', required: false },
    },
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.email, 'student@example.com');
    assert.equal(result.value.scope, 'login');
    assert.equal(result.value.age, 20);
    assert.equal(result.value.accept, true);
  }
});

test('validateStrictObject rejects unexpected and forbidden mass-assignment fields', () => {
  for (const forbidden of ['role', 'isAdmin', 'plan', 'userId', 'uid']) {
    const result = validateStrictObject(
      { email: 'user@example.com', scope: 'login', [forbidden]: 'admin' },
      {
        email: { type: 'string', required: true, email: true },
        scope: { type: 'string', required: true, enum: ['login', 'signup'] },
      },
    );
    assert.equal(result.ok, false, `Expected ${forbidden} to be rejected`);
    if (!result.ok) {
      assert.equal(result.status, 400);
      assert.ok(result.fields?.[forbidden]);
    }
  }

  const protoAttempt = validateStrictObject(
    JSON.parse('{"email":"user@example.com","__proto__":{"isAdmin":true}}'),
    { email: { type: 'string', required: true, email: true } },
  );
  assert.equal(protoAttempt.ok, false);
});

test('validateStrictObject rejects non-objects, bad types, invalid email, bad enums, and out-of-range values', () => {
  const schema = {
    email: { type: 'string' as const, required: true, email: true, maxLength: 50 },
    scope: { type: 'string' as const, required: true, enum: ['login', 'signup'] as const },
    attempts: { type: 'number' as const, required: false, integer: true, min: 1, max: 5 },
    flag: { type: 'boolean' as const, required: false },
  };

  assert.equal(validateStrictObject(null, schema).ok, false);
  assert.equal(validateStrictObject(['a'], schema).ok, false);
  assert.equal(validateStrictObject({ email: 'not-an-email', scope: 'login' }, schema).ok, false);
  assert.equal(validateStrictObject({ email: 'a@b.com', scope: 'admin_login' }, schema).ok, false);
  assert.equal(validateStrictObject({ email: 'a@b.com', scope: 'login', attempts: 99 }, schema).ok, false);
  assert.equal(validateStrictObject({ email: 'a@b.com', scope: 'login', attempts: 2.5 }, schema).ok, false);
  assert.equal(validateStrictObject({ email: 'a@b.com', scope: 'login', flag: 'true' }, schema).ok, false);
});

test('auth lockout engine locks after 5 failed attempts for 15 minutes per IP and per account', () => {
  let now = 1_700_000_000_000;
  const engine = createAuthLockoutEngine({
    maxAttempts: 5,
    lockoutMs: 15 * 60 * 1000,
    windowMs: 15 * 60 * 1000,
    hashSecret: 'test-secret-key-for-auth-security-tests',
    nowFn: () => now,
  });

  assert.equal(AUTH_LOCKOUT_MAX_ATTEMPTS, 5);
  assert.equal(AUTH_LOCKOUT_DURATION_MS, 15 * 60 * 1000);

  const email = 'PrivateLearner@Example.com';
  for (let i = 1; i <= 4; i++) {
    const res = engine.recordFailure({ ip: '203.0.113.10', email, scope: 'login' });
    assert.equal(res.locked, false);
    assert.equal(res.failedAttempts, i);
    assert.equal(res.remainingAttempts, 5 - i);
  }

  // Raw email must NEVER appear in internal bucket keys
  const storedKeys = engine._inspectRawKeysForTest();
  assert.ok(storedKeys.length > 0);
  for (const k of storedKeys) {
    assert.equal(k.toLowerCase().includes('privatelearner'), false);
    assert.equal(k.toLowerCase().includes('example.com'), false);
    assert.equal(k.includes('203.0.113.10'), false);
  }

  // 5th failure locks BOTH the IP and the hashed account
  const fifth = engine.recordFailure({ ip: '203.0.113.10', email, scope: 'login' });
  assert.equal(fifth.locked, true);
  assert.equal(fifth.remainingAttempts, 0);
  assert.equal(fifth.retryAfterSec, 900);

  // Different IP trying same account is also locked
  const otherIpSameAcct = engine.getStatus({ ip: '198.51.100.7', email, scope: 'login' });
  assert.equal(otherIpSameAcct.locked, true);

  // Same IP trying different account is also locked
  const sameIpOtherAcct = engine.getStatus({
    ip: '203.0.113.10',
    email: 'other@example.com',
    scope: 'login',
  });
  assert.equal(sameIpOtherAcct.locked, true);

  // Still locked after 14 minutes
  now += 14 * 60 * 1000;
  const stillLocked = engine.getStatus({ ip: '203.0.113.10', email, scope: 'login' });
  assert.equal(stillLocked.locked, true);
  assert.equal(stillLocked.retryAfterSec, 60);

  // Automatically unlocked after 15 minutes
  now += 61 * 1000;
  const unlocked = engine.getStatus({ ip: '203.0.113.10', email, scope: 'login' });
  assert.equal(unlocked.locked, false);
  assert.equal(unlocked.remainingAttempts, 5);
});

test('auth lockout engine supports forceLock and authenticated clearOnSuccess', () => {
  const now = 1_700_000_000_000;
  const engine = createAuthLockoutEngine({
    hashSecret: 'test-secret-clear',
    nowFn: () => now,
  });

  const forced = engine.recordFailure({
    ip: '203.0.113.55',
    email: 'student@scarvex.test',
    scope: 'login',
    forceLock: true,
  });
  assert.equal(forced.locked, true);
  assert.equal(forced.retryAfterSec, 900);

  engine.clearOnSuccess({
    ip: '203.0.113.55',
    email: 'student@scarvex.test',
    scope: 'login',
  });

  const afterClear = engine.getStatus({
    ip: '203.0.113.55',
    email: 'student@scarvex.test',
    scope: 'login',
  });
  assert.equal(afterClear.locked, false);
  assert.equal(afterClear.failedAttempts, 0);
});

test('AuthCardForm removes email-enumeration leaks and renders cooldown feedback', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AuthCardForm.tsx'), 'utf8');
  assert.equal(src.includes('No account found for this email address'), false);
  assert.equal(src.includes('This email is already registered'), false);
  assert.equal(src.includes('Invalid email or password. Please check your details and try again.'), true);
  assert.equal(src.includes('If an account exists for that email, a password reset link has been sent.'), true);
  assert.equal(src.includes('lockoutRemainingSec > 0'), true);
  assert.equal(src.includes('/api/auth/attempt/status'), true);
  assert.equal(src.includes('/api/auth/attempt/record-failure'), true);
  assert.equal(src.includes('/api/auth/attempt/clear'), true);
});

test('Firestore rules and blueprint contain zero custom password fields (delegated to Firebase Auth)', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprint = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
  assert.equal(/"password"\s*:/i.test(blueprint), false);
  assert.equal(/"passwordHash"\s*:/i.test(blueprint), false);
  assert.equal(/\.password\b/i.test(rules), false);
});
