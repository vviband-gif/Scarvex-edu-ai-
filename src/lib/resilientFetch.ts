/**
 * Resilient network fetch helper for SCARVEX EDU AI.
 * - Retries transient network drops, proxy hiccups (502/503/504), and brief rate limits (429).
 * - Falls back to same-origin relative URL when a configured VITE_API_BASE_URL is unreachable.
 * - Enforces a request timeout so slow cellular connections never hang indefinitely.
 * - Converts raw browser "Failed to fetch" / "Load failed" errors into friendly actionable messages.
 */

export interface ResilientFetchOptions extends RequestInit {
  retries?: number;
  timeoutMs?: number;
  baseUrl?: string;
  friendlyFallback?: string;
}

const TRANSIENT_STATUSES = new Set([408, 429, 502, 503, 504]);

export function isTransientNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('fetch failed') ||
    msg.includes('connection reset') ||
    msg.includes('timeout') ||
    msg.includes('aborted')
  );
}

export function normalizeNetworkErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('fetch failed')
  ) {
    return fallback;
  }
  if (lower.includes('aborted') || lower.includes('timed out')) {
    return 'Request took too long on the current connection. Please tap Retry.';
  }
  return raw || fallback;
}

function normalizeBase(baseUrl?: string): string {
  const raw = (baseUrl ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim();
  return raw.replace(/\/+$/, '');
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function resilientFetch(
  path: string,
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const {
    retries = 3,
    timeoutMs = 25_000,
    baseUrl,
    friendlyFallback = 'Unable to reach the server right now. Check your connection and tap Retry.',
    signal: externalSignal,
    ...init
  } = options;

  const isAbsolute = /^https?:\/\//i.test(path);
  const normalizedBase = isAbsolute ? '' : normalizeBase(baseUrl);
  const candidateUrls: string[] = isAbsolute
    ? [path]
    : normalizedBase
      ? [`${normalizedBase}${path}`, path]
      : [path];

  let lastErr: unknown = null;
  const maxAttempts = Math.max(1, retries + 1);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    // Try primary base first, then automatically fall back to same-origin relative path
    const url = candidateUrls[Math.min(attempt, candidateUrls.length - 1)];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Request timed out.')), timeoutMs);

    const onExternalAbort = () => controller.abort(externalSignal?.reason);
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        throw externalSignal.reason instanceof Error
          ? externalSignal.reason
          : new Error('Request cancelled.');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });

      if (TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts - 1) {
        const retryAfter = Number(response.headers.get('Retry-After') || 0);
        const delayMs = retryAfter > 0 && retryAfter <= 5 ? retryAfter * 1000 : 400 * Math.pow(2, attempt);
        await wait(delayMs);
        continue;
      }

      return response;
    } catch (err) {
      lastErr = err;
      if (externalSignal?.aborted) {
        throw err;
      }
      if (attempt < maxAttempts - 1 && isTransientNetworkError(err)) {
        // Immediate fallback switch when trying relative URL for the first time
        const delayMs = attempt === 0 && candidateUrls.length > 1 ? 120 : 450 * Math.pow(2, attempt);
        await wait(delayMs);
        continue;
      }
      throw new Error(normalizeNetworkErrorMessage(err, friendlyFallback));
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw new Error(normalizeNetworkErrorMessage(lastErr, friendlyFallback));
}

export async function resilientFetchJson<T>(
  path: string,
  options: ResilientFetchOptions = {},
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await resilientFetch(path, options);
  let data: unknown = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data: data as T };
}
