import { auth } from './firebase';

export interface V50ApiMeta {
  model: string;
  providerId: string;
  providerLabel: string;
  latencyMs: number;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Guest session
  }
  return headers;
}

export async function v50Get<T>(url: string): Promise<T> {
  const headers = await getAuthHeaders();
  const resp = await fetch(url, { method: 'GET', headers, cache: 'no-store' });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export async function v50Post<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${resp.status})`);
  }
  return data as T;
}
