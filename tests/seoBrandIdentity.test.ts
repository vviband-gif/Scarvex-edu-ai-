import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateLlmsTxt,
  generateRobotsTxt,
  generateSitemapXml,
  injectSeoIntoHtml,
  runServerSeoAudit,
} from '../serverSeo';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(buf.subarray(0, 8).equals(pngSig), true, `${filePath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('Official SCARVEX EDU AI logo and favicon assets exist with valid binary formats and dimensions', () => {
  // Real ICO binary header (00 00 01 00) and count >= 1
  for (const icoPath of [path.join(publicDir, 'favicon.ico'), path.join(rootDir, 'favicon.ico')]) {
    const ico = fs.readFileSync(icoPath);
    assert.equal(ico.readUInt16LE(0), 0, `${icoPath} reserved header must be 0`);
    assert.equal(ico.readUInt16LE(2), 1, `${icoPath} must be an ICO image (not PNG renamed .ico)`);
    assert.ok(ico.readUInt16LE(4) >= 3, `${icoPath} should contain multi-size icons (16/32/48)`);
  }

  // PNG dimensions (including Google Search 48px-multiple suite)
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'favicon-16x16.png')), { width: 16, height: 16 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'favicon-32x32.png')), { width: 32, height: 32 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'favicon-48x48.png')), { width: 48, height: 48 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'favicon-96x96.png')), { width: 96, height: 96 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'favicon-144x144.png')), { width: 144, height: 144 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'apple-touch-icon.png')), { width: 180, height: 180 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'android-chrome-192x192.png')), { width: 192, height: 192 });
  assert.deepEqual(readPngDimensions(path.join(publicDir, 'android-chrome-512x512.png')), { width: 512, height: 512 });
  const logoDims = readPngDimensions(path.join(publicDir, 'logo.png'));
  assert.ok(logoDims.width >= 112 && logoDims.height >= 112, 'logo.png must be >= 112x112 for Google Search');
  assert.deepEqual(logoDims, { width: 512, height: 512 });

  // WebP binary signature (RIFF....WEBP)
  const webp = fs.readFileSync(path.join(publicDir, 'logo.webp'));
  assert.equal(webp.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(webp.subarray(8, 12).toString('ascii'), 'WEBP');

  // SVG icons
  for (const svgName of ['favicon.svg', 'icon.svg']) {
    const svg = fs.readFileSync(path.join(publicDir, svgName), 'utf8');
    assert.ok(svg.startsWith('<svg '), `${svgName} must start with <svg`);
    assert.ok(svg.includes('aria-label="SCARVEX EDU AI"'));
    assert.ok(svg.includes('data:image/png;base64,'));
  }
});

test('index.html configures favicons, theme-color, absolute HTTPS metadata, and valid Organization/WebSite/WebPage JSON-LD', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  // Single authoritative metadata tags (zero duplicates)
  assert.equal((html.match(/<title>/gi) || []).length, 1);
  assert.equal((html.match(/rel="canonical"/gi) || []).length, 1);
  assert.equal((html.match(/name="description"/gi) || []).length, 1);
  assert.equal((html.match(/property="og:image"/gi) || []).length, 1);
  assert.equal((html.match(/name="twitter:image"/gi) || []).length, 1);
  assert.equal((html.match(/type="application\/ld\+json"/gi) || []).length, 1);

  // Exact 4 favicon & manifest references requested
  for (const href of [
    '/apple-touch-icon.png',
    '/favicon-32x32.png',
    '/favicon-16x16.png',
    '/site.webmanifest',
  ]) {
    assert.ok(html.includes(`href="${href}"`), `index.html missing favicon/manifest link ${href}`);
  }
  assert.equal((html.match(/rel="manifest"/gi) || []).length, 1, 'Expected exactly one rel="manifest" link');
  assert.equal((html.match(/rel="apple-touch-icon"/gi) || []).length, 1, 'Expected exactly one apple-touch-icon link');
  assert.equal((html.match(/sizes="16x16"/gi) || []).length, 1, 'Expected exactly one sizes="16x16" icon link');
  assert.equal((html.match(/sizes="32x32"/gi) || []).length, 1, 'Expected exactly one sizes="32x32" icon link');
  assert.equal((html.match(/sizes="180x180"/gi) || []).length, 1, 'Expected exactly one sizes="180x180" icon link');
  assert.ok(html.includes('<meta name="theme-color" content="#FFFFFF" />'));
  assert.ok(html.includes('<meta name="apple-mobile-web-app-title" content="SCARVEX EDU AI" />'));

  // Title, description, canonical, and absolute HTTPS social images
  assert.ok(html.includes('<title>SCARVEX EDU AI — Adaptive AI Learning Platform for Students</title>'));
  assert.ok(html.includes('<link rel="canonical" href="https://scarvexeduai.ai.studio/" />'));
  assert.ok(html.includes('content="https://scarvexeduai.ai.studio/og-image.jpg"'));
  assert.ok(
    html.includes(
      'SCARVEX EDU AI is an adaptive AI learning platform featuring an AI study assistant, 3D learning lab, PDF tutor, flashcards, quizzes and educator tools.',
    ),
  );
  assert.equal(/<meta[^>]+name="robots"[^>]+noindex/i.test(html), false);

  // Parse and validate JSON-LD @graph
  const ldMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(ldMatch, 'Missing JSON-LD script');
  const parsed = JSON.parse(ldMatch[1]) as {
    '@context': string;
    '@graph': Array<Record<string, unknown>>;
  };
  assert.equal(parsed['@context'], 'https://schema.org');
  const byType = new Map(parsed['@graph'].map((n) => [String(n['@type']), n]));

  const org = byType.get('Organization');
  assert.ok(org, 'Missing Organization entity');
  assert.equal(org.name, 'SCARVEX EDU AI');
  assert.equal(org.url, 'https://scarvexeduai.ai.studio/');
  assert.equal(org.description, 'Adaptive AI learning platform for students.');
  const logoObj = org.logo as Record<string, unknown>;
  assert.equal(logoObj.url, 'https://scarvexeduai.ai.studio/logo.png');
  assert.equal(logoObj.width, 512);
  assert.equal(logoObj.height, 512);
  assert.equal(org.address, undefined, 'Must not invent business address');
  assert.equal(org.telephone, undefined, 'Must not invent phone number');

  assert.ok(byType.has('WebSite'), 'Missing WebSite entity');
  assert.ok(byType.has('WebPage'), 'Missing WebPage entity');
  assert.equal(byType.has('EducationalOrganization'), false, 'Avoid duplicate/unaccredited EducationalOrganization entity');
});

test('injectSeoIntoHtml preserves favicons, prevents duplicates, and emits canonical Organization schema across routes', () => {
  const baseHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const injected = injectSeoIntoHtml(baseHtml, '/features', 'https://scarvexeduai.ai.studio');

  assert.equal((injected.match(/<title>/gi) || []).length, 1);
  assert.equal((injected.match(/rel="canonical"/gi) || []).length, 1);
  assert.equal((injected.match(/name="description"/gi) || []).length, 1);
  assert.equal((injected.match(/type="application\/ld\+json"/gi) || []).length, 1);
  assert.ok(injected.includes('href="/apple-touch-icon.png"'));
  assert.ok(injected.includes('href="/favicon-32x32.png"'));
  assert.ok(injected.includes('href="/favicon-16x16.png"'));
  assert.ok(injected.includes('href="/site.webmanifest"'));
  assert.equal((injected.match(/rel="manifest"/gi) || []).length, 1);
  assert.ok(injected.includes('href="https://scarvexeduai.ai.studio/features"'));
  assert.ok(injected.includes('https://scarvexeduai.ai.studio/logo.png'));
  assert.ok(injected.includes('https://scarvexeduai.ai.studio/og-image.jpg'));
});

test('robots.txt, sitemap.xml, llms.txt, and Google verification file are synced and valid', () => {
  const robots = fs.readFileSync(path.join(publicDir, 'robots.txt'), 'utf8');
  const sitemap = fs.readFileSync(path.join(publicDir, 'sitemap.xml'), 'utf8');
  const llms = fs.readFileSync(path.join(publicDir, 'llms.txt'), 'utf8');
  const gsc = fs.readFileSync(path.join(publicDir, 'google622f7ba27dcfa963.html'), 'utf8').trim();

  assert.equal(robots, generateRobotsTxt());
  assert.equal(sitemap, generateSitemapXml());
  assert.equal(llms, generateLlmsTxt());
  assert.ok(robots.includes('Allow: /logo.png'));
  assert.ok(robots.includes('Allow: /favicon.ico'));
  assert.ok(robots.includes('Allow: /favicon-16x16.png'));
  assert.ok(robots.includes('Allow: /favicon-48x48.png'));
  assert.ok(robots.includes('Allow: /favicon-96x96.png'));
  assert.ok(robots.includes('Allow: /favicon-144x144.png'));
  assert.ok(robots.includes('Allow: /site.webmanifest'));
  assert.ok(robots.includes('Sitemap: https://scarvexeduai.ai.studio/sitemap.xml'));
  assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(sitemap.includes('<loc>https://scarvexeduai.ai.studio/</loc>'));
  assert.ok(llms.includes('Official Logo: https://scarvexeduai.ai.studio/logo.png'));
  assert.equal(gsc, 'google-site-verification: google622f7ba27dcfa963.html');

  const manifestRaw = fs.readFileSync(path.join(publicDir, 'site.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as {
    name: string;
    short_name: string;
    theme_color: string;
    background_color: string;
    icons: Array<{ src: string; sizes: string; type: string }>;
  };
  assert.equal(manifest.name, 'SCARVEX EDU AI');
  assert.equal(manifest.short_name, 'SCARVEX EDU AI');
  assert.equal(manifest.theme_color, '#ffffff');
  assert.equal(manifest.background_color, '#ffffff');
  assert.ok(manifest.icons.some((i) => i.src === '/android-chrome-192x192.png' && i.sizes === '192x192' && i.type === 'image/png'));
  assert.ok(manifest.icons.some((i) => i.src === '/android-chrome-512x512.png' && i.sizes === '512x512' && i.type === 'image/png'));

  const audit = runServerSeoAudit(rootDir);
  assert.equal(audit.summary.error, 0, `SEO audit reported errors: ${JSON.stringify(audit.checks.filter((c) => c.status === 'ERROR'))}`);
});

test('src/index.css implements the official SCARVEX EDU AI logo-based White and Dark color systems', () => {
  const css = fs.readFileSync(path.join(rootDir, 'src', 'index.css'), 'utf8');
  for (const hex of [
    '#FFFFFF',
    '#F7F9FC',
    '#087BFF',
    '#0056CC',
    '#EAF3FF',
    '#000000',
    '#505866',
    '#E5EAF1',
    '#101010',
    '#171717',
    '#BDBDBD',
    '#303030',
  ]) {
    assert.ok(css.includes(hex), `src/index.css missing official palette token ${hex}`);
  }
});
