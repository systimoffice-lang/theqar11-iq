import {
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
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
  citizenPhoneToEmail,
  computeInquiryRecordId,
  computeTrackerId,
  db,
  formatDisplayPhone,
  functions,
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
} from '../data/defaultPortalData';
import { isMeaningfulShortage } from './sheets-inquiry';
import type {
  AdminProfile,
  CitizenProfile,
  CitizenSheetLookupResult,
  InquiryRecord,
  InquiryType,
  NewsItem,
  PortalInquiry,
  PortalRequest,
  PortalSection,
  PortalService,
  PortalSettingsIntegration,
  PortalSettingsPublic,
  RequestStatus,
  RequestTrackerResult,
  ServiceField,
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

function normalizeAdminName(rawName: string | null | undefined, fallback = 'المشرف العام'): string {
  const cleaned = String(rawName || '').trim().slice(0, 120);
  return cleaned.length >= 2 ? cleaned : fallback;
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
        const data = snap.data() as Partial<AdminProfile>;
        if (data.active === true) {
          return {
            uid: user.uid,
            email: data.email || user.email || '',
            fullName: normalizeAdminName(data.fullName || user.displayName, 'مدير النظام'),
            role: data.role === 'super_admin' ? 'super_admin' : 'admin',
            active: true,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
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

export async function citizenSignIn(
  phone: string,
  password: string,
): Promise<CitizenProfile> {
  if (!isValidPhone(phone)) {
    throw new Error('INVALID_PHONE');
  }
  const email = citizenPhoneToEmail(phone);
  const credential = await signInWithEmailAndPassword(auth, email, password);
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
  const data = snap.data() as CitizenProfile;
  if (data.status === 'موقوف') {
    await signOut(auth);
    throw new Error('CITIZEN_SUSPENDED');
  }
  return {
    ...data,
    uid,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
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
    return {
      title: d.title || DEFAULT_PUBLIC_SETTINGS.title,
      subtitle: d.subtitle || DEFAULT_PUBLIC_SETTINGS.subtitle,
      regionLabel: d.regionLabel || DEFAULT_PUBLIC_SETTINGS.regionLabel,
      heroEyebrow: d.heroEyebrow || DEFAULT_PUBLIC_SETTINGS.heroEyebrow,
      heroDescription: d.heroDescription || DEFAULT_PUBLIC_SETTINGS.heroDescription,
      requestPrefix: d.requestPrefix || DEFAULT_PUBLIC_SETTINGS.requestPrefix,
      sheetsInquiryEnabled:
        typeof d.sheetsInquiryEnabled === 'boolean'
          ? d.sheetsInquiryEnabled
          : DEFAULT_PUBLIC_SETTINGS.sheetsInquiryEnabled,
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
  const normalizedPhone = normalizePhone(params.phone);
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
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedCode || !isValidPhone(normalizedPhone)) return null;

  const trackerId = await computeTrackerId(normalizedCode, normalizedPhone);
  const path = `request_trackers/${trackerId}`;
  try {
    const snap = await getDoc(doc(db, 'request_trackers', trackerId));
    if (!snap.exists()) return null;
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

// ---------------------------------------------------------------------------
// Citizen Self-Service
// ---------------------------------------------------------------------------

export async function loadMyCitizenProfile(uid: string): Promise<CitizenProfile | null> {
  const path = `citizens/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'citizens', uid));
    if (!snap.exists()) return null;
    const d = snap.data() as CitizenProfile;
    return {
      ...d,
      uid,
      createdAt: toIsoString(d.createdAt),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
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
    if (isNew) {
      await setDoc(doc(db, 'services', id), {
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
      await updateDoc(doc(db, 'services', id), {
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
}): Promise<void> {
  const batch = writeBatch(db);
  const reqRef = doc(db, 'requests', params.requestId);
  const trackerRef = doc(db, 'request_trackers', params.trackerId);

  const reqUpdate: Record<string, unknown> = {
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  if (typeof params.adminNotes === 'string') {
    reqUpdate.adminNotes = params.adminNotes.trim().slice(0, 1000);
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
}

export async function linkMatchingRequestsForPhone(
  phone: string,
  citizenUid: string,
): Promise<number> {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone || !citizenUid) return 0;

  try {
    const q = query(
      collection(db, 'requests'),
      where('phone', '==', normalizedPhone),
      limit(100),
    );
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
    if (data.phone) phoneToUid.set(normalizePhone(String(data.phone)), d.id);
  });

  const batch = writeBatch(db);
  let linked = 0;
  requestsSnap.docs.forEach((d) => {
    const data = d.data();
    const matchedUid = phoneToUid.get(normalizePhone(String(data.phone || '')));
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
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        phone: String(data.phone || ''),
        fullName: String(data.fullName || ''),
        motherName: String(data.motherName || ''),
        address: String(data.address || ''),
        occupation: String(data.occupation || ''),
        education: String(data.education || ''),
        notes: String(data.notes || ''),
        status: data.status === 'موقوف' ? 'موقوف' : 'فعال',
        createdBy: data.createdBy ? String(data.createdBy) : undefined,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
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
  const normalizedPhone = normalizePhone(input.phone);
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

  // Prefer server-side Cloud Function (Admin SDK) first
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
    // Fall through ONLY if Cloud Function is not deployed yet
  }

  // Graceful fallback via secondary Auth worker (never logs out active Admin; never stores password in Firestore)
  const existing = await getDocs(
    query(collection(db, 'citizens'), where('phone', '==', normalizedPhone), limit(1)),
  );
  if (!existing.empty) {
    throw new Error('CITIZEN_PHONE_EXISTS');
  }

  const email = citizenPhoneToEmail(normalizedPhone);
  let newUid = '';
  try {
    newUid = await runWithSecondaryAuth(async (secAuth) => {
      const cred = await createUserWithEmailAndPassword(secAuth, email, input.password);
      return cred.user.uid;
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error('CITIZEN_PHONE_EXISTS');
    }
    throw err;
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `citizens/${newUid}`);
  }

  const linkedRequests = await linkMatchingRequestsForPhone(normalizedPhone, newUid);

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
): Promise<void> {
  if (newPassword.length < 6 || newPassword.length > 64) {
    throw new Error('PASSWORD_TOO_SHORT');
  }
  try {
    const fn = httpsCallable<{ uid: string; newPassword: string }, { ok: boolean }>(
      functions,
      'resetCitizenPassword',
    );
    const res = await fn({ uid, newPassword });
    if (!res.data?.ok) {
      throw new Error('FUNCTIONS_REQUIRED_FOR_PASSWORD_RESET');
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'functions/permission-denied') {
      throw new Error('ADMIN_UNAUTHORIZED');
    }
    throw new Error('FUNCTIONS_REQUIRED_FOR_PASSWORD_RESET');
  }
}

// ---------------------------------------------------------------------------
// News & Sections CRUD
// ---------------------------------------------------------------------------

export async function listAllNewsAdmin(): Promise<NewsItem[]> {
  const path = 'news';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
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
    if (isNew) {
      await setDoc(doc(db, 'news', id), {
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
      await updateDoc(doc(db, 'news', id), {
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
    if (isNew) {
      await setDoc(doc(db, 'sections', id), {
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
      await updateDoc(doc(db, 'sections', id), {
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
// Portal Settings & Admins Management
// ---------------------------------------------------------------------------

export async function loadIntegrationSettingsAdmin(): Promise<PortalSettingsIntegration> {
  const pub = await loadPublicSettings();
  try {
    const snap = await getDoc(doc(db, 'portal_settings', 'integration'));
    if (!snap.exists()) {
      return { ...pub, sheetsEndpointUrl: '' };
    }
    const d = snap.data();
    return {
      ...pub,
      sheetsInquiryEnabled:
        typeof d.sheetsInquiryEnabled === 'boolean'
          ? d.sheetsInquiryEnabled
          : pub.sheetsInquiryEnabled,
      sheetsEndpointUrl: String(d.sheetsEndpointUrl || ''),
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

  batch.set(doc(db, 'portal_settings', 'public'), {
    title: settings.title.trim().slice(0, 150),
    subtitle: settings.subtitle.trim().slice(0, 200),
    regionLabel: settings.regionLabel.trim().slice(0, 120),
    heroEyebrow: settings.heroEyebrow.trim().slice(0, 120),
    heroDescription: settings.heroDescription.trim().slice(0, 500),
    requestPrefix: cleanPrefix,
    sheetsInquiryEnabled: Boolean(settings.sheetsInquiryEnabled),
    sheetsEndpointUrl: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'portal_settings', 'integration'), {
    title: settings.title.trim().slice(0, 150),
    subtitle: settings.subtitle.trim().slice(0, 200),
    regionLabel: settings.regionLabel.trim().slice(0, 120),
    heroEyebrow: settings.heroEyebrow.trim().slice(0, 120),
    heroDescription: settings.heroDescription.trim().slice(0, 500),
    requestPrefix: cleanPrefix,
    sheetsInquiryEnabled: Boolean(settings.sheetsInquiryEnabled),
    sheetsEndpointUrl: settings.sheetsEndpointUrl.trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portal_settings');
  }
}

export async function listAdminsAdmin(): Promise<AdminProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email || ''),
        fullName: String(data.fullName || ''),
        role: data.role === 'super_admin' ? 'super_admin' : 'admin',
        active: Boolean(data.active),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function createAdminAccountOwner(input: {
  fullName: string;
  email: string;
  password: string;
  role: 'admin' | 'super_admin';
}): Promise<AdminProfile> {
  const cleanName = normalizeAdminName(input.fullName, 'مدير');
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
    throw err;
  }

  const payload = {
    uid: newUid,
    email: cleanEmail,
    fullName: cleanName,
    role: input.role,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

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
    active: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function toggleAdminStatusOwner(
  targetAdmin: AdminProfile,
  active: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'admins', targetAdmin.uid), {
      uid: targetAdmin.uid,
      email: targetAdmin.email,
      fullName: targetAdmin.fullName,
      role: targetAdmin.role,
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `admins/${targetAdmin.uid}`,
    );
  }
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
