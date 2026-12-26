import crypto from 'node:crypto';

export interface DeadLetterEntry {
  id: string;
  name: string;
  payload: unknown;
  attempts: number;
  lastError: string;
  failedAtIso: string;
}

export interface JobQueueOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDlqSize?: number;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_MAX_DLQ_SIZE = 200;

const dlqBuffer: DeadLetterEntry[] = [];
const activeTimers = new Set<ReturnType<typeof setTimeout>>();

/**
 * Bounded in-process async retry queue with exponential backoff and a dead-letter queue (DLQ).
 * Note: For multi-instance horizontal autoscaling, back this interface with Redis/BullMQ or Cloud Tasks.
 */
export function enqueueJobWithDlq(
  name: string,
  payload: unknown,
  handler: (payload: unknown) => Promise<void>,
  options: JobQueueOptions = {},
): string {
  const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxDlqSize = options.maxDlqSize ?? DEFAULT_MAX_DLQ_SIZE;

  const runAttempt = async (attempt: number) => {
    try {
      await handler(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err ?? 'Unknown job error');
      if (attempt < maxRetries) {
        const delayMs = baseDelayMs * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        const timer = setTimeout(() => {
          activeTimers.delete(timer);
          void runAttempt(attempt + 1);
        }, delayMs);
        timer.unref?.();
        activeTimers.add(timer);
        return;
      }

      dlqBuffer.unshift({
        id: jobId,
        name: name.slice(0, 80),
        payload,
        attempts: attempt + 1,
        lastError: message.slice(0, 400),
        failedAtIso: new Date().toISOString(),
      });
      if (dlqBuffer.length > maxDlqSize) {
        dlqBuffer.pop();
      }
      console.warn(`[DLQ] Job "${name}" (${jobId}) moved to dead-letter queue after ${attempt + 1} attempts: ${message}`);
    }
  };

  void runAttempt(0);
  return jobId;
}

export function getDlqSnapshot(): DeadLetterEntry[] {
  return dlqBuffer.map((entry) => ({ ...entry }));
}

export function clearDlqItem(id: string): boolean {
  const idx = dlqBuffer.findIndex((item) => item.id === id);
  if (idx === -1) return false;
  dlqBuffer.splice(idx, 1);
  return true;
}

export function stopJobQueueTimers(): void {
  for (const timer of activeTimers) {
    clearTimeout(timer);
  }
  activeTimers.clear();
}
