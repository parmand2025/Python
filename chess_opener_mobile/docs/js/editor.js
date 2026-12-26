/* ════════════════════════════════════════════════════════════
   Chess Opening Editor  v5
   • Full branch-move editor: navigate, annotate, undo, sub-branch
════════════════════════════════════════════════════════════ */

const PIECE_BASE = 'img/pieces/';   // bundled copies, so the app works offline

// ── Main-line state ───────────────────────────────────────────────────────────
let chess          = new Chess();
let opening        = JSON.parse(JSON.stringify(OPENING_DATA));
let pendingFrom    = null;
let pendingTo      = null;
let pendingSan     = null;
let selectedSquare = null;
let validMoves     = [];
let editingIdx     = null;   // index of move currently being inline-edited
let viewingIdx     = null;   // null = end-of-sequence; integer = preview position
let boardFlipped   = false;

// ── Branch-edit state ─────────────────────────────────────────────────────────
let branchEditMode   = false;
let branchParentIdx  = null;
let branchEditIdx    = null;
let branchMoves      = [];
let branchChess      = null;
let branchViewingIdx = null;   // null = end; integer = preview position within branch
let branchEditingIdx = null;   // index of branch move being inline-edited
let branchBaseFen    = null;   // FEN at start of current branch context
let branchCtxStack   = [];     // stack for nested branch editing

// ── Rename state ──────────────────────────────────────────────────────────────
let renamingBranch     = null;   // { moveIdx, branchIdx }
let renamingBranchMove = null;   // { branchMoveIdx, subBranchIdx }

const ALL_FILES = ['a','b','c','d','e','f','g','h'];
const ALL_RANKS = [8,7,6,5,4,3,2,1];

function getFiles() { return boardFlipped ? [...ALL_FILES].reverse() : ALL_FILES; }
function getRanks() { return boardFlipped ? [...ALL_RANKS].reverse() : ALL_RANKS; }

// ── Init ──────────────────────────────────────────────────────────────────────
// Called by edit.html once the opening has been loaded from the Store
// (OPENING_DATA is set on window before this script runs).
function initEditor() {
  replayAllMoves();
  buildCoords();
  renderBoard();
  renderMoveList();
  updateDelBtn();
}

function replayAllMoves() {
  chess = new Chess();
  for (const m of opening.moves) {
    const ok = chess.move(m.san);
    if (!ok) { console.warn('Invalid move in opening data:', m.san); break; }
  }
}

// ── Chess resolution ──────────────────────────────────────────────────────────
function resolveChess() {
  if (branchEditMode) {
    if (branchViewingIdx !== null) {
      const tmp = new Chess(branchBaseFen);
      for (let k = 0; k <= branchViewingIdx && k < branchMoves.length; k++) {
        tmp.move(branchMoves[k].san);
      }
      return tmp;
    }
    return branchChess;
  }
  if (viewingIdx !== null) {
    const tmp = new Chess();
    for (let k = 0; k <= viewingIdx && k < opening.moves.length; k++) {
      tmp.move(opening.moves[k].san);
    }
    return tmp;
  }
  return chess;
}

function getActiveChess() { return branchEditMode ? branchChess : chess; }

// ── Board rendering ───────────────────────────────────────────────────────────
function buildCoords() {
  const rankEl = document.getElementById('rank-labels-left');
  rankEl.innerHTML = '';
  for (const rank of getRanks()) {
    const d = document.createElement('div');
    d.className = 'coord-rank'; d.textContent = rank;
    rankEl.appendChild(d);
  }
  const fileEl = document.getElementById('file-labels');
  fileEl.innerHTML = '';
  for (const file of getFiles()) {
    const d = document.createElement('div');
    d.className = 'coord-file'; d.textContent = file;
    fileEl.appendChild(d);
  }
}

function renderBoard() {
  const ch      = resolveChess();
  const boardEl = document.getElementById('chessboard');
  boardEl.innerHTML = '';

  for (const rank of getRanks()) {
    for (const file of getFiles()) {
      const sq      = file + rank;
      const fileIdx = ALL_FILES.indexOf(file);
      const rankIdx = rank - 1;
      const isLight = (fileIdx + rankIdx) % 2 !== 0;

      const cell = document.createElement('div');
      cell.className  = 'sq ' + (isLight ? 'sq-light' : 'sq-dark');
      cell.dataset.sq = sq;

      if (sq === selectedSquare)                  cell.classList.add('sq-selected');
      if (sq === pendingFrom || sq === pendingTo) cell.classList.add('sq-last');

      if (validMoves.includes(sq)) {
        const dot = document.createElement('div');
        dot.className = ch.get(sq) ? 'mv-ring' : 'mv-dot';
        cell.appendChild(dot);
      }

      const piece = ch.get(sq);
      if (piece) {
        const img = document.createElement('img');
        img.className = 'piece-img';
        img.src       = PIECE_BASE + piece.color + piece.type.toUpperCase() + '.svg';
        img.draggable = false;
        cell.appendChild(img);
      }

      cell.addEventListener('click', () => handleSquareClick(sq));
      boardEl.appendChild(cell);
    }
  }
}

function flipBoard() {
  boardFlipped = !boardFlipped;
  buildCoords();
  renderBoard();
}

