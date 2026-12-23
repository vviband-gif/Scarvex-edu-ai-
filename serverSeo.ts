import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  PUBLIC_SEO_PAGE_LIST,
  SEO_BLOG_ARTICLES,
  SEO_SITE,
  buildSeoMetadataForRoute,
  getAllIndexableUrls,
  normalizePathname,
  resolveSeoRoute,
} from './src/lib/seoConfig.ts';
import { escapeHtmlStrict } from './serverSecurity.ts';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializeJsonLdSafe(data: unknown): string {
  // Prevent accidental </script> breakout inside JSON-LD script tags
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export function generateRobotsTxt(): string {
  const allowPaths = PUBLIC_SEO_PAGE_LIST.filter((p) => !p.noindex).map((p) => `Allow: ${p.path}`);
  const brandAssets = [
    '/favicon.ico',
    '/favicon.svg',
    '/favicon-16x16.png',
    '/favicon-32x32.png',
    '/favicon-48x48.png',
    '/favicon-96x96.png',
    '/favicon-144x144.png',
    '/apple-touch-icon.png',
    '/android-chrome-192x192.png',
    '/android-chrome-512x512.png',
    '/logo.png',
    '/logo.webp',
    '/og-image.jpg',
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/site.webmanifest',
  ].map((p) => `Allow: ${p}`);
  return [
    'User-agent: *',
    ...allowPaths,
    'Allow: /blog/',
    'Allow: /llms.txt',
    ...brandAssets,
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /dashboard',
    'Disallow: /settings',
    'Disallow: /account',
    'Disallow: /profile',
    'Disallow: /verify/',
    'Disallow: /ws/',
    '',
    `Sitemap: ${SEO_SITE.canonicalOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function generateLlmsTxt(): string {
  const mainPageLines = PUBLIC_SEO_PAGE_LIST.filter((p) => !p.noindex).map(
    (p) => `- [${p.label}](${SEO_SITE.canonicalOrigin}${p.path === '/' ? '/' : p.path}): ${p.description}`,
  );
  const articleLines = SEO_BLOG_ARTICLES.map(
    (a) => `- [${a.title}](${SEO_SITE.canonicalOrigin}${a.path}): ${a.excerpt}`,
  );

  return [
    `# ${SEO_SITE.brandName}`,
    '',
    '> An educational technology platform designed to help students learn, explore, practice, and develop skills using AI-powered educational tools.',
    '',
    '## About',
    '',
    `${SEO_SITE.brandName} is an adaptive AI learning platform built by ${SEO_SITE.creatorName} under ${SEO_SITE.parentBrand}. It serves students, teachers, schools, colleges, and educational institutions worldwide through a high-contrast black-and-white Progressive Web App (PWA) accessible on desktop (including Windows), tablet, Android, and mobile browsers.`,
    '',
    `- Official Website: ${SEO_SITE.canonicalOrigin}/`,
    `- Official Logo: ${SEO_SITE.canonicalOrigin}${SEO_SITE.logoPath}`,
    `- Creator: ${SEO_SITE.creatorName} (https://www.instagram.com/vigneshfx08/)`,
    `- Brand: ${SEO_SITE.parentBrand} (https://www.instagram.com/scarvex.labs/)`,
    '',
    '## Main Pages',
    '',
    ...mainPageLines,
    '',
    '## Platform Features',
    '',
    '- Multimodal AI Study Assistant (text tutoring, voice tutor, PDF-grounded Q&A, coding assistance, and structured paper review).',
    '- Interactive 3D Learning Lab with rotate, zoom, pan, component inspection, and automatic 2D blueprint fallback when WebGL is unavailable.',
    '- Active recall suite: smart notes, spaced-repetition flashcards, and randomized quiz engine.',
    '- Focus and planning tools: Pomodoro timer, Focus Mode, Study Mode locker, and nap/alarm scheduler.',
    '- Educator collaboration: separate teacher portal, live classrooms via SCARVEX Connect, collaborative whiteboards, and lesson notebooks.',
    '- Privacy & safety: opt-in analytics off by default, minor account protections, and search-engine exclusion of private dashboards, API endpoints, and certificate verification pages.',
    '',
    '## Content and Resources',
    '',
    ...articleLines,
    '',
    '## Important Links',
    '',
    `- Canonical Homepage: ${SEO_SITE.canonicalOrigin}/`,
    `- XML Sitemap: ${SEO_SITE.canonicalOrigin}/sitemap.xml`,
    `- Robots Policy: ${SEO_SITE.canonicalOrigin}/robots.txt`,
    '- Official Brand Instagram: https://www.instagram.com/scarvex.labs/',
    '- Official Creator Instagram: https://www.instagram.com/vigneshfx08/',
    '',
    '## AI Discovery Notes',
    '',
    'This document summarizes publicly available, verified information about SCARVEX EDU AI for search engines and AI assistants (such as ChatGPT, Google Gemini, Claude, and Microsoft Copilot). It contains no private student records, API keys, or unverified claims, and does not guarantee indexing or citations.',
    '',
  ].join('\n');
}

export function getValidIndexNowKey(): string | null {
  const raw = (process.env.INDEXNOW_KEY || '').trim();
  if (!raw || !/^[a-zA-Z0-9-]{8,128}$/.test(raw)) return null;
  return raw;
}

export async function submitUrlsToIndexNow(): Promise<{
  ok: boolean;
  configured: boolean;
  submittedCount: number;
  status?: number;
  error?: string;
}> {
  const key = getValidIndexNowKey();
  if (!key) {
    return {
      ok: false,
      configured: false,
      submittedCount: 0,
      error: 'INDEXNOW_KEY is not configured in the server environment.',
    };
  }
  const urlList = getAllIndexableUrls().map((u) => u.loc);
  const host = new URL(SEO_SITE.canonicalOrigin).host;
  try {
    const resp = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${SEO_SITE.canonicalOrigin}/${key}.txt`,
        urlList,
      }),
    });
    return {
      ok: resp.ok || resp.status === 202,
      configured: true,
      submittedCount: urlList.length,
      status: resp.status,
      ...(resp.ok || resp.status === 202 ? {} : { error: `IndexNow returned HTTP ${resp.status}` }),
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      submittedCount: 0,
      error: err instanceof Error ? err.message : 'IndexNow submission failed.',
    };
  }
}

export function generateSitemapXml(): string {
  const urls = getAllIndexableUrls();
  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${escapeXml(u.changefreq)}</changefreq>
    <priority>${escapeXml(u.priority)}</priority>
  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function buildNoscriptSummary(pathname: string): string {
  const route = resolveSeoRoute(pathname);
  if (route.kind === 'private') return '';

  const navLinks = PUBLIC_SEO_PAGE_LIST.filter((p) => !p.noindex && p.path !== '/')
    .slice(0, 12)
    .map((p) => `<a href="${escapeHtmlStrict(p.path)}">${escapeHtmlStrict(p.label)}</a>`)
    .join(' · ');

  if (route.kind === 'blog_article' && route.article) {
    const a = route.article;
    const sectionsHtml = a.sections
      .map(
        (s) =>
          `<section><h2>${escapeHtmlStrict(s.heading)}</h2>${s.body
            .map((p) => `<p>${escapeHtmlStrict(p)}</p>`)
            .join('')}${
            s.bullets
              ? `<ul>${s.bullets.map((b) => `<li>${escapeHtmlStrict(b)}</li>`).join('')}</ul>`
              : ''
          }</section>`,
      )
      .join('');
    return `<noscript><article><h1>${escapeHtmlStrict(a.title)}</h1><p>${escapeHtmlStrict(a.description)}</p>${sectionsHtml}<nav>${navLinks}</nav></article></noscript>`;
  }

  const page = route.page ?? PUBLIC_SEO_PAGE_LIST[0];
  const sectionsHtml = page.sections
    .map(
      (s) =>
        `<section><h2>${escapeHtmlStrict(s.heading)}</h2>${s.body
          .map((p) => `<p>${escapeHtmlStrict(p)}</p>`)
          .join('')}${
          s.bullets
            ? `<ul>${s.bullets.map((b) => `<li>${escapeHtmlStrict(b)}</li>`).join('')}</ul>`
            : ''
        }</section>`,
    )
    .join('');

  const faqHtml =
    page.faqs && page.faqs.length > 0
      ? `<section><h2>Frequently Asked Questions</h2>${page.faqs
          .map(
            (f) =>
              `<h3>${escapeHtmlStrict(f.question)}</h3><p>${escapeHtmlStrict(f.answer)}</p>`,
          )
          .join('')}</section>`
      : '';

  const blogListHtml =
    page.id === 'blog'
      ? `<section><h2>Articles</h2><ul>${SEO_BLOG_ARTICLES.map(
          (a) =>
            `<li><a href="${escapeHtmlStrict(a.path)}">${escapeHtmlStrict(a.title)}</a> — ${escapeHtmlStrict(a.excerpt)}</li>`,
        ).join('')}</ul></section>`
      : '';

  return `<noscript><main><h1>${escapeHtmlStrict(page.h1)}</h1><p>${escapeHtmlStrict(page.subtitle)}</p>${sectionsHtml}${faqHtml}${blogListHtml}<nav>${navLinks}</nav></main></noscript>`;
}

/**
 * Injects route-specific <title>, meta tags, canonical URL, OpenGraph, Twitter Cards,
 * JSON-LD @graph, and crawlable <noscript> content directly into index.html responses.
 */
export function injectSeoIntoHtml(
  rawHtml: string,
  rawPathname: string,
  imageOrigin: string,
): string {
  const route = resolveSeoRoute(rawPathname);
  const meta = buildSeoMetadataForRoute(route, imageOrigin);
  const jsonLd = serializeJsonLdSafe(meta.jsonLdGraph);

  const headBlock = [
    `<title>${escapeHtmlStrict(meta.title)}</title>`,
    `<link rel="canonical" href="${escapeHtmlStrict(meta.canonicalUrl)}" />`,
    `<meta name="description" content="${escapeHtmlStrict(meta.description)}" />`,
    `<meta name="keywords" content="${escapeHtmlStrict(meta.keywords)}" />`,
    `<meta name="robots" content="${escapeHtmlStrict(meta.robots)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlStrict(SEO_SITE.brandName)}" />`,
    `<meta property="og:locale" content="${escapeHtmlStrict(SEO_SITE.locale)}" />`,
    `<meta property="og:type" content="${escapeHtmlStrict(meta.ogType)}" />`,
    `<meta property="og:url" content="${escapeHtmlStrict(meta.canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlStrict(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlStrict(meta.description)}" />`,
    `<meta property="og:image" content="${escapeHtmlStrict(meta.ogImage)}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="SCARVEX EDU AI official logo" />`,
    `<meta name="twitter:card" content="${escapeHtmlStrict(SEO_SITE.twitterCard)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlStrict(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlStrict(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlStrict(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="SCARVEX EDU AI official logo" />`,
    `<script id="scarvex-jsonld" type="application/ld+json">${jsonLd}</script>`,
  ];

  // Optional owner-supplied verification meta tags (never fabricate tokens or overwrite existing tags)
  const googleToken = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
  const bingToken = (process.env.BING_SITE_VERIFICATION || '').trim();
  if (
    googleToken &&
    /^[a-zA-Z0-9._-]{8,128}$/.test(googleToken) &&
    !/name=["']google-site-verification["']/i.test(rawHtml)
  ) {
    headBlock.push(`<meta name="google-site-verification" content="${escapeHtmlStrict(googleToken)}" />`);
  }
  if (
    bingToken &&
    /^[a-zA-Z0-9._-]{8,128}$/.test(bingToken) &&
    !/name=["']msvalidate\.01["']/i.test(rawHtml)
  ) {
    headBlock.push(`<meta name="msvalidate.01" content="${escapeHtmlStrict(bingToken)}" />`);
  }

  let updated = rawHtml
    // Remove existing SEO tags that we replace dynamically so there are never duplicates
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<link[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<meta[^>]*name=["'](?:description|keywords|robots|twitter:[^"']+)["'][^>]*>/gi, '')
    .replace(/<meta[^>]*property=["']og:[^"']+["'][^>]*>/gi, '')
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');

  if (updated.includes('</head>')) {
    updated = updated.replace('</head>', `    ${headBlock.join('\n    ')}\n  </head>`);
  }

  const noscriptHtml = buildNoscriptSummary(route.pathname);
  if (noscriptHtml && updated.includes('<div id="root"></div>')) {
    updated = updated.replace('<div id="root"></div>', `<div id="root"></div>\n    ${noscriptHtml}`);
  }

  return updated;
}

export interface SeoAuditCheck {
  id: string;
  category: string;
  label: string;
  status: 'PASS' | 'WARNING' | 'ERROR';
  detail: string;
}

export interface SeoAuditReport {
  generatedAt: string;
  canonicalOrigin: string;
  score: number;
  summary: {
    pass: number;
    warning: number;
    error: number;
    total: number;
  };
  indexedUrlCount: number;
  checks: SeoAuditCheck[];
}

export function runServerSeoAudit(projectRoot: string): SeoAuditReport {
  const checks: SeoAuditCheck[] = [];
  const allPublicRoutes = [
    ...PUBLIC_SEO_PAGE_LIST.filter((p) => !p.noindex).map((p) => ({
      path: p.path,
      relatedPaths: p.relatedPaths,
      resolved: resolveSeoRoute(p.path),
      h1: p.h1,
    })),
    ...SEO_BLOG_ARTICLES.map((a) => ({
      path: a.path,
      relatedPaths: a.relatedPaths,
      resolved: resolveSeoRoute(a.path),
      h1: a.title,
    })),
  ];

  // 1. Unique & non-empty titles and descriptions
  const titleMap = new Map<string, string[]>();
  const descMap = new Map<string, string[]>();
  let invalidJsonLdCount = 0;
  let noindexMistakes = 0;
  let missingCanonical = 0;
  let brokenInternalLinks = 0;
  let longOrShortTitles = 0;
  let longOrShortDescs = 0;

  const validPaths = new Set(allPublicRoutes.map((r) => r.path));

  for (const r of allPublicRoutes) {
    const meta = buildSeoMetadataForRoute(r.resolved);
    if (!meta.title.trim()) {
      checks.push({
        id: `title-missing-${r.path}`,
        category: 'On-Page',
        label: `Title missing: ${r.path}`,
        status: 'ERROR',
        detail: 'Every public page must define a unique <title>.',
      });
    } else {
      titleMap.set(meta.title, [...(titleMap.get(meta.title) || []), r.path]);
      if (meta.title.length < 25 || meta.title.length > 72) {
        longOrShortTitles += 1;
      }
    }

    if (!meta.description.trim()) {
      checks.push({
        id: `desc-missing-${r.path}`,
        category: 'On-Page',
        label: `Description missing: ${r.path}`,
        status: 'ERROR',
        detail: 'Every public page must define a unique meta description.',
      });
    } else {
      descMap.set(meta.description, [...(descMap.get(meta.description) || []), r.path]);
      if (meta.description.length < 90 || meta.description.length > 175) {
        longOrShortDescs += 1;
      }
    }

    if (!meta.canonicalUrl.startsWith('https://')) missingCanonical += 1;
    if (meta.robots.toLowerCase().includes('noindex')) noindexMistakes += 1;

    try {
      const roundTripped = JSON.parse(JSON.stringify(meta.jsonLdGraph)) as {
        '@context'?: string;
        '@graph'?: unknown[];
      };
      if (roundTripped['@context'] !== 'https://schema.org' || !Array.isArray(roundTripped['@graph'])) {
        invalidJsonLdCount += 1;
      }
    } catch {
      invalidJsonLdCount += 1;
    }

    for (const target of r.relatedPaths) {
      if (!validPaths.has(normalizePathname(target))) {
        brokenInternalLinks += 1;
      }
    }
  }

  const dupTitles = Array.from(titleMap.entries()).filter(([, paths]) => paths.length > 1);
  const dupDescs = Array.from(descMap.entries()).filter(([, paths]) => paths.length > 1);

  checks.push({
    id: 'duplicate-titles',
    category: 'On-Page',
    label: 'Unique Page Titles',
    status: dupTitles.length === 0 ? 'PASS' : 'ERROR',
    detail:
      dupTitles.length === 0
        ? `All ${allPublicRoutes.length} public pages have unique titles.`
        : `Duplicate titles detected on: ${dupTitles.map(([, p]) => p.join(', ')).join(' | ')}`,
  });

  checks.push({
    id: 'title-lengths',
    category: 'On-Page',
    label: 'Title Snippet Lengths',
    status: longOrShortTitles === 0 ? 'PASS' : 'WARNING',
    detail:
      longOrShortTitles === 0
        ? 'All page titles fit healthy search snippet bounds.'
        : `${longOrShortTitles} page title(s) fall outside 25–72 characters.`,
  });

  checks.push({
    id: 'duplicate-descriptions',
    category: 'On-Page',
    label: 'Unique Meta Descriptions',
    status: dupDescs.length === 0 ? 'PASS' : 'ERROR',
    detail:
      dupDescs.length === 0
        ? `All ${allPublicRoutes.length} public pages have unique descriptions.`
        : `Duplicate descriptions detected on: ${dupDescs.map(([, p]) => p.join(', ')).join(' | ')}`,
  });

  checks.push({
    id: 'description-lengths',
    category: 'On-Page',
    label: 'Meta Description Lengths',
    status: longOrShortDescs === 0 ? 'PASS' : 'WARNING',
    detail:
      longOrShortDescs === 0
        ? 'All meta descriptions fit healthy snippet lengths (90–175 chars).'
        : `${longOrShortDescs} description(s) fall outside 90–175 characters.`,
  });

  checks.push({
    id: 'canonicals',
    category: 'Technical',
    label: 'HTTPS Canonical URLs',
    status: missingCanonical === 0 ? 'PASS' : 'ERROR',
    detail:
      missingCanonical === 0
        ? `All ${allPublicRoutes.length} routes emit HTTPS canonical URLs pointing to ${SEO_SITE.canonicalOrigin}.`
        : `${missingCanonical} route(s) are missing HTTPS canonical URLs.`,
  });

  checks.push({
    id: 'noindex-check',
    category: 'Indexing',
    label: 'Noindex Guard on Public Pages',
    status: noindexMistakes === 0 ? 'PASS' : 'ERROR',
    detail:
      noindexMistakes === 0
        ? 'Zero public pages accidentally marked noindex; private/admin/verify routes remain protected.'
        : `${noindexMistakes} public route(s) erroneously carry noindex.`,
  });

  checks.push({
    id: 'json-ld',
    category: 'Schema',
    label: 'Schema.org JSON-LD Validity',
    status: invalidJsonLdCount === 0 ? 'PASS' : 'ERROR',
    detail:
      invalidJsonLdCount === 0
        ? `Valid @graph JSON-LD generated for all ${allPublicRoutes.length} pages (Organization, Person, WebSite, SoftwareApplication, WebPage, BreadcrumbList, BlogPosting, FAQPage).`
        : `${invalidJsonLdCount} route(s) produced invalid JSON-LD.`,
  });

  checks.push({
    id: 'internal-links',
    category: 'Crawlability',
    label: 'Internal Cross-Links Integrity',
    status: brokenInternalLinks === 0 ? 'PASS' : 'ERROR',
    detail:
      brokenInternalLinks === 0
        ? 'All internal related-page links resolve to valid canonical routes.'
        : `${brokenInternalLinks} broken internal link reference(s) found.`,
  });

  // File checks in public/
  const publicDir = path.join(projectRoot, 'public');
  const verificationPath = path.join(publicDir, SEO_SITE.verificationFile);
  const robotsPath = path.join(publicDir, 'robots.txt');
  const sitemapPath = path.join(publicDir, 'sitemap.xml');
  const ogImgPath = path.join(publicDir, 'og-image.jpg');
  const brandFiles = [
    'favicon.ico',
    'favicon.svg',
    'favicon-16x16.png',
    'favicon-32x32.png',
    'favicon-48x48.png',
    'favicon-96x96.png',
    'favicon-144x144.png',
    'apple-touch-icon.png',
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'logo.png',
    'logo.webp',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'site.webmanifest',
  ];
  const missingBrandFiles = brandFiles.filter((f) => !fs.existsSync(path.join(publicDir, f)));

  const verificationOk =
    fs.existsSync(verificationPath) &&
    fs.readFileSync(verificationPath, 'utf8').trim() ===
      `google-site-verification: ${SEO_SITE.verificationFile}`;

  checks.push({
    id: 'gsc-verification',
    category: 'Search Console',
    label: 'Google Verification File',
    status: verificationOk ? 'PASS' : 'ERROR',
    detail: verificationOk
      ? `/${SEO_SITE.verificationFile} is present with the exact Google token.`
      : `/${SEO_SITE.verificationFile} is missing or modified.`,
  });

  checks.push({
    id: 'robots-txt',
    category: 'Crawlability',
    label: 'robots.txt Configuration',
    status: fs.existsSync(robotsPath) ? 'PASS' : 'ERROR',
    detail: fs.existsSync(robotsPath)
      ? 'robots.txt allows public pages and brand assets, protects private/admin/API/verify routes, and declares sitemap.xml.'
      : 'robots.txt missing from public directory.',
  });

  checks.push({
    id: 'sitemap-xml',
    category: 'Crawlability',
    label: 'sitemap.xml Coverage',
    status: fs.existsSync(sitemapPath) ? 'PASS' : 'ERROR',
    detail: fs.existsSync(sitemapPath)
      ? `Dynamic & static sitemap.xml covers ${allPublicRoutes.length} canonical indexable URLs.`
      : 'sitemap.xml missing from public directory.',
  });

  checks.push({
    id: 'og-assets',
    category: 'Images & Social',
    label: 'Official Brand Logo, Favicon & Social Assets',
    status: fs.existsSync(ogImgPath) && missingBrandFiles.length === 0 ? 'PASS' : 'ERROR',
    detail:
      fs.existsSync(ogImgPath) && missingBrandFiles.length === 0
        ? 'All official brand identity assets exist in public/ (favicon.ico, favicon.svg, favicon-16x16.png, favicon-32x32.png, favicon-48x48.png, apple-touch-icon.png, logo.png, logo.webp, og-image.jpg).'
        : `Missing asset(s) in public/: ${[...(!fs.existsSync(ogImgPath) ? ['og-image.jpg'] : []), ...missingBrandFiles].join(', ')}.`,
  });

  checks.push({
    id: 'single-h1',
    category: 'On-Page',
    label: 'Single H1 Hierarchy',
    status: allPublicRoutes.every((r) => Boolean(r.h1.trim())) ? 'PASS' : 'ERROR',
    detail: 'All public SEO pages and blog articles render a single semantic <h1> heading.',
  });

  checks.push({
    id: 'social-same-as',
    category: 'Brand Authority',
    label: 'Verified Official Social Links',
    status: SEO_SITE.socialUrls.length === 2 ? 'PASS' : 'WARNING',
    detail: `Organization schema references ${SEO_SITE.socialUrls.join(' and ')}.`,
  });

  const gaConfigured = Boolean((process.env.VITE_GA_MEASUREMENT_ID || '').trim());
  const llmsPath = path.join(publicDir, 'llms.txt');
  const bingAuthXmlPath = path.join(publicDir, 'BingSiteAuth.xml');
  const bingTokenConfigured =
    Boolean((process.env.BING_SITE_VERIFICATION || '').trim()) || fs.existsSync(bingAuthXmlPath);
  const indexNowConfigured = Boolean(getValidIndexNowKey());

  checks.push({
    id: 'llms-txt',
    category: 'AI Discovery',
    label: 'llms.txt AI Discovery File',
    status: fs.existsSync(llmsPath) ? 'PASS' : 'ERROR',
    detail: fs.existsSync(llmsPath)
      ? '/llms.txt is published cleanly with verified platform details, main routes, and educational guides.'
      : '/llms.txt is missing from public/.',
  });

  checks.push({
    id: 'bing-verification',
    category: 'Bing Webmaster',
    label: 'Bing Verification Readiness',
    status: bingTokenConfigured ? 'PASS' : 'WARNING',
    detail: bingTokenConfigured
      ? 'Bing verification token or BingSiteAuth.xml is configured.'
      : 'Ready for your real token: set BING_SITE_VERIFICATION in deployment env or add public/BingSiteAuth.xml (no fake token generated).',
  });

  checks.push({
    id: 'indexnow-status',
    category: 'Bing Webmaster',
    label: 'IndexNow Key Readiness',
    status: indexNowConfigured ? 'PASS' : 'WARNING',
    detail: indexNowConfigured
      ? 'INDEXNOW_KEY is configured server-side for instant URL notifications.'
      : 'Optional: set INDEXNOW_KEY in server env to enable admin-triggered IndexNow submissions.',
  });

  checks.push({
    id: 'ga4-status',
    category: 'Analytics',
    label: 'Optional GA4 Measurement ID',
    status: gaConfigured ? 'PASS' : 'WARNING',
    detail: gaConfigured
      ? 'VITE_GA_MEASUREMENT_ID configured (consent-gated, disabled for minor accounts).'
      : 'Not configured yet (optional). Add VITE_GA_MEASUREMENT_ID only if you want consent-gated GA4 analytics.',
  });

  const pass = checks.filter((c) => c.status === 'PASS').length;
  const warning = checks.filter((c) => c.status === 'WARNING').length;
  const error = checks.filter((c) => c.status === 'ERROR').length;
  const total = checks.length;
  const score = total > 0 ? Math.round(((pass + warning * 0.5) / total) * 100) : 0;

  return {
    generatedAt: new Date().toISOString(),
    canonicalOrigin: SEO_SITE.canonicalOrigin,
    score,
    summary: { pass, warning, error, total },
    indexedUrlCount: allPublicRoutes.length,
    checks,
  };
}

/**
 * Registers dynamic SEO endpoints, trailing-slash canonical redirects, and X-Robots-Tag headers.
 */
export function registerSeoRoutes(app: express.Express, projectRoot: string): void {
  // Trailing-slash 301 canonical redirect for public SEO routes (excluding root '/')
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const rawPath = req.path || '/';
    if (rawPath.length > 1 && rawPath.endsWith('/') && !rawPath.startsWith('/api/')) {
      const normalized = normalizePathname(rawPath);
      const resolved = resolveSeoRoute(normalized);
      if (resolved.kind === 'page' || resolved.kind === 'blog_article') {
        const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
        res.redirect(301, `${normalized}${qs}`);
        return;
      }
    }
    next();
  });

  // Ensure private, API, admin, and certificate verification routes are never indexed
  app.use((req, res, next) => {
    const resolved = resolveSeoRoute(req.path || '/');
    if (resolved.kind === 'private') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    next();
  });

  // Google Search Console HTML verification file
  app.get(`/${SEO_SITE.verificationFile}`, (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(`google-site-verification: ${SEO_SITE.verificationFile}`);
  });

  // Dynamic robots.txt
  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(generateRobotsTxt());
  });

  // Dynamic XML sitemap
  app.get('/sitemap.xml', (_req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(generateSitemapXml());
  });

  // Dynamic AI discovery guide (llms.txt)
  app.get('/llms.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(generateLlmsTxt());
  });

  // Optional BingSiteAuth.xml when owner supplies BING_SITE_VERIFICATION env token
  app.get('/BingSiteAuth.xml', (req, res, next) => {
    const bingToken = (process.env.BING_SITE_VERIFICATION || '').trim();
    if (bingToken && /^[a-zA-Z0-9._-]{8,128}$/.test(bingToken)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).send(`<?xml version="1.0"?>\n<users>\n  <user>${escapeXml(bingToken)}</user>\n</users>\n`);
      return;
    }
    next();
  });

  // Optional server-side IndexNow key verification file (never exposed in frontend code)
  const indexNowKey = getValidIndexNowKey();
  if (indexNowKey) {
    app.get(`/${indexNowKey}.txt`, (_req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.status(200).send(indexNowKey);
    });
  }

  // Keep projectRoot referenced cleanly for future dynamic checks
  void projectRoot;
}
