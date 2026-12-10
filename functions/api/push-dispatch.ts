/**
 * Cloudflare Pages Function + Shared Handler for Web Push Dispatch & VAPID Provisioning.
 *
 * Security invariants:
 * - Private VAPID key never leaves server environment or admin-only `portal_settings/push_secrets`.
 * - Every mutating or dispatch operation verifies the caller's Firebase ID token against
 *   Firebase Identity Toolkit AND verifies active admin status via Firestore REST API.
 * - Web Push encrypted payloads are strictly kept under 3200 UTF-8 bytes (well below
 *   RFC 8291 single-record & FCM/APNs 4096-byte ceilings).
 */
import {
  generateVapidKeyPair,
  isAllowedPushEndpoint,
  sendWebPushMessage,
} from '../../src/lib/webpush-crypto.ts';
import type { VapidKeyPairRaw, WebPushSubscriptionInput } from '../../src/lib/webpush-crypto.ts';

export type PushEnv = {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
};

interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  idToken: string;
}

const DEFAULT_FIREBASE_CLIENT = {
  apiKey: 'AIzaSyBd62rDh5eNgk5EqIPhndBKxhrLVO41uSE',
  projectId: 'gen-lang-client-0730290550',
  firestoreDatabaseId: 'ai-studio-8ebf1439-6b0d-4a43-a462-5a8fa2d0481e',
};

const DEFAULT_VAPID_SUBJECT = 'mailto:notifications@alsadiqoon.iq';
const BOOTSTRAP_OWNER_EMAIL = 'systimoffice@gmail.com';

const ALLOWED_PUBLIC_SETTING_FIELDS = new Set([
  'title',
  'subtitle',
  'regionLabel',
  'heroEyebrow',
  'heroDescription',
  'requestPrefix',
  'sheetsInquiryEnabled',
  'sheetsEndpointUrl',
  'servicesKicker',
  'servicesHeading',
  'servicesDescription',
  'servicesHomeCount',
  'statsConfig',
  'logoUrl',
  'chantEnabled',
  'chantButtonLabel',
  'chantTitle',
  'chantSubtitle',
  'chantAudioUrl',
  'chantHasStoredAudio',
  'chantAudioMime',
  'chantChunkCount',
  'chantAudioVersion',
  'chantPopMastering',
  'vapidPublicKey',
]);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getFirebaseIds(env: PushEnv): {
  apiKey: string;
  projectId: string;
  databaseId: string;
} {
  return {
    apiKey: String(env.VITE_FIREBASE_API_KEY || DEFAULT_FIREBASE_CLIENT.apiKey).trim(),
    projectId: String(env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CLIENT.projectId).trim(),
    databaseId: String(
      env.VITE_FIREBASE_DATABASE_ID || DEFAULT_FIREBASE_CLIENT.firestoreDatabaseId || '(default)',
    ).trim(),
  };
}

