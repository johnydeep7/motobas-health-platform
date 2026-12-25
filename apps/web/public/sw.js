/*
 * The site's service worker. Deliberately small, because a service worker is the easiest way to break a working site.
 *
 * What it never does:
 *   - it never answers anything under /api/: bookings, sessions, announcements and analytics are always the network,
 *     so no visitor ever sees a stale booking or a stale announcement, and a switched-off announcement really is off;
 *   - it never caches an HTML page, so a deploy is visible on the next navigation and no one is served yesterday's page;
 *   - it caches only the build's immutable, content-hashed assets and the icons, which cannot go stale by definition.
 *
 * What it does: keeps the site's own icons out of the network on a repeat visit, shows a small offline page instead of
 * the browser's error when the phone has no connection, and displays the appointment reminder a patient asked for
 * (Web Push: the browser's own free push service, no SMS and no message credit).
 *
 * Build output is fetched from the network first and only answered from the cache when the phone is offline. The file
 * names in this build do not change when their contents do, so the old cache-first rule kept serving yesterday's
 * JavaScript to anyone who had the site open before a deploy: the page looked current and the code behind it was old.
 */
const VERSION = 'motobas-v4';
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

/** The site's own icons: the bytes behind a name never change, so the cache can answer without asking. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') cache.put(request, response.clone());
  return response;
}

/**
 * Build output: the network decides, and the cache answers only when the phone is offline. A deploy is then live on the
 * next load instead of whenever the browser happens to drop its copy.
 */
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // `no-cache` means "revalidate with the server", not "do not cache": the browser may still hold a copy stored
    // under the old year-long rule, and without this it would keep using it without asking. A revalidation costs a 304
    // when the file is unchanged, and brings the new bytes when it is not.
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok && response.type === 'basic') cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw error;
  }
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
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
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
