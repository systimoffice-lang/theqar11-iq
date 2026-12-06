import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

if (!getApps().length) {
  initializeApp();
}

const FIRESTORE_DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-8ebf1439-6b0d-4a43-a462-5a8fa2d0481e';
const BOOTSTRAP_OWNER_EMAIL = (
  process.env.BOOTSTRAP_OWNER_EMAIL || 'systimoffice@gmail.com'
).toLowerCase();

const db =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(FIRESTORE_DATABASE_ID)
    : getFirestore();
const adminAuth = getAuth();

function normalizeDigits(input: string): string {
  return String(input || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizePhone(raw: string): string {
  const cleaned = normalizeDigits(raw)
    .trim()
    .replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00964')) return `0${cleaned.slice(5)}`;
  if (cleaned.startsWith('+964')) return `0${cleaned.slice(4)}`;
  if (cleaned.startsWith('964') && cleaned.length >= 12) return `0${cleaned.slice(3)}`;
  return cleaned.replace(/[^0-9+]/g, '');
}

function canonicalPhone(raw: string): string {
  let digits = normalizeDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00964') && digits.length >= 12) {
    digits = digits.slice(5);
  } else if (digits.startsWith('964') && digits.length >= 12) {
    digits = digits.slice(3);
  }
  return digits.replace(/^0+/, '');
}

function formatDisplayPhone(raw: string): string {
  const canon = canonicalPhone(raw);
  if (!canon) return String(raw || '').trim();
  if (canon.length === 10 && canon.startsWith('7')) {
    return `0${canon}`;
  }
  return normalizePhone(raw) || canon;
}

function citizenPhoneToEmail(phone: string): string {
  const disp = formatDisplayPhone(phone).replace(/[^0-9]/g, '');
  const fallback = normalizePhone(phone).replace(/[^0-9]/g, '');
  return `c.${disp || fallback}@citizens.theqar9.iq`;
}

async function requireActiveAdmin(uid: string | undefined): Promise<void> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'يجب تسجيل الدخول كمدير أولاً.');
  }
  const snap = await db.collection('admins').doc(uid).get();
  if (!snap.exists || snap.data()?.active !== true) {
    throw new HttpsError('permission-denied', 'ليس لديك صلاحية إدارية.');
  }
}

/**
 * Safely creates the very first administrator on the server.
 * Once at least one admin exists, only the verified bootstrap owner can self-initialize.
 */
