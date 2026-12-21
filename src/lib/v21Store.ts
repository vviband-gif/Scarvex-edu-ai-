import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ForumReplyEntry,
  GroupSubmissionEntry,
  V21AgentRunRecord,
  V21ClassResourceRecord,
  V21ForumThreadRecord,
  V21GroupAssignmentRecord,
  V21SharedNoteRecord,
} from '../types/v21';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sanitizeExternalHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    // invalid URL
  }
  return '';
}

// =========================================================================
// 1. OWNER-SCOPED AI BRAIN & AGENT RUN HISTORY (v21_agent_runs)
// =========================================================================
const LOCAL_RUNS_KEY = 'scarvex_v21_runs_guest';

export async function saveV21AgentRun(params: {
  uid: string;
  isGuest: boolean;
  kind: V21AgentRunRecord['kind'];
  agentId: string;
  title: string;
  subject: string;
  summary: string;
  payload: unknown;
  providerUsed: string;
}): Promise<V21AgentRunRecord> {
  const id = makeSafeId('run');
  const payloadJson = JSON.stringify(params.payload ?? {}).slice(0, 118_000);
  const record: V21AgentRunRecord = {
    id,
    ownerId: params.uid,
    kind: params.kind,
    agentId: params.agentId.slice(0, 64),
    title: params.title.trim().slice(0, 180) || 'SCARVEX AI Output',
    subject: params.subject.trim().slice(0, 80) || 'General',
    summary: params.summary.trim().slice(0, 1950),
    payloadJson,
    providerUsed: params.providerUsed.slice(0, 80) || 'SCARVEX Core',
    createdAtMs: Date.now(),
  };

  if (params.isGuest) {
    try {
      const existing = safeJsonParse<V21AgentRunRecord[]>(localStorage.getItem(LOCAL_RUNS_KEY), []);
      localStorage.setItem(LOCAL_RUNS_KEY, JSON.stringify([record, ...existing].slice(0, 40)));
    } catch {
      // ignore
    }
    return record;
  }

  try {
    await setDoc(doc(db, 'v21_agent_runs', id), {
      ownerId: params.uid,
      kind: record.kind,
      agentId: record.agentId,
      title: record.title,
      subject: record.subject,
      summary: record.summary,
      payloadJson: record.payloadJson,
      providerUsed: record.providerUsed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `v21_agent_runs/${id}`);
  }
}

export async function listV21AgentRuns(uid: string, isGuest: boolean): Promise<V21AgentRunRecord[]> {
  if (isGuest) {
    return safeJsonParse<V21AgentRunRecord[]>(localStorage.getItem(LOCAL_RUNS_KEY), []);
  }
  try {
    const q = query(
      collection(db, 'v21_agent_runs'),
      where('ownerId', '==', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          kind: data.kind as V21AgentRunRecord['kind'],
          agentId: String(data.agentId || ''),
          title: String(data.title || ''),
          subject: String(data.subject || 'General'),
          summary: String(data.summary || ''),
          payloadJson: String(data.payloadJson || '{}'),
          providerUsed: String(data.providerUsed || 'SCARVEX Core'),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'v21_agent_runs');
  }
}

export async function deleteV21AgentRun(runId: string, isGuest: boolean): Promise<void> {
  if (isGuest) {
    try {
      const existing = safeJsonParse<V21AgentRunRecord[]>(localStorage.getItem(LOCAL_RUNS_KEY), []);
      localStorage.setItem(LOCAL_RUNS_KEY, JSON.stringify(existing.filter((r) => r.id !== runId)));
    } catch {
      // ignore
    }
    return;
  }
  try {
    await deleteDoc(doc(db, 'v21_agent_runs', runId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `v21_agent_runs/${runId}`);
  }
}

// =========================================================================
// 2. REAL-TIME SHARED STUDY NOTES (v21_shared_notes)
// =========================================================================
const LOCAL_SHARED_NOTES_KEY = 'scarvex_v21_shared_notes_guest';

export function subscribeSharedNotes(
  isGuest: boolean,
  onData: (items: V21SharedNoteRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (isGuest) {
    onData(safeJsonParse<V21SharedNoteRecord[]>(localStorage.getItem(LOCAL_SHARED_NOTES_KEY), []));
    return () => {};
  }
  const q = query(
    collection(db, 'v21_shared_notes'),
    where('visibility', '==', 'class'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: V21SharedNoteRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            ownerName: String(data.ownerName || 'Scholar'),
            title: String(data.title || 'Shared Note'),
            subject: String(data.subject || 'General'),
            roomTag: String(data.roomTag || ''),
            content: String(data.content || ''),
            visibility: (data.visibility === 'private' ? 'private' : 'class') as 'class' | 'private',
            collaboratorIds: Array.isArray(data.collaboratorIds) ? data.collaboratorIds : [],
            lastEditedByName: String(data.lastEditedByName || data.ownerName || 'Scholar'),
            updatedAtMs: toMs(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function createSharedNote(params: {
  uid: string;
  userName: string;
  isGuest: boolean;
  title: string;
  subject: string;
  roomTag: string;
  content: string;
}): Promise<V21SharedNoteRecord> {
  const id = makeSafeId('snote');
  const rec: V21SharedNoteRecord = {
    id,
    ownerId: params.uid,
    ownerName: params.userName.slice(0, 100) || 'Scholar',
    title: params.title.trim().slice(0, 180) || 'Shared Study Note',
    subject: params.subject.trim().slice(0, 80) || 'General',
    roomTag: params.roomTag.trim().slice(0, 80),
    content: params.content.slice(0, 44_000),
    visibility: 'class',
    collaboratorIds: [params.uid],
    lastEditedByName: params.userName.slice(0, 100) || 'Scholar',
    updatedAtMs: Date.now(),
  };

  if (params.isGuest) {
    const prev = safeJsonParse<V21SharedNoteRecord[]>(localStorage.getItem(LOCAL_SHARED_NOTES_KEY), []);
    localStorage.setItem(LOCAL_SHARED_NOTES_KEY, JSON.stringify([rec, ...prev].slice(0, 40)));
    return rec;
  }

  try {
    await setDoc(doc(db, 'v21_shared_notes', id), {
      ownerId: rec.ownerId,
      ownerName: rec.ownerName,
      title: rec.title,
      subject: rec.subject,
      roomTag: rec.roomTag,
      content: rec.content,
      visibility: rec.visibility,
      collaboratorIds: rec.collaboratorIds,
      lastEditedByName: rec.lastEditedByName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return rec;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `v21_shared_notes/${id}`);
  }
}

export async function updateSharedNoteContent(params: {
  noteId: string;
  content: string;
  editorName: string;
  isGuest: boolean;
}): Promise<void> {
  if (params.isGuest) {
    const prev = safeJsonParse<V21SharedNoteRecord[]>(localStorage.getItem(LOCAL_SHARED_NOTES_KEY), []);
    const next = prev.map((n) =>
      n.id === params.noteId
        ? { ...n, content: params.content.slice(0, 44_000), lastEditedByName: params.editorName, updatedAtMs: Date.now() }
        : n,
    );
    localStorage.setItem(LOCAL_SHARED_NOTES_KEY, JSON.stringify(next));
    return;
  }
  try {
    await updateDoc(doc(db, 'v21_shared_notes', params.noteId), {
      content: params.content.slice(0, 44_000),
      lastEditedByName: params.editorName.slice(0, 100) || 'Scholar',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `v21_shared_notes/${params.noteId}`);
  }
}

export async function deleteSharedNote(noteId: string, isGuest: boolean): Promise<void> {
  if (isGuest) {
    const prev = safeJsonParse<V21SharedNoteRecord[]>(localStorage.getItem(LOCAL_SHARED_NOTES_KEY), []);
    localStorage.setItem(LOCAL_SHARED_NOTES_KEY, JSON.stringify(prev.filter((n) => n.id !== noteId)));
    return;
  }
  try {
    await deleteDoc(doc(db, 'v21_shared_notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `v21_shared_notes/${noteId}`);
  }
}

// =========================================================================
// 3. GROUP ASSIGNMENTS (v21_group_assignments)
// =========================================================================
const LOCAL_ASSIGNMENTS_KEY = 'scarvex_v21_assignments_guest';

export function subscribeGroupAssignments(
  isGuest: boolean,
  onData: (items: V21GroupAssignmentRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (isGuest) {
    onData(safeJsonParse<V21GroupAssignmentRecord[]>(localStorage.getItem(LOCAL_ASSIGNMENTS_KEY), []));
    return () => {};
  }
  const q = query(
    collection(db, 'v21_group_assignments'),
    where('status', 'in', ['open', 'closed', 'graded']),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: V21GroupAssignmentRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            teacherId: String(data.teacherId || ''),
            teacherName: String(data.teacherName || 'Teacher'),
            title: String(data.title || 'Group Assignment'),
            subject: String(data.subject || 'General'),
            description: String(data.description || ''),
            dueDateIso: String(data.dueDateIso || ''),
            maxPoints: Number(data.maxPoints || 100),
            status: (data.status as V21GroupAssignmentRecord['status']) || 'open',
            submissions: safeJsonParse<GroupSubmissionEntry[]>(data.submissionsJson, []),
            updatedAtMs: toMs(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function createGroupAssignment(params: {
  teacherUid: string;
  teacherName: string;
  isGuest: boolean;
  title: string;
  subject: string;
  description: string;
  dueDateIso: string;
  maxPoints: number;
}): Promise<V21GroupAssignmentRecord> {
  const id = makeSafeId('gassign');
  const rec: V21GroupAssignmentRecord = {
    id,
    teacherId: params.teacherUid,
    teacherName: params.teacherName.slice(0, 100) || 'Teacher',
    title: params.title.trim().slice(0, 180) || 'Group Project',
    subject: params.subject.trim().slice(0, 80) || 'General',
    description: params.description.trim().slice(0, 5800),
    dueDateIso: params.dueDateIso.trim().slice(0, 32) || new Date().toISOString().slice(0, 10),
    maxPoints: Math.min(1000, Math.max(1, Math.round(params.maxPoints || 100))),
    status: 'open',
    submissions: [],
    updatedAtMs: Date.now(),
  };

  if (params.isGuest) {
    const prev = safeJsonParse<V21GroupAssignmentRecord[]>(localStorage.getItem(LOCAL_ASSIGNMENTS_KEY), []);
    localStorage.setItem(LOCAL_ASSIGNMENTS_KEY, JSON.stringify([rec, ...prev].slice(0, 40)));
    return rec;
  }

  try {
    await setDoc(doc(db, 'v21_group_assignments', id), {
      teacherId: rec.teacherId,
      teacherName: rec.teacherName,
      title: rec.title,
      subject: rec.subject,
      description: rec.description,
      dueDateIso: rec.dueDateIso,
      maxPoints: rec.maxPoints,
      status: rec.status,
      submissionsJson: '[]',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return rec;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `v21_group_assignments/${id}`);
  }
}

export async function updateGroupAssignmentSubmissions(params: {
  assignmentId: string;
  submissions: GroupSubmissionEntry[];
  isGuest: boolean;
}): Promise<void> {
  const capped = params.submissions.slice(0, 50);
  const submissionsJson = JSON.stringify(capped).slice(0, 58_000);
  if (params.isGuest) {
    const prev = safeJsonParse<V21GroupAssignmentRecord[]>(localStorage.getItem(LOCAL_ASSIGNMENTS_KEY), []);
    localStorage.setItem(
      LOCAL_ASSIGNMENTS_KEY,
      JSON.stringify(prev.map((a) => (a.id === params.assignmentId ? { ...a, submissions: capped, updatedAtMs: Date.now() } : a))),
    );
    return;
  }
  try {
    await updateDoc(doc(db, 'v21_group_assignments', params.assignmentId), {
      submissionsJson,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `v21_group_assignments/${params.assignmentId}`);
  }
}

// =========================================================================
// 4. STUDENT DISCUSSION FORUMS (v21_forum_threads)
// =========================================================================
const LOCAL_FORUMS_KEY = 'scarvex_v21_forums_guest';

export function subscribeForumThreads(
  isGuest: boolean,
  onData: (items: V21ForumThreadRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (isGuest) {
    onData(safeJsonParse<V21ForumThreadRecord[]>(localStorage.getItem(LOCAL_FORUMS_KEY), []));
    return () => {};
  }
  const q = query(
    collection(db, 'v21_forum_threads'),
    where('authorRole', 'in', ['student', 'teacher', 'admin']),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: V21ForumThreadRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || 'Scholar'),
            authorRole: (data.authorRole as V21ForumThreadRecord['authorRole']) || 'student',
            title: String(data.title || 'Discussion'),
            subject: String(data.subject || 'General'),
            body: String(data.body || ''),
            tags: Array.isArray(data.tags) ? data.tags : [],
            upvoterIds: Array.isArray(data.upvoterIds) ? data.upvoterIds : [],
            replies: safeJsonParse<ForumReplyEntry[]>(data.repliesJson, []),
            verifiedByTeacher: Boolean(data.verifiedByTeacher),
            verifiedReplyId: String(data.verifiedReplyId || ''),
            updatedAtMs: toMs(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function createForumThread(params: {
  uid: string;
  authorName: string;
  authorRole: 'student' | 'teacher' | 'admin';
  isGuest: boolean;
  title: string;
  subject: string;
  body: string;
  tags: string[];
}): Promise<V21ForumThreadRecord> {
  const id = makeSafeId('forum');
  const cleanTags = params.tags.map((t) => t.trim().slice(0, 32)).filter(Boolean).slice(0, 8);
  const rec: V21ForumThreadRecord = {
    id,
    authorId: params.uid,
    authorName: params.authorName.slice(0, 100) || 'Scholar',
    authorRole: params.authorRole,
    title: params.title.trim().slice(0, 180),
    subject: params.subject.trim().slice(0, 80) || 'General',
    body: params.body.trim().slice(0, 7800),
    tags: cleanTags,
    upvoterIds: [],
    replies: [],
    verifiedByTeacher: false,
    verifiedReplyId: '',
    updatedAtMs: Date.now(),
  };

  if (params.isGuest) {
    const prev = safeJsonParse<V21ForumThreadRecord[]>(localStorage.getItem(LOCAL_FORUMS_KEY), []);
    localStorage.setItem(LOCAL_FORUMS_KEY, JSON.stringify([rec, ...prev].slice(0, 40)));
    return rec;
  }

  try {
    await setDoc(doc(db, 'v21_forum_threads', id), {
      authorId: rec.authorId,
      authorName: rec.authorName,
      authorRole: rec.authorRole,
      title: rec.title,
      subject: rec.subject,
      body: rec.body,
      tags: rec.tags,
      upvoterIds: [],
      repliesJson: '[]',
      verifiedByTeacher: false,
      verifiedReplyId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return rec;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `v21_forum_threads/${id}`);
  }
}

export async function updateForumThreadInteraction(params: {
  threadId: string;
  replies: ForumReplyEntry[];
  upvoterIds: string[];
  verifiedByTeacher?: boolean;
  verifiedReplyId?: string;
  includeTeacherVerify: boolean;
  isGuest: boolean;
}): Promise<void> {
  const repliesJson = JSON.stringify(params.replies.slice(0, 60)).slice(0, 58_000);
  const upvoters = Array.from(new Set(params.upvoterIds)).slice(0, 200);

  if (params.isGuest) {
    const prev = safeJsonParse<V21ForumThreadRecord[]>(localStorage.getItem(LOCAL_FORUMS_KEY), []);
    localStorage.setItem(
      LOCAL_FORUMS_KEY,
      JSON.stringify(
        prev.map((t) =>
          t.id === params.threadId
            ? {
                ...t,
                replies: params.replies.slice(0, 60),
                upvoterIds: upvoters,
                verifiedByTeacher: params.includeTeacherVerify ? Boolean(params.verifiedByTeacher) : t.verifiedByTeacher,
                verifiedReplyId: params.includeTeacherVerify ? String(params.verifiedReplyId || '') : t.verifiedReplyId,
                updatedAtMs: Date.now(),
              }
            : t,
        ),
      ),
    );
    return;
  }

  try {
    const patch: Record<string, unknown> = {
      repliesJson,
      upvoterIds: upvoters,
      updatedAt: serverTimestamp(),
    };
    if (params.includeTeacherVerify) {
      patch.verifiedByTeacher = Boolean(params.verifiedByTeacher);
      patch.verifiedReplyId = String(params.verifiedReplyId || '').slice(0, 80);
    }
    await updateDoc(doc(db, 'v21_forum_threads', params.threadId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `v21_forum_threads/${params.threadId}`);
  }
}

// =========================================================================
// 5. CLASS RESOURCE LIBRARY (v21_class_resources)
// =========================================================================
const LOCAL_RESOURCES_KEY = 'scarvex_v21_resources_guest';

export function subscribeClassResources(
  isGuest: boolean,
  onData: (items: V21ClassResourceRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (isGuest) {
    onData(safeJsonParse<V21ClassResourceRecord[]>(localStorage.getItem(LOCAL_RESOURCES_KEY), []));
    return () => {};
  }
  const q = query(
    collection(db, 'v21_class_resources'),
    where('resourceType', 'in', ['notes', 'formula_sheet', 'syllabus', 'slides', 'link', 'practice_set']),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: V21ClassResourceRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uploaderId: String(data.uploaderId || ''),
            uploaderName: String(data.uploaderName || 'Educator'),
            uploaderRole: (data.uploaderRole as V21ClassResourceRecord['uploaderRole']) || 'student',
            title: String(data.title || 'Class Resource'),
            subject: String(data.subject || 'General'),
            resourceType: (data.resourceType as V21ClassResourceRecord['resourceType']) || 'notes',
            description: String(data.description || ''),
            contentMarkdown: String(data.contentMarkdown || ''),
            externalUrl: String(data.externalUrl || ''),
            tags: Array.isArray(data.tags) ? data.tags : [],
            updatedAtMs: toMs(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function createClassResource(params: {
  uid: string;
  uploaderName: string;
  uploaderRole: 'student' | 'teacher' | 'admin';
  isGuest: boolean;
  title: string;
  subject: string;
  resourceType: V21ClassResourceRecord['resourceType'];
  description: string;
  contentMarkdown: string;
  externalUrl: string;
  tags: string[];
}): Promise<V21ClassResourceRecord> {
  const id = makeSafeId('res');
  const safeUrl = sanitizeExternalHttpUrl(params.externalUrl);
  const cleanTags = params.tags.map((t) => t.trim().slice(0, 32)).filter(Boolean).slice(0, 10);
  const rec: V21ClassResourceRecord = {
    id,
    uploaderId: params.uid,
    uploaderName: params.uploaderName.slice(0, 100) || 'Scholar',
    uploaderRole: params.uploaderRole,
    title: params.title.trim().slice(0, 180),
    subject: params.subject.trim().slice(0, 80) || 'General',
    resourceType: params.resourceType,
    description: params.description.trim().slice(0, 1950),
    contentMarkdown: params.contentMarkdown.trim().slice(0, 39_000),
    externalUrl: safeUrl,
    tags: cleanTags,
    updatedAtMs: Date.now(),
  };

  if (params.isGuest) {
    const prev = safeJsonParse<V21ClassResourceRecord[]>(localStorage.getItem(LOCAL_RESOURCES_KEY), []);
    localStorage.setItem(LOCAL_RESOURCES_KEY, JSON.stringify([rec, ...prev].slice(0, 40)));
    return rec;
  }

  try {
    await setDoc(doc(db, 'v21_class_resources', id), {
      uploaderId: rec.uploaderId,
      uploaderName: rec.uploaderName,
      uploaderRole: rec.uploaderRole,
      title: rec.title,
      subject: rec.subject,
      resourceType: rec.resourceType,
      description: rec.description,
      contentMarkdown: rec.contentMarkdown,
      externalUrl: rec.externalUrl,
      tags: rec.tags,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return rec;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `v21_class_resources/${id}`);
  }
}

export async function deleteClassResource(resourceId: string, isGuest: boolean): Promise<void> {
  if (isGuest) {
    const prev = safeJsonParse<V21ClassResourceRecord[]>(localStorage.getItem(LOCAL_RESOURCES_KEY), []);
    localStorage.setItem(LOCAL_RESOURCES_KEY, JSON.stringify(prev.filter((r) => r.id !== resourceId)));
    return;
  }
  try {
    await deleteDoc(doc(db, 'v21_class_resources', resourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `v21_class_resources/${resourceId}`);
  }
}
