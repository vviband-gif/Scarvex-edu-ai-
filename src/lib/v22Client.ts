import { auth } from './firebase';

export interface V22ApiMeta {
  providerId: string;
  providerLabel: string;
  model: string;
  latencyMs: number;
}

export interface V22Capability {
  id: string;
  label: string;
  available: boolean;
  tier: string;
  model: string;
  reason: string;
}

export interface V22CapabilitiesResponse {
  version: string;
  primaryModel: string;
  fastModel: string;
  providers: Array<{
    id: string;
    name: string;
    model: string;
    role: string;
    configured: boolean;
    supportsVision: boolean;
  }>;
  capabilities: V22Capability[];
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Guest mode or token unavailable
  }
  return headers;
}

export async function v22Get<T>(path: string): Promise<T> {
  const headers = await getAuthHeaders();
  const resp = await fetch(path, { method: 'GET', headers, cache: 'no-store' });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export async function v22Post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const headers = await getAuthHeaders();
  const resp = await fetch(path, {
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
