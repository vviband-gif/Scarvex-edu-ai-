import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase.ts';
import { fetchWithResilience } from './httpResilience.ts';
import { getApiBaseUrl } from './nativeBridge.ts';
import {
  TRELLIS_CAPABILITIES,
  TRELLIS_LICENSE_NOTICE,
  TRELLIS_NO_GPU_MESSAGE,
  buildTrellisStoragePaths,
} from './trellisCatalog.ts';
import type {
  Scarvex3DContextModule,
  TrellisCheckpointId,
  TrellisConnectRequest,
  TrellisConnectResponse,
  TrellisGenerateRequest,
  TrellisGenerationMode,
  TrellisHealthResponse,
  TrellisJobRecord,
  TrellisOutputFormat,
  TrellisProjectRecord,
} from '../types/trellis3d.ts';

const LOCAL_PROJECTS_KEY = 'scarvex_trellis_local_projects_v1';
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function resolve3dApiUrl(apiPath: string): string {
  const normalized = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getApiBaseUrl();
  return base ? `${base.replace(/\/+$/, '')}${normalized}` : normalized;
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function getAuthHeaders(includeJson = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // let server return 401 cleanly
    }
  }
  return headers;
}

export function buildDefaultUnavailableHealth(): TrellisHealthResponse {
  return {
    connected: false,
    generationEnabled: false,
    provider: 'microsoft-trellis',
    providerName: TRELLIS_CAPABILITIES.displayName,
    statusMessage: TRELLIS_NO_GPU_MESSAGE,
    backendConfigured: false,
    workerReachable: false,
    workerMode: 'unconfigured',
    capabilities: TRELLIS_CAPABILITIES,
    checkedAt: new Date().toISOString(),
    licenseNotice: TRELLIS_LICENSE_NOTICE,
  };
}

export async function fetchTrellisHealth(): Promise<TrellisHealthResponse> {
  try {
    const resp = await fetchWithResilience(
      resolve3dApiUrl('/api/v1/3d/health'),
      { method: 'GET' },
      { timeoutMs: 8_000, retries: 1 },
    );
    if (!resp.ok) return buildDefaultUnavailableHealth();
    const data = (await resp.json()) as TrellisHealthResponse;
    return {
      ...buildDefaultUnavailableHealth(),
      ...data,
      statusMessage: data.generationEnabled
        ? data.statusMessage || '3D AI Engine: Microsoft TRELLIS GPU Worker Connected'
        : TRELLIS_NO_GPU_MESSAGE,
    };
  } catch {
    return buildDefaultUnavailableHealth();
  }
}

export async function connectTrellisBackend(
  payload: TrellisConnectRequest,
): Promise<{ ok: boolean; data?: TrellisConnectResponse; error?: string }> {
  try {
    const headers = await getAuthHeaders(true);
    const resp = await fetch(resolve3dApiUrl('/api/v1/3d/connect'), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = (await resp.json()) as TrellisConnectResponse & { error?: string };
    if (!resp.ok) {
      return { ok: false, error: json.error || TRELLIS_NO_GPU_MESSAGE, data: json };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false, error: 'Unable to reach server to connect GPU backend.' };
  }
}

export async function submitTrellisJob(
  req: TrellisGenerateRequest,
): Promise<
  | { ok: true; jobId: string; status: string; statusMessage: string; estimatedSec?: number }
  | { ok: false; status: number; backendUnavailable: boolean; error: string }
> {
  try {
    const headers = await getAuthHeaders(true);
    const resp = await fetch(resolve3dApiUrl('/api/v1/3d/generate'), {
      method: 'POST',
      headers,
      body: JSON.stringify(req),
    });
    const json = (await resp.json()) as {
      jobId?: string;
      status?: string;
      statusMessage?: string;
      message?: string;
      error?: string;
      estimatedSec?: number;
    };
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        backendUnavailable: resp.status === 503 || json.status === 'backend_unavailable',
        error: json.message || json.error || TRELLIS_NO_GPU_MESSAGE,
      };
    }
    return {
      ok: true,
      jobId: String(json.jobId || ''),
      status: String(json.status || 'queued'),
      statusMessage: json.statusMessage || 'Queued on Microsoft TRELLIS GPU worker.',
      estimatedSec: json.estimatedSec,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      backendUnavailable: true,
      error: TRELLIS_NO_GPU_MESSAGE,
    };
  }
}

