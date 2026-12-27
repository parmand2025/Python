/* ═══════════════════════════════════════════════════════════════
   Store — the single data layer for the opening library.

   The app runs in one of two modes, detected at start-up:

   • "server"  Running under app.py on the PC. Reads and writes
               data/openings.json through the /api endpoints, exactly
               like the original Flask version.

   • "local"   Running as a plain website (e.g. installed on a phone).
               The bundled data/openings.json is read-only; the user's
               edits, new openings, clones and deletions are kept in this
               browser's localStorage as an overlay on top of it.

   Pages call `await Store.ready` before using anything else.
═══════════════════════════════════════════════════════════════ */

const Store = (() => {
  const OVERLAY_KEY = 'chess_opener_edits';

  let mode     = 'local';
  let defaults = [];      // bundled openings (local mode)
  let library  = [];      // what the app shows
  let overlay  = emptyOverlay();

  // ── helpers ────────────────────────────────────────────────────────────────
  function emptyOverlay() { return { edited: {}, added: {}, deleted: [] }; }
  const clone = o => JSON.parse(JSON.stringify(o));

  function loadOverlay() {
    try {
      const o = JSON.parse(localStorage.getItem(OVERLAY_KEY) || 'null');
      if (o && typeof o === 'object') {
        return { edited: o.edited || {}, added: o.added || {}, deleted: o.deleted || [] };
      }
    } catch (e) { /* fall through */ }
    return emptyOverlay();
  }

  function saveOverlay() {
    localStorage.setItem(OVERLAY_KEY, JSON.stringify(overlay));
  }

  function rebuildLibrary() {
    const gone = new Set(overlay.deleted);
    library = defaults
      .filter(d => !gone.has(d.id))
      .map(d => overlay.edited[d.id] || d)
      .concat(Object.values(overlay.added));
  }

  function slugify(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  function uniqueId(base) {
    const taken = new Set(library.map(o => o.id));
    let id = base || 'opening', n = 2;
    while (taken.has(id)) id = base + '_' + n++;
    return id;
  }

  async function fetchJson(url, opts) {
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
    return res.json();
  }

  async function api(method, url, body) {
    return fetchJson(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function detectServer() {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 1500);
      const res = await fetch('api/ping', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(timer);
      if (!res.ok) return false;
      const j = await res.json();
      return j && j.app === 'chess_opener';
    } catch (e) { return false; }
  }

  // ── start-up ───────────────────────────────────────────────────────────────
  async function init() {
    if (await detectServer()) {
      mode    = 'server';
      library = await fetchJson('api/openings', { cache: 'no-store' });
      // A service worker would serve stale files while developing on the PC.
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations()
          .then(rs => rs.forEach(r => r.unregister())).catch(() => {});
      }
    } else {
      mode     = 'local';
      defaults = await fetchJson('data/openings.json');
      overlay  = loadOverlay();
      rebuildLibrary();
      registerServiceWorker();
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});   // ask the browser not to evict our data
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' &&
        location.hostname !== '127.0.0.1') return;
    // updateViaCache 'none' + an explicit update() make every visit look for a new
    // build (browsers otherwise may wait up to a day), so published changes arrive
    // the next time the phone is online.
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(reg => reg.update())
      .catch(() => {});
  }

  async function reloadServerLibrary() {
    library = await fetchJson('api/openings', { cache: 'no-store' });
  }

  // ── recently edited (kept per device) ──────────────────────────────────────
  const RECENT_KEY = 'chess_opener_recent_edits';
  function recentIds() {
    try {
      const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function markEdited(id) {
    const next = [id].concat(recentIds().filter(x => x !== id)).slice(0, 30);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  }

  // ── library import ─────────────────────────────────────────────────────────
  function stable(v) {                       // compare ignoring key order
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    }
    return JSON.stringify(v);
  }
  const content = o => stable([o.eco || '', o.category || '', o.description || '', o.moves]);

  /** Current library plus what is new or different in `incoming`. */
  function mergeLibraries(current, incoming) {
    const merged = current.slice(), copies = [];
    let added = 0;
    for (const o of incoming) {
      const mine = merged.find(x => x.id === o.id);
      if (!mine) { merged.push(clone(o)); added++; continue; }
      const have = merged.some(x => (x.id === o.id || x.id.startsWith(o.id + '_import')) &&
                                    content(x) === content(o));
      if (have) continue;
      let id = o.id + '_import', n = 2;
      while (merged.some(x => x.id === id)) id = o.id + '_import' + n++;
      merged.push(Object.assign(clone(o), { id, name: o.name + ' (imported)' }));
      copies.push([o.id, id]);
    }
    return { merged, added, copies };
  }

  // ── public API ─────────────────────────────────────────────────────────────
  const ready = init();

  return {
    ready,
    get mode() { return mode; },

    /** All openings (treat as read-only). */
    list() { return library; },

    /** The last 10 openings edited on this device, newest first. */
    recentlyEdited() {
      return recentIds().map(id => library.find(o => o.id === id)).filter(Boolean).slice(0, 10);
    },

    /** A deep copy of one opening, or null. */
    get(id) {
      const o = library.find(x => x.id === id);
      return o ? clone(o) : null;
    },

    categories() { return [...new Set(library.map(o => o.category || 'Other'))].sort(); },

    async create(data) {
      const name = (data.name || '').trim();
      if (!name) throw new Error('Name is required');
      if (mode === 'server') {
        const r = await api('POST', 'api/openings', data);
        await reloadServerLibrary();
        markEdited(r.id);
        return r.id;
      }
      const id = uniqueId(slugify(name));
      overlay.added[id] = {
        id, name,
        eco:         (data.eco || '').trim(),
        category:    (data.category || 'Other').trim() || 'Other',
        description: (data.description || '').trim(),
        moves:       clone(data.moves || []),
      };
      saveOverlay(); rebuildLibrary();
      markEdited(id);
      return id;
    },

    async update(id, fields) {
      if (mode === 'server') {
        await api('PUT', 'api/openings/' + encodeURIComponent(id), fields);
        await reloadServerLibrary();
        markEdited(id);
        return;
      }
      const cur = library.find(o => o.id === id);
      if (!cur) throw new Error('Unknown opening ' + id);
      const next = clone(cur);
      for (const f of ['name', 'eco', 'category', 'description', 'moves']) {
        if (f in fields) next[f] = clone(fields[f]);
      }
      markEdited(id);
      if (overlay.added[id]) overlay.added[id] = next;
      else                   overlay.edited[id] = next;
      saveOverlay(); rebuildLibrary();
    },

    async remove(id) {
      if (mode === 'server') {
        await api('DELETE', 'api/openings/' + encodeURIComponent(id));
        await reloadServerLibrary();
        return;
      }
      if (overlay.added[id]) delete overlay.added[id];
      else {
        delete overlay.edited[id];
        if (!overlay.deleted.includes(id)) overlay.deleted.push(id);
      }
      saveOverlay(); rebuildLibrary();
    },

    async clone(id) {
      if (mode === 'server') {
        const r = await api('POST', 'api/openings/' + encodeURIComponent(id) + '/clone');
        await reloadServerLibrary();
        markEdited(r.id);
        return r.id;
      }
      const src = library.find(o => o.id === id);
      if (!src) throw new Error('Unknown opening ' + id);
      const copy = clone(src);
      copy.id   = uniqueId(src.id + '_var');
      copy.name = src.name + ' (copy)';
      overlay.added[copy.id] = copy;
      saveOverlay(); rebuildLibrary();
      markEdited(copy.id);
      return copy.id;
    },

    /** Change san / comment / wrong_hint of a single main-line move. */
    async patchMove(id, idx, fields) {
      if (mode === 'server') {
        await api('PATCH', 'api/opening/' + encodeURIComponent(id) + '/move/' + idx, fields);
        await reloadServerLibrary();
        markEdited(id);
        return;
      }
      const cur = library.find(o => o.id === id);
      if (!cur || idx < 0 || idx >= cur.moves.length) throw new Error('Bad move index');
      const next = clone(cur);
      for (const f of ['san', 'comment', 'wrong_hint']) {
        if (f in fields) next.moves[idx][f] = fields[f];
      }
      markEdited(id);
      if (overlay.added[id]) overlay.added[id] = next;
      else                   overlay.edited[id] = next;
      saveOverlay(); rebuildLibrary();
    },

    // ── local-mode extras (no-ops on the PC server) ──────────────────────────
    /** True if this opening differs from the bundled version (local mode). */
    isEdited(id)  { return mode === 'local' && !!overlay.edited[id]; },
    isCustom(id)  { return mode === 'local' && !!overlay.added[id]; },

    /** Throw away local edits to a bundled opening and use the bundled one again. */
    resetOpening(id) {
      if (mode !== 'local') return;
      delete overlay.edited[id];
      saveOverlay(); rebuildLibrary();
    },

    hasLocalEdits() {
      return mode === 'local' &&
        (Object.keys(overlay.edited).length + Object.keys(overlay.added).length +
         overlay.deleted.length) > 0;
    },

    /** The overlay, for backups. */
    getOverlay() { return clone(overlay); },

    /** Restore an overlay from a backup (local mode). */
    setOverlay(o) {
      if (mode !== 'local') return;
      overlay = { edited: (o && o.edited) || {}, added: (o && o.added) || {},
                  deleted: (o && o.deleted) || [] };
      saveOverlay(); rebuildLibrary();
    },

    /**
     * Import a library from a backup, in either mode. `how` is 'merge' or 'replace'.
     */
    async importLibrary(openings, how) {
      const valid = Array.isArray(openings) && openings.length &&
        openings.every(o => o && o.id && o.name && Array.isArray(o.moves));
      if (!valid) throw new Error('The backup has no usable opening library.');
      const result = how === 'replace'
        ? { merged: openings, added: 0, copies: [] }
        : mergeLibraries(library, openings);
      if (mode === 'server') {
        await api('PUT', 'api/library', result.merged);
        await reloadServerLibrary();
      } else {
        this.replaceLibrary(result.merged);
      }
      return result;
    },

    /**
     * Make the library equal to `openings` (a full snapshot from the PC) by
     * recording the differences from the bundled data as the overlay.
     */
    replaceLibrary(openings) {
      if (mode !== 'local') return;
      const next = emptyOverlay();
      const byId = new Map(defaults.map(d => [d.id, d]));
      const incoming = new Set();
      for (const o of openings) {
        incoming.add(o.id);
        const d = byId.get(o.id);
        if (!d)                                                    next.added[o.id]  = clone(o);
        else if (JSON.stringify(d) !== JSON.stringify(o))          next.edited[o.id] = clone(o);
      }
      for (const d of defaults) if (!incoming.has(d.id)) next.deleted.push(d.id);
      overlay = next;
      saveOverlay(); rebuildLibrary();
    },
  };
})();

/**
 * Load scripts one after another (so they run in order), then resolve.
 * Used by pages that must wait for Store.ready before their main script runs.
 */
function loadScripts(urls) {
  return urls.reduce((p, url) => p.then(() => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load ' + url));
    document.head.appendChild(s);
  })), Promise.resolve());
}

/** Explains a start-up failure in plain words. */
function loadErrorText(err) {
  if (location.protocol === 'file:') {
    return 'This page was opened straight from the file. Start the app with start.bat and open ' +
           'http://127.0.0.1:5001 instead (or use the published website on your phone).';
  }
  return 'Could not load the openings: ' + err.message;
}

/** Tiny HTML escaper for pages that build markup from data. */
function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
