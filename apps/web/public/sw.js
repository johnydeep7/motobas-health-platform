/*
 * The site's service worker. Deliberately small, because a service worker is the easiest way to break a working site.
 *
 * What it never does:
 *   - it never answers anything under /api/: bookings, sessions, announcements and analytics are always the network,
 *     so no visitor ever sees a stale booking or a stale announcement, and a switched-off announcement really is off;
 *   - it never caches an HTML page, so a deploy is visible on the next navigation and no one is served yesterday's page;
 *   - it caches only the build's immutable, content-hashed assets and the icons, which cannot go stale by definition.
 *
 * What it does: keeps the site's own icons and build output out of the network on a repeat visit, shows a small
 * offline page instead of the browser's error when the phone has no connection, and displays the appointment reminder a
 * patient asked for (Web Push: the browser's own free push service, no SMS and no message credit).
 */
const VERSION = 'motobas-v2';
const CACHE = `${VERSION}-static`;
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/icons/icon-192.png', '/icons/icon-512.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/** Immutable build output: a hit is always the right bytes, because the file name changes when the bytes change. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') cache.put(request, response.clone());
  return response;
}

/** A page: always the network, and only when the network is truly gone does the offline page stand in. */
async function networkWithOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE);
    return (await cache.match(OFFLINE)) ?? new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The API is never cached, in either direction.
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === 'navigate') event.respondWith(networkWithOffline(request));
});

/*
 * Appointment reminders. The patient turned these on from their own booking, so the payload is theirs: a title, one or
 * two lines and the page to open. Nothing is fetched and nothing is cached here; a notification that cannot be read is
 * still shown, because a silent push is a permission the browser takes away.
 */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = typeof data.title === 'string' && data.title ? data.title : 'تذكير بموعدك';
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    lang: 'ar',
    dir: 'rtl',
    tag: typeof data.tag === 'string' && data.tag ? data.tag : 'motobas-reminder',
    data: { url: typeof data.url === 'string' && data.url ? data.url : '/manage-booking' },
  }));
});

/** A tap opens the booking the patient already has on this device, focusing the tab when it is already open. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/manage-booking', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of open) {
      if (client.url === target && 'focus' in client) return client.focus();
    }
    return self.clients.openWindow(target);
  })());
});
