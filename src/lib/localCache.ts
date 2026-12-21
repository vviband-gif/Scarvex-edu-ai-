const CACHE_PREFIX = 'scarvex_cache_v1_';
const IDB_NAME = 'scarvex_edu_ai_blobs';
const IDB_VERSION = 2;
const IDB_PDF_STORE = 'pdf_files';
const IDB_CACHE_STORE = 'study_cache';
const IDB_SYNC_QUEUE_STORE = 'sync_queue';

export type OfflineSyncEntityType =
  | 'profile'
  | 'note'
  | 'deck'
  | 'card'
  | 'quiz'
  | 'pdf'
  | 'chat'
  | 'studyEvent'
  | 'record';

export type OfflineSyncOpType = 'set' | 'update' | 'delete';

export interface OfflineSyncMutation {
  /** Stable deduplication key, e.g. `${uid}:${docPath}` */
  id: string;
  uid: string;
  entityType: OfflineSyncEntityType;
  op: OfflineSyncOpType;
  /** Relative Firestore path segments, e.g. ['users', uid, 'notes', noteId] */
  pathSegments: string[];
  /** Serialized plain-object payload without Firestore sentinels */
  payload?: Record<string, unknown>;
  /** Whether to attach createdAt: serverTimestamp() on replay */
  stampCreatedAt?: boolean;
  /** Whether to attach updatedAt: serverTimestamp() on replay */
  stampUpdatedAt?: boolean;
  /** Optional parent deckId when syncing cards */
  parentId?: string;
  queuedAtMs: number;
}

interface StudyCacheRecord {
  cacheKey: string;
  uid: string;
  key: string;
  value: unknown;
  updatedAtMs: number;
}

