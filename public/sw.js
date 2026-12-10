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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__')) return;
  // Network-first pass-through ensures Chromium/Android installability heuristics
  // recognize an active fetch-capable Service Worker while keeping content live.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/') || Response.error()),
    );
  }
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

  const cleanTitle = String(payload.title || fallback.title).trim();
  const cleanBody = String(payload.body || fallback.body).trim();
  const notifTitle = cleanTitle;
  const formattedBody = badgeLabel && !cleanBody.startsWith(badgeLabel)
    ? `${badgeLabel} — ${cleanBody}`
    : cleanBody;

  const resolvedImage = resolveAbsoluteUrl(payload.image || payload.imageUrl);
  const wantSound = payload.sound !== false && payload.soundEnabled !== false;
  const targetUrl = payload.url || '/?tab=notifications';

  const notificationOptions = {
    body: formattedBody,
    icon: resolveAbsoluteUrl(payload.icon || '/pwa-192x192.png'),
    badge: resolveAbsoluteUrl(payload.badge || '/pwa-192x192.png'),
    image: resolvedImage,
    dir: 'rtl',
    lang: 'ar',
    tag: payload.notificationId || 'alsadiqoon-alert',
    renotify: true,
    requireInteraction: true,
    silent: !wantSound,
    vibrate: wantSound ? [280, 120, 280, 120, 360] : undefined,
    timestamp: Date.now(),
    actions: [
      { action: 'open', title: 'عرض التفاصيل' },
      { action: 'close', title: 'إغلاق' },
    ],
    data: {
      url: targetUrl,
      notificationId: payload.notificationId,
      sound: wantSound,
      title: cleanTitle,
      body: cleanBody,
      category: payload.category || 'general_services',
      categoryLabel: badgeLabel,
      image: resolvedImage || '',
    },
  };

  const work = async () => {
    try {
      await self.registration.showNotification(notifTitle, notificationOptions);
    } catch {
      // Fallback without actions/image on older browsers that restrict options
      await self.registration.showNotification(notifTitle, {
        body: formattedBody,
        icon: resolveAbsoluteUrl('/pwa-192x192.png'),
        dir: 'rtl',
        lang: 'ar',
        tag: payload.notificationId || 'alsadiqoon-alert',
        renotify: true,
        silent: !wantSound,
        data: notificationOptions.data,
      });
    }

    const openClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of openClients) {
      client.postMessage({
        type: 'PORTAL_PUSH_RECEIVED',
        payload: {
          ...payload,
          title: cleanTitle,
          body: cleanBody,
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
  if (event.action === 'close') {
    return;
  }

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

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function clientListOrEmpty(list) {
  return Array.isArray(list) ? list : [];
}
