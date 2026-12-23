import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import {
  calculateServerAge,
  createParentalConsentService,
  type VerifiedActor,
} from '../serverParentalConsent.ts';

function createTestHarness(options?: {
  kycConfigured?: boolean;
  kycVerified?: boolean;
}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scarvex-consent-test-'));
  const storeFilePath = path.join(tmpDir, 'store.json');
  let clockMs = Date.parse('2026-12-23T10:00:00.000Z');

  const actors: Record<string, VerifiedActor> = {
    'tok-adult': { uid: 'uid_adult', email: 'adult@example.com', emailVerified: true, displayName: 'Adult User', isAdmin: false },
    'tok-minor1': { uid: 'uid_minor1', email: 'minor1@example.com', emailVerified: true, displayName: 'Aarav', isAdmin: false },
    'tok-minor2': { uid: 'uid_minor2', email: 'minor2@example.com', emailVerified: true, displayName: 'Ananya', isAdmin: false },
    'tok-guardian': { uid: 'uid_guardian', email: 'parent@example.com', emailVerified: true, displayName: 'Parent One', isAdmin: false },
    'tok-stranger': { uid: 'uid_stranger', email: 'stranger@example.com', emailVerified: true, displayName: 'Stranger', isAdmin: false },
    'tok-admin': { uid: 'uid_admin', email: 'vviband@gmail.com', emailVerified: true, displayName: 'Admin', isAdmin: true },
  };

  const service = createParentalConsentService({
    storeFilePath,
    hmacSecret: 'test-hmac-secret-do-not-use-in-prod-123456',
    now: () => clockMs,
    verifyToken: async (tok) => actors[tok] || null,
    sendInviteEmail: async () => 'provider_not_configured',
    externalKycVerify: async () => {
      if (!options?.kycConfigured) {
        return {
          configured: false,
          verified: false,
          provider: 'unconfigured',
          note: 'No KYC provider configured.',
        };
      }
      return {
        configured: true,
        verified: Boolean(options.kycVerified),
        provider: 'mock-approved-kyc',
        referenceId: 'REF-TEST-001',
        note: options.kycVerified ? 'Adult guardian verified.' : 'Verification declined.',
      };
    },
    cameraAnalyzeFn: async () => ({
      estimate: 'uncertain_range',
      lightingOk: true,
      confidenceNote: 'Uncertain only — never verified age.',
      providerUsed: 'test-ephemeral-mock',
    }),
  });

  const app = express();
  app.use(express.json());
  app.use('/api/ai', service.enforceConsentAccess);
  app.post('/api/ai/test', (_req, res) => {
    res.json({ ok: true, aiAllowed: true });
  });
  service.registerRoutes(app);

  const server = http.createServer(app);
  return {
    storeFilePath,
    advanceTime: (ms: number) => {
      clockMs += ms;
    },
    start: () =>
      new Promise<string>((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          resolve(`http://127.0.0.1:${port}`);
        });
      }),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          resolve();
        });
      }),
  };
}