export interface IndexedDbCacheStats {
  studyEntries: number;
  pdfBlobs: number;
  pendingSyncCount: number;
  estimatedKb: number;
  lastSyncedAtMs: number | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openScarvexDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_PDF_STORE)) {
        db.createObjectStore(IDB_PDF_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        const store = db.createObjectStore(IDB_CACHE_STORE, { keyPath: 'cacheKey' });
        store.createIndex('uid', 'uid', { unique: false });
      }
      if (!db.objectStoreNames.contains(IDB_SYNC_QUEUE_STORE)) {
        const queueStore = db.createObjectStore(IDB_SYNC_QUEUE_STORE, { keyPath: 'id' });
        queueStore.createIndex('uid', 'uid', { unique: false });
        queueStore.createIndex('queuedAtMs', 'queuedAtMs', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

// ==========================================
// 1. FAST SYNCHRONOUS CACHE + INDEXEDDB MIRROR
// ==========================================

export function readLocalCache<T>(uid: string, key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}_${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function writeIdbStudyCache<T>(uid: string, key: string, value: T): Promise<void> {
  try {
    const db = await openScarvexDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_CACHE_STORE, 'readwrite');
      const record: StudyCacheRecord = {
        cacheKey: `${uid}:${key}`,
        uid,
        key,
        value,
        updatedAtMs: Date.now(),
      };
      tx.objectStore(IDB_CACHE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully skip if IndexedDB is blocked in private iframe
  }
}

export async function readIdbStudyCache<T>(uid: string, key: string): Promise<T | null> {
  try {
    const db = await openScarvexDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(IDB_CACHE_STORE, 'readonly');
      const req = tx.objectStore(IDB_CACHE_STORE).get(`${uid}:${key}`);
      req.onsuccess = () => {
        const row = req.result as StudyCacheRecord | undefined;
        resolve(row ? (row.value as T) : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function readAllIdbStudyCacheForUser(uid: string): Promise<Record<string, unknown>> {
  try {
    const db = await openScarvexDb();
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const tx = db.transaction(IDB_CACHE_STORE, 'readonly');
      const idx = tx.objectStore(IDB_CACHE_STORE).index('uid');
      const req = idx.getAll(IDBKeyRange.only(uid));
      req.onsuccess = () => {
        const rows = (req.result as StudyCacheRecord[]) || [];
        const map: Record<string, unknown> = {};
        for (const row of rows) {
          map[row.key] = row.value;
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}

export function writeLocalCache<T>(uid: string, key: string, data: T): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}_${key}`, JSON.stringify(data));
  } catch {
    // localStorage quota exceeded; IndexedDB still stores the full dataset below
  }
  void writeIdbStudyCache(uid, key, data);
}

export function getOfflineModeFlag(uid: string): boolean {
  try {
    return localStorage.getItem(`${CACHE_PREFIX}${uid}_offline_mode`) === 'true';
  } catch {
    return false;
  }
}

export function setOfflineModeFlag(uid: string, enabled: boolean): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}_offline_mode`, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
  void writeIdbStudyCache(uid, 'offline_mode', enabled);
}

export function getLastSyncedAt(uid: string): number | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}_last_synced_at`);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export function setLastSyncedAt(uid: string, tsMs: number): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${uid}_last_synced_at`, String(tsMs));
  } catch {
    // ignore
  }
  void writeIdbStudyCache(uid, 'last_synced_at', tsMs);
}

// ==========================================
// 2. INDEXEDDB OFFLINE SYNC MUTATION QUEUE
// ==========================================

export async function enqueueOfflineSyncOp(
  mutation: Omit<OfflineSyncMutation, 'id' | 'queuedAtMs'>,
): Promise<OfflineSyncMutation> {
  const pathKey = mutation.pathSegments.join('/');
  const id = `${mutation.uid}:${pathKey}`;
  const queuedAtMs = Date.now();

  try {
    const db = await openScarvexDb();
    const existing = await new Promise<OfflineSyncMutation | null>((resolve) => {
      const tx = db.transaction(IDB_SYNC_QUEUE_STORE, 'readonly');
      const req = tx.objectStore(IDB_SYNC_QUEUE_STORE).get(id);
      req.onsuccess = () => resolve((req.result as OfflineSyncMutation) ?? null);
      req.onerror = () => resolve(null);
    });

    // Coalesce repeated offline mutations on the exact same document
    let finalMutation: OfflineSyncMutation = {
      ...mutation,
      id,
      queuedAtMs,
    };

    if (existing) {
      if (existing.op === 'set' && mutation.op === 'update') {
        // Creating then editing offline stays a single 'set' with merged fields
        finalMutation = {
          ...existing,
          payload: { ...(existing.payload || {}), ...(mutation.payload || {}) },
          stampCreatedAt: existing.stampCreatedAt,
          stampUpdatedAt: true,
          queuedAtMs: existing.queuedAtMs,
        };
      } else if (existing.op === 'set' && mutation.op === 'delete') {
        // Created and then deleted while still offline — remove completely from queue!
        await removeOfflineSyncOp(id);
        return finalMutation;
      } else if (existing.op === 'update' && mutation.op === 'update') {
        finalMutation = {
          ...existing,
          payload: { ...(existing.payload || {}), ...(mutation.payload || {}) },
          stampUpdatedAt: true,
          queuedAtMs: existing.queuedAtMs,
        };
      }
    }

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_SYNC_QUEUE_STORE, 'readwrite');
      tx.objectStore(IDB_SYNC_QUEUE_STORE).put(finalMutation);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return finalMutation;
  } catch {
    return { ...mutation, id, queuedAtMs };
  }
}

export async function listOfflineSyncOps(uid: string): Promise<OfflineSyncMutation[]> {
  try {
    const db = await openScarvexDb();
    return await new Promise<OfflineSyncMutation[]>((resolve, reject) => {
      const tx = db.transaction(IDB_SYNC_QUEUE_STORE, 'readonly');
      const idx = tx.objectStore(IDB_SYNC_QUEUE_STORE).index('uid');
      const req = idx.getAll(IDBKeyRange.only(uid));
      req.onsuccess = () => {
        const rows = ((req.result as OfflineSyncMutation[]) || []).sort(
          (a, b) => a.queuedAtMs - b.queuedAtMs,
        );
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineSyncOp(id: string): Promise<void> {
  try {
    const db = await openScarvexDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_SYNC_QUEUE_STORE, 'readwrite');
      tx.objectStore(IDB_SYNC_QUEUE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearOfflineSyncOpsForUser(uid: string): Promise<void> {
  const ops = await listOfflineSyncOps(uid);
  for (const op of ops) {
    await removeOfflineSyncOp(op.id);
  }
}

export async function getIndexedDbCacheStats(uid: string): Promise<IndexedDbCacheStats> {
  try {
    const [studyMap, pdfIds, queue] = await Promise.all([
      readAllIdbStudyCacheForUser(uid),
      listCachedPdfIds(),
      listOfflineSyncOps(uid),
    ]);

    let bytes = 0;
    try {
      bytes = new Blob([JSON.stringify(studyMap), JSON.stringify(queue)]).size;
    } catch {
      bytes = 0;
    }

    return {
      studyEntries: Object.keys(studyMap).length,
      pdfBlobs: pdfIds.length,
      pendingSyncCount: queue.length,
      estimatedKb: Math.max(1, Math.round(bytes / 1024)),
      lastSyncedAtMs: getLastSyncedAt(uid),
    };
  } catch {
    return {
      studyEntries: 0,
      pdfBlobs: 0,
      pendingSyncCount: 0,
      estimatedKb: 0,
      lastSyncedAtMs: getLastSyncedAt(uid),
    };
  }
}

export async function clearLocalStudyCacheForUser(uid: string): Promise<void> {
  try {
    const prefix = `${CACHE_PREFIX}${uid}_`;
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(prefix) && !k.endsWith('_offline_mode')) {
        localStorage.removeItem(k);
      }
    });
  } catch {
    // ignore
  }

  try {
    const db = await openScarvexDb();
    const keysToDelete = await new Promise<string[]>((resolve) => {
      const tx = db.transaction(IDB_CACHE_STORE, 'readonly');
      const idx = tx.objectStore(IDB_CACHE_STORE).index('uid');
      const req = idx.getAll(IDBKeyRange.only(uid));
      req.onsuccess = () => {
        const rows = (req.result as StudyCacheRecord[]) || [];
        resolve(rows.filter((r) => r.key !== 'offline_mode').map((r) => r.cacheKey));
      };
      req.onerror = () => resolve([]);
    });

    if (keysToDelete.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(IDB_CACHE_STORE);
        keysToDelete.forEach((k) => store.delete(k));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  } catch {
    // ignore
  }
}

// ==========================================
// 3. INDEXEDDB PDF BLOB STORE
// ==========================================

export async function savePdfBlob(pdfId: string, data: ArrayBuffer): Promise<void> {
  const db = await openScarvexDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_PDF_STORE, 'readwrite');
    tx.objectStore(IDB_PDF_STORE).put(data, pdfId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadPdfBlob(pdfId: string): Promise<ArrayBuffer | null> {
  const db = await openScarvexDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_PDF_STORE, 'readonly');
    const req = tx.objectStore(IDB_PDF_STORE).get(pdfId);
    req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePdfBlob(pdfId: string): Promise<void> {
  const db = await openScarvexDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_PDF_STORE, 'readwrite');
    tx.objectStore(IDB_PDF_STORE).delete(pdfId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listCachedPdfIds(): Promise<string[]> {
  try {
    const db = await openScarvexDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_PDF_STORE, 'readonly');
      const req = tx.objectStore(IDB_PDF_STORE).getAllKeys();
      req.onsuccess = () => resolve((req.result as string[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}
