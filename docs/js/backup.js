/* ═══════════════════════════════════════════════════════
   Backup & restore

   Everything personal lives in this browser's localStorage:
     • notes       (chess_ann_<openingId>)
     • progress    (chess_opener_progress)
     • edits       (local mode only — see store.js)

   A backup file bundles all of it, plus a full snapshot of the library,
   so nothing is lost if browser data is cleared or you switch device.
═══════════════════════════════════════════════════════ */

const Backup = (() => {
  const NOTE_PREFIX = 'chess_ann_';
  const LAST_KEY    = 'chess_opener_last_backup';

  function collectNotes() {
    const notes = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(NOTE_PREFIX)) {
        try { notes[k.slice(NOTE_PREFIX.length)] = JSON.parse(localStorage.getItem(k)); }
        catch (e) { /* skip unreadable entry */ }
      }
    }
    return notes;
  }

  function noteCount(notes) {
    return Object.values(notes).reduce((n, o) => n + Object.keys(o || {}).length, 0);
  }

  function collect() {
    return {
      app:      'chess_opener',
      format:   1,
      exported: new Date().toISOString(),
      mode:     Store.mode,
      notes:    collectNotes(),
      progress: Progress.getAll(),
      settings: Settings.getAll(),
      edits:    Store.mode === 'local' ? Store.getOverlay() : null,
      openings: Store.list(),
    };
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportBackup() {
    const data = collect();
    const day  = new Date().toISOString().slice(0, 10);
    download('chess_opener_backup_' + day + '.json', JSON.stringify(data, null, 2));
    localStorage.setItem(LAST_KEY, String(Date.now()));
    return data;
  }

  const SEP = ' | ';

  /** Combine two notes without repeating or losing text. */
  function mergeText(mine, theirs) {
    const parts = String(mine || '').split(SEP).filter(Boolean);
    for (const p of String(theirs || '').split(SEP).filter(Boolean)) {
      if (parts.some(x => x.startsWith(p))) continue;     // already have it
      const i = parts.findIndex(x => p.startsWith(x));
      if (i >= 0) parts[i] = p;                           // longer version of a note
      else parts.push(p);                                 // different: keep both
    }
    return parts.join(SEP);
  }

  function mergeNotes(incoming) {
    const local = collectNotes();
    for (const [id, theirs] of Object.entries(incoming)) {
      const merged = Object.assign({}, local[id]);
      for (const [key, text] of Object.entries(theirs || {})) {
        merged[key] = mergeText(merged[key], text);
      }
      localStorage.setItem(NOTE_PREFIX + id, JSON.stringify(merged));
    }
  }

  /** Keep the higher value of each count, so importing twice changes nothing. */
  function mergeProgress(incoming) {
    const all = Progress.getAll();
    for (const [id, colors] of Object.entries(incoming)) {
      all[id] = all[id] || {};
      for (const [color, theirs] of Object.entries(colors || {})) {
        const mine = Object.assign({}, all[id][color]);
        for (const f of ['completed', 'perfect', 'mistakes', 'last']) {
          mine[f] = Math.max(mine[f] || 0, theirs[f] || 0);
        }
        all[id][color] = mine;
      }
    }
    Progress.setAll(all);
  }

  /** Apply a parsed backup. Returns a human-readable summary. */
  async function applyBackup(data, how) {
    const replace = how === 'replace';
    // Library first: if it fails, nothing else has been changed.
    let lib = null;
    if (data.openings) lib = await Store.importLibrary(data.openings, how);

    if (data.notes) {
      if (replace) {
        for (const k of Object.keys(collectNotes())) localStorage.removeItem(NOTE_PREFIX + k);
      }
      mergeNotes(data.notes);
      // an imported copy of an opening gets that opening's notes too
      for (const [from, to] of (lib ? lib.copies : [])) {
        if (data.notes[from]) mergeNotes({ [to]: data.notes[from] });
      }
    }
    if (data.progress) {
      if (replace) Progress.setAll(data.progress);
      else mergeProgress(data.progress);
    }

    let libraryMsg = 'No library in the file.';
    if (lib) {
      libraryMsg = replace ? 'Library replaced.'
        : 'Library merged: ' + lib.added + ' new, ' + lib.copies.length + ' added as copies.';
    }
    return (replace ? 'Replaced notes' : 'Merged notes') +
           (data.progress ? ' and progress' : '') + '. ' + libraryMsg;
  }

    /** Resolves to 'merge', 'replace' or null (cancel). */
  function askImportChoice(when) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      const page = getComputedStyle(document.body);
      d.style.cssText = 'max-width:320px;padding:16px;border-radius:8px';
      d.style.background = page.backgroundColor;
      d.style.color = page.color;
      d.innerHTML =
        '<form method="dialog">' +
          '<p class="bk-question"></p>' +
          '<p><b>Merge</b> combines openings, notes and progress. <b>Replace</b> overwrites ' +
            'them with the file\'s version, including deletions.</p>' +
          '<button class="btn-ctrl" value="merge">Merge</button> ' +
          '<button class="btn-ctrl" value="replace">Replace</button> ' +
          '<button class="btn-ctrl" value="cancel">Cancel</button>' +
        '</form>';
      d.querySelector('.bk-question').textContent = 'Import the backup from ' + when + '?';
      d.addEventListener('close', () => {
        const choice = d.returnValue;
        d.remove();
        resolve(choice === 'merge' || choice === 'replace' ? choice : null);
      });
      document.body.appendChild(d);
      d.showModal();
    });
  }
  function readFile(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload  = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsText(file);
    });
  }

  async function importFile(file) {
    let data;
    try { data = JSON.parse(await readFile(file)); }
    catch (e) { throw new Error('That file is not a valid backup (could not read it as JSON).'); }
    if (!data || data.app !== 'chess_opener') {
      throw new Error('That file is not a Chess Opener backup.');
    }
    const when = data.exported ? new Date(data.exported).toLocaleString() : 'unknown date';
    const choice = await askImportChoice(when);
    return choice ? applyBackup(data, choice) : null;
  }

  function lastBackupText() {
    const t = Number(localStorage.getItem(LAST_KEY) || 0);
    return t ? 'Last backup: ' + new Date(t).toLocaleString() : 'Last backup: never';
  }

  function hasUnbackedData() {
    const t = Number(localStorage.getItem(LAST_KEY) || 0);
    return !t && (noteCount(collectNotes()) > 0 || Progress.hasAny() || Store.hasLocalEdits());
  }

  /** Fill `container` with the backup controls. */
  function renderPanel(container) {
    const notes = collectNotes();
    container.className = 'backup-panel';
    container.innerHTML =
      '<div class="backup-title">&#128190; Backup &amp; restore</div>' +
      '<p class="backup-text">Your notes, practice progress' +
        (Store.mode === 'local' ? ' and edits' : '') +
        ' are stored in this browser only. Export a backup file now and then — ' +
        'import it on another device, or after browser data is cleared.</p>' +
      '<div class="backup-stats"></div>' +
      '<div class="backup-origin">Notes and progress are stored for <b>' + location.origin +
        '</b> in this browser. A different address (localhost vs 127.0.0.1), browser or ' +
        'profile has its own, separate storage.</div>' +
      '<div class="backup-actions">' +
        '<button class="btn-ctrl" id="bk-export">&#11015; Export backup</button>' +
        '<button class="btn-ctrl" id="bk-import">&#11014; Import backup&hellip;</button>' +
        '<input type="file" id="bk-file" accept="application/json,.json" hidden>' +
      '</div>' +
      '<div class="backup-msg" id="bk-msg" role="status"></div>';

    const stats = container.querySelector('.backup-stats');
    const msg   = container.querySelector('#bk-msg');

    function refreshStats() {
      const n = collectNotes();
      stats.textContent = noteCount(n) + ' notes on ' + Object.keys(n).length +
        ' openings · ' + lastBackupText();
      const warn = hasUnbackedData();
      stats.classList.toggle('backup-warn', warn);
      const det = container.closest('details');
      const summary = det && det.querySelector('summary');
      if (summary) {
        summary.classList.toggle('backup-warn', warn);
        summary.textContent = '💾 Backup & restore' + (warn ? ' — not backed up yet' : '');
      }
    }
    refreshStats();

    container.querySelector('#bk-export').addEventListener('click', () => {
      exportBackup();
      msg.textContent = 'Backup downloaded — keep the file somewhere safe.';
      refreshStats();
    });

    const fileInput = container.querySelector('#bk-file');
    container.querySelector('#bk-import').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const f = fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      try {
        const result = await importFile(f);
        if (result) { msg.textContent = result + ' Reloading…'; setTimeout(() => location.reload(), 1200); }
      } catch (e) { msg.textContent = e.message; }
    });
  }

  return { exportBackup, importFile, renderPanel, collect };
})();