// ── Main-line preview navigation ──────────────────────────────────────────────
function jumpToMove(i) {
  if (branchEditMode) return;
  if (pendingSan !== null) return;
  editingIdx     = null;
  renamingBranch = null;
  viewingIdx     = i;
  selectedSquare = null;
  validMoves     = [];
  renderBoard();
  renderMoveList();
  document.getElementById('btn-jump-end').style.display = '';
  const lbl = document.getElementById('board-preview-label');
  const fullMv = Math.floor(i / 2) + 1;
  const side   = i % 2 === 0 ? 'White' : 'Black';
  lbl.textContent = 'Viewing move ' + fullMv + ' (' + side + ': ' + opening.moves[i].san +
                    ') — click the board or ▶ End to resume editing';
  lbl.style.visibility = 'visible';
  updateDelBtn();
}

function jumpToEnd() {
  viewingIdx     = null;
  selectedSquare = null;
  validMoves     = [];
  renderBoard();
  renderMoveList();
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  updateDelBtn();
}

// ── Branch preview navigation ─────────────────────────────────────────────────
function jumpToBranchMove(i) {
  if (pendingSan !== null) return;
  branchEditingIdx   = null;
  renamingBranchMove = null;
  branchViewingIdx   = i;
  selectedSquare     = null;
  validMoves         = [];
  renderBoard();
  renderBranchMoveList();
  document.getElementById('btn-jump-end').style.display = '';
  const lbl    = document.getElementById('board-preview-label');
  const absIdx = branchParentIdx + i;
  const fullMv = Math.floor(absIdx / 2) + 1;
  const side   = absIdx % 2 === 0 ? 'White' : 'Black';
  lbl.textContent = 'Viewing branch move ' + fullMv + ' (' + side + ': ' + branchMoves[i].san +
                    ') — click the board or ▶ End to resume';
  lbl.style.visibility = 'visible';
  updateDelBtn();
}

function jumpToBranchEnd() {
  branchViewingIdx = null;
  selectedSquare   = null;
  validMoves       = [];
  renderBoard();
  renderBranchMoveList();
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  updateDelBtn();
}

function handleJumpEnd() {
  if (branchEditMode) jumpToBranchEnd();
  else jumpToEnd();
}

// ── Board click handling ──────────────────────────────────────────────────────
function handleSquareClick(sq) {
  if (pendingSan !== null) return;

  if (branchEditMode && branchViewingIdx !== null) { jumpToBranchEnd(); return; }
  if (!branchEditMode && viewingIdx !== null)      { jumpToEnd();       return; }

  const ch    = getActiveChess();
  const piece = ch.get(sq);

  if (selectedSquare) {
    if (validMoves.includes(sq)) {
      stageMoveFromBoard(selectedSquare, sq);
    } else if (piece && piece.color === ch.turn()) {
      selectedSquare = sq;
      validMoves     = ch.moves({ square: sq, verbose: true }).map(m => m.to);
      renderBoard();
    } else {
      selectedSquare = null; validMoves = []; renderBoard();
    }
  } else {
    if (piece && piece.color === ch.turn()) {
      selectedSquare = sq;
      validMoves     = ch.moves({ square: sq, verbose: true }).map(m => m.to);
      renderBoard();
    }
  }
}

// ── Stage a move for confirmation ─────────────────────────────────────────────
function stageMoveFromBoard(from, to) {
  const ch     = getActiveChess();
  const result = ch.move({ from, to, promotion: 'q' });
  if (!result) return;

  pendingFrom = from;
  pendingTo   = to;
  pendingSan  = result.san;
  selectedSquare = null;
  validMoves     = [];

  document.getElementById('pending-san').textContent    = result.san;
  document.getElementById('pending-comment').value      = '';
  document.getElementById('pending-hint').value         = '';
  document.getElementById('pending-area').style.display = 'block';
  document.getElementById('pending-comment').focus();

  renderBoard();
}

// ── Confirm / discard pending move ────────────────────────────────────────────
function confirmPending() {
  if (!pendingSan) return;

  const newMove = {
    san:        pendingSan,
    comment:    document.getElementById('pending-comment').value.trim(),
    wrong_hint: document.getElementById('pending-hint').value.trim()
                || 'The correct move is ' + pendingSan + '.',
  };

  if (branchEditMode) {
    branchMoves.push(newMove);
    renderBranchMoveList();
  } else {
    opening.moves.push(newMove);
    renderMoveList();
    updateDelBtn();
  }

  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare = null; validMoves = [];
  document.getElementById('pending-area').style.display = 'none';
  renderBoard();
}

function discardPending() {
  if (!pendingSan) return;
  getActiveChess().undo();
  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare = null; validMoves = [];
  document.getElementById('pending-area').style.display = 'none';
  renderBoard();
}

// ── Undo last move ────────────────────────────────────────────────────────────
function deleteLastMove() {
  if (pendingSan !== null) return;
  if (branchEditMode && branchViewingIdx !== null) return;
  if (!branchEditMode && viewingIdx !== null) return;

  if (branchEditMode) {
    if (branchMoves.length === 0) return;
    branchChess.undo();
    branchMoves.pop();
    renderBranchMoveList();
    renderBoard();
  } else {
    if (opening.moves.length === 0) return;
    chess.undo();
    opening.moves.pop();
    renderMoveList();
    renderBoard();
    updateDelBtn();
  }
}

