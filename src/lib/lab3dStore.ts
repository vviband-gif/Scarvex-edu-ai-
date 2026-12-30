import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  LabPracticalReport,
  LabSavedSession,
  LabSubjectId,
  LabTelemetryMetric,
  LabUserAnalytics,
} from '../types/lab3d';

const LOCAL_REPORTS_KEY = 'scarvex_lab3d_reports_v1';
const LOCAL_SESSIONS_KEY = 'scarvex_lab3d_sessions_v1';
const LOCAL_ANALYTICS_KEY = 'scarvex_lab3d_analytics_v1';

export function makeLabId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function createEmptyLabAnalytics(userId: string): LabUserAnalytics {
  return {
    userId,
    completedExperimentIds: [],
    subjectsExplored: [],
    totalTimeSec: 0,
    totalSimRuns: 0,
    reportsSaved: 0,
    circuitsBuilt: 0,
    quizCorrect: 0,
    quizTotal: 0,
    updatedAtMs: Date.now(),
  };
}

function safeLocalRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeLocalWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================================
// PRACTICAL NOTEBOOK REPORTS (Firestore + Guest Local Fallback)
// ============================================================================
export async function listLabReports(uid: string | null): Promise<LabPracticalReport[]> {
  if (!uid) {
    return safeLocalRead<LabPracticalReport[]>(LOCAL_REPORTS_KEY, []).sort(
      (a, b) => b.updatedAtMs - a.updatedAtMs,
    );
  }
  const colRef = collection(db, 'lab_practical_reports');
  try {
    const q = query(colRef, where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items: LabPracticalReport[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      let vivaNotes: Array<{ question: string; answer: string }> = [];
      try {
        vivaNotes = JSON.parse(String(data.vivaNotesJson || '[]'));
      } catch {
        vivaNotes = [];
      }
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        experimentId: String(data.experimentId || ''),
        experimentName: String(data.experimentName || 'Lab Report'),
        subject: (String(data.subject || 'physics') as LabSubjectId),
        dateIso: String(data.dateIso || new Date().toISOString().slice(0, 10)),
        objective: String(data.objective || ''),
        theory: String(data.theory || ''),
        formula: String(data.formula || ''),
        variablesJson: String(data.variablesJson || '{}'),
        procedure: Array.isArray(data.procedure) ? (data.procedure as string[]) : [],
        observations: Array.isArray(data.observations) ? (data.observations as string[]) : [],
        calculations: String(data.calculations || ''),
        result: String(data.result || ''),
        conclusion: String(data.conclusion || ''),
        vivaNotes: Array.isArray(vivaNotes) ? vivaNotes : [],
        screenshotDataUrl: typeof data.screenshotDataUrl === 'string' ? data.screenshotDataUrl : undefined,
        createdAtMs:
          (data.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Date.now(),
        updatedAtMs:
          (data.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Date.now(),
      };
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    console.warn('[listLabReports] fallback to local:', err);
    return safeLocalRead<LabPracticalReport[]>(LOCAL_REPORTS_KEY, []);
  }
}

export async function saveLabReport(
  uid: string | null,
  report: LabPracticalReport,
): Promise<LabPracticalReport> {
  const now = Date.now();
  const cleanReport: LabPracticalReport = {
    ...report,
    id: report.id || makeLabId('labrep'),
    ownerId: uid || 'guest',
    updatedAtMs: now,
    createdAtMs: report.createdAtMs || now,
    screenshotDataUrl:
      report.screenshotDataUrl && report.screenshotDataUrl.length < 420_000
        ? report.screenshotDataUrl
        : undefined,
  };

  // Always cache locally
  const local = safeLocalRead<LabPracticalReport[]>(LOCAL_REPORTS_KEY, []);
  const nextLocal = [cleanReport, ...local.filter((r) => r.id !== cleanReport.id)].slice(0, 40);
  safeLocalWrite(LOCAL_REPORTS_KEY, nextLocal);

  if (!uid) return cleanReport;

  const ref = doc(db, 'lab_practical_reports', cleanReport.id);
  try {
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      ownerId: uid,
      experimentId: cleanReport.experimentId.slice(0, 64),
      experimentName: cleanReport.experimentName.slice(0, 180),
      subject: cleanReport.subject,
      dateIso: cleanReport.dateIso.slice(0, 32),
      objective: cleanReport.objective.slice(0, 1200),
      theory: cleanReport.theory.slice(0, 6000),
      formula: cleanReport.formula.slice(0, 400),
      variablesJson: cleanReport.variablesJson.slice(0, 8000),
      procedure: cleanReport.procedure.slice(0, 25),
      observations: cleanReport.observations.slice(0, 30),
      calculations: cleanReport.calculations.slice(0, 6000),
      result: cleanReport.result.slice(0, 2000),
      conclusion: cleanReport.conclusion.slice(0, 3000),
      vivaNotesJson: JSON.stringify(cleanReport.vivaNotes || []).slice(0, 12000),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanReport.screenshotDataUrl) {
      payload.screenshotDataUrl = cleanReport.screenshotDataUrl;
    }
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lab_practical_reports/${cleanReport.id}`);
  }
  return cleanReport;
}

export async function deleteLabReport(uid: string | null, reportId: string): Promise<void> {
  const local = safeLocalRead<LabPracticalReport[]>(LOCAL_REPORTS_KEY, []);
  safeLocalWrite(
    LOCAL_REPORTS_KEY,
    local.filter((r) => r.id !== reportId),
  );
  if (!uid) return;
  try {
    await deleteDoc(doc(db, 'lab_practical_reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lab_practical_reports/${reportId}`);
  }
}

// ============================================================================
// SAVED EXPERIMENT SESSIONS & FAVORITES
// ============================================================================
export async function listLabSessions(uid: string | null): Promise<LabSavedSession[]> {
  if (!uid) {
    return safeLocalRead<LabSavedSession[]>(LOCAL_SESSIONS_KEY, []).sort(
      (a, b) => b.lastOpenedAtMs - a.lastOpenedAtMs,
    );
  }
  try {
    const q = query(collection(db, 'lab_experiment_sessions'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        let params: Record<string, number> = {};
        try {
          params = JSON.parse(String(data.paramsJson || '{}'));
        } catch {
          params = {};
        }
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          experimentId: String(data.experimentId || ''),
          title: String(data.title || 'Saved Experiment'),
          subject: String(data.subject || 'physics') as LabSubjectId,
          params,
          favorite: Boolean(data.favorite),
          notes: String(data.notes || ''),
          durationSec: Number(data.durationSec) || 0,
          lastOpenedAtMs: Number(data.lastOpenedAtMs) || Date.now(),
        };
      })
      .sort((a, b) => b.lastOpenedAtMs - a.lastOpenedAtMs);
  } catch {
    return safeLocalRead<LabSavedSession[]>(LOCAL_SESSIONS_KEY, []);
  }
}

