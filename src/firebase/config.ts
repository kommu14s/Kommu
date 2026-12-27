import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createAuthInstance(): Auth {
  try {
    // Avoid default IndexedDB persistence locks that trigger DB_TIMEOUT (auth/internal-error)
    // in mobile PWAs, iframes, and backgrounded browser tabs.
    return initializeAuth(app, {
      persistence: [browserLocalPersistence, inMemoryPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

/* Pass firestoreDatabaseId explicitly to target the provisioned Enterprise database */
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = createAuthInstance();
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
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreSyncError(error: unknown, fallback = 'Unable to synchronize vault right now.'): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  let parsedErrorText = raw;
  let emailVerified: boolean | null | undefined;
  let userId: string | null | undefined;

  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      parsedErrorText = parsed.error;
      emailVerified = parsed.authInfo?.emailVerified;
      userId = parsed.authInfo?.userId;
    }
  } catch {
    // Not a JSON-wrapped Firestore error
  }

  const lower = parsedErrorText.toLowerCase();
  if (lower.includes('missing or insufficient') || lower.includes('permission-denied') || lower.includes('permission denied')) {
    if (!userId && !auth.currentUser) {
      return 'Please sign in with Google to synchronize your encrypted vault.';
    }
    if (emailVerified === false) {
      return 'Cloud sync requires a verified Google email address. Verify your email and try again.';
    }
    return 'Cloud sync permission denied. Sign out and sign back in with your Google account, then try Sync Now.';
  }

  if (lower.includes('db_timeout') || lower.includes('auth/internal-error')) {
    return 'Browser storage timed out during sign-in. Close extra tabs for this app and try signing in again.';
  }

  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'You appear to be offline. Changes are saved locally and will sync when reconnected.';
  }

  if (lower.includes('quota')) {
    return 'Cloud sync daily quota reached. Your vault remains fully available offline on this device.';
  }

  return parsedErrorText || fallback;
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined' && navigator.onLine) {
  void testConnection();
}