function updateDelBtn() {
  const btn = document.getElementById('btn-del-last');
  if (branchEditMode) {
    btn.disabled = branchMoves.length === 0 || pendingSan !== null || branchViewingIdx !== null;
  } else {
    btn.disabled = opening.moves.length === 0 || pendingSan !== null || viewingIdx !== null;
  }
}

// ── Branch edit: shared setup ─────────────────────────────────────────────────
function _enterBranchCommon(moveIdx) {
  viewingIdx         = null;
  editingIdx         = null;
  renamingBranch     = null;
  branchViewingIdx   = null;
  branchEditingIdx   = null;
  renamingBranchMove = null;
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  document.getElementById('branch-btn-back').style.display = 'none';

  branchEditMode  = true;
  branchParentIdx = moveIdx;
  branchCtxStack  = [];
  selectedSquare  = null;
  validMoves      = [];

  // FEN right before this branch starts (after main-line moves 0..moveIdx-1)
  const tmp = new Chess();
  for (let k = 0; k < moveIdx; k++) tmp.move(opening.moves[k].san);
  branchBaseFen = tmp.fen();
}

// ── New branch at a main-line move ────────────────────────────────────────────
function enterBranchMode(event, moveIdx) {
  if (event) event.stopPropagation();
  if (pendingSan !== null) { alert('Please confirm or discard the pending move first.'); return; }

  _enterBranchCommon(moveIdx);
  branchEditIdx = null;
  branchMoves   = [];
  branchChess   = new Chess(branchBaseFen);

  const fullMove = Math.floor(moveIdx / 2) + 1;
  const side     = moveIdx % 2 === 0 ? 'White' : 'Black';
  document.getElementById('branch-banner-title').textContent = '⑂ New Branch';
  document.getElementById('branch-banner-info').textContent =
    'Alternative to move ' + fullMove + ' (' + side + '): main line plays "' +
    opening.moves[moveIdx].san + '"';
  document.getElementById('branch-label-inp').value = '';
  document.getElementById('branch-banner').style.display = 'flex';

  renderBranchMoveList();
  renderMoveList();
  renderBoard();
  updateDelBtn();
  document.getElementById('branch-label-inp').focus();
}

// ── Edit existing branch ──────────────────────────────────────────────────────
function editBranchMoves(event, moveIdx, branchIdx) {
  if (event) event.stopPropagation();
  if (pendingSan !== null) { alert('Please confirm or discard the pending move first.'); return; }

  _enterBranchCommon(moveIdx);
  branchEditIdx = branchIdx;

  const branch = opening.moves[moveIdx].branches[branchIdx];
  branchMoves  = JSON.parse(JSON.stringify(branch.moves));
  branchChess  = new Chess(branchBaseFen);
  for (const bm of branchMoves) branchChess.move(bm.san);

  const fullMove = Math.floor(moveIdx / 2) + 1;
  const side     = moveIdx % 2 === 0 ? 'White' : 'Black';
  document.getElementById('branch-banner-title').textContent = '⑂ Edit Branch';
  document.getElementById('branch-banner-info').textContent =
    'Editing "' + (branch.label || ('Variation ' + (branchIdx + 1))) +
    '" — branching at move ' + fullMove + ' (' + side + ')';
  document.getElementById('branch-label-inp').value = branch.label || '';
  document.getElementById('branch-banner').style.display = 'flex';

  renderBranchMoveList();
  renderMoveList();
  renderBoard();
  updateDelBtn();
  document.getElementById('branch-label-inp').focus();
}

// ── New sub-branch at a branch move ──────────────────────────────────────────
function enterSubBranchMode(event, branchMoveIdx) {
  if (event) event.stopPropagation();
  if (pendingSan !== null) { alert('Please confirm or discard the pending move first.'); return; }

  branchCtxStack.push({
    branchParentIdx:  branchParentIdx,
    branchEditIdx:    branchEditIdx,
    branchMoves:      branchMoves,
    branchChess:      branchChess,
    branchBaseFen:    branchBaseFen,
    branchLabel:      document.getElementById('branch-label-inp').value,
    bannerTitle:      document.getElementById('branch-banner-title').textContent,
    bannerInfo:       document.getElementById('branch-banner-info').textContent,
    subBranchHostIdx: branchMoveIdx,
  });

  const newParentIdx = branchParentIdx + branchMoveIdx;
  const tmp = new Chess(branchBaseFen);
  for (let k = 0; k < branchMoveIdx; k++) tmp.move(branchMoves[k].san);
  const newBaseFen = tmp.fen();

  const hostMoves = branchCtxStack[branchCtxStack.length - 1].branchMoves;

  branchParentIdx    = newParentIdx;
  branchEditIdx      = null;
  branchBaseFen      = newBaseFen;
  branchViewingIdx   = null;
  branchEditingIdx   = null;
  renamingBranchMove = null;
  branchMoves        = [];
  branchChess        = new Chess(newBaseFen);

  const fullMove = Math.floor(newParentIdx / 2) + 1;
  const side     = newParentIdx % 2 === 0 ? 'White' : 'Black';

  document.getElementById('branch-banner-title').textContent =
    '⑂ Sub-Branch (Level ' + branchCtxStack.length + ')';
  document.getElementById('branch-banner-info').textContent =
    'Alternative to move ' + fullMove + ' (' + side + '): branch plays "' +
    hostMoves[branchMoveIdx].san + '"';
  document.getElementById('branch-label-inp').value = '';
  document.getElementById('branch-btn-back').style.display = '';
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare = null; validMoves = [];
  document.getElementById('pending-area').style.display = 'none';

  renderBranchMoveList();
  renderBoard();
  updateDelBtn();
  document.getElementById('branch-label-inp').focus();
}

