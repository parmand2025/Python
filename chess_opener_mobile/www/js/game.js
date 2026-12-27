/* ═══════════════════════════════════════════════════════
   Chess Opening Trainer — Game Logic  v4
   Branch support: shows a choice panel when a move has
   alternative lines defined in the opening data.
═══════════════════════════════════════════════════════ */

const PIECE_BASE = 'img/pieces/';   // bundled copies, so the app works offline

// ── State ────────────────────────────────────────────────────────────────────
let chess          = null;
let moveIndex      = 0;
let selectedSquare = null;
let validMoves     = [];
let lastMoveFrom   = null;
let lastMoveTo     = null;
let isAnimating    = false;
let moveHistory    = [];

// Practice progress for the current run (saved via progress.js)
let runMistakes    = 0;      // wrong moves in this run
let runRecorded    = false;  // completion already counted for this run
let runPracticed   = false;  // this run already counted as "practised" (for the Recent list)

// Branch support
// Keep the original moves so restart always gets branches back
const ORIGINAL_MOVES = JSON.parse(JSON.stringify(OPENING.moves));
let branchSpliceIdx  = null; // moveIndex where we last spliced in a branch

// Annotations: persisted per opening in localStorage, keyed by position (notes.js)
let userAnnotations  = {};

const playerColor = PLAYER_COLOR === 'white' ? 'w' : 'b';

const ALL_FILES = ['a','b','c','d','e','f','g','h'];
const ALL_RANKS = [8,7,6,5,4,3,2,1];

function getOriented() {
  if (playerColor === 'w') return { files: ALL_FILES, ranks: ALL_RANKS };
  return { files: [...ALL_FILES].reverse(), ranks: [...ALL_RANKS].reverse() };
}

// ── Annotations ───────────────────────────────────────────────────────────────
// Notes are keyed by position (see notes.js), so each branch has its own.
function loadAnnotations() {
  userAnnotations = loadPositionNotes(OPENING.id, ORIGINAL_MOVES, true);
}

/** Note key for the half-move at history index i (the position after it). */
function noteKey(i) {
  return moveHistory[i] ? moveHistory[i].fen : null;
}

function saveCurrentAnnotation() {
  const key  = noteKey(moveIndex - 1);
  const text = document.getElementById('annotation-input').value.trim();
  if (!key) return;
  if (text) userAnnotations[key] = text;
  else      delete userAnnotations[key];
  savePositionNotes(OPENING.id, userAnnotations);
  renderMoveList();
}

/** "1. e4" for White's half-move, "1… e5" for Black's. */
function halfMoveLabel(i, san) {
  const num = Math.floor(i / 2) + 1;
  return (i % 2 === 0 ? num + '. ' : num + '… ') + san;
}

function refreshAnnotationInput() {
  const idx    = moveIndex - 1;
  const label  = document.getElementById('annotation-move-label');
  const input  = document.getElementById('annotation-input');
  const pairEl = document.getElementById('annotation-pair');
  pairEl.style.display = 'none';
  pairEl.textContent   = '';

  if (idx >= 0 && idx < OPENING.moves.length) {
    const moveNum = Math.floor(idx / 2) + 1;
    const side    = idx % 2 === 0 ? 'White' : 'Black';
    label.textContent = '— move ' + moveNum + ' (' + side + ': ' + OPENING.moves[idx].san + ')';
    input.value = userAnnotations[noteKey(idx)] || '';
    input.disabled = false;

    // Black's half-move: also show White's saved note for the same full move
    const prevNote = idx % 2 === 1 ? userAnnotations[noteKey(idx - 1)] : null;
    if (prevNote) {
      pairEl.textContent = '\u{1F4DD} ' + halfMoveLabel(idx - 1, moveHistory[idx - 1].san) +
                           ': ' + prevNote;
      pairEl.style.display = 'block';
    }
  } else {
    label.textContent = '';
    input.value       = '';
    input.disabled    = idx < 0;
  }
}