export const bootstrapFirstAdmin = onCall(async (request) => {
  const caller = request.auth;
  if (!caller) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const email = String(caller.token.email || '').toLowerCase();
  const emailVerified = caller.token.email_verified === true;
  const fullName = String(request.data?.fullName || caller.token.name || 'المشرف العام')
    .trim()
    .slice(0, 120);

  const result = await db.runTransaction(async (tx) => {
    const existingAdmins = await tx.get(db.collection('admins').limit(1));
    const callerDocRef = db.collection('admins').doc(caller.uid);
    const callerDoc = await tx.get(callerDocRef);

    if (callerDoc.exists && callerDoc.data()?.active === true) {
      return {
        uid: caller.uid,
        email,
        fullName: callerDoc.data()?.fullName || fullName,
        role: callerDoc.data()?.role || 'admin',
        active: true,
      };
    }

    const isOwner = email === BOOTSTRAP_OWNER_EMAIL && emailVerified;
    if (!existingAdmins.empty && !isOwner) {
      throw new HttpsError(
        'permission-denied',
        'تم تعيين مدير النظام مسبقاً. لا يمكن الترقية الذاتية.',
      );
    }

    const adminRecord = {
      uid: caller.uid,
      email,
      fullName: fullName || 'المشرف العام',
      role: 'super_admin' as const,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    tx.set(callerDocRef, adminRecord);
    return {
      uid: caller.uid,
      email,
      fullName: adminRecord.fullName,
      role: 'super_admin' as const,
      active: true,
    };
  });

  await adminAuth.setCustomUserClaims(caller.uid, { role: result.role, admin: true });
  return { ok: true, admin: result };
});

/**
 * Admin-only: Create citizen Auth account + Firestore profile (no password stored in Firestore)
 * and automatically link any existing requests matching the citizen's phone number.
 */
export const createCitizenAccount = onCall(async (request) => {
  await requireActiveAdmin(request.auth?.uid);

  const data = request.data || {};
  const phone = formatDisplayPhone(String(data.phone || '')).replace(/[^0-9+]/g, '').slice(0, 24);
  const fullName = String(data.fullName || '').trim().slice(0, 150);
  const password = String(data.password || '');

  if (!/^[0-9+]{7,24}$/.test(phone)) {
    throw new HttpsError('invalid-argument', 'رقم الهاتف غير صالح.');
  }
  if (fullName.length < 2) {
    throw new HttpsError('invalid-argument', 'اسم المواطن مطلوب.');
  }
  if (password.length < 6 || password.length > 64) {
    throw new HttpsError('invalid-argument', 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
  }

  const existingCitizen = await db
    .collection('citizens')
    .where('phone', '==', phone)
    .limit(1)
    .get();
  if (!existingCitizen.empty) {
    throw new HttpsError('already-exists', 'رقم الهاتف مسجل مسبقاً.');
  }

  const email = citizenPhoneToEmail(phone);
  let userRecord;
  try {
    userRecord = await adminAuth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
      disabled: false,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', 'رقم الهاتف مسجل مسبقاً في Firebase Auth.');
    }
    throw new HttpsError('internal', 'تعذر إنشاء حساب المواطن في Firebase Auth.');
  }

  await adminAuth.setCustomUserClaims(userRecord.uid, { role: 'citizen' });

  const citizenDoc = {
    uid: userRecord.uid,
    phone,
    fullName,
    motherName: String(data.motherName || '').trim().slice(0, 150),
    address: String(data.address || '').trim().slice(0, 300),
    occupation: String(data.occupation || '').trim().slice(0, 120),
    education: String(data.education || '').trim().slice(0, 120),
    notes: String(data.notes || '').trim().slice(0, 1000),
    status: 'فعال' as const,
    createdBy: request.auth!.uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await db.collection('citizens').doc(userRecord.uid).set(citizenDoc);

  // Link existing unlinked requests with matching phone
  const matchingReqs = await db
    .collection('requests')
    .where('phone', '==', phone)
    .limit(100)
    .get();

  let linkedRequests = 0;
  if (!matchingReqs.empty) {
    const batch = db.batch();
    matchingReqs.docs.forEach((docSnap) => {
      if (docSnap.data().citizenUid !== userRecord.uid) {
        batch.update(docSnap.ref, {
          citizenUid: userRecord.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
        linkedRequests++;
      }
    });
    if (linkedRequests > 0) {
      await batch.commit();
    }
  }

  return {
    ok: true,
    linkedRequests,
    citizen: {
      ...citizenDoc,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
});

/**
 * Admin-only: Update citizen profile and sync Auth disabled status.
 */
export const updateCitizenAccount = onCall(async (request) => {
  await requireActiveAdmin(request.auth?.uid);

  const data = request.data || {};
  const uid = String(data.uid || '').trim();
  if (!uid) {
    throw new HttpsError('invalid-argument', 'معرّف المواطن مطلوب.');
  }

  const citizenRef = db.collection('citizens').doc(uid);
  const snap = await citizenRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'حساب المواطن غير موجود.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (typeof data.fullName === 'string' && data.fullName.trim().length >= 2) {
    updates.fullName = data.fullName.trim().slice(0, 150);
  }
  if (typeof data.motherName === 'string') {
    updates.motherName = data.motherName.trim().slice(0, 150);
  }
  if (typeof data.address === 'string') {
    updates.address = data.address.trim().slice(0, 300);
  }
  if (typeof data.occupation === 'string') {
    updates.occupation = data.occupation.trim().slice(0, 120);
  }
  if (typeof data.education === 'string') {
    updates.education = data.education.trim().slice(0, 120);
  }
  if (typeof data.notes === 'string') {
    updates.notes = data.notes.trim().slice(0, 1000);
  }
  if (typeof data.phone === 'string') {
    const p = formatDisplayPhone(data.phone).replace(/[^0-9+]/g, '').slice(0, 24);
    if (!/^[0-9+]{7,24}$/.test(p)) {
      throw new HttpsError('invalid-argument', 'رقم الهاتف غير صالح.');
    }
    updates.phone = p;
  }
  if (data.status === 'فعال' || data.status === 'موقوف') {
    updates.status = data.status;
  }

  await citizenRef.update(updates);

  const authUpdates: { disabled?: boolean; displayName?: string; email?: string } = {};
  if (data.status === 'فعال' || data.status === 'موقوف') {
    authUpdates.disabled = data.status === 'موقوف';
  }
  if (typeof updates.fullName === 'string') {
    authUpdates.displayName = updates.fullName;
  }
  if (typeof updates.phone === 'string') {
    authUpdates.email = citizenPhoneToEmail(updates.phone);
  }

  if (Object.keys(authUpdates).length > 0) {
    await adminAuth.updateUser(uid, authUpdates);
  }

  return { ok: true };
});

/**
 * Admin-only: Reset citizen password in Firebase Auth (never stored in Firestore).
 */
export const resetCitizenPassword = onCall(async (request) => {
  await requireActiveAdmin(request.auth?.uid);

  const uid = String(request.data?.uid || '').trim();
  const newPassword = String(request.data?.newPassword || '');
  if (!uid) {
    throw new HttpsError('invalid-argument', 'معرّف المواطن مطلوب.');
  }
  if (newPassword.length < 6 || newPassword.length > 64) {
    throw new HttpsError('invalid-argument', 'كلمة المرور يجب أن تكون بين 6 و64 حرفاً.');
  }

  const snap = await db.collection('citizens').doc(uid).get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'حساب المواطن غير موجود.');
  }

  await adminAuth.updateUser(uid, { password: newPassword });
  return { ok: true };
});

/**
 * Links any unlinked requests matching a citizen's verified phone number.
 */
export const linkCitizenRequests = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const citizenSnap = await db.collection('citizens').doc(callerUid).get();
  if (!citizenSnap.exists || citizenSnap.data()?.status !== 'فعال') {
    return { ok: true, linkedCount: 0 };
  }

  const phone = formatDisplayPhone(String(citizenSnap.data()?.phone || ''));
  if (!phone) return { ok: true, linkedCount: 0 };
  const phoneVariants = Array.from(
    new Set([phone, normalizePhone(phone), canonicalPhone(phone)].filter(Boolean)),
  ).slice(0, 10);

  const reqs = await db
    .collection('requests')
    .where('phone', 'in', phoneVariants)
    .limit(100)
    .get();

  let linkedCount = 0;
  const batch = db.batch();
  reqs.docs.forEach((d) => {
    if (!d.data().citizenUid) {
      batch.update(d.ref, {
        citizenUid: callerUid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      linkedCount++;
    }
  });

  if (linkedCount > 0) {
    await batch.commit();
  }
  return { ok: true, linkedCount };
});

/**
 * Automatic Firestore trigger: When any new request is created,
 * link it to an existing active citizen if the phone number matches.
 */
export const onRequestCreated = onDocumentCreated(
  {
    document: 'requests/{requestId}',
    database: FIRESTORE_DATABASE_ID,
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data();
    if (data.citizenUid) return;

    const phone = formatDisplayPhone(String(data.phone || ''));
    if (!phone) return;
    const phoneVariants = Array.from(
      new Set([phone, normalizePhone(phone), canonicalPhone(phone)].filter(Boolean)),
    ).slice(0, 10);

    const citizenSnap = await db
      .collection('citizens')
      .where('phone', 'in', phoneVariants)
      .limit(1)
      .get();

    if (citizenSnap.empty) return;
    const citizenDoc = citizenSnap.docs[0];
    if (citizenDoc.data().status === 'موقوف') return;

    await snap.ref.update({
      citizenUid: citizenDoc.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
  },
);