// ── Edit existing sub-branch ──────────────────────────────────────────────────
function editSubBranchMoves(event, branchMoveIdx, subBranchIdx) {
  if (event) event.stopPropagation();
  if (pendingSan !== null) { alert('Please confirm or discard the pending move first.'); return; }

  branchCtxStack.push({
    branchParentIdx:  branchParentIdx,
    branchEditIdx:    branchEditIdx,
    branchMoves:      branchMoves,
    branchChess:      branchChess,
    branchBaseFen:    branchBaseFen,
    branchLabel:      document.getElementById('branch-label-inp').value,
    bannerTitle:      document.getElementById('branch-banner-title').textContent,
    bannerInfo:       document.getElementById('branch-banner-info').textContent,
    subBranchHostIdx: branchMoveIdx,
  });

  const newParentIdx = branchParentIdx + branchMoveIdx;
  const tmp = new Chess(branchBaseFen);
  for (let k = 0; k < branchMoveIdx; k++) tmp.move(branchMoves[k].san);
  const newBaseFen = tmp.fen();

  const subBranch = branchMoves[branchMoveIdx].branches[subBranchIdx];

  branchParentIdx    = newParentIdx;
  branchEditIdx      = subBranchIdx;
  branchBaseFen      = newBaseFen;
  branchViewingIdx   = null;
  branchEditingIdx   = null;
  renamingBranchMove = null;
  branchMoves        = JSON.parse(JSON.stringify(subBranch.moves));
  branchChess        = new Chess(newBaseFen);
  for (const bm of branchMoves) branchChess.move(bm.san);

  const fullMove = Math.floor(newParentIdx / 2) + 1;
  const side     = newParentIdx % 2 === 0 ? 'White' : 'Black';

  document.getElementById('branch-banner-title').textContent =
    '⑂ Edit Sub-Branch (Level ' + branchCtxStack.length + ')';
  document.getElementById('branch-banner-info').textContent =
    'Editing "' + (subBranch.label || ('Variation ' + (subBranchIdx + 1))) +
    '" — branching at move ' + fullMove + ' (' + side + ')';
  document.getElementById('branch-label-inp').value = subBranch.label || '';
  document.getElementById('branch-btn-back').style.display = '';
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare = null; validMoves = [];
  document.getElementById('pending-area').style.display = 'none';

  renderBranchMoveList();
  renderBoard();
  updateDelBtn();
  document.getElementById('branch-label-inp').focus();
}

// ── Pop one level of branch context ──────────────────────────────────────────
function popBranchContext() {
  if (branchCtxStack.length === 0) return;

  const ctx         = branchCtxStack[branchCtxStack.length - 1];
  const parentMoves = ctx.branchMoves;
  const hostIdx     = ctx.subBranchHostIdx;

  if (branchMoves.length > 0) {
    if (!parentMoves[hostIdx].branches) parentMoves[hostIdx].branches = [];
    const existLabel = (branchEditIdx !== null && parentMoves[hostIdx].branches[branchEditIdx])
                       ? (parentMoves[hostIdx].branches[branchEditIdx].label || '')
                       : '';
    const label = document.getElementById('branch-label-inp').value.trim()
                  || existLabel
                  || ('Variation ' + (parentMoves[hostIdx].branches.length + 1));
    if (branchEditIdx !== null && parentMoves[hostIdx].branches[branchEditIdx]) {
      parentMoves[hostIdx].branches[branchEditIdx].label = label;
      parentMoves[hostIdx].branches[branchEditIdx].moves = JSON.parse(JSON.stringify(branchMoves));
    } else {
      parentMoves[hostIdx].branches.push({ label: label, moves: JSON.parse(JSON.stringify(branchMoves)) });
    }
  }

  branchCtxStack.pop();

  branchParentIdx    = ctx.branchParentIdx;
  branchEditIdx      = ctx.branchEditIdx;
  branchMoves        = ctx.branchMoves;
  branchChess        = ctx.branchChess;
  branchBaseFen      = ctx.branchBaseFen;
  branchViewingIdx   = null;
  branchEditingIdx   = null;
  renamingBranchMove = null;
  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare = null; validMoves = [];

  document.getElementById('branch-label-inp').value = ctx.branchLabel;
  document.getElementById('branch-banner-title').textContent = ctx.bannerTitle;
  document.getElementById('branch-banner-info').textContent  = ctx.bannerInfo;
  document.getElementById('pending-area').style.display = 'none';
  document.getElementById('btn-jump-end').style.display = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  document.getElementById('branch-btn-back').style.display =
    branchCtxStack.length > 0 ? '' : 'none';

  renderBranchMoveList();
  renderBoard();
  updateDelBtn();
}

