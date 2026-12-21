import { useEffect } from 'react';
import {
  buildSeoMetadataForRoute,
  resolveSeoRoute,
} from '../lib/seoConfig';

function upsertMeta(selector: string, attrs: Record<string, string>) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
}

function upsertCanonical(href: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(data: Record<string, unknown>) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('scarvex-jsonld') as HTMLScriptElement | null;
  if (!el) {
    el = document.createElement('script');
    el.id = 'scarvex-jsonld';
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

/**
 * Dynamically synchronizes page title, description, keywords, robots, canonical URL,
 * OpenGraph/Twitter tags, and Schema.org JSON-LD graph whenever the SPA route changes.
 */
export function useSeoHead(pathname: string, forceNoIndex = false): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const resolved = resolveSeoRoute(pathname);
    const meta = buildSeoMetadataForRoute(resolved, window.location.origin);
    const robotsValue = forceNoIndex ? 'noindex, nofollow' : meta.robots;

    document.title = meta.title;
    upsertCanonical(meta.canonicalUrl);
    upsertMeta('meta[name="description"]', { name: 'description', content: meta.description });
    upsertMeta('meta[name="keywords"]', { name: 'keywords', content: meta.keywords });
    upsertMeta('meta[name="robots"]', { name: 'robots', content: robotsValue });

    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: meta.ogType });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: meta.canonicalUrl });
    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: meta.title });
    upsertMeta('meta[property="og:description"]', {
      property: 'og:description',
      content: meta.description,
    });
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: meta.ogImage });

    upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
    upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: meta.title });
    upsertMeta('meta[name="twitter:description"]', {
      name: 'twitter:description',
      content: meta.description,
    });
    upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: meta.ogImage });

    upsertJsonLd(meta.jsonLdGraph);
  }, [pathname, forceNoIndex]);
}
