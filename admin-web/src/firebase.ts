import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

interface AdminFirebaseConfigFile {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

// Optional local fallback (gitignored; automatically omitted in clean public clones and Node tests)
let localConfigModules: Record<string, { default?: AdminFirebaseConfigFile }> = {};
try {
  localConfigModules = import.meta.glob('./firebase-config.json', {
    eager: true,
  }) as Record<string, { default?: AdminFirebaseConfigFile }>;
} catch {
  localConfigModules = {};
}
const defaultConfig = localConfigModules['./firebase-config.json']?.default ?? {};

const projectId = import.meta.env?.VITE_FIREBASE_PROJECT_ID || defaultConfig.projectId || '';
const apiKey = import.meta.env?.VITE_FIREBASE_API_KEY || defaultConfig.apiKey || '';

export const isFirebaseConfigured = Boolean(apiKey && projectId);

const resolvedConfig = {
  apiKey: apiKey || 'unconfigured',
  authDomain:
    import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN ||
    defaultConfig.authDomain ||
    (projectId ? `${projectId}.firebaseapp.com` : 'localhost'),
  projectId: projectId || 'unconfigured-project',
  storageBucket:
    import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET ||
    defaultConfig.storageBucket ||
    (projectId ? `${projectId}.firebasestorage.app` : ''),
  messagingSenderId:
    import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || defaultConfig.messagingSenderId || '',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || defaultConfig.appId || '1:0:web:0',
};

export const firestoreDatabaseId =
  import.meta.env?.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
  defaultConfig.firestoreDatabaseId ||
  '(default)';

export const firebaseProjectId = resolvedConfig.projectId;
export const app = initializeApp(resolvedConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firestoreDatabaseId);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    userId?: string;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.error('Admin Firestore Error:', JSON.stringify(errInfo));
  throw new Error(errInfo.error);
}

async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'app_config', 'monetization'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Admin app could not reach Firestore backend — verify Firebase config.');
    }
  }
}

void testConnection();
