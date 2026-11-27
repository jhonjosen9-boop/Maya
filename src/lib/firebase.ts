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
  deleteDoc,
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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
  await firebaseSignOut(auth);
}

export async function ensureUserProfileDoc(user: User): Promise<void> {
  if (!user.emailVerified) return;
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

export async function loadMemoriesFromFirestore(uid: string): Promise<MemoryItem[]> {
  const colPath = `users/${uid}/memories`;
  try {
    const q = query(collection(db, 'users', uid, 'memories'), orderBy('updatedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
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
  const docId = sanitizeFirestoreId(item.id);
  const path = `users/${uid}/memories/${docId}`;
  const ref = doc(db, 'users', uid, 'memories', docId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        category: item.category,
        content: item.content.slice(0, 1000),
        pinned: Boolean(item.pinned),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        category: item.category,
        content: item.content.slice(0, 1000),
        pinned: Boolean(item.pinned),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMemoryFromFirestore(uid: string, memoryId: string): Promise<void> {
  const docId = sanitizeFirestoreId(memoryId);
  const path = `users/${uid}/memories/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
