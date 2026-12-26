/* ═══════════════════════════════════════════════════════════════
   Service worker — makes the app work offline.

   build.py replaces the two lines below with a unique BUILD_ID and the
   list of every file to cache. When you publish a new build, the phone
   sees a different sw.js, installs the new cache and drops the old one.

   While developing (BUILD_ID === 'dev') this worker does nothing.
═══════════════════════════════════════════════════════════════ */
const BUILD_ID = 'dev';
const PRECACHE = [];

const CACHE = 'chess-opener-' + BUILD_ID;

self.addEventListener('install', event => {
  if (BUILD_ID === 'dev') { self.skipWaiting(); return; }
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith('chess-opener-') && k !== CACHE)
            .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (BUILD_ID === 'dev' || req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Pages are requested as game.html?opening=...; ignore the query so the
  // cached copy of game.html is used for every opening.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req))
  );
});