// ── Save / cancel branch ──────────────────────────────────────────────────────
function confirmBranchEdit() {
  closeBranchConfirm();   // no-op if modal not showing
  // Unwind nested contexts first (saving each level)
  while (branchCtxStack.length > 0) {
    const ctx         = branchCtxStack[branchCtxStack.length - 1];
    const parentMoves = ctx.branchMoves;
    const hostIdx     = ctx.subBranchHostIdx;

    if (branchMoves.length > 0) {
      if (!parentMoves[hostIdx].branches) parentMoves[hostIdx].branches = [];
      const existLabel = (branchEditIdx !== null && parentMoves[hostIdx].branches[branchEditIdx])
                         ? (parentMoves[hostIdx].branches[branchEditIdx].label || '')
                         : '';
      const lbl = document.getElementById('branch-label-inp').value.trim()
                  || existLabel
                  || ('Variation ' + (parentMoves[hostIdx].branches.length + 1));
      if (branchEditIdx !== null && parentMoves[hostIdx].branches[branchEditIdx]) {
        parentMoves[hostIdx].branches[branchEditIdx].label = lbl;
        parentMoves[hostIdx].branches[branchEditIdx].moves = JSON.parse(JSON.stringify(branchMoves));
      } else {
        parentMoves[hostIdx].branches.push({ label: lbl, moves: JSON.parse(JSON.stringify(branchMoves)) });
      }
    }

    branchCtxStack.pop();
    branchParentIdx = ctx.branchParentIdx;
    branchEditIdx   = ctx.branchEditIdx;
    branchMoves     = ctx.branchMoves;
    document.getElementById('branch-label-inp').value = ctx.branchLabel;
  }

  if (branchMoves.length === 0) {
    alert('Add at least one move to the branch before saving.');
    renderBranchMoveList();
    renderBoard();
    updateDelBtn();
    return;
  }

  const existingBranches = opening.moves[branchParentIdx].branches || [];
  const label = document.getElementById('branch-label-inp').value.trim()
                || (branchEditIdx !== null
                    ? (existingBranches[branchEditIdx] || {}).label || 'Variation ' + (branchEditIdx + 1)
                    : 'Variation ' + (existingBranches.length + 1));

  if (branchEditIdx !== null) {
    opening.moves[branchParentIdx].branches[branchEditIdx].label = label;
    opening.moves[branchParentIdx].branches[branchEditIdx].moves = JSON.parse(JSON.stringify(branchMoves));
  } else {
    if (!opening.moves[branchParentIdx].branches) opening.moves[branchParentIdx].branches = [];
    opening.moves[branchParentIdx].branches.push({
      label: label,
      moves: JSON.parse(JSON.stringify(branchMoves)),
    });
  }

  exitBranchMode();
  renderMoveList();
}

function cancelBranchEdit() {
  const hasChanges = branchMoves.length > 0 || branchCtxStack.length > 0;
  if (hasChanges) { showBranchConfirm(); return; }
  _forceCancelBranchEdit();
}

function showBranchConfirm() {
  document.getElementById('branch-confirm-modal').style.display = 'flex';
}

function closeBranchConfirm() {
  document.getElementById('branch-confirm-modal').style.display = 'none';
}

function _forceCancelBranchEdit() {
  closeBranchConfirm();
  branchCtxStack = [];
  exitBranchMode();
  renderMoveList();
}

function exitBranchMode() {
  branchEditMode     = false;
  branchParentIdx    = null;
  branchEditIdx      = null;
  branchMoves        = [];
  branchChess        = null;
  branchViewingIdx   = null;
  branchEditingIdx   = null;
  branchBaseFen      = null;
  branchCtxStack     = [];
  renamingBranchMove = null;
  pendingFrom = pendingTo = pendingSan = null;
  selectedSquare     = null;
  validMoves         = [];
  viewingIdx         = null;

  document.getElementById('branch-banner').style.display  = 'none';
  document.getElementById('pending-area').style.display   = 'none';
  document.getElementById('btn-jump-end').style.display   = 'none';
  document.getElementById('board-preview-label').style.visibility = 'hidden';
  document.getElementById('branch-btn-back').style.display = 'none';

  renderBoard();
  updateDelBtn();
}

// ── Branch-move inline editing ────────────────────────────────────────────────
function startEditBranchMove(event, i) {
  if (event) event.stopPropagation();
  if (pendingSan !== null) return;
  renamingBranchMove = null;
  branchEditingIdx   = i;
  branchViewingIdx   = i;
  selectedSquare = null; validMoves = [];
  renderBoard();
  renderBranchMoveList();
  document.getElementById('btn-jump-end').style.display = '';
  const lbl    = document.getElementById('board-preview-label');
  const absIdx = branchParentIdx + i;
  const fullMv = Math.floor(absIdx / 2) + 1;
  const side   = absIdx % 2 === 0 ? 'White' : 'Black';
  lbl.textContent = 'Editing branch move ' + fullMv + ' (' + side + ': ' + branchMoves[i].san + ')';
  lbl.style.visibility = 'visible';
  updateDelBtn();
  setTimeout(() => { const ta = document.getElementById('bmc-' + i); if (ta) ta.focus(); }, 0);
}

function saveEditBranchMove(i) {
  branchMoves[i].comment    = document.getElementById('bmc-' + i).value.trim();
  branchMoves[i].wrong_hint = document.getElementById('bmh-' + i).value.trim();
  branchEditingIdx = null;
  renderBranchMoveList();
}

function cancelEditBranchMove() {
  branchEditingIdx = null;
  renderBranchMoveList();
}

