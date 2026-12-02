import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  disableNetwork,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessage, MemoryItem } from '../types/stonic';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

const FIRESTORE_QUOTA_PAUSE_KEY = `stonic_fs_write_paused_${firebaseConfig.projectId}_${firebaseConfig.firestoreDatabaseId}`;

function getCurrentUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function readPersistedQuotaPause(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(FIRESTORE_QUOTA_PAUSE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { utcDate?: string };
    if (parsed?.utcDate === getCurrentUtcDate()) {
      return true;
    }
    window.localStorage.removeItem(FIRESTORE_QUOTA_PAUSE_KEY);
    return false;
  } catch {
    return false;
  }
}

function persistQuotaPauseForToday(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      FIRESTORE_QUOTA_PAUSE_KEY,
      JSON.stringify({ utcDate: getCurrentUtcDate() })
    );
  } catch {
    // ignore storage errors
  }
}

let firestoreWritePaused = readPersistedQuotaPause();
let firestoreQuotaNoticeSent = false;
const firestoreQuotaListeners = new Set<(message: string) => void>();

export function getFirestoreQuotaNotice(): string {
  return `Firestore free daily write quota exceeded for project "${firebaseConfig.projectId}". Cloud writes are paused until the daily reset; local storage remains active. See Spark plan limits at https://firebase.google.com/pricing#cloud-firestore.`;
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'resource-exhausted' ||
    /resource-exhausted|quota limit exceeded|quota exceeded/i.test(msg)
  );
}

export function isFirestoreWritePaused(): boolean {
  return firestoreWritePaused;
}

export function onFirestoreWriteQuotaExceeded(cb: (message: string) => void): () => void {
  firestoreQuotaListeners.add(cb);
  return () => {
    firestoreQuotaListeners.delete(cb);
  };
}

function pauseFirestoreWritesDueToQuota(options?: { abortNetwork?: boolean }): void {
  firestoreWritePaused = true;
  persistQuotaPauseForToday();

  if (memoryFlushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(memoryFlushTimer);
    memoryFlushTimer = null;
  }
  pendingMemoryOpsByUid.clear();

  // Halt Firestore's internal WriteStream backoff retry loop immediately
  if (options?.abortNetwork) {
    void disableNetwork(db).catch(() => {});
  }

  if (!firestoreQuotaNoticeSent) {
    firestoreQuotaNoticeSent = true;
    const notice = getFirestoreQuotaNotice();
    for (const cb of firestoreQuotaListeners) {
      try {
        cb(notice);
      } catch {
        // ignore listener errors
      }
    }
  }
}

