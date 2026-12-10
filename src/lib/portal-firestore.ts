import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  createUserWithEmailAndPassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  auth,
  buildAnonymizedCitizenAliasEmail,
  canonicalPhone,
  citizenPhoneToEmail,
  computeCitizenAuthAliasId,
  computeCitizenRegistrationTrackerId,
  computeInquiryRecordId,
  computePushSubscriptionId,
  computeTrackerId,
  db,
  formatDisplayPhone,
  functions,
  getCitizenPhoneAuthEmails,
  handleFirestoreError,
  isValidPhone,
  normalizeDigits,
  normalizePhone,
  OperationType,
  runWithSecondaryAuth,
} from './firebase';
import {
  DEFAULT_INQUIRIES,
  DEFAULT_NEWS,
  DEFAULT_PUBLIC_SETTINGS,
  DEFAULT_SECTIONS,
  DEFAULT_SERVICES,
  DEFAULT_STAT_WIDGETS,
  DEFAULT_STATS_CONFIG,
} from '../data/defaultPortalData';
import {
  sanitizeChantAudioUrl,
  sanitizeCitizenPhotoUrl,
  sanitizeLogoUrl,
  sanitizeNotificationImageUrl,
} from '../data/portalAssets';
import {
  extractSpreadsheetId,
  isMeaningfulShortage,
} from './sheets-inquiry';
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminAuditLog,
  type AdminPermission,
  type AdminProfile,
  type AdminRole,
  type AuditActionType,
  type CitizenProfile,
  type CitizenPushSubscription,
  type CitizenRegistrationRequest,
  type CitizenRegistrationStatus,
  type CitizenRegistrationTrackerResult,
  type CitizenSheetLookupResult,
  type DashboardStatsConfig,
  type InquiryRecord,
  type InquiryType,
  type NewsItem,
  type NotificationCategory,
  type PortalInquiry,
  type PortalNotification,
  type PortalRequest,
  type PortalSection,
  type PortalService,
  type PortalSettingsIntegration,
  type PortalSettingsPublic,
  type RequestStatus,
  type RequestTrackerResult,
  type ServiceField,
  type StatWidget,
  type StatWidgetAccent,
  type StatWidgetCountMode,
  type StatWidgetSourceType,
  type SupportersFormSubmission,
  type VoterCardStatus,
} from '../types/portal';

const BOOTSTRAP_OWNER_EMAIL = 'systimoffice@gmail.com';