// ── Sub-branch rename / delete ────────────────────────────────────────────────
function startRenameBranchMove(event, branchMoveIdx, subBranchIdx) {
  event.stopPropagation();
  renamingBranchMove = { branchMoveIdx, subBranchIdx };
  branchEditingIdx = null;
  renderBranchMoveList();
  const inp = document.getElementById('bm-rename-inp');
  if (inp) { inp.focus(); inp.select(); }
}

function saveRenameBranchMove(branchMoveIdx, subBranchIdx) {
  const inp = document.getElementById('bm-rename-inp');
  if (inp) {
    const val = inp.value.trim();
    if (val) branchMoves[branchMoveIdx].branches[subBranchIdx].label = val;
  }
  renamingBranchMove = null;
  renderBranchMoveList();
}

function cancelRenameBranchMove() {
  renamingBranchMove = null;
  renderBranchMoveList();
}

function deleteSubBranch(event, branchMoveIdx, subBranchIdx) {
  event.stopPropagation();
  if (!confirm('Delete this sub-branch?')) return;
  branchMoves[branchMoveIdx].branches.splice(subBranchIdx, 1);
  if (branchMoves[branchMoveIdx].branches.length === 0) delete branchMoves[branchMoveIdx].branches;
  if (renamingBranchMove &&
      renamingBranchMove.branchMoveIdx === branchMoveIdx &&
      renamingBranchMove.subBranchIdx === subBranchIdx) renamingBranchMove = null;
  renderBranchMoveList();
}

// ── Branch move list rendering ────────────────────────────────────────────────
function renderBranchMoveList() {
  const listEl = document.getElementById('branch-move-list');
  const badge  = document.getElementById('branch-move-count');
  const notes  = loadPersonalNotes();
  const fenCh  = new Chess(branchBaseFen);
  badge.textContent = branchMoves.length + ' moves';

  if (branchMoves.length === 0) {
    listEl.innerHTML = '<div class="bmer-no-moves">No moves yet — click a piece on the board to start.</div>';
    updateDelBtn();
    return;
  }

  listEl.innerHTML = branchMoves.map((m, i) => {
    const absIdx  = branchParentIdx + i;
    const fullMv  = Math.floor(absIdx / 2) + 1;
    const isWhite = absIdx % 2 === 0;
    const label   = isWhite ? fullMv + '. ' + m.san : m.san;
    const isLast  = i === branchMoves.length - 1;
    const isView  = branchViewingIdx === i;
    const branches = m.branches || [];
    fenCh.move(m.san);
    const note = notes[positionKey(fenCh.fen())];

    if (branchEditingIdx === i) {
      return `
        <div class="bmer bmer-active-edit${isView ? ' bmer-viewing' : ''}" id="bmer-${i}"
             onclick="event.stopPropagation()">
          <div class="bmer-head">
            <span class="bmer-san">${esc(label)}</span>
            <span class="mer-side">${isWhite ? 'White' : 'Black'}</span>
          </div>
          <div class="edit-field" style="margin-top:0.3rem">
            <label class="edit-label">Comment</label>
            <textarea id="bmc-${i}" class="edit-textarea" rows="2"
                      onclick="event.stopPropagation()">${esc(m.comment || '')}</textarea>
          </div>
          <div class="edit-field">
            <label class="edit-label">Wrong-move hint</label>
            <textarea id="bmh-${i}" class="edit-textarea" rows="2"
                      onclick="event.stopPropagation()">${esc(m.wrong_hint || '')}</textarea>
          </div>
          <div class="edit-actions">
            <button class="btn-cancel-edit"
                    onclick="event.stopPropagation();cancelEditBranchMove()">Cancel</button>
            <button class="btn-save-edit"
                    onclick="event.stopPropagation();saveEditBranchMove(${i})">&#10003; Save</button>
          </div>
          ${renderPersonalNote(note)}
          ${renderBranchChips(branches, i, true)}
        </div>`;
    }

    const preview  = (m.comment || '').slice(0, 60);
    const ellipsis = (m.comment || '').length > 60 ? '…' : '';
    return `
      <div class="bmer${isLast ? ' bmer-last' : ''}${isView ? ' bmer-viewing' : ''}"
           id="bmer-${i}" onclick="jumpToBranchMove(${i})">
        <div class="bmer-head">
          <span class="bmer-san">${esc(label)}</span>
          ${isLast ? '<span class="mer-last-badge">last</span>' : ''}
          <span class="mer-edit-hint">click to preview</span>
          <button class="btn-edit-bmove" title="Edit comment &amp; hint"
                  onclick="startEditBranchMove(event,${i})">&#9998; Edit</button>
          <button class="btn-add-subbranch" title="Add branch at this move"
                  onclick="enterSubBranchMode(event,${i})">&#9135; Branch</button>
        </div>
        ${preview ? `<div class="bmer-preview">${esc(preview)}${ellipsis}</div>` : ''}
        ${renderPersonalNote(note)}
        ${renderBranchChips(branches, i, true)}
      </div>`;
  }).join('');

  updateDelBtn();
}

