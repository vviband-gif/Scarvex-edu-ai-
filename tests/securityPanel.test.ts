import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildOtpAuthUri,
  classifyProbeRequest,
  csvCellSafe,
  generateTotpCode,
  generateTotpSecret,
  hashPasswordScrypt,
  injectAdminGateMetaIfMatched,
  normalizeAdminBasePath,
  parseCookieHeader,
  sanitizeLogString,
  sanitizeRequestHeaders,
  verifyPasswordScrypt,
  verifyTotpCode,
} from '../serverSecurityPanel.ts';

test('normalizeAdminBasePath rejects obvious/unsafe paths and accepts valid hidden slug', () => {
  assert.equal(normalizeAdminBasePath('/admin'), '/_sx_cmd');
  assert.equal(normalizeAdminBasePath('/wp-admin'), '/_sx_cmd');
  assert.equal(normalizeAdminBasePath('/'), '/_sx_cmd');
  assert.equal(normalizeAdminBasePath('/ops-scarvex-ctrl'), '/ops-scarvex-ctrl');
  assert.equal(normalizeAdminBasePath('custom-sec-gate/'), '/custom-sec-gate');
});

test('classifyProbeRequest detects all 10 required attack vector categories', () => {
  assert.equal(classifyProbeRequest('/.env')?.category, 'env_files');
  assert.equal(classifyProbeRequest('/.env.production')?.category, 'env_files');
  assert.equal(classifyProbeRequest('/wp-login.php')?.category, 'wordpress_cms');
  assert.equal(classifyProbeRequest('/xmlrpc.php')?.category, 'wordpress_cms');
  assert.equal(classifyProbeRequest('/wp-admin/install.php')?.category, 'wordpress_cms');
  assert.equal(classifyProbeRequest('/uploads/shell.php')?.category, 'shells_backdoors');
  assert.equal(classifyProbeRequest('/test', 'cmd=eval(1)')?.category, 'shells_backdoors');
  assert.equal(classifyProbeRequest('/.git/config')?.category, 'git_ci');
  assert.equal(classifyProbeRequest('/.gitlab-ci.yml')?.category, 'git_ci');
  assert.equal(classifyProbeRequest('/phpinfo.php')?.category, 'debug_server_info');
  assert.equal(classifyProbeRequest('/actuator/env')?.category, 'debug_server_info');
  assert.equal(classifyProbeRequest('/backup.zip')?.category, 'backups_config');
  assert.equal(classifyProbeRequest('/db/dump.sql')?.category, 'backups_config');
  assert.equal(classifyProbeRequest('/.aws/credentials')?.category, 'cloud_ssh_creds');
  assert.equal(classifyProbeRequest('/keys/id_rsa')?.category, 'cloud_ssh_creds');
  assert.equal(classifyProbeRequest('/admin/login')?.category, 'admin_routes');
  assert.equal(classifyProbeRequest('/phpmyadmin/')?.category, 'admin_routes');
  assert.equal(classifyProbeRequest('/%2e%2e/%2e%2e/etc/passwd')?.category, 'encoded_traversal');
  assert.equal(classifyProbeRequest('/files/a%00.png')?.category, 'encoded_traversal');
  assert.equal(classifyProbeRequest('/cgi-bin/test.cgi')?.category, 'other_suspicious');
  // Legitimate app paths must NOT be flagged
  assert.equal(classifyProbeRequest('/'), null);
  assert.equal(classifyProbeRequest('/api/health'), null);
  assert.equal(classifyProbeRequest('/api/admin/overview'), null);
  assert.equal(classifyProbeRequest('/features'), null);
});

test('sanitizeLogString and sanitizeRequestHeaders prevent XSS and strip secrets', () => {
  const dirty = '<script>alert(1)</script>\r\nInjected';
  const clean = sanitizeLogString(dirty);
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('\n'));
  assert.ok(clean.includes('&lt;script&gt;'));

  const headers = sanitizeRequestHeaders({
    'user-agent': 'BadBot/<img src=x onerror=alert(1)>',
    authorization: 'Bearer secret-token',
    cookie: 'sx_cmd_sess=supersecret',
    'x-csrf-token': 'csrf123',
    host: 'example.com',
  });
  assert.equal(headers.authorization, undefined);
  assert.equal(headers.cookie, undefined);
  assert.equal(headers['x-csrf-token'], undefined);
  assert.equal(headers.host, 'example.com');
  assert.ok(!headers['user-agent'].includes('<img'));
});

test('csvCellSafe neutralizes spreadsheet formula injection', () => {
  assert.equal(csvCellSafe('=CMD|"/c calc"!A0'), '"\'=CMD|""/c calc""!A0"');
  assert.equal(csvCellSafe('+1+1'), '"\'+1+1"');
  assert.equal(csvCellSafe('normal'), '"normal"');
});

test('scrypt password hashing & verification work reliably', () => {
  const hash = hashPasswordScrypt('Str0ng!Scarvex#Passphrase');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPasswordScrypt('Str0ng!Scarvex#Passphrase', hash), true);
  assert.equal(verifyPasswordScrypt('WrongPassword123', hash), false);
});

test('RFC 6238 TOTP generation, otpauth URI, and verification', () => {
  const secret = generateTotpSecret();
  const uri = buildOtpAuthUri({ secret, accountEmail: 'admin@scarvex.test' });
  assert.ok(uri.startsWith('otpauth://totp/'));
  const now = 1_700_000_000_000;
  const code = generateTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, 1, now), true);
  assert.equal(verifyTotpCode(secret, code, 1, now + 25_000), true);
  assert.equal(verifyTotpCode(secret, '000000', 0, now), code === '000000');
});

test('parseCookieHeader parses session cookies safely', () => {
  const parsed = parseCookieHeader('a=1; sx_cmd_sess=abc%3D123; theme=dark');
  assert.equal(parsed.a, '1');
  assert.equal(parsed.sx_cmd_sess, 'abc=123');
  assert.equal(parsed.theme, 'dark');
});

test('injectAdminGateMetaIfMatched injects meta tag ONLY on exact secret path', () => {
  const html = '<html><head><title>App</title></head><body></body></html>';
  const prev = process.env.ADMIN_BASE_PATH;
  process.env.ADMIN_BASE_PATH = '/ops-scarvex-ctrl';
  try {
    assert.equal(injectAdminGateMetaIfMatched(html, '/'), html);
    assert.equal(injectAdminGateMetaIfMatched(html, '/admin'), html);
    const gated = injectAdminGateMetaIfMatched(html, '/ops-scarvex-ctrl');
    assert.ok(gated.includes('name="sx-cmd-base" content="/ops-scarvex-ctrl"'));
    assert.ok(gated.includes('noindex,nofollow,noarchive'));
  } finally {
    if (prev === undefined) delete process.env.ADMIN_BASE_PATH;
    else process.env.ADMIN_BASE_PATH = prev;
  }
});