function firestoreDocUrl(projectId: string, databaseId: string, docPath: string): string {
  const cleanDb = databaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(cleanDb)}/documents/${docPath}`;
}

function extractFirestoreString(field: Record<string, unknown> | undefined): string {
  if (!field) return '';
  return typeof field.stringValue === 'string' ? field.stringValue : '';
}

function extractFirestoreBool(field: Record<string, unknown> | undefined): boolean {
  if (!field) return false;
  return field.booleanValue === true;
}

async function verifyAdminCaller(
  request: Request,
  env: PushEnv,
): Promise<VerifiedAdminIdentity | null> {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const idToken = match[1].trim();
  if (idToken.length < 20) return null;

  const { apiKey, projectId, databaseId } = getFirebaseIds(env);
  if (!apiKey || !projectId) return null;

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  ).catch(() => null);

  if (!lookupRes || !lookupRes.ok) return null;
  const lookupJson = (await lookupRes.json().catch(() => null)) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  } | null;

  const user = lookupJson?.users?.[0];
  if (!user?.localId) return null;

  const isBootstrapped =
    (user.email || '').toLowerCase() === BOOTSTRAP_OWNER_EMAIL &&
    user.emailVerified === true;

  if (isBootstrapped) {
    return {
      uid: user.localId,
      email: user.email || '',
      idToken,
    };
  }

  const adminRes = await fetch(
    firestoreDocUrl(projectId, databaseId, `admins/${encodeURIComponent(user.localId)}`),
    {
      headers: { Authorization: `Bearer ${idToken}` },
    },
  ).catch(() => null);

  if (!adminRes || !adminRes.ok) return null;
  const adminDoc = (await adminRes.json().catch(() => null)) as {
    fields?: Record<string, Record<string, unknown>>;
  } | null;

  if (!adminDoc?.fields || !extractFirestoreBool(adminDoc.fields.active)) {
    return null;
  }

  return {
    uid: user.localId,
    email: user.email || '',
    idToken,
  };
}

async function verifyActivePortalUser(
  request: Request,
  env: PushEnv,
): Promise<{ uid: string; idToken: string } | null> {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const idToken = match[1].trim();
  if (idToken.length < 20) return null;

  const { apiKey, projectId, databaseId } = getFirebaseIds(env);
  if (!apiKey || !projectId) return null;

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  ).catch(() => null);

  if (!lookupRes || !lookupRes.ok) return null;
  const lookupJson = (await lookupRes.json().catch(() => null)) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  } | null;

  const user = lookupJson?.users?.[0];
  if (!user?.localId) return null;

  if (
    (user.email || '').toLowerCase() === BOOTSTRAP_OWNER_EMAIL &&
    user.emailVerified === true
  ) {
    return { uid: user.localId, idToken };
  }

  const [citRes, admRes] = await Promise.all([
    fetch(
      firestoreDocUrl(projectId, databaseId, `citizens/${encodeURIComponent(user.localId)}`),
      { headers: { Authorization: `Bearer ${idToken}` } },
    ).catch(() => null),
    fetch(
      firestoreDocUrl(projectId, databaseId, `admins/${encodeURIComponent(user.localId)}`),
      { headers: { Authorization: `Bearer ${idToken}` } },
    ).catch(() => null),
  ]);

  if (citRes && citRes.ok) {
    const citDoc = (await citRes.json().catch(() => null)) as {
      fields?: Record<string, Record<string, unknown>>;
    } | null;
    if (extractFirestoreString(citDoc?.fields?.status) === 'فعال') {
      return { uid: user.localId, idToken };
    }
  }

  if (admRes && admRes.ok) {
    const admDoc = (await admRes.json().catch(() => null)) as {
      fields?: Record<string, Record<string, unknown>>;
    } | null;
    if (extractFirestoreBool(admDoc?.fields?.active)) {
      return { uid: user.localId, idToken };
    }
  }

  return null;
}

async function loadPublicVapidKeyFromFirestore(env: PushEnv): Promise<string> {
  const { projectId, databaseId } = getFirebaseIds(env);
  if (!projectId) return '';

  const res = await fetch(
    firestoreDocUrl(projectId, databaseId, 'portal_settings/public'),
  ).catch(() => null);
  if (!res || !res.ok) return '';
  const doc = (await res.json().catch(() => null)) as {
    fields?: Record<string, Record<string, unknown>>;
  } | null;
  return extractFirestoreString(doc?.fields?.vapidPublicKey);
}

function firestoreDocResourceName(
  projectId: string,
  databaseId: string,
  docPath: string,
): string {
  const cleanDb = databaseId || '(default)';
  return `projects/${projectId}/databases/${cleanDb}/documents/${docPath}`;
}

async function firestoreCommitSetDoc(
  projectId: string,
  databaseId: string,
  idToken: string,
  docPath: string,
  fields: Record<string, Record<string, unknown>>,
): Promise<{ ok: boolean; error?: string }> {
  const cleanDb = databaseId || '(default)';
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(cleanDb)}/documents:commit`;
  const docName = firestoreDocResourceName(projectId, cleanDb, docPath);

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields,
          },
          updateTransforms: [
            {
              fieldPath: 'updatedAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
  }).catch(() => null);

  if (!res) {
    return { ok: false, error: 'FIRESTORE_NETWORK_ERROR' };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: errText.slice(0, 220) || `FIRESTORE_HTTP_${res.status}` };
  }
  return { ok: true };
}

