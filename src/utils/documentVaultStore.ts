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
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { SchemeDefinition, UploadedDocumentState } from '../types';
import {
  buildSavedDocumentPayload,
  type DocCategory,
  type SavedDocumentRecord,
} from './documentVaultLogic';

export async function loadSavedDocumentsFromVault(uid: string): Promise<SavedDocumentRecord[]> {
  const path = `users/${uid}/saved_documents`;
  const q = query(
    collection(db, 'users', uid, 'saved_documents'),
    orderBy('updatedAt', 'desc'),
    limit(30)
  );
  let snap;
  try {
    snap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const docs: SavedDocumentRecord[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data();
    if (typeof d.id === 'string' && typeof d.docLabel === 'string') {
      const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate() : null;
      docs.push({
        id: d.id,
        ownerId: String(d.ownerId || uid),
        docLabel: d.docLabel,
        docCategory: d.docCategory || 'identity_other',
        fileName: String(d.fileName || 'document.pdf'),
        fileSize: String(d.fileSize || '120 KB'),
        mimeType: d.mimeType || 'application/pdf',
        schemeId: String(d.schemeId || 'general'),
        schemeName: String(d.schemeName || 'General Scheme'),
        excerptTitle: String(d.excerptTitle || 'SAVED VAULT EXTRACT'),
        excerptLines: Array.isArray(d.excerptLines) ? d.excerptLines.map(String) : [],
        fields: Array.isArray(d.fields) ? d.fields : [],
        savedAtLabel: updatedAt
          ? updatedAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
          : undefined,
      });
    }
  });
  return docs;
}

export async function saveDocumentToVault(params: {
  docLabel: string;
  docCategory?: DocCategory;
  uploadedDoc: UploadedDocumentState;
  scheme: Pick<SchemeDefinition, 'id' | 'name'>;
}): Promise<SavedDocumentRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to save verified documents to your private Vault.');
  }

  const normalized = buildSavedDocumentPayload({
    ownerId: user.uid,
    docLabel: params.docLabel,
    docCategory: params.docCategory,
    uploadedDoc: params.uploadedDoc,
    scheme: params.scheme,
  });

  const path = `users/${user.uid}/saved_documents/${normalized.id}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'saved_documents', normalized.id), {
      ...normalized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    ...normalized,
    savedAtLabel: new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  };
}

export async function deleteDocumentFromVault(uid: string, docId: string): Promise<void> {
  const path = `users/${uid}/saved_documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'saved_documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