export async function pollTrellisJob(jobId: string): Promise<{
  ok: boolean;
  job?: {
    jobId: string;
    status: TrellisJobRecord['status'];
    statusMessage: string;
    progressPercent?: number;
    outputFormat?: TrellisOutputFormat;
    outputUrl?: string;
    errorMessage?: string;
  };
  error?: string;
}> {
  if (!SAFE_DOC_ID_RE.test(jobId)) return { ok: false, error: 'Invalid job ID.' };
  try {
    const headers = await getAuthHeaders(false);
    const resp = await fetch(resolve3dApiUrl(`/api/v1/3d/jobs/${encodeURIComponent(jobId)}`), {
      method: 'GET',
      headers,
    });
    const json = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: json.error || json.message || 'Unable to query job status.' };
    }
    return { ok: true, job: json };
  } catch {
    return { ok: false, error: 'Network error while polling job status.' };
  }
}

export async function fetchAuthenticated3dOutput(
  outputUrl: string,
): Promise<ArrayBuffer | null> {
  if (!outputUrl.startsWith('/api/v1/3d/outputs/')) return null;
  try {
    const headers = await getAuthHeaders(false);
    const resp = await fetch(resolve3dApiUrl(outputUrl), { method: 'GET', headers });
    if (!resp.ok) return null;
    return await resp.arrayBuffer();
  } catch {
    return null;
  }
}

function readLocalProjects(): TrellisProjectRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrellisProjectRecord[]).slice(0, 40) : [];
  } catch {
    return [];
  }
}

