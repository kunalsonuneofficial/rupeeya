/* Rupeeya Service Worker — Android PWA Shell + Web Push Handler
 *
 * SECURITY RULE:
 *   NEVER cache Supabase API responses, authentication tokens, or any
 *   private financial/print data. Cache ONLY static app shell files.
 */

const CACHE_NAME = 'rupeeya-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/icon.svg',
  '/favicon.svg',
];

function isCacheableStaticAsset(url, request) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  // Never cache anything with Authorization header or API/auth paths
  if (request.headers.get('Authorization')) return false;
  const p = url.pathname;
  if (
    p.startsWith('/rest/') ||
    p.startsWith('/auth/') ||
    p.startsWith('/functions/') ||
    p.startsWith('/storage/') ||
    p.startsWith('/api/')
  ) {
    return false;
  }
  return (
    SHELL_ASSETS.includes(p) ||
    p.startsWith('/assets/') ||
    /\.(js|css|svg|png|woff2?)$/i.test(p)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Strictly skip cross-origin (Supabase, Google Fonts/OAuth, etc.)
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, fallback to cached app shell offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Static app assets only
  if (!isCacheableStaticAsset(url, request)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return res;
      });
    })
  );
});

// ---------------------------------------------------------------------------
// WEB PUSH NOTIFICATION EVENTS (Print-only reminders & admin alerts)
// ---------------------------------------------------------------------------

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Print Payment Reminder',
    body: 'Please check your Rupeeya print account for your pending balance.',
    url: '/print',
    tag: 'rupeeya-print-reminder',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: String(parsed.title || payload.title),
        body: String(parsed.body || parsed.message || payload.body),
        url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : '/print',
        tag: String(parsed.tag || 'rupeeya-print-reminder'),
        notificationId: parsed.notificationId || null,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag,
      renotify: true,
      data: {
        url: payload.url,
        notificationId: payload.notificationId,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification?.data?.url && event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/print';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
