/* ═══════════════════════════════════════════════════════════════
   Service worker — makes the app work offline.

   build.py replaces the two lines below with a unique BUILD_ID and the
   list of every file to cache. When you publish a new build, the phone
   sees a different sw.js, installs the new cache and drops the old one.

   While developing (BUILD_ID === 'dev') this worker does nothing.
═══════════════════════════════════════════════════════════════ */
const BUILD_ID = '1dcd43dc2c7a';
const PRECACHE = ["./", "css/style.css", "data/openings.json", "edit.html", "game.html", "icons/icon-192.png", "icons/icon-512.png", "img/pieces/bB.svg", "img/pieces/bK.svg", "img/pieces/bN.svg", "img/pieces/bP.svg", "img/pieces/bQ.svg", "img/pieces/bR.svg", "img/pieces/wB.svg", "img/pieces/wK.svg", "img/pieces/wN.svg", "img/pieces/wP.svg", "img/pieces/wQ.svg", "img/pieces/wR.svg", "index.html", "js/backup.js", "js/editor.js", "js/game.js", "js/index.js", "js/library.js", "js/notes.js", "js/progress.js", "js/store.js", "library.html", "manifest.webmanifest", "vendor/chess.min.js"];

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
