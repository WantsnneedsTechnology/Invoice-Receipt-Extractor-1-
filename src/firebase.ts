import { initializeApp, FirebaseApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  firestoreDatabaseId?: string;
}

const configModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../firebase-applet-config.json',
  { eager: true }
);

const fileConfig: FirebaseAppletConfig =
  configModules['../firebase-applet-config.json']?.default || {};

const resolvedConfig: FirebaseAppletConfig = {
  apiKey: fileConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain:
    fileConfig.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId:
    fileConfig.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket:
    fileConfig.storageBucket ||
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    '',
  messagingSenderId:
    fileConfig.messagingSenderId ||
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    '',
  appId: fileConfig.appId || import.meta.env.VITE_FIREBASE_APP_ID || '',
  firestoreDatabaseId:
    fileConfig.firestoreDatabaseId ||
    import.meta.env.VITE_FIREBASE_DATABASE_ID ||
    undefined,
};

export const isFirebaseConfigured = Boolean(
  resolvedConfig.apiKey &&
    resolvedConfig.projectId &&
    resolvedConfig.appId &&
    !resolvedConfig.apiKey.includes('YOUR_')
);

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (isFirebaseConfigured) {
  appInstance = initializeApp({
    apiKey: resolvedConfig.apiKey,
    authDomain: resolvedConfig.authDomain,
    projectId: resolvedConfig.projectId,
    storageBucket: resolvedConfig.storageBucket,
    messagingSenderId: resolvedConfig.messagingSenderId,
    appId: resolvedConfig.appId,
  });

  dbInstance = resolvedConfig.firestoreDatabaseId
    ? getFirestore(appInstance, resolvedConfig.firestoreDatabaseId)
    : getFirestore(appInstance);

  authInstance = getAuth(appInstance);
}

export const app = appInstance as FirebaseApp;
export const db = dbInstance as Firestore;
export const auth = authInstance as Auth;

export const googleProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => googleProvider.addScope(scope));
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedSheetsToken: string | null = null;
let cachedSheetsExpiresAt = 0;
const sheetsTokenListeners = new Set<(token: string | null) => void>();

function notifySheetsTokenListeners() {
  const activeToken = getSheetsAccessToken();
  sheetsTokenListeners.forEach((cb) => cb(activeToken));
}

function setSheetsAccessToken(token: string | null | undefined) {
  if (token) {
    cachedSheetsToken = token;
    cachedSheetsExpiresAt = Date.now() + 55 * 60 * 1000;
  } else {
    cachedSheetsToken = null;
    cachedSheetsExpiresAt = 0;
  }
  notifySheetsTokenListeners();
}

export function clearSheetsAccessToken() {
  setSheetsAccessToken(null);
}

export function getSheetsAccessToken(): string | null {
  if (!cachedSheetsToken) return null;
  if (Date.now() >= cachedSheetsExpiresAt) {
    cachedSheetsToken = null;
    cachedSheetsExpiresAt = 0;
    return null;
  }
  return cachedSheetsToken;
}

export function subscribeSheetsToken(
  listener: (token: string | null) => void
): () => void {
  sheetsTokenListeners.add(listener);
  listener(getSheetsAccessToken());
  return () => {
    sheetsTokenListeners.delete(listener);
  };
}

if (authInstance) {
  onAuthStateChanged(authInstance, (user) => {
    if (!user) {
      clearSheetsAccessToken();
    }
  });
}

export async function signInWithGoogle() {
  if (!authInstance) {
    throw new Error(
      'Firebase is not configured yet. Provision Firebase or add firebase-applet-config.json.'
    );
  }
  const result = await signInWithPopup(authInstance, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    setSheetsAccessToken(credential.accessToken);
  }
  return result;
}

export async function connectGoogleSheets(): Promise<string> {
  if (!authInstance) {
    throw new Error('Firebase must be configured before connecting Google Sheets.');
  }
  const sheetsProvider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => sheetsProvider.addScope(scope));
  sheetsProvider.setCustomParameters({
    prompt: 'select_account',
    include_granted_scopes: 'true',
  });

  const result = authInstance.currentUser
    ? await reauthenticateWithPopup(authInstance.currentUser, sheetsProvider)
    : await signInWithPopup(authInstance, sheetsProvider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error(
      'Google Sheets permission was not returned. Please try again and allow spreadsheet access.'
    );
  }
  setSheetsAccessToken(token);
  return token;
}

export async function signOutUser() {
  clearSheetsAccessToken();
  if (!authInstance) return;
  return signOut(authInstance);
}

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
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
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

export async function testConnection(): Promise<void> {
  if (!dbInstance) return;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
