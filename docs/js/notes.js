/* ═══════════════════════════════════════════════════════
   Personal notes — shared by the game page and the editor.

   Notes are stored per opening in localStorage and keyed by
   POSITION (the board after the annotated move), not by move
   number, so every branch keeps its own notes and a position
   reached by a different move order shares its note.
═══════════════════════════════════════════════════════ */

/** Position key: piece placement + side to move + castling rights. */
function positionKey(fen) {
  return fen.split(' ').slice(0, 3).join(' ');
}

function notesStorageKey(openingId) { return 'chess_ann_' + openingId; }

function _readRawNotes(openingId) {
  try { return JSON.parse(localStorage.getItem(notesStorageKey(openingId)) || '{}'); }
  catch (e) { return {}; }
}

/**
 * Returns { positionKey: noteText }.
 * Older notes were keyed by move number; those are converted to positions
 * using `mainMoves` (the main line). With `persist`, the converted notes are
 * written back. Entries that can't be mapped are left untouched in storage.
 */
function loadPositionNotes(openingId, mainMoves, persist) {
  const raw   = _readRawNotes(openingId);
  const notes = {};
  const legacy = [];
  for (const [k, v] of Object.entries(raw)) {
    if (/^\d+$/.test(k)) legacy.push([Number(k), v]);
    else notes[k] = v;
  }

  if (legacy.length) {
    const ch   = new Chess();
    const keys = [];
    for (const m of mainMoves) {
      if (!ch.move(m.san)) break;
      keys.push(positionKey(ch.fen()));
    }
    const unmapped = {};
    for (const [i, v] of legacy) {
      if (keys[i]) { if (!notes[keys[i]]) notes[keys[i]] = v; }
      else unmapped[i] = v;
    }
    if (persist) {
      localStorage.setItem(notesStorageKey(openingId),
                           JSON.stringify(Object.assign({}, unmapped, notes)));
    }
  }
  return notes;
}

/** Saves position-keyed notes, preserving any not-yet-convertible legacy entries. */
function savePositionNotes(openingId, notes) {
  const raw    = _readRawNotes(openingId);
  const legacy = {};
  for (const [k, v] of Object.entries(raw)) if (/^\d+$/.test(k)) legacy[k] = v;
  localStorage.setItem(notesStorageKey(openingId),
                       JSON.stringify(Object.assign({}, legacy, notes)));
}