// ── Edit book move ────────────────────────────────────────────────────────────
function toggleEditSection() {
  const form     = document.getElementById('edit-form');
  const isHidden = form.classList.toggle('hidden');
  if (!isHidden) populateEditForm();
}

function populateEditForm() {
  const idx = moveIndex < OPENING.moves.length ? moveIndex : OPENING.moves.length - 1;
  if (idx < 0) return;
  const move    = OPENING.moves[idx];
  const moveNum = Math.floor(idx / 2) + 1;
  const side    = idx % 2 === 0 ? 'White' : 'Black';
  document.getElementById('edit-move-label').textContent =
    'Editing move ' + moveNum + ' — ' + side + ': ' + move.san;
  document.getElementById('edit-san').value     = move.san        || '';
  document.getElementById('edit-comment').value = move.comment    || '';
  document.getElementById('edit-hint').value    = move.wrong_hint || '';
  document.getElementById('edit-form').dataset.moveIdx = idx;
}

async function saveEdit() {
  const form    = document.getElementById('edit-form');
  const idx     = parseInt(form.dataset.moveIdx, 10);
  const san     = document.getElementById('edit-san').value.trim();
  const comment = document.getElementById('edit-comment').value.trim();
  const hint    = document.getElementById('edit-hint').value.trim();
  if (!san) { alert('Move (SAN) cannot be empty.'); return; }

  // Moves after a chosen branch point belong to the branch, not the main line;
  // saving them by index would overwrite the wrong main-line move.
  if (branchSpliceIdx !== null && idx >= branchSpliceIdx) {
    showComment('Moves inside a branch can only be edited in the Library editor.', 'wrong');
    form.classList.add('hidden');
    return;
  }

  try {
    await Store.patchMove(OPENING.id, idx, { san, comment, wrong_hint: hint });
    for (const m of [OPENING.moves[idx], ORIGINAL_MOVES[idx]]) {
      m.san = san; m.comment = comment; m.wrong_hint = hint;
    }
    form.classList.add('hidden');
    showComment('Book move updated (move ' + (Math.floor(idx / 2) + 1) + '): ' + san, 'info');
  } catch (e) {
    showComment('Failed to save the move: ' + e.message, 'wrong');
  }
}

// ── Init ─────────────────────────────────────────────────────────────────────
// Called by game.html once the opening has been loaded from the Store.
function initGame() {
  Settings.renderBranchToggle(document.getElementById('branch-mode'));
  chess = new Chess();
  loadAnnotations();
  buildCoordinateLabels();
  renderBoard();
  renderMoveList();
  updateProgress();
  refreshAnnotationInput();

  if (!isUserTurn()) {
    showComment('Studying the ' + OPENING.name + '. Watch White’s first move…', 'info');
    scheduleComputerMove(800);
  } else {
    showComment(
      'You are playing as ' + (PLAYER_COLOR === 'white' ? 'White' : 'Black') +
      '. Make your first move to begin the ' + OPENING.name + '.',
      'info'
    );
    maybeShowBranchForUser();
  }
}

// ── Turn helpers ─────────────────────────────────────────────────────────────
function isUserTurn() {
  return playerColor === 'w' ? moveIndex % 2 === 0 : moveIndex % 2 === 1;
}

function getKingSquare(color) {
  for (const rank of ['1','2','3','4','5','6','7','8']) {
    for (const file of ALL_FILES) {
      const sq = file + rank;
      const p  = chess.get(sq);
      if (p && p.type === 'k' && p.color === color) return sq;
    }
  }
  return null;
}

// ── Branch helpers ────────────────────────────────────────────────────────────
/** Returns true when the move at `idx` has alternative branches defined. */
function hasBranches(idx) {
  return idx < OPENING.moves.length &&
    Array.isArray(OPENING.moves[idx].branches) &&
    OPENING.moves[idx].branches.length > 0;
}

/**
 * Schedule the computer's next move, showing the branch selector first if
 * there are alternatives at the current move index.
 */
