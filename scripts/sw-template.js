/* Glowup service worker: serves hashed assets from cache so repeat visits barely touch the host. */
const CACHE = 'glowup-__VERSION__';
const PRECACHE = "__PRECACHE__";

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Offline, each address opens on its own page: the document photo tool has one with its own title.
    const page = /\/3x4\/?$/.test(new URL(request.url).pathname) ? '3x4.html' : 'index.html';
    event.respondWith(fetch(request).catch(() => caches.match(page)));
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
