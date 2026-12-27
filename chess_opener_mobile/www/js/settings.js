/* ═══════════════════════════════════════════════════════
   Settings — small preferences kept in this browser's localStorage
   (and included in backups).

     branchMode   'ask'     show the branch picker at branch points
                  'random'  pick a line at random, for every opening
═══════════════════════════════════════════════════════ */

const Settings = (() => {
  const KEY      = 'chess_opener_settings';
  const DEFAULTS = { branchMode: 'ask' };
  const VALID    = { branchMode: ['ask', 'random'] };

  function clean(o) {
    const out = Object.assign({}, DEFAULTS);
    if (o && typeof o === 'object') {
      for (const k of Object.keys(DEFAULTS)) {
        if (k in o && (!VALID[k] || VALID[k].includes(o[k]))) out[k] = o[k];
      }
    }
    return out;
  }

  function read() {
    try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return clean(null); }
  }

  return {
    get(key)        { return read()[key]; },
    set(key, value) { const o = read(); o[key] = value; localStorage.setItem(KEY, JSON.stringify(clean(o))); },
    getAll()        { return read(); },
    setAll(o)       { localStorage.setItem(KEY, JSON.stringify(clean(o))); },

    /**
     * Fill `container` with the "At branch points: [Let me choose | Random]" control.
     * `onChange(mode)` is called after the player changes it.
     */
    renderBranchToggle(container, onChange) {
      container.innerHTML =
        '<span class="setting-label">&#128256; At branch points:</span>' +
        '<div class="seg" role="group" aria-label="How branches are chosen">' +
          '<button type="button" class="seg-btn" data-mode="ask">Let me choose</button>' +
          '<button type="button" class="seg-btn" data-mode="random">&#127922; Random</button>' +
        '</div>';

      const buttons = [...container.querySelectorAll('.seg-btn')];
      const refresh = () => {
        const mode = Settings.get('branchMode');
        buttons.forEach(b => {
          const on = b.dataset.mode === mode;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      };
      buttons.forEach(b => b.addEventListener('click', () => {
        Settings.set('branchMode', b.dataset.mode);
        refresh();
        if (onChange) onChange(b.dataset.mode);
      }));
      refresh();
    },
  };
})();