function scheduleComputerMove(delay) {
  if (moveIndex >= OPENING.moves.length) { isAnimating = false; return; }
  if (hasBranches(moveIndex)) {
    isAnimating = false;
    showBranchSelector((label, random) => {
      isAnimating = true;
      if (random) showComment('🎲 Random line: ' + label, 'info');
      // in random mode leave a moment to read which line was picked
      setTimeout(playComputerMove, random ? 1400 : (delay || 700));
    });
  } else {
    isAnimating = true;
    setTimeout(playComputerMove, delay || 900);
  }
}

/**
 * If the current move (user's turn) has branches, show the branch selector
 * so the player can choose which line to practise before playing their move.
 */
function maybeShowBranchForUser() {
  if (isUserTurn() && moveIndex < OPENING.moves.length && hasBranches(moveIndex)) {
    showBranchSelector((label, random) => {
      showComment(
        random
          ? '🎲 Random line: ' + label + ' — now play the first move of that line on the board.'
          : 'Branch selected — now play the first move of your chosen line on the board.',
        'info'
      );
    });
  }
}

/** Name shown for a line at a branch point (`branch` is null for the main line). */
function branchName(branch, i) {
  return branch ? (branch.label || ('Variation ' + i)) : 'Main Line';
}

/** Switch to the chosen line from the current move on (nothing to do for the main line). */
function applyBranchChoice(branch) {
  if (!branch) return;
  branchSpliceIdx = moveIndex;
  OPENING.moves.splice(moveIndex, OPENING.moves.length - moveIndex, ...branch.moves);
  updateProgress();
}

/** Pick the main line or one of the branches with equal probability. */
function chooseRandomBranch(resumeFn) {
  const options = [null, ...(OPENING.moves[moveIndex].branches || [])];
  const pick    = Math.floor(Math.random() * options.length);
  applyBranchChoice(options[pick]);
  hideBranchSelector();
  resumeFn(branchName(options[pick], pick), true);
}

/**
 * At a branch point: in "random" mode pick a line automatically, otherwise show the
 * picker overlay. `resumeFn(label, wasRandom)` is called once a line has been chosen.
 */
function showBranchSelector(resumeFn) {
  if (Settings.get('branchMode') === 'random') { chooseRandomBranch(resumeFn); return; }

  const m      = OPENING.moves[moveIndex];
  const optsEl = document.getElementById('branch-opts');
  optsEl.innerHTML = '';

  // Main line button
  const mainBtn = makeBranchButton('Main Line', m.san, true);
  mainBtn.addEventListener('click', () => {
    hideBranchSelector();
    resumeFn('Main Line', false);
  });
  optsEl.appendChild(mainBtn);

  // Branch buttons
  (m.branches || []).forEach((branch, i) => {
    const firstSan = branch.moves && branch.moves.length > 0 ? branch.moves[0].san : '?';
    const btn = makeBranchButton(branchName(branch, i + 1), firstSan, false);
    btn.addEventListener('click', () => {
      applyBranchChoice(branch);
      hideBranchSelector();
      resumeFn(branchName(branch, i + 1), false);
    });
    optsEl.appendChild(btn);
  });

  // One-off random pick (the Random setting makes every branch point do this)
  const rnd = document.createElement('button');
  rnd.className = 'btn-branch-opt btn-branch-random';
  rnd.textContent = '🎲 Random line';
  rnd.addEventListener('click', () => chooseRandomBranch(resumeFn));
  optsEl.appendChild(rnd);

  document.getElementById('branch-selector').style.display = 'flex';
}

function makeBranchButton(label, san, isMain) {
  const btn = document.createElement('button');
  btn.className = 'btn-branch-opt' + (isMain ? ' main-line' : '');
  const ls = document.createElement('span'); ls.className = 'bopt-label'; ls.textContent = label;
  const ss = document.createElement('span'); ss.className = 'bopt-san';   ss.textContent = san;
  btn.appendChild(ls); btn.appendChild(ss);
  return btn;
}

function hideBranchSelector() {
  document.getElementById('branch-selector').style.display = 'none';
}

