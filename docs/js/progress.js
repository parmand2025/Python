/* ═══════════════════════════════════════════════════════
   Practice progress — kept in this browser's localStorage.

   For every opening and colour we remember:
     completed  how many times the whole line was played to the end
     perfect    how many of those had no wrong moves
     mistakes   total wrong moves
     last       when it was last completed or got a wrong move (ms)
═══════════════════════════════════════════════════════ */

const Progress = (() => {
  const KEY = 'chess_opener_progress';

  function readAll() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || '{}');
      return (o && typeof o === 'object') ? o : {};
    } catch (e) { return {}; }
  }

  function writeAll(all) { localStorage.setItem(KEY, JSON.stringify(all)); }

  function blank() { return { completed: 0, perfect: 0, mistakes: 0, last: 0 }; }

  function touch(id, color, fn) {
    const all = readAll();
    if (!all[id]) all[id] = {};
    all[id][color] = Object.assign(blank(), all[id][color]);
    fn(all[id][color]);
    all[id][color].last = Date.now();
    writeAll(all);
  }

  return {
    /** { white: {...}, black: {...} } for one opening (always both keys). */
    get(id) {
      const e = readAll()[id] || {};
      return { white: Object.assign(blank(), e.white), black: Object.assign(blank(), e.black) };
    },

    recordMistake(id, color) { touch(id, color, e => { e.mistakes++; }); },

    /** The player made a move in a game: counts as "practised" (updates `last`). */
    recordPractice(id, color) { touch(id, color, () => {}); },

    /**
     * The most recently practised openings, newest first:
     * [{ id, color, last }]. `exists(id)` can drop openings that were deleted
     * (so they don't use up one of the `limit` places).
     */
    getRecent(limit, exists) {
      const rows = [];
      for (const [id, e] of Object.entries(readAll())) {
        if (exists && !exists(id)) continue;
        const w = (e.white && e.white.last) || 0;
        const b = (e.black && e.black.last) || 0;
        const last = Math.max(w, b);
        if (last > 0) rows.push({ id, color: w >= b ? 'white' : 'black', last });
      }
      rows.sort((a, c) => c.last - a.last);
      return rows.slice(0, limit);
    },

    /** `runMistakes` = wrong moves made during this run. */
    recordComplete(id, color, runMistakes) {
      touch(id, color, e => { e.completed++; if (!runMistakes) e.perfect++; });
    },

    getAll()   { return readAll(); },
    setAll(o)  { writeAll(o && typeof o === 'object' ? o : {}); },
    hasAny()   { return Object.keys(readAll()).length > 0; },
  };
})();
