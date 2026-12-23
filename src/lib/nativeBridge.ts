/**
 * Cross-platform native runtime bridge for SCARVEX EDU AI.
 *
 * - On standard web (Cloud Run / localhost:3000 / browser), every API and WebSocket
 *   call stays 100% same-origin and untouched.
 * - On Android (Capacitor APK) or Windows (Electron EXE), relative `/api/*` and `/ws/*`
 *   requests transparently route to the configured production backend URL (never exposing
 *   any secret API keys inside the client bundle).
 */

export type ScarvexRuntime = 'web' | 'android-capacitor' | 'windows-electron';

export interface ScarvexDesktopBridge {
  isDesktop: true;
  platform: string;
  apiBaseUrl: string;
  getAppInfo: () => Promise<{
    name: string;
    version: string;
    platform: string;
    arch: string;
    apiBaseUrl: string;
    isPackaged: boolean;
  }>;
  saveFile: (options: {
    defaultPath: string;
    dataBase64: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  openFile: (options?: {
    filters?: Array<{ name: string; extensions: string[] }>;
    multiple?: boolean;
  }) => Promise<{
    canceled: boolean;
    files: Array<{ name: string; path: string; dataBase64: string; size: number }>;
    error?: string;
  }>;
  notify: (payload: { title: string; body: string }) => Promise<{ ok: boolean }>;
  toggleFullscreen: () => Promise<boolean>;
  checkForUpdates: () => Promise<{
    supported: boolean;
    status: string;
    version?: string;
    message?: string;
  }>;
  openExternal?: (url: string) => Promise<{ ok: boolean; error?: string }>;
}

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    App?: {
      addListener?: (
        event: string,
        cb: (data: { canGoBack?: boolean }) => void,
      ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
      exitApp?: () => void;
    };
    Browser?: {
      open?: (options: { url: string }) => Promise<void>;
      close?: () => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    scarvexDesktop?: ScarvexDesktopBridge;
    __SCARVEX_API_BASE__?: string;
    Capacitor?: CapacitorLike;
  }
}

export const DEFAULT_PRODUCTION_API_ORIGIN =
  'https://ais-pre-js26q3yckdzhok3zqhxizh-1044045998582.asia-southeast1.run.app';

let fetchShimInstalled = false;

export function detectScarvexRuntime(): ScarvexRuntime {
  if (typeof window === 'undefined') return 'web';
  if (window.scarvexDesktop?.isDesktop) return 'windows-electron';
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android') {
    return 'android-capacitor';
  }
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') {
    return window.scarvexDesktop ? 'windows-electron' : 'android-capacitor';
  }
  return 'web';
}

export function isNativeApp(): boolean {
  return detectScarvexRuntime() !== 'web';
}

function normalizeHttpOrigin(raw: string | undefined): string {
  const value = (raw || '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Returns the backend API origin for native builds, or `''` on web (same-origin).
 */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const runtime = detectScarvexRuntime();
  if (runtime === 'web') return '';

  const injected = normalizeHttpOrigin(window.__SCARVEX_API_BASE__);
  if (injected) return injected;

  const desktopUrl = normalizeHttpOrigin(window.scarvexDesktop?.apiBaseUrl);
  if (desktopUrl) return desktopUrl;

  const envUrl = normalizeHttpOrigin(import.meta.env.VITE_API_BASE_URL as string | undefined);
  if (envUrl) return envUrl;

  return DEFAULT_PRODUCTION_API_ORIGIN;
}

/**
 * Builds a WebSocket URL for `/ws/*` routes that works on Web, Android APK, and Windows EXE.
 */
export function buildWebSocketUrl(wsPath: string): string {
  const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  if (typeof window === 'undefined') return normalizedPath;

  const apiBase = getApiBaseUrl();
  if (apiBase) {
    try {
      const parsed = new URL(apiBase);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}${normalizedPath}`;
    } catch {
      // fall back to current location
    }
  }

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${normalizedPath}`;
}

/**
 * Intercepts relative `/api/*` fetch calls ONLY inside native shells (Capacitor / Electron)
 * so every existing module seamlessly talks to the secure backend API without exposing keys.
 */
export function installNativeFetchShim(): void {
  if (typeof window === 'undefined' || fetchShimInstalled) return;
  const runtime = detectScarvexRuntime();
  if (runtime === 'web') return;

  const baseOrigin = getApiBaseUrl();
  if (!baseOrigin) return;

  // In Electron bundled local-proxy mode, requests to http://127.0.0.1:<port>/api/*
  // are already proxied server-side to avoid CORS issues. Skip rewriting when on loopback proxy.
  if (
    runtime === 'windows-electron' &&
    window.location.protocol === 'http:' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')
  ) {
    fetchShimInstalled = true;
    return;
  }

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      if (typeof input === 'string' && input.startsWith('/api/')) {
        return nativeFetch(`${baseOrigin}${input}`, init);
      }
      if (input instanceof Request) {
        const reqUrl = new URL(input.url);
        if (
          reqUrl.pathname.startsWith('/api/') &&
          (reqUrl.origin === window.location.origin || reqUrl.protocol === 'capacitor:')
        ) {
          const rewritten = new Request(`${baseOrigin}${reqUrl.pathname}${reqUrl.search}`, input);
          return nativeFetch(rewritten, init);
        }
      }
    } catch {
      // fall through to native fetch
    }
    return nativeFetch(input, init);
  };
  fetchShimInstalled = true;
}

