/* Service Worker: حركة الصادقون - مجموعة المركز
 * Handles background Web Push notifications (even when browser is closed or phone screen is locked),
 * rich notification display with image & vibration/sound alert, and click-through navigation.
 */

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
    category: 'إعلان هام',
    imageUrl: '',
    url: '/?citizenTab=notifications',
    soundEnabled: true,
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
        // use fallback
      }
    }
  }

  const title = payload.category
    ? `${payload.title} · ${payload.category}`
    : payload.title;

  const notificationOptions = {
    body: payload.body || fallback.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    image: payload.imageUrl || undefined,
    dir: 'rtl',
    lang: 'ar',
    tag: payload.notificationId || 'alsadiqoon-alert',
    renotify: true,
    requireInteraction: true,
    silent: payload.soundEnabled === false,
    vibrate:
      payload.soundEnabled === false
        ? undefined
        : [240, 100, 240, 100, 320],
    timestamp: Date.now(),
    data: {
      url: payload.url || '/?citizenTab=notifications',
      notificationId: payload.notificationId,
      soundEnabled: payload.soundEnabled !== false,
      title: payload.title,
      body: payload.body,
      category: payload.category,
      imageUrl: payload.imageUrl || '',
    },
  };

  const work = async () => {
    await self.registration.showNotification(title, notificationOptions);
    // Notify any currently open window tabs so foreground sound + inbox refresh immediately
    const openClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of openClients) {
      client.postMessage({
        type: 'PORTAL_PUSH_RECEIVED',
        payload,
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
    '/?citizenTab=notifications';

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
        for (const client of clients) {
          client.postMessage({ type: 'PORTAL_PUSH_SUBSCRIPTION_CHANGED' });
        }
      }),
  );
});
