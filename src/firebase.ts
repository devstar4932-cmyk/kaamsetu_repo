import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

interface FirebaseClientConfigFile {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

// Optional local fallback (gitignored; automatically omitted in clean public clones and Node tests)
let localConfigModules: Record<string, { default?: FirebaseClientConfigFile }> = {};
try {
  localConfigModules = import.meta.glob('../firebase-applet-config.json', {
    eager: true,
  }) as Record<string, { default?: FirebaseClientConfigFile }>;
} catch {
  localConfigModules = {};
}
const fileConfig = localConfigModules['../firebase-applet-config.json']?.default ?? {};

const resolvedProjectId =
  import.meta.env?.VITE_FIREBASE_PROJECT_ID || fileConfig.projectId || '';
const resolvedApiKey =
  import.meta.env?.VITE_FIREBASE_API_KEY || fileConfig.apiKey || '';

export const isFirebaseConfigured = Boolean(resolvedApiKey && resolvedProjectId);

const firebaseConfig = {
  apiKey: resolvedApiKey || 'unconfigured',
  authDomain:
    import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN ||
    fileConfig.authDomain ||
    (resolvedProjectId ? `${resolvedProjectId}.firebaseapp.com` : 'localhost'),
  projectId: resolvedProjectId || 'unconfigured-project',
  storageBucket:
    import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET ||
    fileConfig.storageBucket ||
    (resolvedProjectId ? `${resolvedProjectId}.firebasestorage.app` : ''),
  messagingSenderId:
    import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig.messagingSenderId || '',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || fileConfig.appId || '1:0:web:0',
};

const firestoreDatabaseId =
  import.meta.env?.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
  fileConfig.firestoreDatabaseId ||
  '(default)';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!isFirebaseConfigured) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