/**
 * Registers Android hardware back-button navigation in Capacitor builds.
 * Closes open dialogs/drawers first via Escape key, then walks browser history,
 * and only exits the app when already at the root screen.
 */
export function registerAndroidBackButton(): () => void {
  if (typeof window === 'undefined') return () => {};
  const appPlugin = window.Capacitor?.Plugins?.App;
  if (!appPlugin?.addListener) return () => {};

  let disposed = false;
  let removeFn: (() => void) | null = null;

  const handleBack = (data: { canGoBack?: boolean }) => {
    // 1. If a modal/drawer/palette is open, dispatch Escape so existing UI handlers close it.
    const openDialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
    if (openDialog) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return;
    }

    // 2. Navigate back inside SPA history if available.
    if (data?.canGoBack || window.history.length > 1) {
      window.history.back();
      return;
    }

    // 3. Exit app cleanly on root.
    appPlugin.exitApp?.();
  };

  try {
    const maybePromise = appPlugin.addListener('backButton', handleBack);
    if (maybePromise && typeof (maybePromise as Promise<{ remove: () => Promise<void> }>).then === 'function') {
      (maybePromise as Promise<{ remove: () => Promise<void> }>)
        .then((listener) => {
          if (disposed) {
            void listener.remove();
          } else {
            removeFn = () => {
              void listener.remove();
            };
          }
        })
        .catch(() => {});
    } else if (maybePromise && typeof (maybePromise as { remove: () => void }).remove === 'function') {
      removeFn = () => (maybePromise as { remove: () => void }).remove();
    }
  } catch {
    // Capacitor App plugin not installed in this build
  }

  return () => {
    disposed = true;
    removeFn?.();
  };
}

/**
 * Triggers a native desktop notification (Electron) or standard browser Notification when allowed.
 */
export async function sendNativeNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.scarvexDesktop?.isDesktop) {
    const res = await window.scarvexDesktop.notify({ title, body }).catch(() => ({ ok: false }));
    return Boolean(res.ok);
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Checks whether an Electron app update is available (no-op on web/Android).
 */
export async function checkDesktopUpdate(): Promise<{
  supported: boolean;
  status: string;
  version?: string;
  message?: string;
}> {
  if (typeof window === 'undefined' || !window.scarvexDesktop?.isDesktop) {
    return { supported: false, status: 'web' };
  }
  try {
    return await window.scarvexDesktop.checkForUpdates();
  } catch {
    return { supported: false, status: 'error', message: 'Could not reach update server.' };
  }
}

/**
 * Opens a strictly HTTPS URL in the OS default browser (Electron) or Chrome Custom Tab (Android APK)
 * so Google & Apple OAuth run outside embedded WebViews (avoiding 403 disallowed_useragent).
 */
export async function openSystemBrowser(rawUrl: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const safeUrl = parsed.toString();

  if (window.scarvexDesktop?.openExternal) {
    const res = await window.scarvexDesktop.openExternal(safeUrl).catch(() => ({ ok: false }));
    if (res.ok) return true;
  }

  const browserPlugin = window.Capacitor?.Plugins?.Browser;
  if (browserPlugin?.open) {
    try {
      await browserPlugin.open({ url: safeUrl });
      return true;
    } catch {
      // fall through to window.open fallback
    }
  }

  try {
    const opened = window.open(safeUrl, '_blank', 'noopener,noreferrer');
    return Boolean(opened);
  } catch {
    return false;
  }
}

/**
 * Closes an open Chrome Custom Tab on Android Capacitor builds after OAuth completes.
 */
export async function closeSystemBrowser(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await window.Capacitor?.Plugins?.Browser?.close?.();
  } catch {
    // non-fatal
  }
}
