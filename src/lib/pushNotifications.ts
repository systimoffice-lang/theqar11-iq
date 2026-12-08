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
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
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
        void reg.update().catch(() => undefined);
        return reg;
      })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export async function hasActivePushSubscriptionOnDevice(): Promise<boolean> {
  if (!isPushSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    const reg = await registerPortalServiceWorker();
    if (!reg?.pushManager) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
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

async function subscribeBrowserPushForCitizen(
  citizen: CitizenProfile,
  vapidPublicKey: string,
): Promise<boolean> {
  if (!isPushSupported() || !vapidPublicKey) return false;

  const reg = await registerPortalServiceWorker();
  if (!reg) return false;
  const readyReg = await navigator.serviceWorker.ready.catch(() => reg);
  if (!readyReg?.pushManager) return false;

  const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
  let subscription = await readyReg.pushManager.getSubscription();

  // Ensure existing subscription matches the current VAPID server key
  if (subscription?.options?.applicationServerKey) {
    const existingB64 = arrayBufferToBase64Url(subscription.options.applicationServerKey);
    if (existingB64 && existingB64 !== vapidPublicKey) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await readyReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

  const json = subscription.toJSON();
  const p256dh = String(json.keys?.p256dh || '');
  const auth = String(json.keys?.auth || '');
  if (!subscription.endpoint || !p256dh || !auth) return false;

  await upsertCitizenPushSubscription({
    citizenUid: citizen.uid,
    citizenName: citizen.fullName,
    citizenPhone: citizen.phone,
    endpoint: subscription.endpoint,
    p256dh,
    auth,
  });

  return true;
}

/**
 * Silent re-sync whenever a previously opted-in citizen logs in on a new browser/device
 * where permission is already granted.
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
    return await subscribeBrowserPushForCitizen(citizen, vapidKey);
  } catch {
    return false;
  }
}

export interface ActivationResult {
  status: 'activated' | 'denied' | 'ios_home_screen_required' | 'unsupported';
  pushSubscribed: boolean;
  optInAt?: string;
}

/**
 * Mandatory first-time activation flow triggered from the Citizen Notification Gate:
 * 1. Unlocks Web Audio API chime in user gesture.
 * 2. Requests OS/Browser Notification permission.
 * 3. Registers Service Worker + Web Push subscription and binds to `citizen_push_subscriptions`.
 * 4. Persists `notificationsEnabled = true` permanently on `citizens/{uid}`.
 */
export async function activateCitizenNotificationsComplete(
  citizen: CitizenProfile,
  knownVapidKey?: string,
): Promise<ActivationResult> {
  await unlockNotificationAudio();

  if (typeof window === 'undefined' || !('Notification' in window)) {
    if (isIosDevice() && !isStandalonePwa()) {
      return { status: 'ios_home_screen_required', pushSubscribed: false };
    }
    const optInAt = await saveCitizenNotificationOptIn(citizen.uid);
    return { status: 'unsupported', pushSubscribed: false, optInAt };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return { status: 'denied', pushSubscribed: false };
  }

  let pushSubscribed = false;
  try {
    const vapidKey = await fetchPublicVapidKey(knownVapidKey);
    if (vapidKey) {
      pushSubscribed = await subscribeBrowserPushForCitizen(citizen, vapidKey);
    }
  } catch {
    pushSubscribed = false;
  }

  const optInAt = await saveCitizenNotificationOptIn(citizen.uid);
  await playRoyalNotificationSound().catch(() => undefined);

  return {
    status: 'activated',
    pushSubscribed,
    optInAt,
  };
}
