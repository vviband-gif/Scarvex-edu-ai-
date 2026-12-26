import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  UPLOAD_POLICIES,
  validateEmail,
  validateFileUpload,
  validateHttpsUrl,
  validateTextLength,
} from '../src/lib/inputValidation.ts';
import {
  computeBackoffDelayMs,
  fetchWithResilience,
  isRetryableHttpStatus,
} from '../src/lib/httpResilience.ts';
import { clearDlqItem, enqueueJobWithDlq, getDlqSnapshot } from '../serverJobQueue.ts';

const rootDir = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('public/_headers defines CSP, HSTS, immutable /assets/ caching, and fresh index.html', () => {
  const headers = read('public/_headers');
  assert.ok(headers.includes('Content-Security-Policy:'));
  assert.ok(headers.includes('Strict-Transport-Security:'));
  assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
  assert.ok(headers.includes('/index.html'));
  assert.ok(headers.includes('no-cache, no-store, must-revalidate'));
  assert.ok(headers.includes('/assets/*'));
  assert.ok(headers.includes('public, max-age=31536000, immutable'));
});

test('inputValidation enforces email, HTTPS URL, length, and file upload MIME/ext/size rules', () => {
  assert.equal(validateEmail('student@example.edu').ok, true);
  assert.equal(validateEmail('not-an-email').ok, false);
  assert.equal(validateHttpsUrl('https://scarvexeduai.ai.studio/').ok, true);
  assert.equal(validateHttpsUrl('http://insecure.example.com/').ok, false);
  assert.equal(validateHttpsUrl('javascript:alert(1)').ok, false);
  assert.equal(validateTextLength('hello', { label: 'Title', min: 3, max: 10 }).ok, true);
  assert.equal(validateTextLength('hi', { label: 'Title', min: 3, max: 10 }).ok, false);

  assert.equal(
    validateFileUpload({ name: 'cell.glb', size: 1024, type: 'model/gltf-binary' }, UPLOAD_POLICIES.model3d).ok,
    true,
  );
  assert.equal(
    validateFileUpload({ name: 'virus.exe', size: 1024, type: 'application/octet-stream' }, UPLOAD_POLICIES.model3d).ok,
    false,
  );
  assert.equal(
    validateFileUpload({ name: 'huge.glb', size: 20 * 1024 * 1024, type: 'model/gltf-binary' }, UPLOAD_POLICIES.model3d).ok,
    false,
  );
  assert.equal(
    validateFileUpload({ name: 'fake.png', size: 1024, type: 'image/svg+xml' }, UPLOAD_POLICIES.image).ok,
    false,
  );
});

test('fetchWithResilience retries 429/5xx with exponential backoff (1s,2s,4s) and skips 4xx client errors', async () => {
  assert.equal(isRetryableHttpStatus(429), true);
  assert.equal(isRetryableHttpStatus(503), true);
  assert.equal(isRetryableHttpStatus(400), false);
  assert.equal(isRetryableHttpStatus(404), false);

  assert.equal(computeBackoffDelayMs(0, [1000, 2000, 4000], 0), 1000);
  assert.equal(computeBackoffDelayMs(1, [1000, 2000, 4000], 0), 2000);
  assert.equal(computeBackoffDelayMs(2, [1000, 2000, 4000], 0), 4000);

  // 404 should NOT be retried
  let calls404 = 0;
  const r404 = await fetchWithResilience(
    'https://example.test/missing',
    {},
    {
      retries: 3,
      sleepFn: async () => {},
      fetchFn: async () => {
        calls404 += 1;
        return new Response('nope', { status: 404 });
      },
    },
  );
  assert.equal(r404.status, 404);
  assert.equal(calls404, 1);

  // 503 then 200 should retry once and succeed
  let calls503 = 0;
  const slept: number[] = [];
  const rOk = await fetchWithResilience(
    'https://example.test/flaky',
    {},
    {
      retries: 3,
      jitterMs: 0,
      sleepFn: async (ms) => {
        slept.push(ms);
      },
      fetchFn: async () => {
        calls503 += 1;
        if (calls503 === 1) return new Response('busy', { status: 503 });
        return new Response('ok', { status: 200 });
      },
    },
  );
  assert.equal(rOk.status, 200);
  assert.equal(calls503, 2);
  assert.deepEqual(slept, [1000]);

  // Concurrent identical GETs deduplicate to 1 upstream call
  let callsDedupe = 0;
  const mockSlowOk: typeof fetch = async () => {
    callsDedupe += 1;
    await new Promise((r) => setTimeout(r, 15));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const [a, b] = await Promise.all([
    fetchWithResilience('https://example.test/dedupe', {}, { fetchFn: mockSlowOk }),
    fetchWithResilience('https://example.test/dedupe', {}, { fetchFn: mockSlowOk }),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(callsDedupe, 1);
});

test('serverJobQueue moves repeatedly failing jobs to the dead-letter queue', async () => {
  const jobId = enqueueJobWithDlq(
    'test_dlq_job',
    { item: 1 },
    async () => {
      throw new Error('upstream down');
    },
    { maxRetries: 1, baseDelayMs: 5 },
  );
  await new Promise((r) => setTimeout(r, 320));
  const entry = getDlqSnapshot().find((e) => e.id === jobId);
  assert.ok(entry, 'Expected failed job to land in DLQ');
  assert.equal(entry.attempts, 2);
  assert.equal(clearDlqItem(jobId), true);
});

test('UX reliability safeguards exist: panel ErrorBoundary, scroll preservation, reduced motion, and WCAG accent token', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes('<ErrorBoundary variant="panel" resetKey={activeSection}>'));

  const shell = read('src/components/AppShell.tsx');
  assert.ok(shell.includes('sectionScrollMapRef'));

  const css = read('src/index.css');
  assert.ok(css.includes('--accent-accessible-bg: #0066E6'));
  assert.ok(css.includes('--accent-accessible-bg: #7C3AED'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes(':focus-visible'));

  const srv = read('server.ts');
  assert.ok(srv.includes('stopJobQueueTimers()'));
  assert.ok(srv.includes('FORCE_HTTPS'));
});