// ── Branch chips (shared for main-line and branch-move chips) ─────────────────
function renderBranchChips(branches, mi, inBranch) {
  if (!branches || branches.length === 0) return '';

  const chips = branches.map((b, bi) => {
    const firstSan = b.moves && b.moves[0] ? b.moves[0].san : '?';

    if (inBranch) {
      if (renamingBranchMove &&
          renamingBranchMove.branchMoveIdx === mi &&
          renamingBranchMove.subBranchIdx === bi) {
        return `
          <span class="branch-rename-row" onclick="event.stopPropagation()">
            <input id="bm-rename-inp" class="branch-rename-inp"
                   value="${esc(b.label || '')}"
                   onkeydown="if(event.key==='Enter'){saveRenameBranchMove(${mi},${bi});}
                              else if(event.key==='Escape'){cancelRenameBranchMove();}">
            <button class="branch-rename-btn save"
                    onclick="saveRenameBranchMove(${mi},${bi})">&#10003;</button>
            <button class="branch-rename-btn cancel"
                    onclick="cancelRenameBranchMove()">&#10005;</button>
          </span>`;
      }
      return `
        <span class="branch-chip">
          &#9135; ${esc(b.label || ('Var ' + (bi+1)))}
          <span class="branch-chip-san">${esc(firstSan)}</span>
          <button class="branch-chip-ren" title="Rename"
                  onclick="startRenameBranchMove(event,${mi},${bi})">&#9998;</button>
          <button class="branch-chip-edit" title="Edit moves"
                  onclick="editSubBranchMoves(event,${mi},${bi})">&#9999; Moves</button>
          <button class="branch-chip-del" title="Delete"
                  onclick="deleteSubBranch(event,${mi},${bi})">&#10005;</button>
        </span>`;
    } else {
      if (renamingBranch &&
          renamingBranch.moveIdx === mi &&
          renamingBranch.branchIdx === bi) {
        return `
          <span class="branch-rename-row" onclick="event.stopPropagation()">
            <input id="branch-rename-inp" class="branch-rename-inp"
                   value="${esc(b.label || '')}"
                   onkeydown="if(event.key==='Enter'){saveRenameBranch(${mi},${bi});}
                              else if(event.key==='Escape'){cancelRenameBranch();}">
            <button class="branch-rename-btn save"
                    onclick="saveRenameBranch(${mi},${bi})">&#10003;</button>
            <button class="branch-rename-btn cancel"
                    onclick="cancelRenameBranch()">&#10005;</button>
          </span>`;
      }
      return `
        <span class="branch-chip">
          &#9135; ${esc(b.label || ('Var ' + (bi+1)))}
          <span class="branch-chip-san">${esc(firstSan)}</span>
          <button class="branch-chip-ren" title="Rename"
                  onclick="startRenameBranch(event,${mi},${bi})">&#9998;</button>
          <button class="branch-chip-edit" title="Edit moves"
                  onclick="editBranchMoves(event,${mi},${bi})">&#9999; Moves</button>
          <button class="branch-chip-del" title="Delete"
                  onclick="deleteBranch(event,${mi},${bi})">&#10005;</button>
        </span>`;
    }
  }).join('');

  return `<div class="mer-branches">${chips}</div>`;
}

// ── Main-line branch rename / delete ──────────────────────────────────────────
function startRenameBranch(event, moveIdx, branchIdx) {
  event.stopPropagation();
  renamingBranch = { moveIdx, branchIdx };
  editingIdx = null;
  renderMoveList();
  const inp = document.getElementById('branch-rename-inp');
  if (inp) { inp.focus(); inp.select(); }
}

function saveRenameBranch(moveIdx, branchIdx) {
  const inp = document.getElementById('branch-rename-inp');
  if (inp) {
    const val = inp.value.trim();
    if (val) opening.moves[moveIdx].branches[branchIdx].label = val;
  }
  renamingBranch = null;
  renderMoveList();
}

function cancelRenameBranch() {
  renamingBranch = null;
  renderMoveList();
}

function deleteBranch(event, moveIdx, branchIdx) {
  event.stopPropagation();
  if (!confirm('Delete this branch?')) return;
  opening.moves[moveIdx].branches.splice(branchIdx, 1);
  if (opening.moves[moveIdx].branches.length === 0) delete opening.moves[moveIdx].branches;
  if (renamingBranch &&
      renamingBranch.moveIdx === moveIdx &&
      renamingBranch.branchIdx === branchIdx) renamingBranch = null;
  renderMoveList();
}

// ── Main-line move inline editing ─────────────────────────────────────────────
function startEditMove(event, i) {
  if (event) event.stopPropagation();
  if (branchEditMode || pendingSan !== null) return;
  renamingBranch = null;
  editingIdx = i;
  viewingIdx = i;
  selectedSquare = null; validMoves = [];
  renderBoard();
  renderMoveList();
  document.getElementById('btn-jump-end').style.display = '';
  const lbl = document.getElementById('board-preview-label');
  const fullMv = Math.floor(i / 2) + 1;
  const side   = i % 2 === 0 ? 'White' : 'Black';
  lbl.textContent = 'Editing move ' + fullMv + ' (' + side + ': ' + opening.moves[i].san + ')';
  lbl.style.visibility = 'visible';
  updateDelBtn();
  const ta = document.getElementById('mc-' + i);
  if (ta) ta.focus();
}

function saveEditMove(i) {
  opening.moves[i].comment    = document.getElementById('mc-' + i).value.trim();
  opening.moves[i].wrong_hint = document.getElementById('mh-' + i).value.trim();
  editingIdx = null;
  renderMoveList();
}