async function reqJson(baseUrl: string, urlPath: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const resp = await fetch(`${baseUrl}${urlPath}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, any>;
  return { status: resp.status, data };
}

test('calculateServerAge handles adult, minor, under-13, and invalid DOBs strictly', () => {
  const ref = Date.parse('2026-12-23T00:00:00Z');
  assert.equal(calculateServerAge('2000-01-10', ref).isMinor, false);
  assert.equal(calculateServerAge('2000-01-10', ref).ageBand, '18_plus');
  assert.equal(calculateServerAge('2011-05-01', ref).isMinor, true);
  assert.equal(calculateServerAge('2011-05-01', ref).ageBand, '13_to_17');
  assert.equal(calculateServerAge('2016-05-01', ref).ageBand, 'under_13');
  assert.equal(calculateServerAge('2029-01-01', ref).valid, false);
  assert.equal(calculateServerAge('2010-02-31', ref).valid, false);
});

test('full lifecycle: adult NOT_REQUIRED, minor PENDING, invite, honest unconfigured KYC guard, rejection, expiry, resend', async () => {
  const h = createTestHarness({ kycConfigured: false });
  const base = await h.start();
  try {
    // 1. Adult registration -> NOT_REQUIRED + AI allowed
    const adultRes = await reqJson(base, '/api/consent/check-age-eligibility', {
      method: 'POST',
      token: 'tok-adult',
      body: { dateOfBirth: '1999-04-12' },
    });
    assert.equal(adultRes.status, 200);
    assert.equal(adultRes.data.consentStatus, 'NOT_REQUIRED');
    const adultAi = await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-adult' });
    assert.equal(adultAi.status, 200);

    // 2. Minor registration -> PENDING + DOB minimized + AI blocked on backend
    const minorDob = '2012-08-19';
    const minorRes = await reqJson(base, '/api/consent/check-age-eligibility', {
      method: 'POST',
      token: 'tok-minor1',
      body: { dateOfBirth: minorDob, studentDisplayName: 'Aarav' },
    });
    assert.equal(minorRes.status, 200);
    assert.equal(minorRes.data.consentStatus, 'PENDING');
    assert.equal(minorRes.data.eligibility.birthYear, 2012);
    assert.equal(minorRes.data.eligibility.birthMonth, 8);
    // Verify raw full DOB string is NEVER written to store file!
    const rawDisk = fs.readFileSync(h.storeFilePath, 'utf8');
    assert.equal(rawDisk.includes(minorDob), false, 'Full DOB must not persist on disk');

    const minorAiBlocked = await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-minor1' });
    assert.equal(minorAiBlocked.status, 403);
    assert.equal(minorAiBlocked.data.code, 'PARENTAL_CONSENT_REQUIRED');

    // 3. Guardian invitation created (honest emailDeliveryStatus, raw token NOT persisted)
    const inv = await reqJson(base, '/api/consent/invitations', {
      method: 'POST',
      token: 'tok-minor1',
      body: { guardianName: 'Parent One', guardianEmail: 'parent@example.com', relationship: 'Parent' },
    });
    assert.equal(inv.status, 201);
    assert.equal(inv.data.emailDeliveryStatus, 'provider_not_configured');
    const token = new URL(inv.data.portalUrl).searchParams.get('token')!;
    assert.match(token, /^[a-f0-9]{64}$/);
    const rawAfterInv = fs.readFileSync(h.storeFilePath, 'utf8');
    assert.equal(rawAfterInv.includes(token), false, 'Raw invitation token must never be persisted');

    // Sending invite must NEVER unlock AI access!
    const stillBlocked = await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-minor1' });
    assert.equal(stillBlocked.status, 403);

    // 4. Student cannot link as own guardian
    const selfLink = await reqJson(base, `/api/consent/guardian/portal?token=${token}`, { token: 'tok-minor1' });
    assert.equal(selfLink.status, 403);

    // 5. Invalid token rejected
    const badVal = await reqJson(base, '/api/consent/invitations/validate?token=deadbeef');
    assert.equal(badVal.status, 400);

    // 6. Expiry + Resend rotates token cleanly
    h.advanceTime(73 * 60 * 60 * 1000);
    const expiredVal = await reqJson(base, `/api/consent/invitations/validate?token=${token}`);
    assert.equal(expiredVal.status, 410);

    const resent = await reqJson(base, '/api/consent/invitations/resend', {
      method: 'POST',
      token: 'tok-minor1',
      body: { inviteId: inv.data.inviteId, guardianEmail: 'parent@example.com' },
    });
    assert.equal(resent.status, 200);
    const freshToken = new URL(resent.data.portalUrl).searchParams.get('token')!;
    assert.notEqual(freshToken, token);

    // 7. Guardian links via fresh token
    const portal = await reqJson(base, `/api/consent/guardian/portal?token=${freshToken}`, { token: 'tok-guardian' });
    assert.equal(portal.status, 200);
    assert.equal(portal.data.students.length, 1);
    const reqId = portal.data.students[0].activeRequest.requestId;

    // 8. Unconfigured KYC honestly returns PROVIDER_NOT_CONFIGURED & blocks APPROVED!
    const ver = await reqJson(base, '/api/consent/guardian/verify', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: reqId },
    });
    assert.equal(ver.status, 200);
    assert.equal(ver.data.verificationOutcome, 'PROVIDER_NOT_CONFIGURED');

    const blockedApprove = await reqJson(base, '/api/consent/guardian/decision', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: reqId, decision: 'APPROVED' },
    });
    assert.equal(blockedApprove.status, 403);
    assert.equal(blockedApprove.data.code, 'GUARDIAN_VERIFICATION_REQUIRED');

    // 9. Unauthorized stranger cannot act on student consent
    const strangerAttempt = await reqJson(base, '/api/consent/guardian/decision', {
      method: 'POST',
      token: 'tok-stranger',
      body: { requestId: reqId, decision: 'REJECTED' },
    });
    assert.equal(strangerAttempt.status, 403);

    // 10. Rejection succeeds & keeps AI blocked
    const rejected = await reqJson(base, '/api/consent/guardian/decision', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: reqId, decision: 'REJECTED', reason: 'Declined pending review' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.status, 'REJECTED');
    assert.equal((await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-minor1' })).status, 403);

    // 11. Admin overview gated properly + zero unnecessary PII exposed
    assert.equal((await reqJson(base, '/api/consent/admin/overview', { token: 'tok-stranger' })).status, 403);
    const adminOverview = await reqJson(base, '/api/consent/admin/overview', { token: 'tok-admin' });
    assert.equal(adminOverview.status, 200);
    assert.equal(adminOverview.data.counts.rejected, 1);
    assert.equal(JSON.stringify(adminOverview.data).includes('parent@example.com'), false);
  } finally {
    await h.close();
  }
});

test('verified provider approval, withdrawal immediate lock, multiple students per guardian, and ephemeral camera screening', async () => {
  const h = createTestHarness({ kycConfigured: true, kycVerified: true });
  const base = await h.start();
  try {
    // Link two separate minor students to the same guardian
    await reqJson(base, '/api/consent/check-age-eligibility', {
      method: 'POST',
      token: 'tok-minor1',
      body: { dateOfBirth: '2013-02-01', studentDisplayName: 'Aarav' },
    });
    await reqJson(base, '/api/consent/check-age-eligibility', {
      method: 'POST',
      token: 'tok-minor2',
      body: { dateOfBirth: '2015-07-09', studentDisplayName: 'Ananya' },
    });

    const inv1 = await reqJson(base, '/api/consent/invitations', {
      method: 'POST',
      token: 'tok-minor1',
      body: { guardianName: 'Parent One', guardianEmail: 'parent@example.com', relationship: 'Parent' },
    });
    const inv2 = await reqJson(base, '/api/consent/invitations', {
      method: 'POST',
      token: 'tok-minor2',
      body: { guardianName: 'Parent One', guardianEmail: 'parent@example.com', relationship: 'Parent' },
    });

    await reqJson(base, `/api/consent/guardian/portal?token=${new URL(inv1.data.portalUrl).searchParams.get('token')}`, { token: 'tok-guardian' });
    const portal2 = await reqJson(base, `/api/consent/guardian/portal?token=${new URL(inv2.data.portalUrl).searchParams.get('token')}`, { token: 'tok-guardian' });
    assert.equal(portal2.data.students.length, 2, 'One guardian must support multiple linked students');

    const req1 = portal2.data.students.find((s: any) => s.studentUid === 'uid_minor1').activeRequest.requestId;

    // Verify with mock approved provider -> Approve -> AI unlocked
    const ver = await reqJson(base, '/api/consent/guardian/verify', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: req1 },
    });
    assert.equal(ver.data.verificationOutcome, 'VERIFIED_ADULT_GUARDIAN');

    const approved = await reqJson(base, '/api/consent/guardian/decision', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: req1, decision: 'APPROVED' },
    });
    assert.equal(approved.data.status, 'APPROVED');
    assert.equal((await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-minor1' })).status, 200);

    // Withdraw -> AI immediately blocked + deletion workflow flagged
    const withdrawn = await reqJson(base, '/api/consent/guardian/withdraw', {
      method: 'POST',
      token: 'tok-guardian',
      body: { requestId: req1, reason: 'No longer needed' },
    });
    assert.equal(withdrawn.data.status, 'WITHDRAWN');
    assert.equal(withdrawn.data.deletionWorkflowStatus, 'requested_on_withdrawal');
    assert.equal((await reqJson(base, '/api/ai/test', { method: 'POST', token: 'tok-minor1' })).status, 403);

    // Camera screening returns uncertain non-biometric result with zero retention
    const cam = await reqJson(base, '/api/consent/camera-screening/analyze', {
      method: 'POST',
      token: 'tok-minor1',
      body: { imageBase64: 'dGVzdA==', mimeType: 'image/jpeg' },
    });
    assert.equal(cam.status, 200);
    assert.equal(cam.data.isVerifiedAge, false);
    assert.equal(cam.data.biometricDataRetained, false);
    assert.equal(cam.data.frameDiscardedImmediately, true);

    const rec = await reqJson(base, '/api/consent/camera-screening/record', {
      method: 'POST',
      token: 'tok-minor1',
      body: { screeningStatus: 'completed_uncertain', estimate: 'uncertain_range' },
    });
    assert.equal(rec.status, 200);
  } finally {
    await h.close();
  }
});
