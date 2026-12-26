export interface ResilientFetchOptions {
  /** Number of retries after the initial attempt for transient 429/5xx/network errors (default 3) */
  retries?: number;
  /** Base exponential backoff delays in ms (default [1000, 2000, 4000]) */
  backoffDelaysMs?: readonly number[];
  /** Random jitter added per retry in ms (default 250) */
  jitterMs?: number;
  /** Request timeout via AbortController in ms (default 20000) */
  timeoutMs?: number;
  /** Deduplicate concurrent identical GET requests (default true for GET) */
  deduplicate?: boolean;
  /** Optional custom sleep function for unit testing */
  sleepFn?: (ms: number) => Promise<void>;
  /** Optional custom fetch implementation for unit testing */
  fetchFn?: typeof fetch;
}

const DEFAULT_BACKOFF_MS = [1000, 2000, 4000] as const;

const inflightGets = new Map<string, Promise<Response>>();

/**
 * Returns true only for transient HTTP statuses worth retrying (429 and 5xx).
 * Non-429 4xx client errors are never retried.
 */
export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Computes exponential backoff delay (1s, 2s, 4s...) plus bounded random jitter.
 */
export function computeBackoffDelayMs(
  attemptIndex: number,
  delays: readonly number[] = DEFAULT_BACKOFF_MS,
  jitterMs = 250,
  randomFn: () => number = Math.random,
): number {
  const base = delays[Math.min(attemptIndex, delays.length - 1)] ?? 4000;
  const jitter = jitterMs > 0 ? Math.floor(randomFn() * jitterMs) : 0;
  return base + jitter;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mergeSignals(
  externalSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Production-ready fetch wrapper combining:
 * - In-flight GET request deduplication
 * - AbortController timeout + caller cancellation support
 * - Exponential backoff retries (1s, 2s, 4s + jitter) for 429/5xx/network failures
 * - Zero retries on non-429 4xx client errors
 */
export async function fetchWithResilience(
  url: string,
  init: RequestInit = {},
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const method = String(init.method || 'GET').toUpperCase();
  const retries = options.retries ?? 3;
  const backoffDelays = options.backoffDelaysMs ?? DEFAULT_BACKOFF_MS;
  const jitterMs = options.jitterMs ?? 250;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const deduplicate = options.deduplicate ?? (method === 'GET' && !init.signal);
  const sleepFn = options.sleepFn ?? defaultSleep;
  const fetchFn = options.fetchFn ?? fetch;

  const dedupeKey = `${method}:${url}`;
  if (deduplicate && inflightGets.has(dedupeKey)) {
    const shared = await inflightGets.get(dedupeKey)!;
    return shared.clone();
  }

  const execute = async (): Promise<Response> => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const { signal, cleanup } = mergeSignals(init.signal, timeoutMs);
      try {
        const resp = await fetchFn(url, { ...init, method, signal });
        cleanup();
        if (!resp.ok && isRetryableHttpStatus(resp.status) && attempt < retries) {
          const retryAfterRaw = resp.headers.get('Retry-After');
          const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 15
              ? retryAfterSec * 1000
              : computeBackoffDelayMs(attempt, backoffDelays, jitterMs);
          await sleepFn(waitMs);
          continue;
        }
        return resp;
      } catch (err) {
        cleanup();
        if (init.signal?.aborted) {
          throw err;
        }
        lastError = err;
        if (attempt < retries) {
          await sleepFn(computeBackoffDelayMs(attempt, backoffDelays, jitterMs));
          continue;
        }
        throw err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Request failed after retries.');
  };

  if (!deduplicate) {
    return execute();
  }

  const promise = execute().finally(() => {
    inflightGets.delete(dedupeKey);
  });
  inflightGets.set(dedupeKey, promise);
  const response = await promise;
  return response.clone();
}

/**
 * Debounces rapid user inputs (search boxes, filters, autosave).
 */
export function createDebouncedTask<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs = 250,
): { run: (...args: TArgs) => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    run: (...args: TArgs) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delayMs);
    },
    cancel: () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

/**
 * Throttles high-frequency events (scroll, resize, rapid button presses).
 */
export function createThrottledTask<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  minIntervalMs = 200,
): (...args: TArgs) => void {
  let lastRunAt = 0;
  return (...args: TArgs) => {
    const now = Date.now();
    if (now - lastRunAt >= minIntervalMs) {
      lastRunAt = now;
      fn(...args);
    }
  };
}