function cancelEditMove() {
  editingIdx = null;
  renderMoveList();
}

// ── Personal notes (written on the game page, stored in localStorage) ─────────
// Keyed by position (see notes.js), so main-line and branch notes stay separate.
function loadPersonalNotes() {
  if (!opening.id) return {};
  return loadPositionNotes(opening.id, opening.moves, false);
}

function renderPersonalNote(note) {
  if (!note) return '';
  return '<div class="mer-note">&#128221; <b>My note:</b> ' + esc(note) + '</div>';
}

// ── Main-line move list rendering ─────────────────────────────────────────────
function renderMoveList() {
  const listEl = document.getElementById('move-list-editor');
  const badge  = document.getElementById('move-count');
  const notes  = loadPersonalNotes();
  const fenCh  = new Chess();   // advanced move by move to get each position's note key
  badge.textContent = opening.moves.length + ' moves';

  if (opening.moves.length === 0) {
    listEl.innerHTML =
      '<div class="empty-moves">No moves yet — click a piece on the board to start.</div>';
    return;
  }

  listEl.innerHTML = opening.moves.map((m, i) => {
    const fullMove = Math.floor(i / 2) + 1;
    const isWhite  = i % 2 === 0;
    const label    = isWhite ? fullMove + '. ' + m.san : m.san;
    const isLast   = i === opening.moves.length - 1;
    const isView   = viewingIdx === i;
    const branches = m.branches || [];
    fenCh.move(m.san);
    const note = notes[positionKey(fenCh.fen())];

    if (editingIdx === i) {
      return `
        <div class="mer active-edit${isView ? ' mer-viewing' : ''}" id="mer-${i}"
             onclick="event.stopPropagation()">
          <div class="mer-head">
            <span class="mer-san">${esc(label)}</span>
            <span class="mer-side">${isWhite ? 'White' : 'Black'}</span>
          </div>
          <div class="edit-field">
            <label class="edit-label">Comment</label>
            <textarea id="mc-${i}" class="edit-textarea" rows="2"
                      onclick="event.stopPropagation()">${esc(m.comment || '')}</textarea>
          </div>
          <div class="edit-field">
            <label class="edit-label">Wrong-move hint</label>
            <textarea id="mh-${i}" class="edit-textarea" rows="2"
                      onclick="event.stopPropagation()">${esc(m.wrong_hint || '')}</textarea>
          </div>
          <div class="edit-actions">
            <button class="btn-cancel-edit"
                    onclick="event.stopPropagation();cancelEditMove()">Cancel</button>
            <button class="btn-save-edit"
                    onclick="event.stopPropagation();saveEditMove(${i})">&#10003; Save</button>
          </div>
          ${renderPersonalNote(note)}
          ${renderBranchChips(branches, i, false)}
        </div>`;
    }

    const preview  = (m.comment || '').slice(0, 72);
    const ellipsis = (m.comment || '').length > 72 ? '…' : '';
    return `
      <div class="mer${isLast ? ' mer-last' : ''}${isView ? ' mer-viewing' : ''}"
           id="mer-${i}" onclick="jumpToMove(${i})">
        <div class="mer-head">
          <span class="mer-san">${esc(label)}</span>
          ${isLast ? '<span class="mer-last-badge">last</span>' : ''}
          <span class="mer-edit-hint">click to preview</span>
          <button class="btn-edit-move" title="Edit move comment &amp; hint"
                  onclick="startEditMove(event,${i})">&#9998; Edit</button>
          <button class="btn-add-branch" title="Add branch at this move"
                  onclick="enterBranchMode(event,${i})">&#9135; Branch</button>
        </div>
        ${preview ? `<div class="mer-preview">${esc(preview)}${ellipsis}</div>` : ''}
        ${renderPersonalNote(note)}
        ${renderBranchChips(branches, i, false)}
      </div>`;
  }).join('');
}

// ── Metadata ──────────────────────────────────────────────────────────────────
function updateHeaderName() {
  const name = document.getElementById('f-name').value.trim();
  document.getElementById('header-name').textContent = name || 'New Opening';
}

// ── Save to API ───────────────────────────────────────────────────────────────
async function saveOpening() {
  const btn      = document.getElementById('btn-save');
  const origText = btn.textContent;
  btn.textContent = 'Saving…';
  btn.disabled    = true;

  const payload = {
    name:        document.getElementById('f-name').value.trim(),
    eco:         document.getElementById('f-eco').value.trim(),
    category:    document.getElementById('f-category').value.trim() || 'Other',
    description: document.getElementById('f-desc').value.trim(),
    moves:       opening.moves,
  };

  if (!payload.name) {
    alert('Please enter a name for the opening.');
    btn.textContent = origText; btn.disabled = false;
    return;
  }

  try {
    const id = opening.id;
    if (id) {
      await Store.update(id, payload);
    } else {
      opening.id = await Store.create(payload);
      history.replaceState(null, '', 'edit.html?id=' + encodeURIComponent(opening.id));
    }
    btn.textContent = Store.mode === 'local' ? '✓ Saved on this device' : '✓ Saved!';
    setTimeout(() => { btn.textContent = origText; btn.disabled = false; }, 1800);
  } catch (err) {
    alert('Save failed: ' + err.message);
    btn.textContent = origText; btn.disabled = false;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