function toIsoString(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function sanitizeId(raw: string, prefix = 'item'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned || `${prefix}-${Date.now().toString(36)}`;
}

function generateRequestCode(prefix = 'SQ'): string {
  const safePrefix = prefix.replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'SQ';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${safePrefix}-${hex}`;
}

const pendingAdminVerify = new Map<string, Promise<AdminProfile | null>>();

const VALID_PERMISSION_SET = new Set<string>(ALL_ADMIN_PERMISSIONS);

export const ADMIN_PERMISSION_META: Record<
  AdminPermission,
  { label: string; desc: string }
> = {
  stats: { label: 'الإحصائيات العامة', desc: 'الاطلاع على المؤشرات والصناديق الإحصائية' },
  requests: { label: 'الطلبات والأرشفة', desc: 'مراجعة الطلبات وتغيير حالتها وإرسال تنبيهات المواطنين' },
  citizens: { label: 'ملفات المواطنين والتسجيل', desc: 'إدارة حسابات المواطنين وطلبات التسجيل الجديدة' },
  notifications: { label: 'مركز الإشعارات', desc: 'إرسال الإشعارات الجماعية والفردية بالصوت والخلفية' },
  services: { label: 'الخدمات والاستمارات', desc: 'إنشاء وتعديل خدمات البوابة ونماذج التقديم' },
  inquiries: { label: 'الاستعلامات والملفات', desc: 'إدارة استعلامات الهواتف وملفات النقص' },
  news: { label: 'الأخبار والتعميمات', desc: 'نشر الأخبار العاجلة وشريط التعميمات' },
  sections: { label: 'الأقسام التعريفية', desc: 'تعديل البطاقات والإرشادات العامة في الواجهة' },
  settings: { label: 'الإعدادات والصلاحيات', desc: 'إعدادات البوابة والهوية والنشيد الرسمي' },
  audit_logs: { label: 'سجل النشاط والرقابة', desc: 'مراقبة سجل التعديلات والحركات الإدارية' },
};

export const SUB_ADMIN_ROLE_PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  permissions: AdminPermission[];
}> = [
  {
    id: 'services_supervisor',
    label: 'مشرف خدمات وطلبات',
    desc: 'إدارة الخدمات والنماذج، مراجعة الطلبات وتغيير حالتها وأرشفتها',
    permissions: ['stats', 'requests', 'services', 'inquiries'],
  },
  {
    id: 'media_supervisor',
    label: 'مشرف إعلام وأخبار',
    desc: 'نشر الأخبار العاجلة والأقسام التعريفية وإدارة الإشعارات الإعلامية',
    permissions: ['stats', 'news', 'sections', 'notifications'],
  },
  {
    id: 'area_supervisor',
    label: 'مشرف قضاء / منطقة محددة',
    desc: 'متابعة طلبات ومواطني منطقة محددة مع إرسال إشعارات التحديث',
    permissions: ['stats', 'requests', 'citizens', 'notifications'],
  },
  {
    id: 'citizens_supervisor',
    label: 'مشرف مواطنين وتسجيل',
    desc: 'قبول طلبات التسجيل الجديدة وإدارة حسابات المواطنين وملفاتهم',
    permissions: ['stats', 'citizens', 'notifications'],
  },
];

export const AREA_SCOPE_SUGGESTIONS: string[] = [
  'قضاء الناصرية',
  'قضاء الشطرة',
  'قضاء الرفاعي',
  'قضاء سوق الشيوخ',
  'قضاء الغراف',
  'قضاء قلعة سكر',
  'قضاء الجبايش',
  'قضاء الإصلاح',
  'قضاء النصر',
  'قضاء الفجر',
  'قضاء الدواية',
  'قضاء البطحاء',
  'بغداد - الكرخ',
  'بغداد - الرصافة',
];

function normalizeAdminRole(rawRole: unknown): AdminRole {
  if (rawRole === 'super_admin') return 'super_admin';
  if (rawRole === 'sub_admin') return 'sub_admin';
  return 'admin';
}

function normalizePermissions(raw: unknown): AdminPermission[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((item) => String(item || '').trim())
        .filter((item): item is AdminPermission => VALID_PERMISSION_SET.has(item)),
    ),
  );
  return cleaned;
}

function normalizeAssignedAreas(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((item) => String(item || '').trim().slice(0, 80))
        .filter((item) => item.length > 0),
    ),
  ).slice(0, 30);
  return cleaned;
}

export function adminHasPermission(
  admin: AdminProfile | null | undefined,
  permission: AdminPermission,
): boolean {
  if (!admin || !admin.active) return false;
  if (admin.role === 'super_admin') return true;
  if (admin.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL) return true;
  // Backwards compatibility: legacy 'admin' docs without permissions array keep full access
  if (admin.role === 'admin' && admin.permissions === undefined) {
    return permission !== 'audit_logs';
  }
  return Array.isArray(admin.permissions) && admin.permissions.includes(permission);
}

export function isSuperAdminProfile(admin: AdminProfile | null | undefined): boolean {
  if (!admin || !admin.active) return false;
  return (
    admin.role === 'super_admin' ||
    admin.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL
  );
}

function normalizeAdminName(rawName: string | null | undefined, fallback = 'المشرف العام'): string {
  const cleaned = String(rawName || '').trim().slice(0, 120);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function mapAdminDoc(uid: string, data: Record<string, unknown>, fallbackEmail = ''): AdminProfile {
  const role = normalizeAdminRole(data.role);
  const rawLabel = typeof data.roleLabel === 'string' ? data.roleLabel.trim().slice(0, 80) : '';
  return {
    uid,
    email: String(data.email || fallbackEmail || ''),
    fullName: normalizeAdminName(String(data.fullName || ''), 'مدير النظام'),
    role,
    roleLabel: rawLabel || undefined,
    permissions: normalizePermissions(data.permissions),
    assignedAreas: normalizeAssignedAreas(data.assignedAreas),
    active: Boolean(data.active),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function verifyAdminAccess(user: User): Promise<AdminProfile | null> {
  const existingPromise = pendingAdminVerify.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<AdminProfile | null> => {
    const adminRef = doc(db, 'admins', user.uid);
    try {
      const snap = await getDoc(adminRef);
      if (snap.exists()) {
        const raw = snap.data() as Record<string, unknown>;
        if (raw.active === true) {
          return mapAdminDoc(user.uid, raw, user.email || '');
        }
        return null;
      }

      // Bootstrapped owner automatic initialization if verified
      if (
        user.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL &&
        user.emailVerified
      ) {
        const safeName = normalizeAdminName(user.displayName, 'المشرف العام');
        const profilePayload = {
          uid: user.uid,
          email: user.email,
          fullName: safeName,
          role: 'super_admin' as const,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(adminRef, profilePayload);
        return {
          uid: user.uid,
          email: user.email,
          fullName: safeName,
          role: 'super_admin',
          active: true,
        };
      }

      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
    }
  })();

  pendingAdminVerify.set(user.uid, task);
  try {
    return await task;
  } finally {
    pendingAdminVerify.delete(user.uid);
  }
}

export async function adminSignInWithEmail(
  email: string,
  password: string,
): Promise<AdminProfile> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (
    credential.user.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL &&
    !credential.user.emailVerified
  ) {
    await sendEmailVerification(credential.user).catch(() => undefined);
    await signOut(auth);
    throw new Error('OWNER_EMAIL_NOT_VERIFIED');
  }

  const admin = await verifyAdminAccess(credential.user);
  if (!admin) {
    // Try server bootstrap ONLY if admins collection is empty via Cloud Function
    try {
      const bootstrap = httpsCallable<
        { fullName?: string },
        { ok: boolean; admin?: AdminProfile }
      >(functions, 'bootstrapFirstAdmin');
      const res = await bootstrap({
        fullName: normalizeAdminName(credential.user.displayName, 'مدير النظام'),
      });
      if (res.data?.ok && res.data.admin) {
        return res.data.admin;
      }
    } catch {
      // Not eligible for first-admin bootstrap or functions not deployed
    }
    await signOut(auth);
    throw new Error('ADMIN_NOT_AUTHORIZED');
  }
  return admin;
}

export async function adminSignInWithGoogle(): Promise<AdminProfile> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  const admin = await verifyAdminAccess(credential.user);
  if (!admin) {
    try {
      const bootstrap = httpsCallable<
        { fullName?: string },
        { ok: boolean; admin?: AdminProfile }
      >(functions, 'bootstrapFirstAdmin');
      const res = await bootstrap({
        fullName: normalizeAdminName(credential.user.displayName, 'مدير النظام'),
      });
      if (res.data?.ok && res.data.admin) {
        return res.data.admin;
      }
    } catch {
      // Ignore if not first admin
    }
    await signOut(auth);
    throw new Error('ADMIN_NOT_AUTHORIZED');
  }
  return admin;
}

export async function sendAdminPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

function mapFirebaseAuthError(error: unknown, defaultFallback?: Error): Error {
  const code = (error as { code?: string })?.code || '';
  const message = error instanceof Error ? error.message : String(error || '');
  if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
    return new Error('EMAIL_PASSWORD_DISABLED');
  }
  if (code === 'auth/weak-password') {
    return new Error('PASSWORD_TOO_SHORT');
  }
  if (code === 'auth/network-request-failed' || message.includes('network-request-failed')) {
    return new Error('NETWORK_ERROR');
  }
  if (code === 'auth/too-many-requests' || message.includes('too-many-requests')) {
    return new Error('TOO_MANY_REQUESTS');
  }
  if (code === 'auth/invalid-email') {
    return new Error('INVALID_PHONE');
  }
  if (defaultFallback) return defaultFallback;
  return error instanceof Error ? error : new Error(message || 'AUTH_FAILED');
}

function mapSupportersForm(raw: unknown): SupportersFormSubmission | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const f = raw as Record<string, unknown>;
  if (!f.fullName && !f.phone && !f.submittedAt) return undefined;
  const statusVal = String(f.voterCardStatus || 'محدثة');
  const voterCardStatus: VoterCardStatus =
    statusVal === 'غير محدثة' || statusVal === 'لا توجد' ? statusVal : 'محدثة';
  return {
    fullName: String(f.fullName || ''),
    motherName: String(f.motherName || ''),
    birthYear: String(f.birthYear || ''),
    phone: String(f.phone || ''),
    altPhone: String(f.altPhone || ''),
    governorate: String(f.governorate || ''),
    district: String(f.district || ''),
    address: String(f.address || ''),
    nearestPoint: String(f.nearestPoint || ''),
    occupation: String(f.occupation || ''),
    education: String(f.education || ''),
    voterCardStatus,
    voterCenterName: String(f.voterCenterName || ''),
    familySupportersCount: String(f.familySupportersCount || ''),
    notes: String(f.notes || ''),
    submittedAt: String(f.submittedAt || ''),
  };
}

function mapCitizenDoc(uid: string, data: Record<string, unknown>): CitizenProfile {
  return {
    uid,
    phone: String(data.phone || ''),
    fullName: String(data.fullName || ''),
    motherName: String(data.motherName || ''),
    address: String(data.address || ''),
    occupation: String(data.occupation || ''),
    education: String(data.education || ''),
    notes: String(data.notes || ''),
    status: data.status === 'موقوف' ? 'موقوف' : 'فعال',
    createdBy: data.createdBy ? String(data.createdBy) : undefined,
    supportersForm: mapSupportersForm(data.supportersForm),
    notificationsEnabled: Boolean(data.notificationsEnabled),
    notificationsOptInAt: data.notificationsOptInAt ? String(data.notificationsOptInAt) : undefined,
    photoUrl: sanitizeCitizenPhotoUrl(data.photoUrl ? String(data.photoUrl) : ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function citizenSignIn(
  phone: string,
  password: string,
): Promise<CitizenProfile> {
  if (!isValidPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }
  const baseCandidates = getCitizenPhoneAuthEmails(phone);
  const emailCandidates = [...baseCandidates];
  try {
    const aliasId = await computeCitizenAuthAliasId(phone);
    const aliasSnap = await getDoc(doc(db, 'citizen_auth_aliases', aliasId));
    if (aliasSnap.exists()) {
      const aliasEmail = String(aliasSnap.data()?.authEmail || '').trim();
      if (aliasEmail && !emailCandidates.includes(aliasEmail)) {
        emailCandidates.unshift(aliasEmail);
      }
    }
  } catch {
    // Ignore alias lookup failure and fall back to canonical phone emails
  }
  let credential = null;
  let lastAuthErr: unknown = null;

  for (const email of emailCandidates) {
    try {
      credential = await signInWithEmailAndPassword(auth, email, password);
      break;
    } catch (error: unknown) {
      lastAuthErr = error;
      const code = (error as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        throw new Error('EMAIL_PASSWORD_DISABLED');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('NETWORK_ERROR');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('TOO_MANY_REQUESTS');
      }
      if (code !== 'auth/user-not-found' && code !== 'auth/invalid-credential') {
        throw mapFirebaseAuthError(error);
      }
    }
  }

  if (!credential) {
    throw mapFirebaseAuthError(lastAuthErr);
  }

  const uid = credential.user.uid;
  const citizenRef = doc(db, 'citizens', uid);
  let snap;
  try {
    snap = await getDoc(citizenRef);
  } catch (error) {
    await signOut(auth);
    handleFirestoreError(error, OperationType.GET, `citizens/${uid}`);
  }
  if (!snap.exists()) {
    await signOut(auth);
    throw new Error('CITIZEN_PROFILE_MISSING');
  }
  const profile = mapCitizenDoc(uid, snap.data() as Record<string, unknown>);
  if (profile.status === 'موقوف') {
    await signOut(auth);
    throw new Error('CITIZEN_SUSPENDED');
  }
  return profile;
}

export async function signOutPortal(): Promise<void> {
  await signOut(auth);
}

// ---------------------------------------------------------------------------
// Public Reads (Strictly compliant with Firestore Rules & quota limits)
// ---------------------------------------------------------------------------

export async function loadPublicSettings(): Promise<PortalSettingsPublic> {
  const path = 'portal_settings/public';
  try {
    const snap = await getDoc(doc(db, 'portal_settings', 'public'));
    if (!snap.exists()) return DEFAULT_PUBLIC_SETTINGS;
    const d = snap.data();
    const rawHomeCount = Number(d.servicesHomeCount ?? DEFAULT_PUBLIC_SETTINGS.servicesHomeCount);
    const servicesHomeCount = Number.isFinite(rawHomeCount)
      ? Math.min(24, Math.max(1, Math.round(rawHomeCount)))
      : DEFAULT_PUBLIC_SETTINGS.servicesHomeCount;
    return {
      title: d.title || DEFAULT_PUBLIC_SETTINGS.title,
      subtitle: d.subtitle || DEFAULT_PUBLIC_SETTINGS.subtitle,
      regionLabel: d.regionLabel || DEFAULT_PUBLIC_SETTINGS.regionLabel,
      heroEyebrow: d.heroEyebrow || DEFAULT_PUBLIC_SETTINGS.heroEyebrow,
      heroDescription: d.heroDescription || DEFAULT_PUBLIC_SETTINGS.heroDescription,
      servicesKicker: d.servicesKicker || DEFAULT_PUBLIC_SETTINGS.servicesKicker,
      servicesHeading: d.servicesHeading || DEFAULT_PUBLIC_SETTINGS.servicesHeading,
      servicesDescription:
        d.servicesDescription || DEFAULT_PUBLIC_SETTINGS.servicesDescription,
      servicesHomeCount,
      requestPrefix: d.requestPrefix || DEFAULT_PUBLIC_SETTINGS.requestPrefix,
      sheetsInquiryEnabled:
        typeof d.sheetsInquiryEnabled === 'boolean'
          ? d.sheetsInquiryEnabled
          : DEFAULT_PUBLIC_SETTINGS.sheetsInquiryEnabled,
      logoUrl: sanitizeLogoUrl(d.logoUrl || DEFAULT_PUBLIC_SETTINGS.logoUrl),
      chantEnabled:
        typeof d.chantEnabled === 'boolean'
          ? d.chantEnabled
          : DEFAULT_PUBLIC_SETTINGS.chantEnabled,
      chantButtonLabel:
        String(d.chantButtonLabel || '').trim() ||
        DEFAULT_PUBLIC_SETTINGS.chantButtonLabel,
      chantTitle:
        String(d.chantTitle || '').trim() || DEFAULT_PUBLIC_SETTINGS.chantTitle,
      chantSubtitle:
        String(d.chantSubtitle || '').trim() ||
        DEFAULT_PUBLIC_SETTINGS.chantSubtitle,
      chantAudioUrl: sanitizeChantAudioUrl(d.chantAudioUrl || ''),
      chantHasStoredAudio: Boolean(d.chantHasStoredAudio),
      chantAudioMime: String(d.chantAudioMime || ''),
      chantChunkCount: Number.isFinite(Number(d.chantChunkCount))
        ? Math.max(0, Math.min(30, Math.round(Number(d.chantChunkCount))))
        : 0,
      chantAudioVersion: Number.isFinite(Number(d.chantAudioVersion))
        ? Math.max(1, Math.round(Number(d.chantAudioVersion)))
        : 1,
      chantPopMastering:
        typeof d.chantPopMastering === 'boolean'
          ? d.chantPopMastering
          : DEFAULT_PUBLIC_SETTINGS.chantPopMastering,
      vapidPublicKey: String(d.vapidPublicKey || '').trim(),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadPublicServices(): Promise<PortalService[]> {
  const path = 'services';
  try {
    const q = query(
      collection(db, path),
      where('active', '==', true),
      limit(50),
    );
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_SERVICES;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          desc: String(data.desc || ''),
          iconName: String(data.iconName || 'FileText'),
          sheetName: data.sheetName ? String(data.sheetName) : undefined,
          fields: Array.isArray(data.fields) ? (data.fields as ServiceField[]) : [],
          active: Boolean(data.active),
          order: Number(data.order ?? 99),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadPublicNews(): Promise<NewsItem[]> {
  const path = 'news';
  try {
    const q = query(
      collection(db, path),
      where('published', '==', true),
      limit(50),
    );
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_NEWS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          body: String(data.body || ''),
          date: String(data.date || ''),
          image: String(data.image || ''),
          ticker: Boolean(data.ticker),
          published: Boolean(data.published),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadPublicSections(): Promise<PortalSection[]> {
  const path = 'sections';
  try {
    const q = query(
      collection(db, path),
      where('published', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_SECTIONS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          items: Array.isArray(data.items) ? data.items.map(String) : [],
          order: Number(data.order ?? 99),
          published: Boolean(data.published),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadPublicInquiries(): Promise<PortalInquiry[]> {
  const path = 'inquiries';
  try {
    const q = query(
      collection(db, path),
      where('active', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    if (snap.empty) return DEFAULT_INQUIRIES.filter((i) => i.active);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          type: (data.type as InquiryType) || 'sheets_phone',
          iconName: String(data.iconName || 'Search'),
          spreadsheetId: data.spreadsheetId ? String(data.spreadsheetId) : '',
          sheetName: data.sheetName ? String(data.sheetName) : '',
          shortageColumn: data.shortageColumn ? String(data.shortageColumn) : '',
          appsScriptUrl: data.appsScriptUrl ? String(data.appsScriptUrl) : '',
          active: Boolean(data.active),
          order: Number(data.order ?? 99),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function lookupInquiryRecordInFirebase(
  inquiry: PortalInquiry,
  phone: string,
): Promise<CitizenSheetLookupResult | null> {
  if (!isValidPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }
  const recId = await computeInquiryRecordId(inquiry.id, phone);
  const path = `inquiry_records/${recId}`;
  try {
    const snap = await getDoc(doc(db, 'inquiry_records', recId));
    if (!snap.exists()) return null;
    const d = snap.data();
    const shortageText = String(d.shortage || '').trim();
    return {
      inquiryId: inquiry.id,
      inquiryTitle: inquiry.title,
      fullName: String(d.fullName || 'مواطن كريم'),
      phone: formatDisplayPhone(String(d.phone || phone)),
      motherName: String(d.motherName || ''),
      address: String(d.address || ''),
      shortage: shortageText,
      hasShortage: isMeaningfulShortage(shortageText),
      education: d.education ? String(d.education) : '',
      maritalStatus: d.maritalStatus ? String(d.maritalStatus) : '',
      source: 'firebase',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ---------------------------------------------------------------------------
// Citizen Request Submission & Public Inquiry
// ---------------------------------------------------------------------------

export async function submitServiceRequest(params: {
  service: PortalService;
  fieldsValues: Record<string, string>;
  applicantName: string;
  phone: string;
  citizenUid: string | null;
  requestPrefix: string;
}): Promise<{ requestCode: string; status: RequestStatus; requestId: string }> {
  if (!isValidPhone(params.phone)) {
    throw new Error('INVALID_PHONE');
  }
  const normalizedPhone = formatDisplayPhone(params.phone).replace(/[^0-9+]/g, '').slice(0, 24);
  if (!isValidPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  const cleanName = params.applicantName.trim().slice(0, 150);
  if (cleanName.length < 2) {
    throw new Error('INVALID_NAME');
  }

  // Sanitize dynamic form values to enforce blueprint bounds
  const sanitizedFields: Record<string, string> = {};
  Object.entries(params.fieldsValues).slice(0, 30).forEach(([k, v]) => {
    const key = String(k).trim().slice(0, 100);
    if (key) {
      sanitizedFields[key] = normalizeDigits(String(v || '')).trim().slice(0, 1500);
    }
  });

  const requestCode = generateRequestCode(params.requestPrefix);
  const requestId = `req_${requestCode.toLowerCase()}`;
  const trackerId = await computeTrackerId(requestCode, normalizedPhone);

  const batch = writeBatch(db);
  const reqRef = doc(db, 'requests', requestId);
  const trackerRef = doc(db, 'request_trackers', trackerId);

  batch.set(reqRef, {
    requestCode,
    serviceId: params.service.id,
    serviceTitle: params.service.title.slice(0, 150),
    applicantName: cleanName,
    phone: normalizedPhone,
    citizenUid: params.citizenUid || null,
    fields: sanitizedFields,
    status: 'قيد المراجعة',
    adminNotes: '',
    trackerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(trackerRef, {
    requestId,
    requestCode,
    serviceId: params.service.id,
    serviceTitle: params.service.title.slice(0, 150),
    status: 'قيد المراجعة',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { requestCode, status: 'قيد المراجعة', requestId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `requests/${requestId}`);
  }
}

export async function lookupRequestInFirebase(
  requestCode: string,
  phone: string,
): Promise<RequestTrackerResult | null> {
  const normalizedCode = requestCode.trim().toUpperCase();
  if (!normalizedCode || !isValidPhone(phone)) return null;

  const candidates = Array.from(
    new Set([formatDisplayPhone(phone), normalizePhone(phone), canonicalPhone(phone)].filter(Boolean)),
  );

  for (const candidate of candidates) {
    const trackerId = await computeTrackerId(normalizedCode, candidate);
    const path = `request_trackers/${trackerId}`;
    try {
      const snap = await getDoc(doc(db, 'request_trackers', trackerId));
      if (!snap.exists()) continue;
      const d = snap.data();
      return {
        requestId: String(d.requestId || ''),
        requestCode: String(d.requestCode || normalizedCode),
        serviceId: String(d.serviceId || ''),
        serviceTitle: String(d.serviceTitle || ''),
        status: (d.status as RequestStatus) || 'قيد المراجعة',
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
        source: 'firebase',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Citizen Self-Service
// ---------------------------------------------------------------------------

export async function loadMyCitizenProfile(uid: string): Promise<CitizenProfile | null> {
  const path = `citizens/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'citizens', uid));
    if (!snap.exists()) return null;
    return mapCitizenDoc(uid, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveMySupportersForm(
  citizen: CitizenProfile,
  input: Omit<SupportersFormSubmission, 'phone' | 'submittedAt'>,
): Promise<SupportersFormSubmission> {
  const cleanName = normalizeDigits(input.fullName).trim().slice(0, 150);
  const cleanGov = input.governorate.trim().slice(0, 80);
  const cleanDistrict = input.district.trim().slice(0, 120);
  const cleanAddress = input.address.trim().slice(0, 300);

  if (cleanName.length < 2) {
    throw new Error('SUPPORTERS_INVALID_NAME');
  }
  if (cleanGov.length < 2 || cleanDistrict.length < 1 || cleanAddress.length < 2) {
    throw new Error('SUPPORTERS_INVALID_LOCATION');
  }

  const cleanAltPhone = normalizeDigits(input.altPhone || '')
    .trim()
    .replace(/[\s\-().]/g, '')
    .replace(/[^0-9+]/g, '')
    .slice(0, 24);

  const voterCardStatus: VoterCardStatus =
    input.voterCardStatus === 'غير محدثة' || input.voterCardStatus === 'لا توجد'
      ? input.voterCardStatus
      : 'محدثة';

  const cleanForm: SupportersFormSubmission = {
    fullName: cleanName,
    motherName: input.motherName.trim().slice(0, 150),
    birthYear: normalizeDigits(input.birthYear || '').trim().slice(0, 20),
    phone: citizen.phone,
    altPhone: cleanAltPhone,
    governorate: cleanGov,
    district: cleanDistrict,
    address: cleanAddress,
    nearestPoint: input.nearestPoint.trim().slice(0, 200),
    occupation: input.occupation.trim().slice(0, 120),
    education: input.education.trim().slice(0, 120),
    voterCardStatus,
    voterCenterName: input.voterCenterName.trim().slice(0, 150),
    familySupportersCount: normalizeDigits(input.familySupportersCount || '')
      .trim()
      .slice(0, 20),
    notes: input.notes.trim().slice(0, 1000),
    submittedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(doc(db, 'citizens', citizen.uid), {
      supportersForm: cleanForm,
      updatedAt: serverTimestamp(),
    });
    return cleanForm;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `citizens/${citizen.uid}`);
  }
}

