/* ═══════════════════════════════════════════════════════════════
   Service worker — makes the app work offline.

   build.py replaces the two lines below with a unique BUILD_ID and the
   list of every file to cache. The id changes whenever any published file
   changes, so a phone that sees a different sw.js installs a fresh cache
   for the new build and drops the old one.

   While developing (BUILD_ID === 'dev') this worker does nothing.
═══════════════════════════════════════════════════════════════ */
const BUILD_ID = 'c551134fd192';
const PRECACHE = ["./", "css/style.css", "data/openings.json", "edit.html", "game.html", "icons/icon-192.png", "icons/icon-512.png", "img/pieces/bB.svg", "img/pieces/bK.svg", "img/pieces/bN.svg", "img/pieces/bP.svg", "img/pieces/bQ.svg", "img/pieces/bR.svg", "img/pieces/wB.svg", "img/pieces/wK.svg", "img/pieces/wN.svg", "img/pieces/wP.svg", "img/pieces/wQ.svg", "img/pieces/wR.svg", "index.html", "js/Backups/backup - Copy (2).js", "js/Backups/backup - Copy (3).js", "js/Backups/backup - Copy.js", "js/Backups/store - Copy.js", "js/backup.js", "js/editor-guard.js", "js/editor.js", "js/game.js", "js/index.js", "js/library.js", "js/notes.js", "js/progress.js", "js/settings.js", "js/store.js", "library.html", "manifest.webmanifest", "vendor/chess.min.js"];

const CACHE = 'chess-opener-' + BUILD_ID;

self.addEventListener('install', event => {
  if (BUILD_ID === 'dev') { self.skipWaiting(); return; }
  event.waitUntil(
    caches.open(CACHE)
      // cache: 'reload' skips the browser's HTTP cache, so a new build can never
      // be filled with stale copies left over from the previous one.
      .then(cache => cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' }))))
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

  // Answer only from THIS build's cache (never an older build's), ignoring the
  // query string so game.html?opening=... uses the one cached game.html.
  event.respondWith(
    caches.open(CACHE)
      .then(cache => cache.match(req, { ignoreSearch: true }))
      .then(hit => hit || fetch(req))
  );
});