export async function saveLabSession(
  uid: string | null,
  session: LabSavedSession,
): Promise<LabSavedSession> {
  const clean: LabSavedSession = {
    ...session,
    id: session.id || makeLabId('labsess'),
    ownerId: uid || 'guest',
    lastOpenedAtMs: Date.now(),
  };

  const local = safeLocalRead<LabSavedSession[]>(LOCAL_SESSIONS_KEY, []);
  safeLocalWrite(
    LOCAL_SESSIONS_KEY,
    [clean, ...local.filter((s) => s.id !== clean.id)].slice(0, 40),
  );

  if (!uid) return clean;
  const ref = doc(db, 'lab_experiment_sessions', clean.id);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      ownerId: uid,
      experimentId: clean.experimentId.slice(0, 64),
      title: clean.title.slice(0, 180),
      subject: clean.subject,
      paramsJson: JSON.stringify(clean.params || {}).slice(0, 4000),
      favorite: Boolean(clean.favorite),
      notes: (clean.notes || '').slice(0, 4000),
      durationSec: Math.max(0, Math.round(clean.durationSec)),
      lastOpenedAtMs: Math.round(clean.lastOpenedAtMs),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[saveLabSession] cloud sync warning:', err);
  }
  return clean;
}

// ============================================================================
// LAB ANALYTICS
// ============================================================================
export async function loadLabAnalytics(uid: string | null): Promise<LabUserAnalytics> {
  const fallback = safeLocalRead<LabUserAnalytics>(
    LOCAL_ANALYTICS_KEY,
    createEmptyLabAnalytics(uid || 'guest'),
  );
  if (!uid) return fallback;
  try {
    const snap = await getDoc(doc(db, 'lab_analytics', uid));
    if (!snap.exists()) return createEmptyLabAnalytics(uid);
    const d = snap.data() as Record<string, unknown>;
    return {
      userId: uid,
      completedExperimentIds: Array.isArray(d.completedExperimentIds)
        ? (d.completedExperimentIds as string[])
        : [],
      subjectsExplored: Array.isArray(d.subjectsExplored)
        ? (d.subjectsExplored as LabSubjectId[])
        : [],
      totalTimeSec: Number(d.totalTimeSec) || 0,
      totalSimRuns: Number(d.totalSimRuns) || 0,
      reportsSaved: Number(d.reportsSaved) || 0,
      circuitsBuilt: Number(d.circuitsBuilt) || 0,
      quizCorrect: Number(d.quizCorrect) || 0,
      quizTotal: Number(d.quizTotal) || 0,
      updatedAtMs: Date.now(),
    };
  } catch {
    return fallback;
  }
}

