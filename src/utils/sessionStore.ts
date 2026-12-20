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
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { redactSensitiveNumbers } from '../data/schemes';

export interface PersistedSessionRecord {
  schemeId: string;
  schemeName: string;
  language: string;
  answers: Record<string, number>;
  docConfirmed: boolean;
  docSummary?: string;
  readyCount: number;
  totalCount: number;
  status: 'in_progress' | 'ready_to_submit';
  updatedAtIso?: string;
}

function sanitizeAnswers(answers: Record<string, number>): Record<string, number> {
  const entries = Object.entries(answers)
    .filter(([k, v]) => /^[a-zA-Z0-9_-]{1,40}$/.test(k) && Number.isInteger(v) && v >= 0 && v <= 20)
    .slice(0, 20);
  return Object.fromEntries(entries);
}

function isSafeId(val: string, maxLen: number): boolean {
  return val.length >= 1 && val.length <= maxLen && /^[a-zA-Z0-9_-]+$/.test(val);
}

/**
 * Loads non-sensitive saved preparation sessions for the authenticated user.
 * Returns empty map cleanly if unauthenticated (session-only memory fallback).
 */
export async function loadUserSessionsFromFirestore(): Promise<Record<string, PersistedSessionRecord>> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isSafeId(user.uid, 128)) {
    return {};
  }
  const colPath = `users/${user.uid}/sessions`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', user.uid),
      limit(25)
    );
    const snap = await getDocs(q);
    const result: Record<string, PersistedSessionRecord> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (typeof data.schemeId === 'string') {
        const updatedAt = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
        result[data.schemeId] = {
          schemeId: data.schemeId,
          schemeName: typeof data.schemeName === 'string' ? data.schemeName : data.schemeId,
          language: typeof data.language === 'string' ? data.language : 'en',
          answers: typeof data.answers === 'object' && data.answers ? data.answers : {},
          docConfirmed: Boolean(data.docConfirmed),
          docSummary: typeof data.docSummary === 'string' ? data.docSummary : undefined,
          readyCount: Number(data.readyCount) || 0,
          totalCount: Number(data.totalCount) || 0,
          status: data.status === 'ready_to_submit' ? 'ready_to_submit' : 'in_progress',
          updatedAtIso: updatedAt ? updatedAt.toISOString() : undefined,
        };
      }
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

/**
 * Saves non-sensitive preparation progress to Firestore strictly adhering to
 * firebase-blueprint.json & firestore.rules constraints.
 */
export async function saveUserSessionToFirestore(record: PersistedSessionRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (!isSafeId(user.uid, 128) || !/^[a-z0-9_-]{1,64}$/.test(record.schemeId)) return;

  const docPath = `users/${user.uid}/sessions/${record.schemeId}`;
  const ref = doc(db, 'users', user.uid, 'sessions', record.schemeId);

  const safeTotal = Math.max(0, Math.min(50, Math.floor(record.totalCount)));
  const safeReady = Math.max(0, Math.min(safeTotal, Math.floor(record.readyCount)));
  const safeLang = /^[a-z]{2,4}$/.test(record.language) ? record.language : 'en';
  const safeSchemeName = record.schemeName.trim().slice(0, 160) || record.schemeId;
  const safeAnswers = sanitizeAnswers(record.answers);
  const safeSummary = record.docSummary
    ? redactSensitiveNumbers(record.docSummary).trim().slice(0, 400)
    : undefined;
  const status: 'in_progress' | 'ready_to_submit' =
    safeTotal > 0 && safeReady >= safeTotal && record.docConfirmed
      ? 'ready_to_submit'
      : 'in_progress';

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (existingSnap.exists()) {
    const existingStatus = existingSnap.data()?.status;
    if (existingStatus === 'ready_to_submit') {
      // Terminal state in firestore.rules: preserve immutable completed snapshot
      return;
    }
    const updatePayload: Record<string, unknown> = {
      schemeName: safeSchemeName,
      language: safeLang,
      answers: safeAnswers,
      docConfirmed: Boolean(record.docConfirmed),
      readyCount: safeReady,
      totalCount: safeTotal,
      status,
      updatedAt: serverTimestamp(),
    };
    if (safeSummary) {
      updatePayload.docSummary = safeSummary;
    }
    try {
      await updateDoc(ref, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    const createPayload: Record<string, unknown> = {
      ownerId: user.uid,
      schemeId: record.schemeId,
      schemeName: safeSchemeName,
      language: safeLang,
      answers: safeAnswers,
      docConfirmed: Boolean(record.docConfirmed),
      readyCount: safeReady,
      totalCount: safeTotal,
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeSummary) {
      createPayload.docSummary = safeSummary;
    }
    try {
      await setDoc(ref, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteUserSessionFromFirestore(schemeId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if (!isSafeId(user.uid, 128) || !/^[a-z0-9_-]{1,64}$/.test(schemeId)) return;

  const docPath = `users/${user.uid}/sessions/${schemeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'sessions', schemeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