// ── Board rendering ───────────────────────────────────────────────────────────
function renderBoard() {
  const boardEl = document.getElementById('chessboard');
  boardEl.innerHTML = '';
  const { files, ranks } = getOriented();
  const kingCheckSq = chess.in_check() ? getKingSquare(chess.turn()) : null;

  for (const rank of ranks) {
    for (const file of files) {
      const sq      = file + rank;
      const fileIdx = ALL_FILES.indexOf(file);
      const rankIdx = rank - 1;
      const isLight = (fileIdx + rankIdx) % 2 !== 0;

      const cell = document.createElement('div');
      cell.className  = 'sq ' + (isLight ? 'sq-light' : 'sq-dark');
      cell.dataset.sq = sq;

      if (sq === selectedSquare)                    cell.classList.add('sq-selected');
      if (sq === lastMoveFrom || sq === lastMoveTo) cell.classList.add('sq-last');
      if (sq === kingCheckSq)                       cell.classList.add('sq-check');

      if (validMoves.includes(sq)) {
        const enemy     = chess.get(sq);
        const isCapture = enemy && enemy.color !== chess.turn();
        const dot = document.createElement('div');
        dot.className = isCapture ? 'mv-ring' : 'mv-dot';
        cell.appendChild(dot);
      }

      const piece = chess.get(sq);
      if (piece) {
        const img = document.createElement('img');
        img.className = 'piece-img';
        img.src       = PIECE_BASE + piece.color + piece.type.toUpperCase() + '.svg';
        img.alt       = piece.color + piece.type;
        img.draggable = false;
        cell.appendChild(img);
      }

      cell.addEventListener('click', () => handleSquareClick(sq));
      boardEl.appendChild(cell);
    }
  }
}

// ── Coordinate labels ─────────────────────────────────────────────────────────
function buildCoordinateLabels() {
  const { files, ranks } = getOriented();

  const rankEl = document.getElementById('rank-labels-left');
  rankEl.innerHTML = '';
  for (const rank of ranks) {
    const d = document.createElement('div');
    d.className = 'coord-rank'; d.textContent = rank;
    rankEl.appendChild(d);
  }

  const fileEl = document.getElementById('file-labels');
  fileEl.innerHTML = '';
  for (const file of files) {
    const d = document.createElement('div');
    d.className = 'coord-file'; d.textContent = file;
    fileEl.appendChild(d);
  }
}

// ── Click handling ────────────────────────────────────────────────────────────
function handleSquareClick(sq) {
  if (!isUserTurn() || isAnimating) return;
  if (moveIndex >= OPENING.moves.length) return;

  const piece = chess.get(sq);

  if (selectedSquare) {
    if (validMoves.includes(sq)) {
      attemptMove(selectedSquare, sq);
    } else if (piece && piece.color === chess.turn()) {
      selectedSquare = sq;
      validMoves     = chess.moves({ square: sq, verbose: true }).map(m => m.to);
      renderBoard();
    } else {
      selectedSquare = null; validMoves = []; renderBoard();
    }
  } else {
    if (piece && piece.color === chess.turn()) {
      selectedSquare = sq;
      validMoves     = chess.moves({ square: sq, verbose: true }).map(m => m.to);
      renderBoard();
    }
  }
}

// ── Attempt a user move ───────────────────────────────────────────────────────
function attemptMove(from, to) {
  const bookEntry = OPENING.moves[moveIndex];
  const result    = chess.move({ from, to, promotion: 'q' });

  if (!result) { selectedSquare = null; validMoves = []; renderBoard(); return; }

  // First real move of this run: it now counts as practised (feeds the Recent list)
  if (!runPracticed) {
    runPracticed = true;
    Progress.recordPractice(OPENING.id, PLAYER_COLOR);
  }

  if (result.san === bookEntry.san) {
    lastMoveFrom   = from; lastMoveTo = to;
    selectedSquare = null; validMoves = [];
    moveHistory.push({ san: result.san, byUser: true, fen: positionKey(chess.fen()) });
    moveIndex++;
    renderBoard(); renderMoveList(); updateProgress(); refreshAnnotationInput();
    showMoveComment(moveIndex - 1, 'correct');

    if (moveIndex >= OPENING.moves.length) { showOpeningComplete(); return; }
    scheduleComputerMove(900);
  } else {
    chess.undo();
    selectedSquare = null; validMoves = [];
    runMistakes++;
    Progress.recordMistake(OPENING.id, PLAYER_COLOR);
    const hint = bookEntry.wrong_hint || ('The correct move is ' + bookEntry.san + '.');
    showComment('Not quite. ' + hint + '\nThe book move is: ' + bookEntry.san, 'wrong');
    renderBoard();
  }
}

