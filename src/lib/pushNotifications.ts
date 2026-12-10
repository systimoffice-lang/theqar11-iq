import { auth } from './firebase';
import { playRoyalNotificationSound, unlockNotificationAudio } from './notificationSound';
import {
  saveCitizenNotificationOptIn,
  upsertCitizenPushSubscription,
} from './portal-firestore';
import type { CitizenProfile } from '../types/portal';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = String(base64String || '').trim();
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null | undefined): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export async function registerPortalServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        if (reg.waiting) {
          try {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // ignore
          }
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              try {
                installing.postMessage({ type: 'SKIP_WAITING' });
              } catch {
                // ignore
              }
            }
          });
        });
        void reg.update().catch(() => undefined);
        return reg;
      })
      .catch(() => {
        // Never cache failed null registration forever — allow retries!
        swRegistrationPromise = null;
        return null;
      });
  }
  return swRegistrationPromise;
}

async function waitForActiveServiceWorker(
  reg: ServiceWorkerRegistration,
): Promise<ServiceWorkerRegistration> {
  if (reg.active) return reg;
  const readyWithTimeout = Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((resolve) =>
      window.setTimeout(() => resolve(reg), 4500),
    ),
  ]);
  return readyWithTimeout.catch(() => reg);
}

export async function hasActivePushSubscriptionOnDevice(): Promise<boolean> {
  if (!isPushSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const reg = await registerPortalServiceWorker();
    if (!reg) return false;
    const readyReg = await waitForActiveServiceWorker(reg);
    if (!readyReg?.pushManager) return false;
    const sub = await readyReg.pushManager.getSubscription();
    return Boolean(sub && sub.endpoint);
  } catch {
    return false;
  }
}

export async function fetchPublicVapidKey(knownKey?: string): Promise<string> {
  const direct = String(knownKey || '').trim();
  if (direct.length >= 20) return direct;
  try {
    const res = await fetch('/api/push-dispatch?action=vapid-public-key', {
      cache: 'no-store',
    });
    if (!res.ok) return '';
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      publicKey?: string;
    } | null;
    return String(data?.publicKey || '').trim();
  } catch {
    return '';
  }
}

export interface SubscribeOutcome {
  ok: boolean;
  reason?: string;
}

async function subscribeBrowserPushForCitizen(
  citizen: CitizenProfile,
  vapidPublicKey: string,
): Promise<SubscribeOutcome> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'PUSH_UNSUPPORTED' };
  }
  const cleanKey = String(vapidPublicKey || '').trim();
  if (cleanKey.length < 20) {
    return { ok: false, reason: 'VAPID_KEY_MISSING' };
  }

  const reg = await registerPortalServiceWorker();
  if (!reg) {
    return { ok: false, reason: 'SW_UNAVAILABLE' };
  }

  const readyReg = await waitForActiveServiceWorker(reg);
  if (!readyReg?.pushManager) {
    return { ok: false, reason: 'PUSH_MANAGER_UNAVAILABLE' };
  }

  const appServerKey = urlBase64ToUint8Array(cleanKey);
  let subscription: PushSubscription | null = null;

  try {
    subscription = await readyReg.pushManager.getSubscription();
  } catch {
    subscription = null;
  }

  // Ensure existing subscription matches the current VAPID server key
  if (subscription?.options?.applicationServerKey) {
    const existingB64 = arrayBufferToBase64Url(subscription.options.applicationServerKey);
    if (existingB64 && existingB64 !== cleanKey) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
  }

  if (!subscription) {
    try {
      subscription = await readyReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    } catch (firstErr) {
      // If browser held a stale subscription, force-unsubscribe any leftover and retry once
      try {
        const leftover = await readyReg.pushManager.getSubscription();
        if (leftover) {
          await leftover.unsubscribe().catch(() => false);
        }
        subscription = await readyReg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      } catch (retryErr) {
        const msg =
          retryErr instanceof Error
            ? retryErr.message
            : firstErr instanceof Error
              ? firstErr.message
              : '';
        return {
          ok: false,
          reason: msg ? `PUSH_SUBSCRIBE_FAILED:${msg.slice(0, 80)}` : 'PUSH_SUBSCRIBE_FAILED',
        };
      }
    }
  }

  const json = subscription.toJSON();
  const p256dh = String(json.keys?.p256dh || '');
  const authKey = String(json.keys?.auth || '');
  if (!subscription.endpoint || !p256dh || !authKey) {
    return { ok: false, reason: 'SUBSCRIPTION_KEYS_MISSING' };
  }

  try {
    await upsertCitizenPushSubscription({
      citizenUid: citizen.uid,
      citizenName: citizen.fullName,
      citizenPhone: citizen.phone,
      endpoint: subscription.endpoint,
      p256dh,
      auth: authKey,
    });
  } catch {
    return { ok: false, reason: 'FIRESTORE_SUBSCRIPTION_SAVE_FAILED' };
  }

  return { ok: true };
}

/**
 * Silent re-sync whenever a previously opted-in citizen logs in or loads
 * the portal on a device/browser where Notification permission is already granted.
 */