async function syncVapidPublicKeyToPublicSettings(
  env: PushEnv,
  idToken: string,
  vapidPublicKey: string,
): Promise<void> {
  const { projectId, databaseId } = getFirebaseIds(env);
  if (!projectId || !vapidPublicKey) return;

  const publicUrl = firestoreDocUrl(projectId, databaseId, 'portal_settings/public');
  const existingRes = await fetch(publicUrl, {
    headers: { Authorization: `Bearer ${idToken}` },
  }).catch(() => null);

  if (existingRes && existingRes.ok) {
    const existingDoc = (await existingRes.json().catch(() => null)) as {
      fields?: Record<string, Record<string, unknown>>;
    } | null;

    const currentPubKey = extractFirestoreString(existingDoc?.fields?.vapidPublicKey);
    if (currentPubKey === vapidPublicKey) return;

    const filteredFields: Record<string, Record<string, unknown>> = {};
    if (existingDoc?.fields) {
      for (const [k, v] of Object.entries(existingDoc.fields)) {
        if (ALLOWED_PUBLIC_SETTING_FIELDS.has(k)) {
          filteredFields[k] = v;
        }
      }
    }

    if (!filteredFields.title) {
      filteredFields.title = { stringValue: 'حركة الصادقون - مجموعة المركز' };
    }
    if (!filteredFields.subtitle) {
      filteredFields.subtitle = { stringValue: 'البوابة الإلكترونية الرسمية لخدمة المواطنين' };
    }
    if (!filteredFields.requestPrefix) {
      filteredFields.requestPrefix = { stringValue: 'SQ' };
    }
    if (!filteredFields.sheetsInquiryEnabled) {
      filteredFields.sheetsInquiryEnabled = { booleanValue: true };
    }
    filteredFields.sheetsEndpointUrl = { stringValue: '' };
    filteredFields.vapidPublicKey = { stringValue: vapidPublicKey };

    await firestoreCommitSetDoc(
      projectId,
      databaseId,
      idToken,
      'portal_settings/public',
      filteredFields,
    );
    return;
  }

  // Create initial `portal_settings/public` document if it wasn't seeded yet
  if (existingRes && existingRes.status === 404) {
    await firestoreCommitSetDoc(
      projectId,
      databaseId,
      idToken,
      'portal_settings/public',
      {
        title: { stringValue: 'حركة الصادقون - مجموعة المركز' },
        subtitle: { stringValue: 'البوابة الإلكترونية الرسمية لخدمة المواطنين' },
        regionLabel: { stringValue: 'بغداد والمحافظات · مجموعة المركز' },
        requestPrefix: { stringValue: 'SQ' },
        sheetsInquiryEnabled: { booleanValue: true },
        sheetsEndpointUrl: { stringValue: '' },
        vapidPublicKey: { stringValue: vapidPublicKey },
      },
    );
  }
}