// ── Computer plays book move ──────────────────────────────────────────────────
function playComputerMove() {
  if (moveIndex >= OPENING.moves.length) { isAnimating = false; return; }

  const bookEntry = OPENING.moves[moveIndex];
  const result    = chess.move(bookEntry.san);

  if (!result) {
    isAnimating = false;
    showComment('Opening data error at move ' + (moveIndex + 1) + ': ' + bookEntry.san, 'wrong');
    return;
  }

  lastMoveFrom = result.from; lastMoveTo = result.to;
  moveHistory.push({ san: result.san, byUser: false, fen: positionKey(chess.fen()) });
  moveIndex++;
  renderBoard(); renderMoveList(); updateProgress(); refreshAnnotationInput();
  showMoveComment(moveIndex - 1, 'computer');
  isAnimating = false;

  if (moveIndex >= OPENING.moves.length) {
    setTimeout(showOpeningComplete, 400);
  } else {
    // If user is next and that move has branches, offer a choice
    maybeShowBranchForUser();
  }
}

// ── Opening complete ──────────────────────────────────────────────────────────
function showOpeningComplete() {
  if (!runRecorded) {
    runRecorded = true;
    Progress.recordComplete(OPENING.id, PLAYER_COLOR, runMistakes);
  }
  showComment(
    'Opening complete! You have successfully played the ' + OPENING.name +
    ' (' + OPENING.eco + ') as ' + (PLAYER_COLOR === 'white' ? 'White' : 'Black') +
    '. Press Restart to practise again, or Home to try another opening.',
    'complete'
  );
}

// ── Go back ───────────────────────────────────────────────────────────────────
function goBack() {
  if (isAnimating || moveIndex === 0) return;

  // Close any open branch selector
  hideBranchSelector();

  const movesToUndo = moveIndex >= 2 ? 2 : 1;
  for (let i = 0; i < movesToUndo; i++) { chess.undo(); moveHistory.pop(); moveIndex--; }
  if (moveIndex > 0 && !isUserTurn()) { chess.undo(); moveHistory.pop(); moveIndex--; }

  // If we went back past the point where a branch was spliced in, restore
  if (branchSpliceIdx !== null && moveIndex <= branchSpliceIdx) {
    OPENING.moves.splice(
      branchSpliceIdx,
      OPENING.moves.length - branchSpliceIdx,
      ...ORIGINAL_MOVES.slice(branchSpliceIdx)
    );
    branchSpliceIdx = null;
  }

  selectedSquare = null; validMoves = [];
  lastMoveFrom   = null; lastMoveTo = null;
  isAnimating    = false;

  renderBoard(); renderMoveList(); updateProgress(); refreshAnnotationInput();
  showComment('Went back. Make your move again.', 'info');
}

// ── Restart ───────────────────────────────────────────────────────────────────
function restartGame() {
  // Restore original move list (including branch definitions)
  OPENING.moves  = JSON.parse(JSON.stringify(ORIGINAL_MOVES));
  branchSpliceIdx = null;

  chess = new Chess();
  moveIndex = 0; moveHistory = [];
  runMistakes = 0; runRecorded = false; runPracticed = false;
  selectedSquare = null; validMoves = [];
  lastMoveFrom   = null; lastMoveTo = null;
  isAnimating    = false;

  hideBranchSelector();
  renderBoard(); renderMoveList(); updateProgress(); refreshAnnotationInput();

  if (!isUserTurn()) {
    showComment('Restarted. Watching White’s first move…', 'info');
    scheduleComputerMove(700);
  } else {
    showComment('Restarted. Make your first move to begin the ' + OPENING.name + '!', 'info');
    maybeShowBranchForUser();
  }
}