export async function updateMyCitizenPhoto(
  citizenUid: string,
  photoDataUrl: string,
): Promise<string> {
  const cleanPhoto = sanitizeCitizenPhotoUrl(photoDataUrl);
  if (photoDataUrl.trim() && !cleanPhoto) {
    throw new Error('INVALID_CITIZEN_PHOTO');
  }
  try {
    await updateDoc(doc(db, 'citizens', citizenUid), {
      photoUrl: cleanPhoto,
      updatedAt: serverTimestamp(),
    });
    return cleanPhoto;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `citizens/${citizenUid}`);
  }
}

export async function loadMyCitizenRequests(uid: string): Promise<PortalRequest[]> {
  const path = 'requests';
  try {
    const q = query(
      collection(db, path),
      where('citizenUid', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapRequestDoc(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncMyCitizenRequestsViaFunction(): Promise<number> {
  try {
    const fn = httpsCallable<Record<string, never>, { ok: boolean; linkedCount: number }>(
      functions,
      'linkCitizenRequests',
    );
    const res = await fn({});
    return res.data?.linkedCount ?? 0;
  } catch {
    return 0;
  }
}

function mapRequestDoc(id: string, data: Record<string, unknown>): PortalRequest {
  return {
    id,
    requestCode: String(data.requestCode || ''),
    serviceId: String(data.serviceId || ''),
    serviceTitle: String(data.serviceTitle || ''),
    applicantName: String(data.applicantName || ''),
    phone: String(data.phone || ''),
    citizenUid: data.citizenUid ? String(data.citizenUid) : null,
    fields:
      typeof data.fields === 'object' && data.fields !== null
        ? (data.fields as Record<string, string>)
        : {},
    status: (data.status as RequestStatus) || 'قيد المراجعة',
    adminNotes: String(data.adminNotes || ''),
    trackerId: String(data.trackerId || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Admin Operations
// ---------------------------------------------------------------------------

export async function seedInitialPortalDataIfEmpty(): Promise<{
  seeded: boolean;
  counts: { services: number; news: number; sections: number; inquiries: number };
}> {
  const batch = writeBatch(db);
  let seeded = false;
  const counts = { services: 0, news: 0, sections: 0, inquiries: 0 };

  const [servicesSnap, newsSnap, sectionsSnap, inquiriesSnap, settingsSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'services'), limit(1))),
      getDocs(query(collection(db, 'news'), limit(1))),
      getDocs(query(collection(db, 'sections'), limit(1))),
      getDocs(query(collection(db, 'inquiries'), limit(1))),
      getDoc(doc(db, 'portal_settings', 'public')),
    ]);

  if (servicesSnap.empty) {
    seeded = true;
    DEFAULT_SERVICES.forEach((svc) => {
      counts.services++;
      batch.set(doc(db, 'services', svc.id), {
        id: svc.id,
        title: svc.title,
        desc: svc.desc,
        iconName: svc.iconName,
        sheetName: svc.sheetName || svc.title,
        fields: svc.fields,
        active: svc.active,
        order: svc.order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (newsSnap.empty) {
    seeded = true;
    DEFAULT_NEWS.forEach((item) => {
      counts.news++;
      batch.set(doc(db, 'news', item.id), {
        id: item.id,
        title: item.title,
        body: item.body,
        date: item.date,
        image: item.image,
        ticker: item.ticker,
        published: item.published,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (sectionsSnap.empty) {
    seeded = true;
    DEFAULT_SECTIONS.forEach((sec) => {
      counts.sections++;
      batch.set(doc(db, 'sections', sec.id), {
        id: sec.id,
        title: sec.title,
        description: sec.description,
        items: sec.items,
        order: sec.order,
        published: sec.published,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (inquiriesSnap.empty) {
    seeded = true;
    DEFAULT_INQUIRIES.forEach((inq) => {
      counts.inquiries++;
      batch.set(doc(db, 'inquiries', inq.id), {
        id: inq.id,
        title: inq.title,
        description: inq.description,
        type: inq.type,
        iconName: inq.iconName,
        spreadsheetId: inq.spreadsheetId || '',
        sheetName: inq.sheetName || '',
        shortageColumn: inq.shortageColumn || '',
        appsScriptUrl: inq.appsScriptUrl || '',
        active: inq.active,
        order: inq.order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  if (!settingsSnap.exists()) {
    seeded = true;
    batch.set(doc(db, 'portal_settings', 'public'), {
      ...DEFAULT_PUBLIC_SETTINGS,
      updatedAt: serverTimestamp(),
    });
  }

  if (seeded) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'seed_initial_portal');
    }
  }
  return { seeded, counts };
}

export async function listAllServicesAdmin(): Promise<PortalService[]> {
  const path = 'services';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    if (snap.empty) return DEFAULT_SERVICES;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          desc: String(data.desc || ''),
          iconName: String(data.iconName || 'FileText'),
          sheetName: data.sheetName ? String(data.sheetName) : undefined,
          fields: Array.isArray(data.fields) ? (data.fields as ServiceField[]) : [],
          active: Boolean(data.active),
          order: Number(data.order ?? 99),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveServiceAdmin(
  service: Omit<PortalService, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const id = sanitizeId(service.id, 'service');
  const path = `services/${id}`;
  const cleanFields = service.fields.slice(0, 25).map((f, idx) => ({
    key: sanitizeId(f.key || `field_${idx + 1}`, `field_${idx + 1}`),
    name: f.name.trim().slice(0, 120),
    type: f.type || 'text',
    required: Boolean(f.required),
    placeholder: (f.placeholder || '').trim().slice(0, 150),
    options: Array.isArray(f.options)
      ? f.options.map((o) => o.trim()).filter(Boolean).slice(0, 30)
      : [],
  }));

  try {
    const ref = doc(db, 'services', id);
    const existing = await getDoc(ref);
    if (isNew || !existing.exists()) {
      await setDoc(ref, {
        id,
        title: service.title.trim().slice(0, 150),
        desc: service.desc.trim().slice(0, 500),
        iconName: (service.iconName || 'FileText').slice(0, 40),
        sheetName: (service.sheetName || service.title).trim().slice(0, 120),
        fields: cleanFields,
        active: Boolean(service.active),
        order: Number(service.order || 1),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: service.title.trim().slice(0, 150),
        desc: service.desc.trim().slice(0, 500),
        iconName: (service.iconName || 'FileText').slice(0, 40),
        sheetName: (service.sheetName || service.title).trim().slice(0, 120),
        fields: cleanFields,
        active: Boolean(service.active),
        order: Number(service.order || 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteServiceAdmin(id: string): Promise<void> {
  const path = `services/${id}`;
  try {
    await deleteDoc(doc(db, 'services', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listRequestsAdmin(): Promise<PortalRequest[]> {
  const path = 'requests';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRequestDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateRequestStatusAdmin(params: {
  requestId: string;
  trackerId: string;
  status: RequestStatus;
  adminNotes?: string;
  notifyCitizen?: boolean;
  actorName?: string;
  requestMeta?: {
    requestCode?: string;
    serviceTitle?: string;
    applicantName?: string;
    phone?: string;
    citizenUid?: string | null;
  };
}): Promise<{
  notified: boolean;
  pushDelivered: number;
  targetDevices: number;
  linkedCitizenUid: string | null;
  pushWarning?: string;
}> {
  let resolvedCitizenUid = String(params.requestMeta?.citizenUid || '').trim() || null;

  // Auto-resolve citizen UID by phone if request wasn't linked yet
  if (!resolvedCitizenUid && params.requestMeta?.phone && params.notifyCitizen !== false) {
    try {
      const variants = buildPhoneVariants(params.requestMeta.phone);
      if (variants.length > 0) {
        const q =
          variants.length === 1
            ? query(collection(db, 'citizens'), where('phone', '==', variants[0]), limit(1))
            : query(collection(db, 'citizens'), where('phone', 'in', variants), limit(1));
        const snap = await getDocs(q);
        if (!snap.empty) {
          resolvedCitizenUid = snap.docs[0].id;
        }
      }
    } catch {
      // Best-effort lookup only
    }
  }

  const batch = writeBatch(db);
  const reqRef = doc(db, 'requests', params.requestId);
  const trackerRef = doc(db, 'request_trackers', params.trackerId);

  const cleanNotes =
    typeof params.adminNotes === 'string'
      ? params.adminNotes.trim().slice(0, 1000)
      : undefined;

  const reqUpdate: Record<string, unknown> = {
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  if (typeof cleanNotes === 'string') {
    reqUpdate.adminNotes = cleanNotes;
  }
  if (resolvedCitizenUid && resolvedCitizenUid !== params.requestMeta?.citizenUid) {
    reqUpdate.citizenUid = resolvedCitizenUid;
  }

  batch.update(reqRef, reqUpdate);
  if (params.trackerId) {
    batch.update(trackerRef, {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `requests/${params.requestId}`,
    );
  }

  let notified = false;
  let pushDelivered = 0;
  let targetDevices = 0;
  let pushWarning: string | undefined;

  if (params.notifyCitizen !== false && resolvedCitizenUid) {
    const codeLabel = params.requestMeta?.requestCode || params.requestId;
    const serviceLabel = params.requestMeta?.serviceTitle || 'طلب خدمة';
    const applicantLabel = params.requestMeta?.applicantName || 'المواطن الكريم';

    const statusEmoji =
      params.status === 'مقبول'
        ? '✅'
        : params.status === 'مكتمل'
          ? '🎉'
          : params.status === 'مرفوض'
            ? '⚠️'
            : '🔔';

    const notifTitle = `${statusEmoji} تحديث حالة طلبك (${codeLabel}): ${params.status}`;
    const bodyLines = [
      `تم تحديث حالة معاملتك (${serviceLabel}) برقم التتبع ${codeLabel} إلى: «${params.status}».`,
    ];
    if (cleanNotes) {
      bodyLines.push(`ملاحظات الإدارة: ${cleanNotes}`);
    } else if (params.status === 'مقبول' || params.status === 'مكتمل') {
      bodyLines.push('يرجى متابعة ملفك الشخصي للاطلاع على أي تعليمات إضافية.');
    }

    try {
      const notifOutcome = await sendPortalNotificationAdmin({
        title: notifTitle,
        body: bodyLines.join('\n'),
        category:
          params.status === 'مقبول' || params.status === 'مكتمل'
            ? 'general_services'
            : 'urgent',
        targetMode: 'citizen',
        targetCitizenUid: resolvedCitizenUid,
        targetCitizenName: applicantLabel,
        playSound: true,
        createdByName: params.actorName || 'إدارة البوابة',
      });
      notified = true;
      pushDelivered = notifOutcome.deliveredCount;
      targetDevices = notifOutcome.targetDevices;
      pushWarning = notifOutcome.pushWarning;
    } catch {
      notified = false;
      pushWarning = 'AUTO_NOTIFICATION_FAILED';
    }
  }

  return {
    notified,
    pushDelivered,
    targetDevices,
    linkedCitizenUid: resolvedCitizenUid,
    pushWarning,
  };
}

function buildPhoneVariants(phone: string): string[] {
  const variants = new Set<string>();
  const disp = formatDisplayPhone(phone).replace(/[^0-9+]/g, '').slice(0, 24);
  const norm = normalizePhone(phone).slice(0, 24);
  const canon = canonicalPhone(phone).slice(0, 24);
  if (disp) variants.add(disp);
  if (norm) variants.add(norm);
  if (canon) variants.add(canon);
  return Array.from(variants).slice(0, 10);
}

export async function linkMatchingRequestsForPhone(
  phone: string,
  citizenUid: string,
): Promise<number> {
  const variants = buildPhoneVariants(phone);
  if (variants.length === 0 || !citizenUid) return 0;

  try {
    const q =
      variants.length === 1
        ? query(collection(db, 'requests'), where('phone', '==', variants[0]), limit(100))
        : query(collection(db, 'requests'), where('phone', 'in', variants), limit(100));
    const snap = await getDocs(q);
    const toUpdate = snap.docs.filter((d) => d.data().citizenUid !== citizenUid);
    if (toUpdate.length === 0) return 0;

    const batch = writeBatch(db);
    toUpdate.forEach((d) => {
      batch.update(d.ref, {
        citizenUid,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return toUpdate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'requests');
  }
}

export async function linkAllUnlinkedRequestsAdmin(): Promise<number> {
  const [citizensSnap, requestsSnap] = await Promise.all([
    getDocs(query(collection(db, 'citizens'), limit(200))),
    getDocs(query(collection(db, 'requests'), limit(200))),
  ]);
  const phoneToUid = new Map<string, string>();
  citizensSnap.docs.forEach((d) => {
    const data = d.data();
    if (data.phone) {
      const key = canonicalPhone(String(data.phone)) || normalizePhone(String(data.phone));
      if (key) phoneToUid.set(key, d.id);
    }
  });

  const batch = writeBatch(db);
  let linked = 0;
  requestsSnap.docs.forEach((d) => {
    const data = d.data();
    const rawPhone = String(data.phone || '');
    const reqKey = canonicalPhone(rawPhone) || normalizePhone(rawPhone);
    const matchedUid = phoneToUid.get(reqKey);
    if (matchedUid && data.citizenUid !== matchedUid) {
      batch.update(d.ref, { citizenUid: matchedUid, updatedAt: serverTimestamp() });
      linked++;
    }
  });
  if (linked > 0) {
    await batch.commit();
  }
  return linked;
}

// ---------------------------------------------------------------------------
// Citizens Management (Firebase Auth + Firestore without passwords)
// ---------------------------------------------------------------------------

export async function listCitizensAdmin(): Promise<CitizenProfile[]> {
  const path = 'citizens';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapCitizenDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCitizenAdmin(input: {
  phone: string;
  fullName: string;
  motherName?: string;
  address?: string;
  occupation?: string;
  education?: string;
  notes?: string;
  password: string;
}): Promise<{ citizen: CitizenProfile; linkedRequests: number }> {
  if (!isValidPhone(input.phone)) {
    throw new Error('INVALID_PHONE');
  }
  const normalizedPhone = formatDisplayPhone(input.phone)
    .replace(/[^0-9+]/g, '')
    .slice(0, 24);
  if (!isValidPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  const cleanName = input.fullName.trim().slice(0, 150);
  if (cleanName.length < 2) {
    throw new Error('INVALID_CITIZEN_DATA');
  }
  if (input.password.length < 6 || input.password.length > 64) {
    throw new Error('PASSWORD_TOO_SHORT');
  }

  // Prefer server-side Cloud Function (Admin SDK) first when deployed
  try {
    const fn = httpsCallable<
      typeof input,
      { ok: boolean; citizen: CitizenProfile; linkedRequests: number }
    >(functions, 'createCitizenAccount');
    const res = await fn({
      ...input,
      phone: normalizedPhone,
      fullName: cleanName,
    });
    if (res.data?.ok && res.data.citizen) {
      return {
        citizen: res.data.citizen,
        linkedRequests: res.data.linkedRequests || 0,
      };
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'functions/already-exists') {
      throw new Error('CITIZEN_PHONE_EXISTS');
    }
    if (code === 'functions/permission-denied') {
      throw new Error('ADMIN_UNAUTHORIZED');
    }
    if (code === 'functions/invalid-argument') {
      throw new Error('INVALID_CITIZEN_DATA');
    }
    // Fall through ONLY when Cloud Functions are unavailable/not deployed
  }

  // Fallback via secondary Auth worker (keeps Admin signed in; never stores password in Firestore)
  const phoneVariants = buildPhoneVariants(normalizedPhone);
  try {
    const existing =
      phoneVariants.length === 1
        ? await getDocs(
            query(collection(db, 'citizens'), where('phone', '==', phoneVariants[0]), limit(1)),
          )
        : await getDocs(
            query(collection(db, 'citizens'), where('phone', 'in', phoneVariants), limit(1)),
          );
    if (!existing.empty) {
      throw new Error('CITIZEN_PHONE_EXISTS');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'CITIZEN_PHONE_EXISTS') {
      throw error;
    }
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    if (rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied')) {
      throw new Error('ADMIN_UNAUTHORIZED');
    }
  }

  const email = citizenPhoneToEmail(normalizedPhone);
  const aliasId = await computeCitizenAuthAliasId(normalizedPhone);
  let usedAliasEmail: string | null = null;
  let newUid = '';
  try {
    newUid = await runWithSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, email, input.password);
      return cred.user.uid;
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      // No active Firestore profile exists for this phone (already checked above),
      // so provision an anonymized alias auth account seamlessly without needing Cloud Functions.
      usedAliasEmail = buildAnonymizedCitizenAliasEmail(aliasId);
      try {
        newUid = await runWithSecondaryAuth(async (secAuth) => {
          const cred = await createUserWithEmailAndPassword(
            secAuth,
            usedAliasEmail!,
            input.password,
          );
          return cred.user.uid;
        });
      } catch (aliasErr: unknown) {
        const aliasCode = (aliasErr as { code?: string })?.code || '';
        if (aliasCode === 'auth/email-already-in-use') {
          throw new Error('CITIZEN_PHONE_EXISTS');
        }
        throw mapFirebaseAuthError(aliasErr);
      }
    } else {
      throw mapFirebaseAuthError(err);
    }
  }

  const payload = {
    uid: newUid,
    phone: normalizedPhone,
    fullName: cleanName,
    motherName: (input.motherName || '').trim().slice(0, 150),
    address: (input.address || '').trim().slice(0, 300),
    occupation: (input.occupation || '').trim().slice(0, 120),
    education: (input.education || '').trim().slice(0, 120),
    notes: (input.notes || '').trim().slice(0, 1000),
    status: 'فعال' as const,
    createdBy: auth.currentUser?.uid || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'citizens', newUid), payload);
    if (usedAliasEmail) {
      await setDoc(doc(db, 'citizen_auth_aliases', aliasId), {
        id: aliasId,
        authEmail: usedAliasEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(doc(db, 'citizen_auth_aliases', aliasId)).catch(() => undefined);
    }
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    if (rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied')) {
      throw new Error('ADMIN_UNAUTHORIZED');
    }
    handleFirestoreError(error, OperationType.CREATE, `citizens/${newUid}`);
  }

  let linkedRequests = 0;
  try {
    linkedRequests = await linkMatchingRequestsForPhone(normalizedPhone, newUid);
  } catch {
    linkedRequests = 0;
  }

  return {
    citizen: {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    linkedRequests,
  };
}

export async function updateCitizenAdmin(
  uid: string,
  updates: Partial<{
    phone: string;
    fullName: string;
    motherName: string;
    address: string;
    occupation: string;
    education: string;
    notes: string;
    status: 'فعال' | 'موقوف';
  }>,
): Promise<void> {
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.phone === 'string') {
    const p = normalizePhone(updates.phone);
    if (!isValidPhone(p)) throw new Error('INVALID_PHONE');
    cleanUpdates.phone = p;
  }
  if (typeof updates.fullName === 'string') {
    cleanUpdates.fullName = updates.fullName.trim().slice(0, 150);
  }
  if (typeof updates.motherName === 'string') {
    cleanUpdates.motherName = updates.motherName.trim().slice(0, 150);
  }
  if (typeof updates.address === 'string') {
    cleanUpdates.address = updates.address.trim().slice(0, 300);
  }
  if (typeof updates.occupation === 'string') {
    cleanUpdates.occupation = updates.occupation.trim().slice(0, 120);
  }
  if (typeof updates.education === 'string') {
    cleanUpdates.education = updates.education.trim().slice(0, 120);
  }
  if (typeof updates.notes === 'string') {
    cleanUpdates.notes = updates.notes.trim().slice(0, 1000);
  }
  if (updates.status === 'فعال' || updates.status === 'موقوف') {
    cleanUpdates.status = updates.status;
  }

  // Sync Firebase Auth disabled state if Cloud Functions are deployed
  try {
    const fn = httpsCallable(functions, 'updateCitizenAccount');
    await fn({ uid, ...updates });
    return;
  } catch {
    // Fall back to direct Firestore update (Firestore Rules already enforce status == 'فعال')
  }

  try {
    await updateDoc(doc(db, 'citizens', uid), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `citizens/${uid}`);
  }
}

export async function resetCitizenPasswordAdmin(
  uid: string,
  newPassword: string,
): Promise<{ newUid: string; citizen?: CitizenProfile }> {
  if (newPassword.length < 6 || newPassword.length > 64) {
    throw new Error('PASSWORD_TOO_SHORT');
  }
  try {
    const fn = httpsCallable<{ uid: string; newPassword: string }, { ok: boolean }>(
      functions,
      'resetCitizenPassword',
    );
    const res = await fn({ uid, newPassword });
    if (res.data?.ok) {
      return { newUid: uid };
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'functions/permission-denied') {
      throw new Error('ADMIN_UNAUTHORIZED');
    }
    // Cloud Functions unavailable or not deployed -> seamlessly re-issue citizen Auth account & migrate profile
  }

  const oldRef = doc(db, 'citizens', uid);
  let oldSnap;
  try {
    oldSnap = await getDoc(oldRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `citizens/${uid}`);
  }
  if (!oldSnap.exists()) {
    throw new Error('CITIZEN_NOT_FOUND');
  }

  const oldProfile = mapCitizenDoc(uid, oldSnap.data() as Record<string, unknown>);
  const aliasId = await computeCitizenAuthAliasId(oldProfile.phone);
  const aliasEmail = buildAnonymizedCitizenAliasEmail(aliasId);

  let newUid = '';
  try {
    newUid = await runWithSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, aliasEmail, newPassword);
      return cred.user.uid;
    });
  } catch (err: unknown) {
    throw mapFirebaseAuthError(err);
  }

  const newPayload: Record<string, unknown> = {
    uid: newUid,
    phone: oldProfile.phone,
    fullName: oldProfile.fullName,
    motherName: oldProfile.motherName,
    address: oldProfile.address,
    occupation: oldProfile.occupation,
    education: oldProfile.education,
    notes: oldProfile.notes,
    status: oldProfile.status,
    createdBy: oldProfile.createdBy || auth.currentUser?.uid || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (oldProfile.supportersForm) {
    newPayload.supportersForm = oldProfile.supportersForm;
  }
  if (oldProfile.notificationsEnabled) {
    newPayload.notificationsEnabled = true;
    if (oldProfile.notificationsOptInAt) {
      newPayload.notificationsOptInAt = oldProfile.notificationsOptInAt;
    }
  }
  if (oldProfile.photoUrl) {
    const cleanOldPhoto = sanitizeCitizenPhotoUrl(oldProfile.photoUrl);
    if (cleanOldPhoto) {
      newPayload.photoUrl = cleanOldPhoto;
    }
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'citizens', newUid), newPayload);
  batch.set(doc(db, 'citizen_auth_aliases', aliasId), {
    id: aliasId,
    authEmail: aliasEmail,
    updatedAt: serverTimestamp(),
  });
  batch.delete(oldRef);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `citizens/${newUid}`);
  }

  // Re-link citizen requests & registrations from oldUid to newUid (best-effort)
  try {
    const reqsSnap = await getDocs(
      query(collection(db, 'requests'), where('citizenUid', '==', uid), limit(200)),
    );
    if (!reqsSnap.empty) {
      const linkBatch = writeBatch(db);
      reqsSnap.docs.forEach((d) => {
        linkBatch.update(d.ref, {
          citizenUid: newUid,
          updatedAt: serverTimestamp(),
        });
      });
      await linkBatch.commit();
    }
    await linkMatchingRequestsForPhone(oldProfile.phone, newUid).catch(() => 0);

    const regsSnap = await getDocs(
      query(collection(db, 'citizen_registrations'), where('citizenUid', '==', uid), limit(50)),
    );
    if (!regsSnap.empty) {
      const regBatch = writeBatch(db);
      regsSnap.docs.forEach((d) => {
        regBatch.update(d.ref, {
          citizenUid: newUid,
          updatedAt: serverTimestamp(),
        });
      });
      await regBatch.commit();
    }
  } catch {
    // Non-fatal if background request re-linking fails
  }

  return {
    newUid,
    citizen: {
      ...oldProfile,
      uid: newUid,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function deleteCitizenAdmin(uid: string): Promise<void> {
  try {
    const fn = httpsCallable<{ uid: string }, { ok: boolean }>(
      functions,
      'deleteCitizenAccount',
    );
    await fn({ uid });
  } catch {
    // Cloud Function optional; delete Firestore citizen record directly below
  }

  try {
    await deleteDoc(doc(db, 'citizens', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `citizens/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Citizen Self-Registration Requests & Status Tracker
// ---------------------------------------------------------------------------

function generateRegistrationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `REG-${suffix}`;
}

export async function submitCitizenRegistrationRequest(input: {
  fullName: string;
  motherName?: string;
  phone: string;
  address?: string;
  occupation?: string;
  education?: string;
  notes?: string;
}): Promise<{
  alreadyExists: boolean;
  tracker: CitizenRegistrationTrackerResult;
}> {
  if (!isValidPhone(input.phone)) {
    throw new Error('INVALID_PHONE');
  }
  const cleanName = input.fullName.trim().slice(0, 150);
  if (cleanName.length < 2) {
    throw new Error('INVALID_CITIZEN_DATA');
  }
  const normalizedPhone = formatDisplayPhone(input.phone)
    .replace(/[^0-9+]/g, '')
    .slice(0, 24);
  if (!isValidPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }

  const trackerId = await computeCitizenRegistrationTrackerId(normalizedPhone);
  const trackerRef = doc(db, 'citizen_registration_trackers', trackerId);

  try {
    const existingTracker = await getDoc(trackerRef);
    if (existingTracker.exists()) {
      const d = existingTracker.data();
      const statusVal = String(d.status || 'قيد المراجعة');
      const status: CitizenRegistrationStatus =
        statusVal === 'تم التسجيل' || statusVal === 'مرفوض'
          ? statusVal
          : 'قيد المراجعة';
      return {
        alreadyExists: true,
        tracker: {
          regId: String(d.regId || ''),
          regCode: String(d.regCode || ''),
          status,
          adminNotes: String(d.adminNotes || ''),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        },
      };
    }
  } catch {
    // Proceed cleanly
  }

  const regId = sanitizeId(
    `reg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'reg',
  );
  const regCode = generateRegistrationCode();
  const batch = writeBatch(db);

  batch.set(doc(db, 'citizen_registrations', regId), {
    id: regId,
    regCode,
    fullName: cleanName,
    motherName: (input.motherName || '').trim().slice(0, 150),
    phone: normalizedPhone,
    address: (input.address || '').trim().slice(0, 300),
    occupation: (input.occupation || '').trim().slice(0, 120),
    education: (input.education || '').trim().slice(0, 120),
    notes: (input.notes || '').trim().slice(0, 1000),
    status: 'قيد المراجعة' as const,
    adminNotes: '',
    citizenUid: null,
    trackerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(trackerRef, {
    regId,
    regCode,
    status: 'قيد المراجعة' as const,
    adminNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `citizen_registrations/${regId}`);
  }

  const nowIso = new Date().toISOString();
  return {
    alreadyExists: false,
    tracker: {
      regId,
      regCode,
      status: 'قيد المراجعة',
      adminNotes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  };
}

export async function lookupCitizenRegistrationStatus(
  phone: string,
): Promise<CitizenRegistrationTrackerResult | null> {
  if (!isValidPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }
  const trackerId = await computeCitizenRegistrationTrackerId(phone);
  const path = `citizen_registration_trackers/${trackerId}`;
  try {
    const snap = await getDoc(doc(db, 'citizen_registration_trackers', trackerId));
    if (!snap.exists()) return null;
    const d = snap.data();
    const statusVal = String(d.status || 'قيد المراجعة');
    const status: CitizenRegistrationStatus =
      statusVal === 'تم التسجيل' || statusVal === 'مرفوض'
        ? statusVal
        : 'قيد المراجعة';
    return {
      regId: String(d.regId || ''),
      regCode: String(d.regCode || ''),
      status,
      adminNotes: String(d.adminNotes || ''),
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listCitizenRegistrationsAdmin(): Promise<
  CitizenRegistrationRequest[]
> {
  const path = 'citizen_registrations';
  try {
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const statusVal = String(data.status || 'قيد المراجعة');
      const status: CitizenRegistrationStatus =
        statusVal === 'تم التسجيل' || statusVal === 'مرفوض'
          ? statusVal
          : 'قيد المراجعة';
      return {
        id: d.id,
        regCode: String(data.regCode || ''),
        fullName: String(data.fullName || ''),
        motherName: String(data.motherName || ''),
        phone: String(data.phone || ''),
        address: String(data.address || ''),
        occupation: String(data.occupation || ''),
        education: String(data.education || ''),
        notes: String(data.notes || ''),
        status,
        adminNotes: String(data.adminNotes || ''),
        citizenUid: data.citizenUid ? String(data.citizenUid) : null,
        trackerId: String(data.trackerId || ''),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function approveCitizenRegistrationAdmin(
  reg: CitizenRegistrationRequest,
  password: string,
  adminNotes = 'تم إنشاء حساب المواطن وإرسال بيانات الدخول.',
): Promise<{ citizen: CitizenProfile; linkedRequests: number }> {
  const result = await createCitizenAdmin({
    phone: reg.phone,
    fullName: reg.fullName,
    motherName: reg.motherName,
    address: reg.address,
    occupation: reg.occupation,
    education: reg.education,
    notes: reg.notes,
    password,
  });

  const cleanAdminNotes = adminNotes.trim().slice(0, 1000);
  const batch = writeBatch(db);
  batch.update(doc(db, 'citizen_registrations', reg.id), {
    status: 'تم التسجيل',
    adminNotes: cleanAdminNotes,
    citizenUid: result.citizen.uid,
    updatedAt: serverTimestamp(),
  });
  if (reg.trackerId) {
    batch.update(doc(db, 'citizen_registration_trackers', reg.trackerId), {
      status: 'تم التسجيل',
      adminNotes: cleanAdminNotes,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `citizen_registrations/${reg.id}`,
    );
  }

  return result;
}

export async function updateCitizenRegistrationStatusAdmin(
  reg: CitizenRegistrationRequest,
  status: CitizenRegistrationStatus,
  adminNotes = '',
): Promise<void> {
  const cleanAdminNotes = adminNotes.trim().slice(0, 1000);
  const batch = writeBatch(db);
  batch.update(doc(db, 'citizen_registrations', reg.id), {
    status,
    adminNotes: cleanAdminNotes,
    updatedAt: serverTimestamp(),
  });
  if (reg.trackerId) {
    batch.update(doc(db, 'citizen_registration_trackers', reg.trackerId), {
      status,
      adminNotes: cleanAdminNotes,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `citizen_registrations/${reg.id}`,
    );
  }
}

export async function deleteCitizenRegistrationAdmin(
  reg: CitizenRegistrationRequest,
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'citizen_registrations', reg.id));
  if (reg.trackerId) {
    batch.delete(doc(db, 'citizen_registration_trackers', reg.trackerId));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `citizen_registrations/${reg.id}`,
    );
  }
}

// ---------------------------------------------------------------------------
// News & Sections CRUD
// ---------------------------------------------------------------------------

export async function listAllNewsAdmin(): Promise<NewsItem[]> {
  const path = 'news';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    if (snap.empty) return DEFAULT_NEWS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          body: String(data.body || ''),
          date: String(data.date || ''),
          image: String(data.image || ''),
          ticker: Boolean(data.ticker),
          published: Boolean(data.published),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewsAdmin(
  item: Omit<NewsItem, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const id = sanitizeId(item.id, 'news');
  const path = `news/${id}`;
  try {
    const ref = doc(db, 'news', id);
    const existing = await getDoc(ref);
    if (isNew || !existing.exists()) {
      await setDoc(ref, {
        id,
        title: item.title.trim().slice(0, 200),
        body: item.body.trim().slice(0, 5000),
        date: item.date || new Date().toISOString().slice(0, 10),
        image: item.image.trim().slice(0, 1000),
        ticker: Boolean(item.ticker),
        published: Boolean(item.published),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: item.title.trim().slice(0, 200),
        body: item.body.trim().slice(0, 5000),
        date: item.date || new Date().toISOString().slice(0, 10),
        image: item.image.trim().slice(0, 1000),
        ticker: Boolean(item.ticker),
        published: Boolean(item.published),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteNewsAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'news', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `news/${id}`);
  }
}

export async function listAllSectionsAdmin(): Promise<PortalSection[]> {
  const path = 'sections';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    if (snap.empty) return DEFAULT_SECTIONS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          items: Array.isArray(data.items) ? data.items.map(String) : [],
          order: Number(data.order ?? 1),
          published: Boolean(data.published),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSectionAdmin(
  section: Omit<PortalSection, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const id = sanitizeId(section.id, 'section');
  const path = `sections/${id}`;
  const cleanItems = section.items
    .map((x) => x.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 20);

  try {
    const ref = doc(db, 'sections', id);
    const existing = await getDoc(ref);
    if (isNew || !existing.exists()) {
      await setDoc(ref, {
        id,
        title: section.title.trim().slice(0, 150),
        description: section.description.trim().slice(0, 1000),
        items: cleanItems,
        order: Number(section.order || 1),
        published: Boolean(section.published),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: section.title.trim().slice(0, 150),
        description: section.description.trim().slice(0, 1000),
        items: cleanItems,
        order: Number(section.order || 1),
        published: Boolean(section.published),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteSectionAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sections', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sections/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Portal Settings & Stat Widgets Management
// ---------------------------------------------------------------------------

function normalizeStatsConfig(raw: unknown): DashboardStatsConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    showTotalRequests:
      typeof obj.showTotalRequests === 'boolean'
        ? obj.showTotalRequests
        : DEFAULT_STATS_CONFIG.showTotalRequests,
    showPendingRequests:
      typeof obj.showPendingRequests === 'boolean'
        ? obj.showPendingRequests
        : DEFAULT_STATS_CONFIG.showPendingRequests,
    showApprovedRequests:
      typeof obj.showApprovedRequests === 'boolean'
        ? obj.showApprovedRequests
        : DEFAULT_STATS_CONFIG.showApprovedRequests,
    showRejectedRequests:
      typeof obj.showRejectedRequests === 'boolean'
        ? obj.showRejectedRequests
        : DEFAULT_STATS_CONFIG.showRejectedRequests,
    showActiveCitizens:
      typeof obj.showActiveCitizens === 'boolean'
        ? obj.showActiveCitizens
        : DEFAULT_STATS_CONFIG.showActiveCitizens,
    showSuspendedCitizens:
      typeof obj.showSuspendedCitizens === 'boolean'
        ? obj.showSuspendedCitizens
        : DEFAULT_STATS_CONFIG.showSuspendedCitizens,
    showSupportersForms:
      typeof obj.showSupportersForms === 'boolean'
        ? obj.showSupportersForms
        : DEFAULT_STATS_CONFIG.showSupportersForms,
    showActiveServices:
      typeof obj.showActiveServices === 'boolean'
        ? obj.showActiveServices
        : DEFAULT_STATS_CONFIG.showActiveServices,
    showNewsAndSections:
      typeof obj.showNewsAndSections === 'boolean'
        ? obj.showNewsAndSections
        : DEFAULT_STATS_CONFIG.showNewsAndSections,
  };
}

export async function loadIntegrationSettingsAdmin(): Promise<PortalSettingsIntegration> {
  const pub = await loadPublicSettings();
  try {
    const snap = await getDoc(doc(db, 'portal_settings', 'integration'));
    if (!snap.exists()) {
      return { ...pub, sheetsEndpointUrl: '', statsConfig: DEFAULT_STATS_CONFIG };
    }
    const d = snap.data();
    return {
      ...pub,
      sheetsInquiryEnabled:
        typeof d.sheetsInquiryEnabled === 'boolean'
          ? d.sheetsInquiryEnabled
          : pub.sheetsInquiryEnabled,
      sheetsEndpointUrl: String(d.sheetsEndpointUrl || ''),
      statsConfig: normalizeStatsConfig(d.statsConfig),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      'portal_settings/integration',
    );
  }
}

export async function savePortalSettingsAdmin(
  settings: PortalSettingsIntegration,
): Promise<void> {
  const batch = writeBatch(db);
  const cleanPrefix =
    settings.requestPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'SQ';
  const cleanHomeCount = Number.isFinite(Number(settings.servicesHomeCount))
    ? Math.min(24, Math.max(1, Math.round(Number(settings.servicesHomeCount))))
    : 3;
  const cleanStatsConfig = normalizeStatsConfig(settings.statsConfig);

  const sharedPublic = {
    title: settings.title.trim().slice(0, 150),
    subtitle: settings.subtitle.trim().slice(0, 200),
    regionLabel: settings.regionLabel.trim().slice(0, 120),
    heroEyebrow: settings.heroEyebrow.trim().slice(0, 120),
    heroDescription: settings.heroDescription.trim().slice(0, 500),
    servicesKicker:
      settings.servicesKicker.trim().slice(0, 120) ||
      DEFAULT_PUBLIC_SETTINGS.servicesKicker,
    servicesHeading:
      settings.servicesHeading.trim().slice(0, 150) ||
      DEFAULT_PUBLIC_SETTINGS.servicesHeading,
    servicesDescription:
      settings.servicesDescription.trim().slice(0, 500) ||
      DEFAULT_PUBLIC_SETTINGS.servicesDescription,
    servicesHomeCount: cleanHomeCount,
    requestPrefix: cleanPrefix,
    sheetsInquiryEnabled: Boolean(settings.sheetsInquiryEnabled),
    logoUrl: sanitizeLogoUrl(settings.logoUrl || ''),
    chantEnabled:
      typeof settings.chantEnabled === 'boolean' ? settings.chantEnabled : true,
    chantButtonLabel:
      (settings.chantButtonLabel || '').trim().slice(0, 80) ||
      DEFAULT_PUBLIC_SETTINGS.chantButtonLabel,
    chantTitle:
      (settings.chantTitle || '').trim().slice(0, 160) ||
      DEFAULT_PUBLIC_SETTINGS.chantTitle,
    chantSubtitle:
      (settings.chantSubtitle || '').trim().slice(0, 300) ||
      DEFAULT_PUBLIC_SETTINGS.chantSubtitle,
    chantAudioUrl: sanitizeChantAudioUrl(settings.chantAudioUrl || ''),
    chantHasStoredAudio: Boolean(settings.chantHasStoredAudio),
    chantAudioMime: String(settings.chantAudioMime || '').trim().slice(0, 100),
    chantChunkCount: Number.isFinite(Number(settings.chantChunkCount))
      ? Math.max(0, Math.min(30, Math.round(Number(settings.chantChunkCount))))
      : 0,
    chantAudioVersion: Number.isFinite(Number(settings.chantAudioVersion))
      ? Math.max(1, Math.round(Number(settings.chantAudioVersion)))
      : 1,
    chantPopMastering:
      typeof settings.chantPopMastering === 'boolean'
        ? settings.chantPopMastering
        : true,
    ...(settings.vapidPublicKey ? { vapidPublicKey: settings.vapidPublicKey.trim().slice(0, 200) } : {}),
  };

  if (!sharedPublic.vapidPublicKey) {
    try {
      const existingPubSnap = await getDoc(doc(db, 'portal_settings', 'public'));
      const existingVapid = String(existingPubSnap.data()?.vapidPublicKey || '').trim();
      if (existingVapid) {
        sharedPublic.vapidPublicKey = existingVapid.slice(0, 200);
      }
    } catch {
      // Non-fatal
    }
  }

  batch.set(doc(db, 'portal_settings', 'public'), {
    ...sharedPublic,
    sheetsEndpointUrl: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'portal_settings', 'integration'), {
    ...sharedPublic,
    sheetsEndpointUrl: settings.sheetsEndpointUrl.trim().slice(0, 500),
    statsConfig: cleanStatsConfig,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portal_settings');
  }
}

export async function listStatWidgetsAdmin(): Promise<StatWidget[]> {
  const path = 'stat_widgets';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    if (snap.empty) return DEFAULT_STAT_WIDGETS;
    return snap.docs
      .map((d) => {
        const data = d.data();
        const sourceType: StatWidgetSourceType =
          data.sourceType === 'pinned_sheet_count'
            ? 'pinned_sheet_count'
            : 'google_sheet_count';
        const countMode: StatWidgetCountMode =
          data.countMode === 'without_shortage' || data.countMode === 'with_shortage'
            ? data.countMode
            : 'all_rows';
        const accent: StatWidgetAccent =
          data.accent === 'gold' ||
          data.accent === 'amber' ||
          data.accent === 'crimson'
            ? data.accent
            : 'emerald';
        return {
          id: d.id,
          title: String(data.title || ''),
          subtitle: String(data.subtitle || ''),
          sourceType,
          spreadsheetId: String(data.spreadsheetId || ''),
          sheetName: String(data.sheetName || ''),
          countMode,
          shortageColumn: String(data.shortageColumn || 'النقوصات'),
          accent,
          active: Boolean(data.active),
          order: Number(data.order ?? 1),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStatWidgetAdmin(
  widget: Omit<StatWidget, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const id = sanitizeId(widget.id || widget.title, 'stat');
  const path = `stat_widgets/${id}`;
  const cleanTitle = widget.title.trim().slice(0, 160);
  if (cleanTitle.length < 2) {
    throw new Error('INVALID_STAT_TITLE');
  }

  const cleanSpreadsheetId = extractSpreadsheetId(widget.spreadsheetId || '').slice(
    0,
    128,
  );
  const payload = {
    title: cleanTitle,
    subtitle: (widget.subtitle || '').trim().slice(0, 200),
    sourceType: widget.sourceType,
    spreadsheetId: cleanSpreadsheetId,
    sheetName: (widget.sheetName || '').trim().slice(0, 120),
    countMode: widget.countMode,
    shortageColumn: (widget.shortageColumn || 'النقوصات').trim().slice(0, 120),
    accent: widget.accent,
    active: Boolean(widget.active),
    order: Number(widget.order || 1),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'stat_widgets', id);
    const existing = await getDoc(ref);
    if (isNew || !existing.exists()) {
      await setDoc(ref, {
        id,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteStatWidgetAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stat_widgets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stat_widgets/${id}`);
  }
}

export async function listAdminsAdmin(): Promise<AdminProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((d) => mapAdminDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function createAdminAccountOwner(input: {
  fullName: string;
  email: string;
  password: string;
  role: AdminRole;
  roleLabel?: string;
  permissions?: AdminPermission[];
  assignedAreas?: string[];
}): Promise<AdminProfile> {
  const cleanName = normalizeAdminName(input.fullName, 'مشرف');
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('INVALID_EMAIL');
  }
  if (input.password.length < 6 || input.password.length > 64) {
    throw new Error('PASSWORD_TOO_SHORT');
  }

  let newUid = '';
  try {
    newUid = await runWithSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(
        secAuth,
        cleanEmail,
        input.password,
      );
      return cred.user.uid;
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error('ADMIN_EMAIL_EXISTS');
    }
    throw mapFirebaseAuthError(err);
  }

  const cleanRoleLabel = String(input.roleLabel || '').trim().slice(0, 80);
  const cleanPermissions =
    input.role === 'super_admin'
      ? [...ALL_ADMIN_PERMISSIONS]
      : normalizePermissions(input.permissions) || ['stats', 'requests'];
  const cleanAreas = normalizeAssignedAreas(input.assignedAreas) || [];

  const payload: Record<string, unknown> = {
    uid: newUid,
    email: cleanEmail,
    fullName: cleanName,
    role: input.role,
    permissions: cleanPermissions,
    assignedAreas: cleanAreas,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanRoleLabel) {
    payload.roleLabel = cleanRoleLabel;
  }

  try {
    await setDoc(doc(db, 'admins', newUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${newUid}`);
  }

  return {
    uid: newUid,
    email: cleanEmail,
    fullName: cleanName,
    role: input.role,
    roleLabel: cleanRoleLabel || undefined,
    permissions: cleanPermissions,
    assignedAreas: cleanAreas,
    active: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function updateAdminAccessOwner(
  targetAdmin: AdminProfile,
  updates: {
    fullName: string;
    role: AdminRole;
    roleLabel?: string;
    permissions: AdminPermission[];
    assignedAreas: string[];
    active: boolean;
  },
): Promise<AdminProfile> {
  const cleanName = normalizeAdminName(updates.fullName, targetAdmin.fullName || 'مشرف');
  const cleanRoleLabel = String(updates.roleLabel || '').trim().slice(0, 80);
  const cleanPermissions =
    updates.role === 'super_admin'
      ? [...ALL_ADMIN_PERMISSIONS]
      : normalizePermissions(updates.permissions) || [];
  const cleanAreas = normalizeAssignedAreas(updates.assignedAreas) || [];

  const payload: Record<string, unknown> = {
    uid: targetAdmin.uid,
    email: targetAdmin.email,
    fullName: cleanName,
    role: updates.role,
    roleLabel: cleanRoleLabel,
    permissions: cleanPermissions,
    assignedAreas: cleanAreas,
    active: updates.active,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'admins', targetAdmin.uid), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `admins/${targetAdmin.uid}`,
    );
  }

  return {
    ...targetAdmin,
    fullName: cleanName,
    role: updates.role,
    roleLabel: cleanRoleLabel || undefined,
    permissions: cleanPermissions,
    assignedAreas: cleanAreas,
    active: updates.active,
    updatedAt: new Date().toISOString(),
  };
}

export async function toggleAdminStatusOwner(
  targetAdmin: AdminProfile,
  active: boolean,
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      uid: targetAdmin.uid,
      email: targetAdmin.email,
      fullName: targetAdmin.fullName,
      role: targetAdmin.role,
      active,
      updatedAt: serverTimestamp(),
    };
    if (targetAdmin.roleLabel) payload.roleLabel = targetAdmin.roleLabel;
    if (targetAdmin.permissions) payload.permissions = targetAdmin.permissions;
    if (targetAdmin.assignedAreas) payload.assignedAreas = targetAdmin.assignedAreas;
    await updateDoc(doc(db, 'admins', targetAdmin.uid), payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `admins/${targetAdmin.uid}`,
    );
  }
}

export function getCurrentAdminHasPasswordProvider(): boolean {
  const user = auth.currentUser;
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export async function updateOwnAdminCredentials(input: {
  fullName: string;
  currentPassword?: string;
  newPassword?: string;
}): Promise<{
  fullName: string;
  passwordUpdated: boolean;
  passwordLinked: boolean;
}> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('ADMIN_NOT_SIGNED_IN');
  }

  const cleanName = String(input.fullName || '').trim().slice(0, 120);
  if (cleanName.length < 2) {
    throw new Error('INVALID_ADMIN_NAME');
  }

  const newPass = String(input.newPassword || '').trim();
  const currentPass = String(input.currentPassword || '').trim();

  if (newPass && (newPass.length < 6 || newPass.length > 64)) {
    throw new Error('PASSWORD_TOO_SHORT');
  }

  let passwordUpdated = false;
  let passwordLinked = false;

  if (newPass) {
    const email = user.email || '';
    const hasPasswordProvider = user.providerData.some(
      (p) => p.providerId === 'password',
    );

    if (hasPasswordProvider) {
      if (currentPass && email) {
        try {
          await reauthenticateWithCredential(
            user,
            EmailAuthProvider.credential(email, currentPass),
          );
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code || '';
          if (
            code === 'auth/wrong-password' ||
            code === 'auth/invalid-credential' ||
            code === 'auth/invalid-login-credentials'
          ) {
            throw new Error('WRONG_CURRENT_PASSWORD');
          }
          throw mapFirebaseAuthError(err);
        }
      }
      try {
        await updatePassword(user, newPass);
        passwordUpdated = true;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/requires-recent-login') {
          throw new Error('RECENT_LOGIN_REQUIRED');
        }
        throw mapFirebaseAuthError(err);
      }
    } else if (email) {
      const cred = EmailAuthProvider.credential(email, newPass);
      try {
        await linkWithCredential(user, cred);
        passwordUpdated = true;
        passwordLinked = true;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/requires-recent-login') {
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await reauthenticateWithPopup(user, provider);
          await linkWithCredential(user, cred);
          passwordUpdated = true;
          passwordLinked = true;
        } else if (code === 'auth/provider-already-linked') {
          await updatePassword(user, newPass);
          passwordUpdated = true;
        } else {
          throw mapFirebaseAuthError(err);
        }
      }
    }
  }

  try {
    await updateProfile(user, { displayName: cleanName });
  } catch {
    // Non-fatal if displayName sync on Auth fails while Firestore succeeds
  }

  const adminRef = doc(db, 'admins', user.uid);
  try {
    const existing = await getDoc(adminRef);
    if (existing.exists()) {
      await updateDoc(adminRef, {
        fullName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } else if (
      user.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL &&
      user.emailVerified
    ) {
      await setDoc(adminRef, {
        uid: user.uid,
        email: user.email,
        fullName: cleanName,
        role: 'super_admin',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      throw new Error('ADMIN_NOT_AUTHORIZED');
    }
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'ADMIN_NOT_AUTHORIZED'
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `admins/${user.uid}`);
  }

  return { fullName: cleanName, passwordUpdated, passwordLinked };
}

// ---------------------------------------------------------------------------
// Admin Inquiries & Firebase Inquiry Records CRUD
// ---------------------------------------------------------------------------

export async function listAllInquiriesAdmin(): Promise<PortalInquiry[]> {
  const path = 'inquiries';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    if (snap.empty) return [];
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          type: (data.type as InquiryType) || 'sheets_phone',
          iconName: String(data.iconName || 'Search'),
          spreadsheetId: data.spreadsheetId ? String(data.spreadsheetId) : '',
          sheetName: data.sheetName ? String(data.sheetName) : '',
          shortageColumn: data.shortageColumn ? String(data.shortageColumn) : '',
          appsScriptUrl: data.appsScriptUrl ? String(data.appsScriptUrl) : '',
          active: Boolean(data.active),
          order: Number(data.order ?? 99),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      })
      .sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveInquiryAdmin(
  inquiry: Omit<PortalInquiry, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const id = sanitizeId(inquiry.id || inquiry.title, 'inq');
  const path = `inquiries/${id}`;
  const title = inquiry.title.trim().slice(0, 160);
  if (title.length < 2) {
    throw new Error('INVALID_INQUIRY_TITLE');
  }
  const rawSheetInput = (inquiry.spreadsheetId || '').trim();
  const urlMatch = rawSheetInput.match(
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,80})/,
  );
  const cleanSpreadsheetId = (urlMatch ? urlMatch[1] : rawSheetInput).slice(
    0,
    128,
  );

  const payload = {
    title,
    description: inquiry.description.trim().slice(0, 500),
    type: inquiry.type,
    iconName: (inquiry.iconName || 'Search').trim().slice(0, 40),
    spreadsheetId: cleanSpreadsheetId,
    sheetName: (inquiry.sheetName || '').trim().slice(0, 120),
    shortageColumn: (inquiry.shortageColumn || '').trim().slice(0, 120),
    appsScriptUrl: (inquiry.appsScriptUrl || '').trim().slice(0, 500),
    active: Boolean(inquiry.active),
    order: Number(inquiry.order || 1),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'inquiries', id), {
        id,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'inquiries', id), payload);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteInquiryAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'inquiries', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `inquiries/${id}`);
  }
}

export async function listInquiryRecordsAdmin(
  inquiryId: string,
): Promise<InquiryRecord[]> {
  const path = 'inquiry_records';
  try {
    const q = query(
      collection(db, path),
      where('inquiryId', '==', inquiryId),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        inquiryId: String(data.inquiryId || inquiryId),
        fullName: String(data.fullName || ''),
        phone: String(data.phone || ''),
        motherName: String(data.motherName || ''),
        address: String(data.address || ''),
        shortage: String(data.shortage || ''),
        education: data.education ? String(data.education) : '',
        maritalStatus: data.maritalStatus ? String(data.maritalStatus) : '',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveInquiryRecordAdmin(input: {
  inquiryId: string;
  fullName: string;
  phone: string;
  motherName: string;
  address: string;
  shortage: string;
  education?: string;
  maritalStatus?: string;
}): Promise<InquiryRecord> {
  const normalizedPhone = normalizePhone(input.phone);
  if (!isValidPhone(normalizedPhone)) {
    throw new Error('INVALID_PHONE');
  }
  const cleanName = input.fullName.trim().slice(0, 150);
  if (cleanName.length < 2) {
    throw new Error('INVALID_NAME');
  }
  const id = await computeInquiryRecordId(input.inquiryId, normalizedPhone);
  const ref = doc(db, 'inquiry_records', id);
  const existing = await getDoc(ref);
  const shared = {
    fullName: cleanName,
    phone: normalizedPhone.slice(0, 24),
    motherName: input.motherName.trim().slice(0, 150),
    address: input.address.trim().slice(0, 300),
    shortage: input.shortage.trim().slice(0, 1000),
    education: (input.education || '').trim().slice(0, 120),
    maritalStatus: (input.maritalStatus || '').trim().slice(0, 80),
    updatedAt: serverTimestamp(),
  };

  try {
    if (existing.exists()) {
      await updateDoc(ref, shared);
    } else {
      await setDoc(ref, {
        id,
        inquiryId: sanitizeId(input.inquiryId, 'inq'),
        ...shared,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existing.exists() ? OperationType.UPDATE : OperationType.CREATE,
      `inquiry_records/${id}`,
    );
  }

  return {
    id,
    inquiryId: input.inquiryId,
    fullName: shared.fullName,
    phone: shared.phone,
    motherName: shared.motherName,
    address: shared.address,
    shortage: shared.shortage,
    education: shared.education,
    maritalStatus: shared.maritalStatus,
  };
}

export async function deleteInquiryRecordAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'inquiry_records', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `inquiry_records/${id}`);
  }
}

// ---------------------------------------------------------------------------
// Portal Chant Audio Chunk Storage (High-clarity stored audio up to 8 MB)
// ---------------------------------------------------------------------------

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const AUDIO_CHUNK_CHAR_LIMIT = 600000;

let cachedChantAudio: { version: number; url: string } | null = null;

function readBlobAsBase64(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('INVALID_AUDIO_DATA'));
        return;
      }
      const header = result.slice(0, commaIdx);
      const mimeMatch = header.match(/^data:([^;]+);base64$/i);
      const base64 = result.slice(commaIdx + 1);
      resolve({
        base64,
        mimeType: mimeMatch?.[1] || blob.type || 'audio/mpeg',
      });
    };
    reader.onerror = () => reject(new Error('AUDIO_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

export async function saveChantAudioFileAdmin(
  blobOrFile: Blob,
  preferredMime?: string,
  previousVersion = 1,
): Promise<{ mimeType: string; chunkCount: number; version: number }> {
  if (blobOrFile.size <= 0) {
    throw new Error('EMPTY_AUDIO_FILE');
  }
  if (blobOrFile.size > MAX_AUDIO_BYTES) {
    throw new Error('AUDIO_TOO_LARGE');
  }

  const { base64, mimeType: detectedMime } = await readBlobAsBase64(blobOrFile);
  const mimeType = (preferredMime || detectedMime || 'audio/mpeg').trim().slice(0, 100);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += AUDIO_CHUNK_CHAR_LIMIT) {
    chunks.push(base64.slice(i, i + AUDIO_CHUNK_CHAR_LIMIT));
  }
  if (chunks.length === 0 || chunks.length > 30) {
    throw new Error('AUDIO_TOO_LARGE');
  }

  const version = Math.max(1, Math.round(previousVersion || 1) + 1);
  const path = 'portal_audio_chunks';
  try {
    const existingSnap = await getDocs(
      query(collection(db, path), where('mediaKey', '==', 'chant_audio'), limit(30)),
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));

    // Write in batches of 5 chunks to stay comfortably below Firestore 10 MiB payload cap
    for (let start = 0; start < chunks.length; start += 5) {
      const batch = writeBatch(db);
      const slice = chunks.slice(start, start + 5);
      slice.forEach((chunkData, offset) => {
        const index = start + offset;
        const chunkId = `chant_${index}`;
        const ref = doc(db, path, chunkId);
        if (existingIds.has(chunkId)) {
          batch.update(ref, {
            index,
            totalChunks: chunks.length,
            mimeType,
            data: chunkData,
            version,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            id: chunkId,
            mediaKey: 'chant_audio',
            index,
            totalChunks: chunks.length,
            mimeType,
            data: chunkData,
            version,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
      await batch.commit();
    }

    // Remove any leftover chunks from an earlier longer recording
    const targetIds = new Set(chunks.map((_, idx) => `chant_${idx}`));
    const staleDocs = existingSnap.docs.filter((d) => !targetIds.has(d.id));
    if (staleDocs.length > 0) {
      const delBatch = writeBatch(db);
      staleDocs.forEach((d) => delBatch.delete(d.ref));
      await delBatch.commit();
    }

    if (cachedChantAudio?.url) {
      URL.revokeObjectURL(cachedChantAudio.url);
      cachedChantAudio = null;
    }

    return {
      mimeType,
      chunkCount: chunks.length,
      version,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearChantAudioAdmin(): Promise<void> {
  const path = 'portal_audio_chunks';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('mediaKey', '==', 'chant_audio'), limit(30)),
    );
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    if (cachedChantAudio?.url) {
      URL.revokeObjectURL(cachedChantAudio.url);
      cachedChantAudio = null;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPublicChantAudioBlobUrl(
  expectedVersion: number,
  fallbackMime = 'audio/mpeg',
): Promise<string> {
  if (cachedChantAudio && cachedChantAudio.version === expectedVersion) {
    return cachedChantAudio.url;
  }

  const path = 'portal_audio_chunks';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('mediaKey', '==', 'chant_audio'), limit(30)),
    );
    if (snap.empty) {
      throw new Error('CHANT_AUDIO_NOT_FOUND');
    }

    const sorted = snap.docs
      .map((d) => d.data())
      .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));

    const mimeType = String(sorted[0]?.mimeType || fallbackMime || 'audio/mpeg');
    const fullBase64 = sorted.map((item) => String(item.data || '')).join('');
    if (!fullBase64) {
      throw new Error('CHANT_AUDIO_EMPTY');
    }

    const binaryStr = atob(fullBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i += 1) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const blob = new Blob([bytes], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    if (cachedChantAudio?.url) {
      URL.revokeObjectURL(cachedChantAudio.url);
    }
    cachedChantAudio = { version: expectedVersion, url: objectUrl };
    return objectUrl;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Citizen Official Notifications & Background Web Push Subscriptions
// ---------------------------------------------------------------------------

export const NOTIFICATION_CATEGORIES: Record<
  NotificationCategory,
  { label: string; badgeText: string }
> = {
  appointments: { label: 'التعيينات والوظائف', badgeText: 'تعيينات' },
  new_registration: { label: 'تسجيل جديد', badgeText: 'تسجيل جديد' },
  land_plots: { label: 'قطع الأراضي والإسكان', badgeText: 'قطع أراضي' },
  general_services: { label: 'الخدمات والتقديمات', badgeText: 'خدمات عامة' },
  urgent: { label: 'بيان وإعلان هام', badgeText: 'تنبيه هام' },
};

function mapNotificationDoc(id: string, data: Record<string, unknown>): PortalNotification {
  const rawCat = String(data.category || 'general_services');
  const category: NotificationCategory =
    rawCat === 'appointments' ||
    rawCat === 'new_registration' ||
    rawCat === 'land_plots' ||
    rawCat === 'urgent'
      ? rawCat
      : 'general_services';

  return {
    id,
    title: String(data.title || ''),
    body: String(data.body || ''),
    category,
    imageUrl: sanitizeNotificationImageUrl(String(data.imageUrl || '')),
    targetMode: data.targetMode === 'citizen' ? 'citizen' : 'all',
    targetCitizenUid: String(data.targetCitizenUid || ''),
    targetCitizenName: String(data.targetCitizenName || ''),
    playSound: data.playSound !== false,
    createdBy: String(data.createdBy || ''),
    createdByName: String(data.createdByName || 'إدارة البوابة'),
    sentCount: Number(data.sentCount || 0),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function saveCitizenNotificationOptIn(citizenUid: string): Promise<string> {
  const optInAt = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'citizens', citizenUid), {
      notificationsEnabled: true,
      notificationsOptInAt: optInAt,
      updatedAt: serverTimestamp(),
    });
    return optInAt;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `citizens/${citizenUid}`);
  }
}

export async function upsertCitizenPushSubscription(input: {
  citizenUid: string;
  citizenName: string;
  citizenPhone: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<string> {
  const effectiveUid = auth.currentUser?.uid || input.citizenUid;
  const subId = await computePushSubscriptionId(effectiveUid, input.endpoint);
  const path = `citizen_push_subscriptions/${subId}`;
  const ref = doc(db, 'citizen_push_subscriptions', subId);
  const userAgent =
    typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 280) : '';

  const mutableFields = {
    citizenName: input.citizenName.trim().slice(0, 150),
    citizenPhone: input.citizenPhone.trim().slice(0, 24),
    endpoint: input.endpoint.trim().slice(0, 1500),
    p256dh: input.p256dh.trim().slice(0, 300),
    auth: input.auth.trim().slice(0, 100),
    userAgent,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, {
      id: subId,
      citizenUid: effectiveUid,
      ...mutableFields,
      createdAt: serverTimestamp(),
    });
    return subId;
  } catch (createError) {
    try {
      await updateDoc(ref, mutableFields);
      return subId;
    } catch (updateError) {
      handleFirestoreError(updateError || createError, OperationType.WRITE, path);
    }
  }
}

export function subscribeMyCitizenNotifications(
  uid: string,
  onUpdate: (items: PortalNotification[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const broadcastMap = new Map<string, PortalNotification>();
  const targetedMap = new Map<string, PortalNotification>();

  const emitMerged = () => {
    const merged = new Map<string, PortalNotification>();
    broadcastMap.forEach((v, k) => merged.set(k, v));
    targetedMap.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    onUpdate(list);
  };

  const qBroadcast = query(
    collection(db, 'portal_notifications'),
    where('targetMode', '==', 'all'),
    limit(60),
  );
  const qTargeted = query(
    collection(db, 'portal_notifications'),
    where('targetCitizenUid', '==', uid),
    limit(40),
  );

  const unsub1 = onSnapshot(
    qBroadcast,
    (snap) => {
      broadcastMap.clear();
      snap.docs.forEach((d) => {
        broadcastMap.set(d.id, mapNotificationDoc(d.id, d.data() as Record<string, unknown>));
      });
      emitMerged();
    },
    (err) => {
      if (onError) onError(err);
    },
  );

  const unsub2 = onSnapshot(
    qTargeted,
    (snap) => {
      targetedMap.clear();
      snap.docs.forEach((d) => {
        targetedMap.set(d.id, mapNotificationDoc(d.id, d.data() as Record<string, unknown>));
      });
      emitMerged();
    },
    (err) => {
      if (onError) onError(err);
    },
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function listNotificationsAdmin(): Promise<PortalNotification[]> {
  const path = 'portal_notifications';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(120)),
    );
    return snap.docs.map((d) =>
      mapNotificationDoc(d.id, d.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteNotificationAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'portal_notifications', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `portal_notifications/${id}`);
  }
}

export async function listCitizenPushSubscriptionsAdmin(): Promise<
  CitizenPushSubscription[]
> {
  const path = 'citizen_push_subscriptions';
  try {
    const snap = await getDocs(query(collection(db, path), limit(500)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        citizenUid: String(data.citizenUid || ''),
        citizenName: String(data.citizenName || ''),
        citizenPhone: String(data.citizenPhone || ''),
        endpoint: String(data.endpoint || ''),
        p256dh: String(data.p256dh || ''),
        auth: String(data.auth || ''),
        userAgent: String(data.userAgent || ''),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkPushDispatchServerStatusAdmin(): Promise<{
  ok: boolean;
  publicKey: string;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, publicKey: '', error: 'ADMIN_NOT_SIGNED_IN' };
  }
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/push-dispatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: 'ensure-vapid' }),
    });

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      publicKey?: string;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok || !data.publicKey) {
      return {
        ok: false,
        publicKey: '',
        error: data?.error || `HTTP_${res.status}`,
      };
    }

    // Belt-and-suspenders: ensure `portal_settings/public` carries the VAPID public key
    try {
      const pubRef = doc(db, 'portal_settings', 'public');
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && String(pubSnap.data()?.vapidPublicKey || '') !== data.publicKey) {
        await updateDoc(pubRef, {
          vapidPublicKey: data.publicKey.slice(0, 200),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal if server REST write already succeeded
    }

    return { ok: true, publicKey: data.publicKey };
  } catch {
    return { ok: false, publicKey: '', error: 'PUSH_ENDPOINT_UNREACHABLE' };
  }
}

export async function ensureServerVapidPublicKeyAdmin(): Promise<string> {
  const res = await checkPushDispatchServerStatusAdmin();
  return res.ok ? res.publicKey : '';
}

export async function sendPortalNotificationAdmin(input: {
  title: string;
  body: string;
  category: NotificationCategory;
  imageUrl?: string;
  targetMode: 'all' | 'citizen';
  targetCitizenUid?: string;
  targetCitizenName?: string;
  playSound: boolean;
  createdByName: string;
}): Promise<{
  notification: PortalNotification;
  deliveredCount: number;
  failedCount: number;
  targetDevices: number;
  pushWarning?: string;
  sampleErrors?: string[];
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('ADMIN_NOT_SIGNED_IN');

  const cleanTitle = input.title.trim().slice(0, 160);
  const cleanBody = input.body.trim().slice(0, 2000);
  if (cleanTitle.length < 2 || cleanBody.length < 2) {
    throw new Error('INVALID_NOTIFICATION_CONTENT');
  }

  const targetUid =
    input.targetMode === 'citizen' ? String(input.targetCitizenUid || '').trim() : '';
  if (input.targetMode === 'citizen' && !targetUid) {
    throw new Error('MISSING_TARGET_CITIZEN');
  }

  const notifId = sanitizeId(
    `notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'notif',
  );
  const safeImageUrl = sanitizeNotificationImageUrl(input.imageUrl || '');
  const createdByName = input.createdByName.trim().slice(0, 120) || 'إدارة البوابة';
  const targetCitizenName =
    input.targetMode === 'citizen'
      ? String(input.targetCitizenName || '').trim().slice(0, 150)
      : '';

  const docPayload = {
    id: notifId,
    title: cleanTitle,
    body: cleanBody,
    category: input.category,
    imageUrl: safeImageUrl,
    targetMode: input.targetMode,
    targetCitizenUid: targetUid,
    targetCitizenName,
    playSound: Boolean(input.playSound),
    createdBy: user.uid,
    createdByName,
    sentCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'portal_notifications', notifId), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `portal_notifications/${notifId}`);
  }

  // Gather subscribed citizen devices for background Web Push delivery
  let subscriptions: CitizenPushSubscription[] = [];
  try {
    if (input.targetMode === 'citizen') {
      const snap = await getDocs(
        query(
          collection(db, 'citizen_push_subscriptions'),
          where('citizenUid', '==', targetUid),
          limit(50),
        ),
      );
      subscriptions = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          citizenUid: String(data.citizenUid || ''),
          citizenName: String(data.citizenName || ''),
          citizenPhone: String(data.citizenPhone || ''),
          endpoint: String(data.endpoint || ''),
          p256dh: String(data.p256dh || ''),
          auth: String(data.auth || ''),
          userAgent: String(data.userAgent || ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
    } else {
      subscriptions = await listCitizenPushSubscriptionsAdmin();
    }
  } catch {
    subscriptions = [];
  }

  let deliveredCount = 0;
  let failedCount = 0;
  let pushWarning: string | undefined;
  let sampleErrors: string[] | undefined;

  if (subscriptions.length > 0) {
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/push-dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'dispatch',
          subscriptions: subscriptions.map((s) => ({
            id: s.id,
            endpoint: s.endpoint,
            keys: { p256dh: s.p256dh, auth: s.auth },
          })),
          payload: {
            notificationId: notifId,
            title: cleanTitle,
            body: cleanBody,
            category: input.category,
            categoryLabel: NOTIFICATION_CATEGORIES[input.category]?.badgeText || 'إشعار رسمي',
            image: safeImageUrl,
            url: '/?tab=notifications',
            sound: Boolean(input.playSound),
            timestamp: new Date().toISOString(),
          },
        }),
      });

      const dispatchData = (await res.json().catch(() => null)) as {
        ok?: boolean;
        sent?: number;
        failed?: number;
        expiredIds?: string[];
        sampleErrors?: string[];
        error?: string;
      } | null;

      if (res.ok && dispatchData?.ok) {
        deliveredCount = Number(dispatchData.sent || 0);
        failedCount = Number(dispatchData.failed || 0);
        if (Array.isArray(dispatchData.sampleErrors) && dispatchData.sampleErrors.length > 0) {
          sampleErrors = dispatchData.sampleErrors;
        }

        if (deliveredCount > 0) {
          await updateDoc(doc(db, 'portal_notifications', notifId), {
            sentCount: deliveredCount,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }

        const expired = Array.isArray(dispatchData.expiredIds)
          ? dispatchData.expiredIds
          : [];
        if (expired.length > 0) {
          await Promise.all(
            expired.map((subId) =>
              deleteDoc(doc(db, 'citizen_push_subscriptions', subId)).catch(() => undefined),
            ),
          );
        }

        if (failedCount > 0 && sampleErrors?.length) {
          pushWarning = sampleErrors[0];
        }
      } else {
        pushWarning = dispatchData?.error || `HTTP_${res.status}`;
      }
    } catch {
      pushWarning = 'PUSH_DISPATCH_UNREACHABLE';
    }
  }

  const nowIso = new Date().toISOString();
  return {
    notification: {
      ...docPayload,
      sentCount: deliveredCount,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    deliveredCount,
    failedCount,
    targetDevices: subscriptions.length,
    pushWarning,
    sampleErrors,
  };
}

// ---------------------------------------------------------------------------
// Immutable Admin Audit Logs (/admin_audit_logs)
// ---------------------------------------------------------------------------

export async function recordAdminAuditLog(input: {
  actor: AdminProfile;
  actionType: AuditActionType;
  targetCollection: string;
  targetId: string;
  targetLabel: string;
  details: string;
  areaTag?: string;
}): Promise<AdminAuditLog | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== input.actor.uid) return null;

  const logId = sanitizeId(
    `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'log',
  );
  const cleanName = normalizeAdminName(input.actor.fullName, 'مشرف');
  const cleanEmail = String(input.actor.email || user.email || '').trim().slice(0, 254);
  const areaTag =
    String(
      input.areaTag ||
        (input.actor.assignedAreas && input.actor.assignedAreas.length > 0
          ? input.actor.assignedAreas.join('، ')
          : ''),
    )
      .trim()
      .slice(0, 120);

  const docPayload: Record<string, unknown> = {
    id: logId,
    actorUid: user.uid,
    actorName: cleanName,
    actorEmail: cleanEmail,
    actorRole: input.actor.role,
    actionType: String(input.actionType).slice(0, 60),
    targetCollection: String(input.targetCollection).slice(0, 60),
    targetId: String(input.targetId || '-').slice(0, 128),
    targetLabel: String(input.targetLabel || '-').slice(0, 200),
    details: String(input.details || '-').slice(0, 1000),
    createdAt: serverTimestamp(),
  };
  if (areaTag) {
    docPayload.areaTag = areaTag;
  }

  try {
    await setDoc(doc(db, 'admin_audit_logs', logId), docPayload);
    return {
      id: logId,
      actorUid: user.uid,
      actorName: cleanName,
      actorEmail: cleanEmail,
      actorRole: input.actor.role,
      actionType: input.actionType,
      targetCollection: String(input.targetCollection),
      targetId: String(input.targetId || '-'),
      targetLabel: String(input.targetLabel || '-'),
      details: String(input.details || '-'),
      areaTag: areaTag || undefined,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    // Non-blocking audit log: never crash primary mutation
    console.warn('Audit log write skipped:', err);
    return null;
  }
}

export async function listAuditLogsAdmin(maxCount = 250): Promise<AdminAuditLog[]> {
  const path = 'admin_audit_logs';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxCount)),
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        actorUid: String(data.actorUid || ''),
        actorName: String(data.actorName || 'مشرف'),
        actorEmail: String(data.actorEmail || ''),
        actorRole: normalizeAdminRole(data.actorRole),
        actionType: String(data.actionType || 'request_status') as AuditActionType,
        targetCollection: String(data.targetCollection || ''),
        targetId: String(data.targetId || ''),
        targetLabel: String(data.targetLabel || ''),
        details: String(data.details || ''),
        areaTag: data.areaTag ? String(data.areaTag) : undefined,
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}