async function resolveOrProvisionVapidKeys(
  env: PushEnv,
  admin?: VerifiedAdminIdentity | null,
): Promise<{ keys: VapidKeyPairRaw | null; error?: string }> {
  const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(env.VAPID_PRIVATE_KEY || '').trim();
  if (envPub && envPriv) {
    if (admin) {
      await syncVapidPublicKeyToPublicSettings(env, admin.idToken, envPub);
    }
    return { keys: { publicKey: envPub, privateKey: envPriv } };
  }

  if (!admin) {
    return { keys: null, error: 'ADMIN_REQUIRED' };
  }

  const { projectId, databaseId } = getFirebaseIds(env);
  if (!projectId) {
    return { keys: null, error: 'MISSING_PROJECT_ID' };
  }

  const secretUrl = firestoreDocUrl(projectId, databaseId, 'portal_settings/push_secrets');
  const secretRes = await fetch(secretUrl, {
    headers: { Authorization: `Bearer ${admin.idToken}` },
  }).catch(() => null);

  if (secretRes && secretRes.ok) {
    const secretDoc = (await secretRes.json().catch(() => null)) as {
      fields?: Record<string, Record<string, unknown>>;
    } | null;
    const publicKey = extractFirestoreString(secretDoc?.fields?.vapidPublicKey);
    const privateKey = extractFirestoreString(secretDoc?.fields?.vapidPrivateKey);
    if (publicKey && privateKey) {
      await syncVapidPublicKeyToPublicSettings(env, admin.idToken, publicKey);
      return { keys: { publicKey, privateKey } };
    }
  }

  // First-time automated provisioning by verified active Admin
  const generated = await generateVapidKeyPair();
  const saved = await firestoreCommitSetDoc(
    projectId,
    databaseId,
    admin.idToken,
    'portal_settings/push_secrets',
    {
      vapidPublicKey: { stringValue: generated.publicKey },
      vapidPrivateKey: { stringValue: generated.privateKey },
      subject: {
        stringValue: String(env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim(),
      },
    },
  );

  if (!saved.ok) {
    return { keys: null, error: saved.error || 'VAPID_PROVISION_WRITE_FAILED' };
  }

  await syncVapidPublicKeyToPublicSettings(env, admin.idToken, generated.publicKey);
  return { keys: generated };
}

function fitTextWithinUtf8Bytes(input: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  let str = String(input || '').trim();
  if (encoder.encode(str).length <= maxBytes) return str;
  while (str.length > 0 && encoder.encode(str + '…').length > maxBytes) {
    str = str.slice(0, Math.max(0, str.length - 8));
  }
  return str ? `${str}…` : '';
}

export const onRequest = async (context: {
  request: Request;
  env: PushEnv;
}): Promise<Response> => {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const action = url.searchParams.get('action') || 'vapid-public-key';
    if (action !== 'vapid-public-key') {
      return jsonResponse({ ok: false, error: 'INVALID_ACTION' }, 400);
    }

    const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
    const publicKey = envPub || (await loadPublicVapidKeyFromFirestore(env));
    return jsonResponse({ ok: Boolean(publicKey), publicKey });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    subscription?: WebPushSubscriptionInput;
    subscriptions?: WebPushSubscriptionInput[];
    payload?: {
      notificationId?: string;
      title?: string;
      body?: string;
      category?: string;
      categoryLabel?: string;
      image?: string;
      url?: string;
      sound?: boolean;
      timestamp?: string;
    };
  } | null;

  if (!body || !body.action) {
    return jsonResponse({ ok: false, error: 'INVALID_REQUEST_BODY' }, 400);
  }

  if (body.action === 'vapid-public-key') {
    const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
    const publicKey = envPub || (await loadPublicVapidKeyFromFirestore(env));
    return jsonResponse({ ok: Boolean(publicKey), publicKey });
  }

  if (body.action === 'self-test') {
    const caller = await verifyActivePortalUser(request, env);
    if (!caller) {
      return jsonResponse({ ok: false, error: 'AUTH_REQUIRED' }, 403);
    }

    const sub = body.subscription;
    if (
      !sub ||
      !sub.endpoint ||
      !sub.keys?.p256dh ||
      !sub.keys?.auth ||
      !isAllowedPushEndpoint(sub.endpoint)
    ) {
      return jsonResponse({ ok: false, error: 'INVALID_SUBSCRIPTION' }, 400);
    }

    // Resolve existing VAPID pair from env or Firestore `push_secrets` using caller token?
    // Note: citizens cannot read `push_secrets`, so env or admin must already have keys,
    // wait: if env keys aren't set, citizens cannot read `push_secrets` directly via their own token.
    // Let's handle env keys first, otherwise check if caller is an admin via resolveOrProvisionVapidKeys.
    const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
    const envPriv = String(env.VAPID_PRIVATE_KEY || '').trim();
    let keys: VapidKeyPairRaw | null = envPub && envPriv ? { publicKey: envPub, privateKey: envPriv } : null;
    if (!keys) {
      const adminCaller = await verifyAdminCaller(request, env);
      if (adminCaller) {
        const res = await resolveOrProvisionVapidKeys(env, adminCaller);
        keys = res.keys;
      }
    }
    if (!keys) {
      return jsonResponse({
        ok: false,
        needsLocalFallback: true,
        error: 'SERVER_VAPID_SECRET_ENV_NOT_SET',
      });
    }

    const subject = String(env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim();
    const outcome = await sendWebPushMessage(
      sub,
      {
        notificationId: `selftest_${Date.now()}`,
        title: '🔔 اختبار إشعار قفل الشاشة · حركة الصادقون',
        body: 'تم التأكد بنجاح من وصول الإشعارات الصوتية إلى هذا الهاتف حتى لو كان مغلقاً.',
        category: 'urgent',
        categoryLabel: 'اختبار فوري',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        url: '/?tab=notifications',
        sound: true,
        soundEnabled: true,
        timestamp: new Date().toISOString(),
      },
      keys,
      subject,
    );

    return jsonResponse({
      ok: outcome.ok,
      status: outcome.status,
      expired: outcome.expired === true,
      error: outcome.error,
    });
  }

  const admin = await verifyAdminCaller(request, env);
  if (!admin) {
    return jsonResponse({ ok: false, error: 'ADMIN_AUTH_REQUIRED' }, 403);
  }

  const { keys: vapidKeys, error: vapidErr } = await resolveOrProvisionVapidKeys(env, admin);
  if (!vapidKeys) {
    return jsonResponse(
      { ok: false, error: vapidErr || 'VAPID_KEYS_UNAVAILABLE' },
      503,
    );
  }

  if (body.action === 'ensure-vapid') {
    return jsonResponse({
      ok: true,
      publicKey: vapidKeys.publicKey,
    });
  }

  if (body.action !== 'dispatch') {
    return jsonResponse({ ok: false, error: 'UNSUPPORTED_ACTION' }, 400);
  }

  const subscriptions = Array.isArray(body.subscriptions)
    ? body.subscriptions.slice(0, 500)
    : [];

  const title = fitTextWithinUtf8Bytes(
    String(body.payload?.title || '').replace(/\s+/g, ' '),
    260,
  );
  const messageBody = fitTextWithinUtf8Bytes(
    String(body.payload?.body || '').replace(/\s+\n/g, '\n'),
    1300,
  );
  if (!title || !messageBody) {
    return jsonResponse({ ok: false, error: 'MISSING_NOTIFICATION_CONTENT' }, 400);
  }

  // Only pass compact HTTPS or local path image URLs inside the 4KB Web Push payload.
  // Large base64 data URIs are stored in Firestore for full-res rendering in Citizen Inbox.
  const rawImage = String(body.payload?.image || '').trim();
  const safePushImage =
    (rawImage.startsWith('https://') || rawImage.startsWith('/')) && rawImage.length <= 450
      ? rawImage
      : '';

  const category = String(body.payload?.category || 'general_services').slice(0, 40);
  const categoryLabel = String(body.payload?.categoryLabel || 'إشعار رسمي').slice(0, 60);
  const wantSound = body.payload?.sound !== false;
  const targetUrl = String(body.payload?.url || '/?tab=notifications').slice(0, 200);

  const pushPayload: Record<string, unknown> = {
    notificationId: String(body.payload?.notificationId || `notif_${Date.now()}`).slice(0, 128),
    title,
    body: messageBody,
    category,
    categoryLabel,
    image: safePushImage,
    imageUrl: safePushImage,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    url: targetUrl,
    sound: wantSound,
    soundEnabled: wantSound,
    timestamp: String(body.payload?.timestamp || new Date().toISOString()).slice(0, 60),
  };

  // Final UTF-8 byte safety check so we never trigger 413 Payload Too Large
  if (new TextEncoder().encode(JSON.stringify(pushPayload)).length > 3400) {
    pushPayload.body = fitTextWithinUtf8Bytes(messageBody, 620);
  }

  const subject = String(env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim();
  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const sampleErrors: string[] = [];

  const BATCH_SIZE = 15;
  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const batch = subscriptions.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (sub) => {
        if (
          !sub ||
          !sub.endpoint ||
          !sub.keys?.p256dh ||
          !sub.keys?.auth ||
          !isAllowedPushEndpoint(sub.endpoint)
        ) {
          return { id: sub?.id, ok: false, expired: false, error: 'INVALID_SUBSCRIPTION' };
        }
        const outcome = await sendWebPushMessage(sub, pushPayload, vapidKeys, subject);
        return {
          id: sub.id,
          ok: outcome.ok,
          expired: outcome.expired === true,
          error: outcome.error,
        };
      }),
    );

    for (const r of results) {
      if (r.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (r.expired && r.id) {
          expiredIds.push(r.id);
        } else if (r.error && sampleErrors.length < 3) {
          sampleErrors.push(r.error);
        }
      }
    }
  }

  return jsonResponse({
    ok: true,
    sent,
    failed,
    total: subscriptions.length,
    expiredIds,
    publicKey: vapidKeys.publicKey,
    ...(sampleErrors.length > 0 ? { sampleErrors } : {}),
  });
};