// ── Move list ─────────────────────────────────────────────────────────────────
function renderMoveList() {
  const listEl = document.getElementById('move-list');
  listEl.innerHTML = '';

  if (!moveHistory.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--text-muted);font-size:.82rem';
    empty.textContent   = 'No moves yet.';
    listEl.appendChild(empty);
    return;
  }

  let row = null, moveNum = 1;
  for (let i = 0; i < moveHistory.length; i++) {
    const isWhite = i % 2 === 0;

    if (isWhite) {
      row = document.createElement('div');
      row.className = 'move-row';
      const num = document.createElement('span');
      num.className   = 'move-num';
      num.textContent = moveNum++ + '.';
      row.appendChild(num);
      listEl.appendChild(row);
    }

    const span = document.createElement('span');
    span.className  = isWhite ? 'move-white' : 'move-black';
    if (i === moveHistory.length - 1) span.classList.add('current');
    span.textContent = moveHistory[i].san;
    const note = userAnnotations[noteKey(i)];
    if (note) {
      span.classList.add('annotated');
      span.title = note;
    }
    if (row) row.appendChild(span);

    // Show every saved note (White's and Black's), labelled with its move
    if (note) {
      const annRow = document.createElement('div');
      annRow.className  = 'move-annotation';
      annRow.textContent = '\u{1F4DD} ' + halfMoveLabel(i, moveHistory[i].san) +
                           ': ' + note;
      listEl.appendChild(annRow);
    }
  }
  listEl.scrollTop = listEl.scrollHeight;
}

// ── Progress ──────────────────────────────────────────────────────────────────
function updateProgress() {
  const total = OPENING.moves.length;
  document.getElementById('progress-bar').style.width =
    (total > 0 ? (moveIndex / total) * 100 : 0) + '%';
  document.getElementById('progress-label').textContent =
    'Move ' + moveIndex + ' of ' + total + ' — ' + OPENING.name;
}

// ── Commentary ────────────────────────────────────────────────────────────────
const COMMENT_CFG = {
  correct:  { icon: '✅',       cls: 'comment-correct'  },
  wrong:    { icon: '❌',       cls: 'comment-wrong'    },
  computer: { icon: 'ℹ️', cls: 'comment-computer' },
  info:     { icon: 'ℹ️', cls: 'comment-info'     },
  complete: { icon: '⭐',       cls: 'comment-complete' },
};

function showComment(text, type) {
  const cfg = COMMENT_CFG[type] || COMMENT_CFG.info;
  document.getElementById('comment-card').className = 'comment-card ' + cfg.cls;
  document.getElementById('comment-icon').textContent = cfg.icon;
  document.getElementById('comment-text').textContent = text;
}

/**
 * Show the annotation for the book move at `idx` that was just played.
 * If it is Black's half-move and White's half-move of the same full move
 * also has an annotation, both are shown, each labelled with its move.
 */
function showMoveComment(idx, type) {
  const entries = [];
  if (idx % 2 === 1 && OPENING.moves[idx - 1] && OPENING.moves[idx - 1].comment) {
    entries.push(idx - 1);
  }
  if (OPENING.moves[idx] && OPENING.moves[idx].comment) entries.push(idx);

  if (entries.length === 0) { showComment('', type); return; }
  if (entries.length === 1 && entries[0] === idx) {
    showComment(OPENING.moves[idx].comment, type);
    return;
  }

  showComment('', type);
  const textEl = document.getElementById('comment-text');
  for (const i of entries) {
    const head = halfMoveLabel(i, OPENING.moves[i].san);

    const line = document.createElement('div');
    line.className = 'comment-line';
    const san = document.createElement('span');
    san.className = 'comment-line-san';
    san.textContent = head;
    line.appendChild(san);
    line.appendChild(document.createTextNode(OPENING.moves[i].comment));
    textEl.appendChild(line);
  }
}
