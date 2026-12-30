/* Protects unsaved work in the editor: save prompt on leaving + automatic draft.
   Loaded after editor.js; initGuard() is called after initEditor(). */

function initGuard() {
  const $      = id => document.getElementById(id);
  const copy   = o => JSON.parse(JSON.stringify(o));
  const FIELDS = ['f-name', 'f-eco', 'f-category', 'f-desc'];
  const draftKey = () => 'chess_opener_draft_' + (opening.id || 'new');
  let saved, armed = false, leaving = false, asking = false;

  function putBranch(move, idx, label, moves) {
    if (!moves.length) return;
    const list = move.branches || (move.branches = []);
    if (idx !== null && list[idx]) {
      list[idx].moves = moves;
      if (label) list[idx].label = label;
    } else {
      list.push({ label: label || 'Variation ' + (list.length + 1), moves });
    }
  }

  /** The moves as they would be if everything on screen were saved (changes nothing). */
  function draftMoves() {
    const main = copy(opening.moves);
    let line = branchEditMode ? copy(branchMoves) : main;

    // comment / hint boxes that are open but not yet saved
    const i = branchEditMode ? branchEditingIdx : editingIdx;
    const p = branchEditMode ? 'bm' : 'm';
    if (i !== null && line[i] && $(p + 'c-' + i)) {
      line[i].comment    = $(p + 'c-' + i).value.trim();
      line[i].wrong_hint = $(p + 'h-' + i).value.trim();
    }
    // a move played on the board but not yet added
    if (pendingSan) {
      line.push({ san: pendingSan, comment: $('pending-comment').value.trim(),
        wrong_hint: $('pending-hint').value.trim() || 'The correct move is ' + pendingSan + '.' });
    }
    if (!branchEditMode) return main;

    let label = $('branch-label-inp').value.trim();
    let editIdx = branchEditIdx, parentIdx = branchParentIdx;
    for (let k = branchCtxStack.length - 1; k >= 0; k--) {
      const ctx = branchCtxStack[k], parent = copy(ctx.branchMoves);
      putBranch(parent[ctx.subBranchHostIdx], editIdx, label, line);
      line = parent; label = ctx.branchLabel.trim();
      editIdx = ctx.branchEditIdx; parentIdx = ctx.branchParentIdx;
    }
    putBranch(main[parentIdx], editIdx, label, line);
    return main;
  }

  const snapshot = () => JSON.stringify({ fields: FIELDS.map(f => $(f).value), moves: draftMoves() });
  const dirty    = () => snapshot() !== saved;

  function keepDraft() {
    if (leaving) return;
    try {
      const now = snapshot();
      if (now === saved) { localStorage.removeItem(draftKey()); return; }
      localStorage.setItem(draftKey(), JSON.stringify({ time: Date.now(), data: JSON.parse(now) }));
      // an extra history entry, so the Android back button can be caught
      if (!armed) { history.pushState({ guard: true }, ''); armed = true; }
    } catch (e) { console.warn('Draft not saved', e); }
  }

  /** Put everything on screen into the opening. False if a branch can't be saved. */
  function commitAll() {
    if (pendingSan) confirmPending();
    if (renamingBranch) saveRenameBranch(renamingBranch.moveIdx, renamingBranch.branchIdx);
    if (!branchEditMode) {
      if (editingIdx !== null) saveEditMove(editingIdx);
      return true;
    }
    if (branchEditingIdx !== null) saveEditBranchMove(branchEditingIdx);
    if (!branchMoves.length && !branchCtxStack.length && branchEditIdx === null) {
      _forceCancelBranchEdit();
    } else {
      confirmBranchEdit();
    }
    return !branchEditMode;
  }

  // The header Save button now saves everything, including an open branch.
  const originalSave = window.saveOpening;
  window.saveOpening = async function () {
    if (!commitAll()) return false;
    const oldKey = draftKey();
    await originalSave();
    const ok = $('btn-save').textContent.startsWith('✓');
    if (ok) {
      saved = snapshot();
      localStorage.removeItem(oldKey);
      localStorage.removeItem(draftKey());
    }
    return ok;
  };

  /** Save / Discard / Keep editing, then call go() unless staying. */
  function askLeave(go) {
    if (asking) return;
    asking = true;
    const d = document.createElement('dialog');
    const page = getComputedStyle(document.body);
    d.style.cssText = 'max-width:320px;padding:16px;border-radius:8px';
    d.style.background = page.backgroundColor;
    d.style.color = page.color;
    d.innerHTML = '<form method="dialog"><p>You have unsaved changes.</p>' +
      '<button class="btn-ctrl" value="save">Save</button> ' +
      '<button class="btn-ctrl" value="discard">Discard</button> ' +
      '<button class="btn-ctrl" value="stay">Keep editing</button></form>';
    d.addEventListener('close', async () => {
      const choice = d.returnValue;
      d.remove();
      asking = false;
      if (choice === 'save') {
        if (await window.saveOpening()) { leaving = true; go(); }
      } else if (choice === 'discard') {
        leaving = true;
        localStorage.removeItem(draftKey());
        go();
      }
    });
    document.body.appendChild(d);
    d.showModal();
  }

  saved = snapshot();

  // offer back work that was never saved
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey())); } catch (e) { /* ignore */ }
  if (draft && draft.data && JSON.stringify(draft.data) !== saved) {
    if (confirm('Unsaved work from ' + new Date(draft.time).toLocaleString() + ' was found.\n\n' +
                'OK = restore it (then press Save)\nCancel = delete it')) {
      FIELDS.forEach((f, i) => { $(f).value = draft.data.fields[i]; });
      opening.moves = draft.data.moves;
      replayAllMoves(); renderBoard(); renderMoveList(); updateDelBtn(); updateHeaderName();
    } else {
      localStorage.removeItem(draftKey());
    }
  }

  setInterval(keepDraft, 1000);
  document.addEventListener('visibilitychange', keepDraft);
  window.addEventListener('pagehide', keepDraft);

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || !dirty()) return;
    e.preventDefault();
    askLeave(() => { location.href = a.href; });
  });

  window.addEventListener('popstate', () => {
    armed = false;
    if (leaving || !dirty()) { history.back(); return; }
    history.pushState({ guard: true }, ''); armed = true;
    askLeave(() => history.go(-2));
  });

  window.addEventListener('beforeunload', e => {
    if (!leaving && dirty()) { e.preventDefault(); e.returnValue = ''; }
  });
}