function writeLocalProjects(items: TrellisProjectRecord[]): void {
  try {
    localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export async function listTrellisProjects(
  contextModule?: Scarvex3DContextModule,
): Promise<{ projects: TrellisProjectRecord[]; storageMode: 'firestore' | 'local' }> {
  const user = auth.currentUser;
  if (!user) {
    const all = readLocalProjects();
    return {
      projects: contextModule ? all.filter((p) => p.contextModule === contextModule) : all,
      storageMode: 'local',
    };
  }

  const userUid = user.uid;
  const colPath = `users/${userUid}/trellis_projects`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', userUid),
      orderBy('updatedAtMs', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    const items: TrellisProjectRecord[] = snap.docs.map((d) => {
      const data = d.data() as Omit<TrellisProjectRecord, 'id'>;
      return { ...data, id: d.id };
    });
    return {
      projects: contextModule ? items.filter((p) => p.contextModule === contextModule) : items,
      storageMode: 'firestore',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
    const all = readLocalProjects().filter((p) => p.ownerId === userUid);
    return {
      projects: contextModule ? all.filter((p) => p.contextModule === contextModule) : all,
      storageMode: 'local',
    };
  }
}

export async function saveTrellisProjectDraft(input: {
  title: string;
  description?: string;
  mode: TrellisGenerationMode;
  contextModule: Scarvex3DContextModule;
  checkpoint: TrellisCheckpointId;
  outputFormat: TrellisOutputFormat;
  prompt: string;
  status?: TrellisProjectRecord['status'];
  lastJobId?: string;
  outputUrl?: string;
  tags?: string[];
}): Promise<{ project: TrellisProjectRecord; storageMode: 'firestore' | 'local' }> {
  const now = Date.now();
  const user = auth.currentUser;
  const ownerId = user?.uid || 'local_guest';
  const id = makeSafeId('trproj');
  const paths = buildTrellisStoragePaths(ownerId, id, input.outputFormat);

  const record: TrellisProjectRecord = {
    id,
    ownerId,
    title: input.title.trim().slice(0, 120) || 'Untitled TRELLIS Project',
    description: (input.description || '').trim().slice(0, 600),
    provider: 'microsoft-trellis',
    mode: input.mode,
    contextModule: input.contextModule,
    checkpoint: input.checkpoint,
    outputFormat: input.outputFormat,
    status: input.status || 'draft_awaiting_backend',
    prompt: input.prompt.trim().slice(0, 800),
    modelStoragePath: paths.modelStoragePath,
    inputImageStoragePath: paths.inputImageStoragePath,
    outputUrl: (input.outputUrl || '').slice(0, 500),
    lastJobId: (input.lastJobId || '').slice(0, 128),
    licenseNote: 'microsoft/TRELLIS MIT core; review third-party CUDA deps before commercial distribution.',
    tags: (input.tags || [input.contextModule, input.mode]).map((t) => String(t).slice(0, 32)).slice(0, 10),
    createdAtMs: now,
    updatedAtMs: now,
  };

  if (!user) {
    const next = [record, ...readLocalProjects()];
    writeLocalProjects(next);
    return { project: record, storageMode: 'local' };
  }

  const docPath = `users/${user.uid}/trellis_projects/${id}`;
  try {
    await setDoc(doc(db, docPath), {
      ownerId: record.ownerId,
      title: record.title,
      description: record.description,
      provider: record.provider,
      mode: record.mode,
      contextModule: record.contextModule,
      checkpoint: record.checkpoint,
      outputFormat: record.outputFormat,
      status: record.status,
      prompt: record.prompt,
      modelStoragePath: record.modelStoragePath,
      inputImageStoragePath: record.inputImageStoragePath,
      outputUrl: record.outputUrl,
      lastJobId: record.lastJobId,
      licenseNote: record.licenseNote,
      tags: record.tags,
      createdAtMs: record.createdAtMs,
      updatedAtMs: record.updatedAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { project: record, storageMode: 'firestore' };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
    const next = [record, ...readLocalProjects()];
    writeLocalProjects(next);
    return { project: record, storageMode: 'local' };
  }
}

export async function deleteTrellisProject(projectId: string): Promise<boolean> {
  if (!SAFE_DOC_ID_RE.test(projectId)) return false;
  const user = auth.currentUser;
  if (!user) {
    writeLocalProjects(readLocalProjects().filter((p) => p.id !== projectId));
    return true;
  }
  const docPath = `users/${user.uid}/trellis_projects/${projectId}`;
  try {
    await deleteDoc(doc(db, docPath));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
    return false;
  }
}

export async function listTrellisJobs(): Promise<TrellisJobRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const colPath = `users/${user.uid}/trellis_jobs`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', user.uid),
      orderBy('createdAtMs', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<TrellisJobRecord, 'id'>),
      id: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
    return [];
  }
}

export async function saveTrellisJobRecord(job: TrellisJobRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !SAFE_DOC_ID_RE.test(job.id)) return;
  const docPath = `users/${user.uid}/trellis_jobs/${job.id}`;
  try {
    await setDoc(doc(db, docPath), {
      ownerId: user.uid,
      provider: job.provider,
      mode: job.mode,
      contextModule: job.contextModule,
      status: job.status,
      checkpoint: job.checkpoint,
      outputFormat: job.outputFormat,
      promptSummary: job.promptSummary.slice(0, 240),
      projectTitle: job.projectTitle.slice(0, 120),
      projectId: job.projectId.slice(0, 128),
      statusMessage: job.statusMessage.slice(0, 240),
      outputUrl: (job.outputUrl || '').slice(0, 500),
      storagePath: (job.storagePath || '').slice(0, 260),
      errorMessage: (job.errorMessage || '').slice(0, 260),
      createdAtMs: job.createdAtMs,
      updatedAtMs: job.updatedAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function uploadTrellisModelToStorage(input: {
  projectId: string;
  format: TrellisOutputFormat;
  data: ArrayBuffer | string;
}): Promise<{ ok: true; storagePath: string; downloadUrl: string } | { ok: false; error: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, error: 'Sign in to save 3D outputs to Firebase Storage.' };
  }
  if (!storage) {
    return { ok: false, error: 'Firebase Storage bucket is not configured.' };
  }
  if (!SAFE_DOC_ID_RE.test(input.projectId)) {
    return { ok: false, error: 'Invalid project identifier.' };
  }

  const paths = buildTrellisStoragePaths(user.uid, input.projectId, input.format);
  const contentTypeMap: Record<TrellisOutputFormat, string> = {
    glb: 'model/gltf-binary',
    obj: 'text/plain',
    ply: 'application/octet-stream',
  };
  const bytes =
    typeof input.data === 'string'
      ? new TextEncoder().encode(input.data)
      : new Uint8Array(input.data);
  if (bytes.byteLength === 0 || bytes.byteLength > 50 * 1024 * 1024) {
    return { ok: false, error: 'Model file must be between 1 byte and 50 MB.' };
  }

  try {
    const fileRef = storageRef(storage, paths.modelStoragePath);
    await uploadBytes(fileRef, bytes, { contentType: contentTypeMap[input.format] });
    const downloadUrl = await getDownloadURL(fileRef);
    return { ok: true, storagePath: paths.modelStoragePath, downloadUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Storage upload failed.';
    return {
      ok: false,
      error: `Firebase Storage upload blocked (${msg}). Confirm storage.rules is deployed for this bucket.`,
    };
  }
}

export function triggerTrellisDownload(
  data: ArrayBuffer | string,
  filename: string,
  format: TrellisOutputFormat,
): void {
  const mimeMap: Record<TrellisOutputFormat, string> = {
    glb: 'model/gltf-binary',
    obj: 'text/plain;charset=utf-8',
    ply: 'application/octet-stream',
  };
  const blob = new Blob([data], { type: mimeMap[format] });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

