import { deleteApp, getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';
import bundledFirebaseConfig from '../../firebase-applet-config.json';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || bundledFirebaseConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || bundledFirebaseConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || bundledFirebaseConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || bundledFirebaseConfig.storageBucket,
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID || bundledFirebaseConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || bundledFirebaseConfig.appId,
  firestoreDatabaseId:
    env.VITE_FIREBASE_DATABASE_ID || bundledFirebaseConfig.firestoreDatabaseId || '(default)',
};

export const functionsRegion = env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
auth.languageCode = 'ar';
export const db: Firestore =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const functions: Functions = getFunctions(app, functionsRegion);

export async function runWithSecondaryAuth<T>(
  fn: (secondaryAuth: Auth) => Promise<T>,
): Promise<T> {
  const workerName = `citizen-worker-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, workerName);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    return await fn(secondaryAuth);
  } finally {
    await secondaryAuth.signOut().catch(() => undefined);
    await deleteApp(secondaryApp).catch(() => undefined);
  }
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
  path: string | null,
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

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function normalizeDigits(input: string): string {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizePhone(raw: string): string {
  const cleaned = normalizeDigits(raw)
    .trim()
    .replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00964')) return `0${cleaned.slice(5)}`;
  if (cleaned.startsWith('+964')) return `0${cleaned.slice(4)}`;
  if (cleaned.startsWith('964') && cleaned.length >= 12) return `0${cleaned.slice(3)}`;
  return cleaned.replace(/[^0-9+]/g, '');
}

/**
 * Canonical phone representation for exact matching regardless of leading 0,
 * Arabic/Persian digits, whitespace, or +964/00964 country prefixes.
 */
export function canonicalPhone(raw: string): string {
  let digits = normalizeDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00964') && digits.length >= 12) {
    digits = digits.slice(5);
  } else if (digits.startsWith('964') && digits.length >= 12) {
    digits = digits.slice(3);
  }
  return digits.replace(/^0+/, '');
}

export function formatDisplayPhone(raw: string): string {
  const canon = canonicalPhone(raw);
  if (!canon) return String(raw || '').trim();
  if (canon.length === 10 && canon.startsWith('7')) {
    return `0${canon}`;
  }
  return normalizePhone(raw) || canon;
}

export function isValidPhone(phone: string): boolean {
  const canon = canonicalPhone(phone);
  return canon.length >= 7 && canon.length <= 18;
}

export function citizenPhoneToEmail(phone: string): string {
  const canonicalDisplay = formatDisplayPhone(phone).replace(/[^0-9]/g, '');
  const fallbackDigits = normalizePhone(phone).replace(/[^0-9]/g, '');
  const localPart = canonicalDisplay || fallbackDigits;
  return `c.${localPart}@citizens.theqar9.iq`;
}

export function getCitizenPhoneAuthEmails(phone: string): string[] {
  const candidates = new Set<string>();
  const primary = citizenPhoneToEmail(phone);
  if (primary !== 'c.@citizens.theqar9.iq') candidates.add(primary);
  const rawDigits = normalizePhone(phone).replace(/[^0-9]/g, '');
  if (rawDigits) candidates.add(`c.${rawDigits}@citizens.theqar9.iq`);
  const stripped = canonicalPhone(phone);
  if (stripped) candidates.add(`c.${stripped}@citizens.theqar9.iq`);
  return Array.from(candidates);
}

export async function computeTrackerId(requestCode: string, phone: string): Promise<string> {
  const raw = `${requestCode.trim().toUpperCase()}_${normalizePhone(phone)}`;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeInquiryRecordId(
  inquiryId: string,
  phone: string,
): Promise<string> {
  const raw = `${inquiryId.trim()}:${canonicalPhone(phone)}`;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `rec_${hex.slice(0, 48)}`;
}

export async function computeCitizenRegistrationTrackerId(phone: string): Promise<string> {
  const raw = `citizen_reg:${canonicalPhone(phone)}`;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `regtrk_${hex.slice(0, 48)}`;
}

export async function computeCitizenAuthAliasId(phone: string): Promise<string> {
  const raw = `citizen_alias:${canonicalPhone(phone)}`;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `calias_${hex.slice(0, 48)}`;
}

export function buildAnonymizedCitizenAliasEmail(aliasId: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hashSegment = aliasId.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
  return `c.${hashSegment}.${rand}@citizens.theqar9.iq`;
}

export async function computePushSubscriptionId(
  citizenUid: string,
  endpoint: string,
): Promise<string> {
  const raw = `push_sub:${citizenUid.trim()}:${endpoint.trim()}`;
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `psub_${hex.slice(0, 48)}`;
}


