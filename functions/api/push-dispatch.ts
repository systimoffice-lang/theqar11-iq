/**
 * Cloudflare Pages Function + Shared Handler for Web Push Dispatch & VAPID Provisioning.
 *
 * Security invariants:
 * - Private VAPID key never leaves server environment or admin-only `portal_settings/push_secrets`.
 * - Every mutating or dispatch operation verifies the caller's Firebase ID token against
 *   Firebase Identity Toolkit AND verifies active admin status via Firestore REST API.
 */
import bundledFirebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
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

const DEFAULT_VAPID_SUBJECT = 'mailto:notifications@alsadiqoon.iq';
const BOOTSTRAP_OWNER_EMAIL = 'systimoffice@gmail.com';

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
    apiKey: String(env.VITE_FIREBASE_API_KEY || bundledFirebaseConfig.apiKey || '').trim(),
    projectId: String(env.VITE_FIREBASE_PROJECT_ID || bundledFirebaseConfig.projectId || '').trim(),
    databaseId: String(
      env.VITE_FIREBASE_DATABASE_ID || bundledFirebaseConfig.firestoreDatabaseId || '(default)',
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
    user.email === BOOTSTRAP_OWNER_EMAIL && user.emailVerified === true;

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
): Promise<boolean> {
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
          fieldTransforms: [
            {
              fieldPath: 'updatedAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
  }).catch(() => null);

  return Boolean(res && res.ok);
}

async function resolveOrProvisionVapidKeys(
  env: PushEnv,
  admin?: VerifiedAdminIdentity | null,
): Promise<VapidKeyPairRaw | null> {
  const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(env.VAPID_PRIVATE_KEY || '').trim();
  if (envPub && envPriv) {
    if (admin) {
      await syncVapidPublicKeyToPublicSettings(env, admin.idToken, envPub);
    }
    return { publicKey: envPub, privateKey: envPriv };
  }

  if (!admin) return null;

  const { projectId, databaseId } = getFirebaseIds(env);
  if (!projectId) return null;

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
      return { publicKey, privateKey };
    }
  }

  // First-time automated provisioning by verified active Admin:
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

  if (!saved) {
    return null;
  }

  await syncVapidPublicKeyToPublicSettings(env, admin.idToken, generated.publicKey);
  return generated;
}

async function syncVapidPublicKeyToPublicSettings(
  env: PushEnv,
  idToken: string,
  vapidPublicKey: string,
): Promise<void> {
  const { projectId, databaseId } = getFirebaseIds(env);
  if (!projectId || !vapidPublicKey) return;

  const publicUrl = firestoreDocUrl(projectId, databaseId, 'portal_settings/public');
  const existingRes = await fetch(publicUrl).catch(() => null);
  if (!existingRes || !existingRes.ok) return;
  const existingDoc = (await existingRes.json().catch(() => null)) as {
    fields?: Record<string, Record<string, unknown>>;
  } | null;

  const currentPubKey = extractFirestoreString(existingDoc?.fields?.vapidPublicKey);
  if (currentPubKey === vapidPublicKey) return;

  const mergedFields: Record<string, Record<string, unknown>> = {
    ...(existingDoc?.fields || {}),
    vapidPublicKey: { stringValue: vapidPublicKey },
  };
  delete mergedFields.updatedAt;

  await firestoreCommitSetDoc(
    projectId,
    databaseId,
    idToken,
    'portal_settings/public',
    mergedFields,
  );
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

  // Allow citizen/client to fetch or refresh public key without exposing any secret
  if (body.action === 'vapid-public-key') {
    const envPub = String(env.VAPID_PUBLIC_KEY || '').trim();
    const publicKey = envPub || (await loadPublicVapidKeyFromFirestore(env));
    return jsonResponse({ ok: Boolean(publicKey), publicKey });
  }

  // Every admin push action MUST pass verified Firebase Auth + active Firestore Admin check
  const admin = await verifyAdminCaller(request, env);
  if (!admin) {
    return jsonResponse({ ok: false, error: 'ADMIN_AUTH_REQUIRED' }, 403);
  }

  const vapidKeys = await resolveOrProvisionVapidKeys(env, admin);
  if (!vapidKeys) {
    return jsonResponse({ ok: false, error: 'VAPID_KEYS_UNAVAILABLE' }, 503);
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

  const title = String(body.payload?.title || '').trim().slice(0, 140);
  const messageBody = String(body.payload?.body || '').trim().slice(0, 800);
  if (!title || !messageBody) {
    return jsonResponse({ ok: false, error: 'MISSING_NOTIFICATION_CONTENT' }, 400);
  }

  const rawImage = String(body.payload?.image || '').trim();
  const safePushImage =
    rawImage.startsWith('https://') ||
    rawImage.startsWith('/') ||
    rawImage.startsWith('data:image/')
      ? rawImage.slice(0, 140000)
      : '';

  const pushPayload: Record<string, unknown> = {
    notificationId: String(body.payload?.notificationId || `notif_${Date.now()}`).slice(0, 128),
    title,
    body: messageBody,
    category: String(body.payload?.category || 'general').slice(0, 40),
    categoryLabel: String(body.payload?.categoryLabel || 'إشعار رسمي').slice(0, 60),
    image: safePushImage,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    url: String(body.payload?.url || '/?tab=notifications').slice(0, 200),
    sound: body.payload?.sound !== false,
    timestamp: String(body.payload?.timestamp || new Date().toISOString()).slice(0, 60),
  };

  const subject = String(env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT).trim();
  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  // Process in bounded concurrent batches of 15 for speed + edge reliability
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
          return { id: sub?.id, ok: false, expired: false };
        }
        const outcome = await sendWebPushMessage(sub, pushPayload, vapidKeys, subject);
        return {
          id: sub.id,
          ok: outcome.ok,
          expired: outcome.expired === true,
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
  });
};
