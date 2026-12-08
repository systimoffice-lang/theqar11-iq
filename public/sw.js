/* Service Worker: حركة الصادقون - مجموعة المركز
 * Handles background Web Push notifications (even when browser is closed or phone screen is locked),
 * rich notification display with absolute image URL & vibration/sound alert, and click-through navigation.
 */

const CATEGORY_LABELS = {
  appointments: 'التعيينات والوظائف',
  new_registration: 'تسجيل جديد',
  land_plots: 'قطع الأراضي',
  general_services: 'الخدمات العامة',
  urgent: 'تنبيه هام',
};

function resolveAbsoluteUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return undefined;
  try {
    return new URL(val, self.location.origin).href;
  } catch {
    return undefined;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const fallback = {
    title: 'إشعار رسمي · حركة الصادقون - مجموعة المركز',
    body: 'لديك تحديث أو إعلان جديد في ملفك الشخصي.',
    category: 'urgent',
    categoryLabel: 'تنبيه رسمي',
    image: '',
    url: '/?tab=notifications',
    sound: true,
    notificationId: 'portal-' + Date.now(),
  };

  let payload = fallback;
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...fallback,
          ...parsed,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) {
          payload = { ...fallback, body: text };
        }
      } catch {
        // keep fallback
      }
    }
  }

  const badgeLabel =
    payload.categoryLabel ||
    CATEGORY_LABELS[payload.category] ||
    (payload.category && CATEGORY_LABELS[String(payload.category)]) ||
    'إشعار رسمي';

  const notifTitle = badgeLabel
    ? `${payload.title} · ${badgeLabel}`
    : payload.title;

  const resolvedImage = resolveAbsoluteUrl(payload.image || payload.imageUrl);
  const wantSound = payload.sound !== false && payload.soundEnabled !== false;
  const targetUrl = payload.url || '/?tab=notifications';

  const notificationOptions = {
    body: payload.body || fallback.body,
    icon: resolveAbsoluteUrl('/pwa-192x192.png'),
    badge: resolveAbsoluteUrl('/pwa-192x192.png'),
    image: resolvedImage,
    dir: 'rtl',
    lang: 'ar',
    tag: payload.notificationId || 'alsadiqoon-alert',
    renotify: true,
    requireInteraction: true,
    silent: !wantSound,
    vibrate: wantSound ? [260, 110, 260, 110, 340] : undefined,
    timestamp: Date.now(),
    data: {
      url: targetUrl,
      notificationId: payload.notificationId,
      sound: wantSound,
      title: payload.title,
      body: payload.body,
      categoryLabel: badgeLabel,
      image: resolvedImage || '',
    },
  };

  const work = async () => {
    await self.registration.showNotification(notifTitle, notificationOptions);
    const openClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of openClients) {
      client.postMessage({
        type: 'PORTAL_PUSH_RECEIVED',
        payload: {
          ...payload,
          sound: wantSound,
          categoryLabel: badgeLabel,
          image: resolvedImage || '',
        },
      });
    }
  };

  event.waitUntil(work());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification &&
      event.notification.data &&
      event.notification.data.url) ||
    '/?tab=notifications';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'PORTAL_NOTIFICATION_OPEN',
              url: targetUrl,
              notificationId:
                event.notification?.data?.notificationId || null,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clientListOrEmpty(clients)) {
          client.postMessage({ type: 'PORTAL_PUSH_SUBSCRIPTION_CHANGED' });
        }
      }),
  );
});

function clientListOrEmpty(list) {
  return Array.isArray(list) ? list : [];
}
