/**
 * Optional, Privacy-Conscious Google Analytics 4 (GA4) Loader.
 * - Never hardcodes fake measurement IDs.
 * - Reads VITE_GA_MEASUREMENT_ID from environment only.
 * - Remains completely inactive unless an adult user explicitly opts in via Cookie Preferences.
 * - Automatically stays disabled for minor (under-18) accounts.
 */

const GA_ID_PATTERN = /^G-[A-Z0-9]{6,14}$/i;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __scarvexGaLoaded?: boolean;
  }
}

export function getConfiguredGaMeasurementId(): string | null {
  const raw = (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim() || '';
  if (!raw || !GA_ID_PATTERN.test(raw)) return null;
  return raw.toUpperCase();
}

export function initConsentGatedAnalytics(options: {
  analyticsConsented: boolean;
  isMinorAccount: boolean;
}): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const measurementId = getConfiguredGaMeasurementId();
  if (!measurementId) return false;

  // Enforce opt-in consent and strict minor account exclusion
  if (!options.analyticsConsented || options.isMinorAccount) {
    if (window.__scarvexGaLoaded && window.gtag) {
      window.gtag('consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }
    return false;
  }

  if (window.__scarvexGaLoaded) {
    window.gtag?.('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    return true;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    anonymize_ip: true,
    send_page_view: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.crossOrigin = 'anonymous';
  document.head.appendChild(script);
  window.__scarvexGaLoaded = true;
  return true;
}

export function trackSeoPageView(pathname: string, title?: string): void {
  if (typeof window === 'undefined' || !window.__scarvexGaLoaded || !window.gtag) return;
  const measurementId = getConfiguredGaMeasurementId();
  if (!measurementId) return;
  window.gtag('event', 'page_view', {
    page_path: pathname,
    page_title: title || document.title,
  });
}