export async function saveLabAnalytics(
  uid: string | null,
  analytics: LabUserAnalytics,
): Promise<LabUserAnalytics> {
  const clean: LabUserAnalytics = {
    ...analytics,
    userId: uid || 'guest',
    completedExperimentIds: Array.from(new Set(analytics.completedExperimentIds)).slice(0, 90),
    subjectsExplored: Array.from(new Set(analytics.subjectsExplored)).slice(0, 15),
    totalTimeSec: Math.max(0, Math.round(analytics.totalTimeSec)),
    totalSimRuns: Math.max(0, Math.round(analytics.totalSimRuns)),
    reportsSaved: Math.max(0, Math.round(analytics.reportsSaved)),
    circuitsBuilt: Math.max(0, Math.round(analytics.circuitsBuilt)),
    quizCorrect: Math.max(0, Math.round(analytics.quizCorrect)),
    quizTotal: Math.max(0, Math.round(analytics.quizTotal)),
    updatedAtMs: Date.now(),
  };
  safeLocalWrite(LOCAL_ANALYTICS_KEY, clean);

  if (!uid) return clean;
  try {
    await setDoc(doc(db, 'lab_analytics', uid), {
      userId: uid,
      completedExperimentIds: clean.completedExperimentIds,
      subjectsExplored: clean.subjectsExplored,
      totalTimeSec: clean.totalTimeSec,
      totalSimRuns: clean.totalSimRuns,
      reportsSaved: clean.reportsSaved,
      circuitsBuilt: clean.circuitsBuilt,
      quizCorrect: clean.quizCorrect,
      quizTotal: clean.quizTotal,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[saveLabAnalytics] cloud sync warning:', err);
  }
  return clean;
}

// ============================================================================
// SERVER AI API HELPERS (Attach Firebase ID Token if authenticated)
// ============================================================================
async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // guest mode
  }
  return headers;
}

export async function askLabAssistantApi(payload: {
  experimentId: string;
  experimentTitle: string;
  subject: string;
  formula: string;
  theorySummary: string;
  params: Record<string, number>;
  telemetry: LabTelemetryMetric[];
  action: string;
  question?: string;
  studentClass?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  circuitCode?: string;
}): Promise<{ reply: string }> {
  const headers = await getAuthHeaders();
  const { resilientFetch } = await import('./resilientFetch');
  const resp = await resilientFetch('/api/lab/assistant', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    retries: 2,
    timeoutMs: 30_000,
    friendlyFallback: 'AI Lab Assistant could not reach the server. Please tap Retry.',
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || 'AI Lab Assistant request failed.');
  }
  return { reply: String(json.reply || '') };
}

export async function generateLabExperimentApi(prompt: string): Promise<{
  experimentId: string;
  subject: LabSubjectId;
  customTitle: string;
  explanation: string;
  learningObjective: string;
  params: Record<string, number>;
  guidedSteps: string[];
  safetyNotice?: string;
}> {
  const headers = await getAuthHeaders();
  const { resilientFetch } = await import('./resilientFetch');
  const resp = await resilientFetch('/api/lab/generate-experiment', {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt }),
    retries: 2,
    timeoutMs: 30_000,
    friendlyFallback: 'AI Experiment Generator could not reach the server. Please tap Retry.',
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || 'AI Experiment Generator failed.');
  }
  return json;
}

export async function draftLabReportApi(payload: {
  experimentName: string;
  subject: string;
  objective: string;
  formula: string;
  params: Record<string, number>;
  telemetry: LabTelemetryMetric[];
  studentNotes?: string;
}): Promise<{
  theory?: string;
  procedure?: string[];
  observations?: string[];
  calculations?: string;
  result?: string;
  conclusion?: string;
  vivaNotes?: Array<{ question: string; answer: string }>;
}> {
  const headers = await getAuthHeaders();
  const { resilientFetch } = await import('./resilientFetch');
  const resp = await resilientFetch('/api/lab/report', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    retries: 2,
    timeoutMs: 30_000,
    friendlyFallback: 'Unable to reach the report service right now. Please tap Retry.',
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || 'Failed to draft practical report.');
  }
  return json;
}