export async function syncPushSubscriptionSilentlyIfGranted(
  citizen: CitizenProfile,
  knownVapidKey?: string,
): Promise<boolean> {
  if (!isPushSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  const vapidKey = await fetchPublicVapidKey(knownVapidKey);
  if (!vapidKey) return false;
  try {
    const res = await subscribeBrowserPushForCitizen(citizen, vapidKey);
    return res.ok;
  } catch {
    return false;
  }
}

export interface ActivationResult {
  status: 'activated' | 'denied' | 'ios_home_screen_required' | 'unsupported';
  pushSubscribed: boolean;
  pushError?: string;
  optInAt?: string;
}

/**
 * Activation flow triggered from Citizen Notification Gate or in-page lock-screen bar:
 * 1. Checks iOS Safari non-PWA restriction early.
 * 2. Unlocks Web Audio API chime in user gesture.
 * 3. Requests OS/Browser Notification permission.
 * 4. Registers Service Worker + Web Push subscription and binds to `citizen_push_subscriptions`.
 * 5. Persists `notificationsEnabled = true` on `citizens/{uid}`.
 */
export async function activateCitizenNotificationsComplete(
  citizen: CitizenProfile,
  knownVapidKey?: string,
  options?: { allowInAppOnlyOnIos?: boolean },
): Promise<ActivationResult> {
  await unlockNotificationAudio();

  if (isIosDevice() && !isStandalonePwa() && !options?.allowInAppOnlyOnIos) {
    return {
      status: 'ios_home_screen_required',
      pushSubscribed: false,
      pushError: 'IOS_HOME_SCREEN_REQUIRED',
    };
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    const optInAt = await saveCitizenNotificationOptIn(citizen.uid);
    return {
      status: 'unsupported',
      pushSubscribed: false,
      pushError: 'BROWSER_NOTIFICATIONS_UNSUPPORTED',
      optInAt,
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return { status: 'denied', pushSubscribed: false, pushError: 'PERMISSION_DENIED' };
  }

  let pushSubscribed = false;
  let pushError: string | undefined;

  try {
    const vapidKey = await fetchPublicVapidKey(knownVapidKey);
    if (!vapidKey) {
      pushError = 'VAPID_KEY_MISSING';
    } else {
      const outcome = await subscribeBrowserPushForCitizen(citizen, vapidKey);
      pushSubscribed = outcome.ok;
      pushError = outcome.reason;
    }
  } catch (err) {
    pushSubscribed = false;
    pushError = err instanceof Error ? err.message : 'PUSH_SUBSCRIBE_FAILED';
  }

  const optInAt = await saveCitizenNotificationOptIn(citizen.uid);
  await playRoyalNotificationSound().catch(() => undefined);

  return {
    status: 'activated',
    pushSubscribed,
    pushError,
    optInAt,
  };
}

/**
 * Verifies real lock-screen / OS notification tray display on the current phone.
 * Tries end-to-end Web Push self-test first when available, and guarantees local SW
 * notification verification so the user immediately confirms OS alerts work on this device.
 */
export async function sendSelfTestDeviceNotification(
  citizen: CitizenProfile,
  knownVapidKey?: string,
): Promise<{ ok: boolean; mode: 'webpush' | 'service_worker'; detail?: string }> {
  await unlockNotificationAudio();
  if (!isPushSupported() || Notification.permission !== 'granted') {
    return { ok: false, mode: 'service_worker', detail: 'PERMISSION_NOT_GRANTED' };
  }

  const reg = await registerPortalServiceWorker();
  if (!reg) {
    return { ok: false, mode: 'service_worker', detail: 'SW_UNAVAILABLE' };
  }
  const readyReg = await waitForActiveServiceWorker(reg);

  // Ensure subscription is fresh on this device
  const vapidKey = await fetchPublicVapidKey(knownVapidKey);
  if (vapidKey) {
    await subscribeBrowserPushForCitizen(citizen, vapidKey).catch(() => undefined);
  }

  // Try real encrypted Web Push round-trip via /api/push-dispatch when supported
  try {
    const sub = await readyReg.pushManager.getSubscription();
    const user = auth.currentUser;
    if (sub && user) {
      const json = sub.toJSON();
      const idToken = await user.getIdToken();
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth && idToken) {
        const res = await fetch('/api/push-dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: 'self-test',
            subscription: {
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            },
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          needsLocalFallback?: boolean;
          error?: string;
        } | null;
        if (res.ok && data?.ok) {
          await playRoyalNotificationSound().catch(() => undefined);
          return { ok: true, mode: 'webpush' };
        }
        if (res.ok && data && !data.needsLocalFallback && data.error) {
          return { ok: false, mode: 'webpush', detail: data.error };
        }
      }
    }
  } catch {
    // Fall through cleanly to local SW notification test
  }

  await readyReg.showNotification('🔔 اختبار تنبيه قفل الشاشة · حركة الصادقون', {
    body: 'تنبيهات هذا الهاتف جاهزة وستصل الإشعارات الرسمية بالصوت والتفاصيل.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: `local-test-${Date.now()}`,
    renotify: true,
    silent: false,
    vibrate: [240, 120, 260],
    data: { url: '/?tab=notifications' },
  } as NotificationOptions);
  await playRoyalNotificationSound().catch(() => undefined);

  return { ok: true, mode: 'service_worker' };
}
