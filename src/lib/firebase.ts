import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function buildGoogleProvider(emailHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  const cleanHint = (emailHint || '').trim().toLowerCase();
  if (cleanHint && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanHint)) {
    params.login_hint = cleanHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export function getFirebaseAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  return '';
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups for this site or use redirect sign-in below.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in window was closed before finishing. Please try again.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Another sign-in window is already open. Please finish or close it first.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This website domain is not authorized in Firebase Auth settings yet.';
  }
  return error instanceof Error ? error.message : 'Google sign-in could not be completed. Please try again.';
}

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGooglePopup(
  emailHint?: string
): Promise<{ idToken: string; email: string; displayName: string }> {
  const provider = buildGoogleProvider(emailHint);
  const cred = await signInWithPopup(auth, provider);
  const idToken = await cred.user.getIdToken(true);
  const email = (cred.user.email || '').trim().toLowerCase();
  const displayName = cred.user.displayName || '';
  await signOut(auth).catch(() => {});
  return { idToken, email, displayName };
}

export async function signInWithGoogleRedirect(emailHint?: string): Promise<void> {
  const provider = buildGoogleProvider(emailHint);
  await signInWithRedirect(auth, provider);
}

export async function consumeGoogleRedirectResult(): Promise<{
  idToken: string;
  email: string;
  displayName: string;
} | null> {
  const cred = await getRedirectResult(auth);
  if (!cred?.user) return null;
  const idToken = await cred.user.getIdToken(true);
  const email = (cred.user.email || '').trim().toLowerCase();
  const displayName = cred.user.displayName || '';
  await signOut(auth).catch(() => {});
  return { idToken, email, displayName };
}