let quotaConsoleObserverInstalled = false;
function installFirestoreQuotaConsoleObserver(): void {
  if (quotaConsoleObserverInstalled || typeof window === 'undefined' || typeof console === 'undefined') {
    return;
  }
  quotaConsoleObserverInstalled = true;
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const joined = args
      .map((a) => {
        if (typeof a === 'string') return a;
        if (a instanceof Error) return `${a.name}: ${a.message}`;
        if (typeof a === 'object' && a !== null && 'code' in a) {
          return `${String((a as { code?: unknown }).code)} ${String(a)}`;
        }
        return String(a ?? '');
      })
      .join(' ');

    const isSdkQuotaLog =
      /@firebase\/firestore/i.test(joined) &&
      (/resource-exhausted|quota limit exceeded|using maximum backoff delay/i.test(joined));

    if (isSdkQuotaLog) {
      const wasAlreadyPaused = firestoreWritePaused;
      pauseFirestoreWritesDueToQuota({ abortNetwork: true });
      if (!wasAlreadyPaused) {
        console.warn('[Firestore Quota]', getFirestoreQuotaNotice());
      }
      return;
    }
    originalConsoleError(...args);
  };
}
installFirestoreQuotaConsoleObserver();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestoreQuotaError(error)) {
    pauseFirestoreWritesDueToQuota({ abortNetwork: true });
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function sanitizeFirestoreId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

export async function signInWithGooglePopup(): Promise<User> {
  const credential = await signInWithPopup(auth, googleAuthProvider);
  await ensureUserProfileDoc(credential.user);
  return credential.user;
}

export async function signOutFirebase(): Promise<void> {
  await flushMemorySyncBatch();
  resetMemorySyncState();
  await firebaseSignOut(auth);
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  if (!user.emailVerified || firestoreWritePaused) return;
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Nova User').slice(0, 100);
  const email = (user.email || `${user.uid}@users.nova.local`).slice(0, 320);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 1024) : undefined;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as { displayName?: string; photoURL?: string };
      if (
        existing.displayName === displayName &&
        (existing.photoURL || undefined) === photoURL
      ) {
        return;
      }
      await updateDoc(ref, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

// --- Batched Memory Sync Queue (reduces Firestore write frequency) ---
const VALID_MEMORY_CATEGORIES: readonly string[] = [
  'profile',
  'preference',
  'routine',
  'project',
  'note',
  'fact',
];
const MEMORY_BATCH_CHUNK_SIZE = 450; // Stay safely under Firestore's 500-op batch limit
const MEMORY_FLUSH_DEBOUNCE_MS = 1600;

type QueuedMemoryOp =
  | { type: 'upsert'; item: MemoryItem }
  | { type: 'delete'; memoryId: string };

const knownRemoteMemoryIdsByUid = new Map<string, Set<string>>();
const pendingMemoryOpsByUid = new Map<string, Map<string, QueuedMemoryOp>>();
let memoryFlushTimer: number | null = null;
let memoryFlushInFlight: Promise<number> | null = null;
let lifecycleListenersRegistered = false;

function getKnownSet(uid: string): Set<string> {
  let set = knownRemoteMemoryIdsByUid.get(uid);
  if (!set) {
    set = new Set<string>();
    knownRemoteMemoryIdsByUid.set(uid, set);
  }
  return set;
}

function getPendingMap(uid: string): Map<string, QueuedMemoryOp> {
  let map = pendingMemoryOpsByUid.get(uid);
  if (!map) {
    map = new Map<string, QueuedMemoryOp>();
    pendingMemoryOpsByUid.set(uid, map);
  }
  return map;
}

function ensureLifecycleFlushListeners(): void {
  if (lifecycleListenersRegistered || typeof window === 'undefined') return;
  lifecycleListenersRegistered = true;

  const flushOnHide = () => {
    if (document.visibilityState === 'hidden') {
      void flushMemorySyncBatch().catch(() => {});
    }
  };
  window.addEventListener('visibilitychange', flushOnHide);
  window.addEventListener('pagehide', () => {
    void flushMemorySyncBatch().catch(() => {});
  });
}

export function resetMemorySyncState(): void {
  if (memoryFlushTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(memoryFlushTimer);
    memoryFlushTimer = null;
  }
  pendingMemoryOpsByUid.clear();
  knownRemoteMemoryIdsByUid.clear();
}

export function getKnownRemoteMemoryIds(uid: string): Set<string> {
  return getKnownSet(uid);
}

function scheduleMemoryBatchFlush(): void {
  ensureLifecycleFlushListeners();
  if (typeof window === 'undefined') return;
  if (memoryFlushTimer !== null) {
    window.clearTimeout(memoryFlushTimer);
  }
  memoryFlushTimer = window.setTimeout(() => {
    memoryFlushTimer = null;
    void flushMemorySyncBatch().catch(() => {});
  }, MEMORY_FLUSH_DEBOUNCE_MS);
}

export function queueMemoryUpsert(
  uid: string,
  item: MemoryItem,
  options?: { immediate?: boolean }
): void {
  if (firestoreWritePaused) return;
  const safeContent = item.content.trim().slice(0, 1000);
  if (!safeContent) return;
  const docId = sanitizeFirestoreId(item.id);
  getPendingMap(uid).set(docId, {
    type: 'upsert',
    item: { ...item, id: docId, content: safeContent },
  });
  if (options?.immediate) {
    if (memoryFlushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(memoryFlushTimer);
      memoryFlushTimer = null;
    }
    void flushMemorySyncBatch(uid).catch(() => {});
  } else {
    scheduleMemoryBatchFlush();
  }
}

export function queueMemoryUpsertsBatch(
  uid: string,
  items: MemoryItem[],
  options?: { immediate?: boolean }
): void {
  if (firestoreWritePaused) return;
  const map = getPendingMap(uid);
  let queuedCount = 0;
  for (const item of items) {
    const safeContent = item.content.trim().slice(0, 1000);
    if (!safeContent) continue;
    const docId = sanitizeFirestoreId(item.id);
    map.set(docId, {
      type: 'upsert',
      item: { ...item, id: docId, content: safeContent },
    });
    queuedCount += 1;
  }
  if (queuedCount === 0) return;

  if (options?.immediate) {
    if (memoryFlushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(memoryFlushTimer);
      memoryFlushTimer = null;
    }
    void flushMemorySyncBatch(uid).catch(() => {});
  } else {
    scheduleMemoryBatchFlush();
  }
}

export function queueMemoryDelete(
  uid: string,
  memoryId: string,
  options?: { immediate?: boolean }
): void {
  if (firestoreWritePaused) return;
  const docId = sanitizeFirestoreId(memoryId);
  const pending = getPendingMap(uid);
  const known = getKnownSet(uid);

  // If this memory never left the local queue, cancel locally without a network call
  if (!known.has(docId)) {
    pending.delete(docId);
    return;
  }

  pending.set(docId, { type: 'delete', memoryId: docId });
  if (options?.immediate) {
    if (memoryFlushTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(memoryFlushTimer);
      memoryFlushTimer = null;
    }
    void flushMemorySyncBatch(uid).catch(() => {});
  } else {
    scheduleMemoryBatchFlush();
  }
}

export async function flushMemorySyncBatch(targetUid?: string): Promise<number> {
  if (firestoreWritePaused) {
    pendingMemoryOpsByUid.clear();
    return 0;
  }
  if (memoryFlushInFlight) {
    await memoryFlushInFlight;
  }

  const runFlush = async (): Promise<number> => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified || firestoreWritePaused) return 0;

    const uids = targetUid ? [targetUid] : Array.from(pendingMemoryOpsByUid.keys());
    let totalCommitted = 0;

    for (const uid of uids) {
      if (uid !== currentUser.uid) continue;
      const pending = pendingMemoryOpsByUid.get(uid);
      if (!pending || pending.size === 0) continue;

      const entries = Array.from(pending.entries());
      pending.clear();
      const known = getKnownSet(uid);

      for (let i = 0; i < entries.length; i += MEMORY_BATCH_CHUNK_SIZE) {
        const chunk = entries.slice(i, i + MEMORY_BATCH_CHUNK_SIZE);
        const batch = writeBatch(db);
        let chunkOps = 0;

        for (const [docId, op] of chunk) {
          const ref = doc(db, 'users', uid, 'memories', docId);
          if (op.type === 'delete') {
            batch.delete(ref);
            chunkOps += 1;
          } else {
            const safeCategory = VALID_MEMORY_CATEGORIES.includes(op.item.category)
              ? op.item.category
              : 'note';
            const safeContent = op.item.content.trim().slice(0, 1000);
            if (!safeContent) continue;

            if (known.has(docId)) {
              batch.update(ref, {
                category: safeCategory,
                content: safeContent,
                pinned: Boolean(op.item.pinned),
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(ref, {
                uid,
                category: safeCategory,
                content: safeContent,
                pinned: Boolean(op.item.pinned),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            chunkOps += 1;
          }
        }

        if (chunkOps === 0) continue;

        try {
          await batch.commit();
          for (const [docId, op] of chunk) {
            if (op.type === 'delete') known.delete(docId);
            else known.add(docId);
          }
          totalCommitted += chunkOps;
        } catch (error) {
          if (isFirestoreQuotaError(error)) {
            handleFirestoreError(error, OperationType.WRITE, `users/${uid}/memories`);
          }
          // Re-queue failed chunk only for transient network issues (never quota exhaustion)
          const targetMap = getPendingMap(uid);
          for (const [docId, op] of chunk) {
            if (!targetMap.has(docId)) {
              targetMap.set(docId, op);
            }
          }
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/memories`);
        }
      }
    }

    return totalCommitted;
  };

  memoryFlushInFlight = runFlush().finally(() => {
    memoryFlushInFlight = null;
  });

  return memoryFlushInFlight;
}

export async function loadMemoriesFromFirestore(uid: string): Promise<MemoryItem[]> {
  const colPath = `users/${uid}/memories`;
  try {
    const q = query(collection(db, 'users', uid, 'memories'), orderBy('updatedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    const known = getKnownSet(uid);
    return snap.docs.map((d) => {
      known.add(d.id);
      const data = d.data() as {
        category?: string;
        content?: string;
        pinned?: boolean;
        createdAt?: Timestamp;
        updatedAt?: Timestamp;
      };
      const validCats: MemoryItem['category'][] = ['profile', 'preference', 'routine', 'project', 'note'];
      const cat: MemoryItem['category'] = validCats.includes(data.category as MemoryItem['category'])
        ? (data.category as MemoryItem['category'])
        : 'note';
      const createdAt = data.createdAt?.toDate().toISOString() || new Date().toISOString();
      const updatedAt = data.updatedAt?.toDate().toISOString() || createdAt;
      return {
        id: d.id,
        category: cat,
        content: data.content || '',
        pinned: Boolean(data.pinned),
        createdAt,
        updatedAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function syncMemoryToFirestore(uid: string, item: MemoryItem): Promise<void> {
  queueMemoryUpsert(uid, item);
}

export async function deleteMemoryFromFirestore(uid: string, memoryId: string): Promise<void> {
  queueMemoryDelete(uid, memoryId);
}

export async function loadChatsFromFirestore(uid: string): Promise<ChatMessage[]> {
  const colPath = `users/${uid}/chats`;
  try {
    const q = query(collection(db, 'users', uid, 'chats'), orderBy('createdAt', 'asc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as {
        role?: 'user' | 'assistant';
        text?: string;
        createdAt?: Timestamp;
      };
      return {
        id: d.id,
        role: data.role === 'user' ? 'user' : 'assistant',
        text: data.text || '',
        timestamp: data.createdAt?.toDate().toISOString() || new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveChatToFirestore(uid: string, msg: ChatMessage): Promise<void> {
  if (firestoreWritePaused) return;
  const docId = sanitizeFirestoreId(msg.id);
  const path = `users/${uid}/chats/${docId}`;
  const cleanText = msg.text.trim().slice(0, 8000);
  if (!cleanText) return;
  try {
    await setDoc(doc(db, 'users', uid, 'chats', docId), {
      uid,
      role: msg.role === 'user' ? 'user' : 'assistant',
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadBestArcadeScore(uid: string, mode: 'standard' | 'overdrive'): Promise<number> {
  const path = `users/${uid}/scores/${mode}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'scores', mode));
    if (!snap.exists()) return 0;
    const data = snap.data() as { score?: number };
    return typeof data.score === 'number' ? data.score : 0;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveArcadeScoreToFirestore(
  uid: string,
  score: number,
  wave: number,
  mode: 'standard' | 'overdrive'
): Promise<void> {
  if (firestoreWritePaused) return;
  const path = `users/${uid}/scores/${mode}`;
  const ref = doc(db, 'users', uid, 'scores', mode);
  const clampedScore = Math.max(0, Math.min(100000000, Math.round(score)));
  const clampedWave = Math.max(1, Math.min(10000, Math.round(wave)));
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        score: clampedScore,
        wave: clampedWave,
        mode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prevScore = Number((snap.data() as { score?: number })?.score || 0);
      if (clampedScore > prevScore) {
        await updateDoc(ref, {
          score: clampedScore,
          wave: clampedWave,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
