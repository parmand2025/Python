/* Library page: lists every opening with play / edit / clone / delete, plus sorting. */

let currentSort = 'alpha';

function libRowHtml(op, isRecent) {
  const id   = escapeHtml(op.id);
  const eid  = encodeURIComponent(op.id);
  let tag = '', reset = '';
  if (Store.isCustom(op.id))      tag = '<span class="lib-tag">custom</span>';
  else if (Store.isEdited(op.id)) {
    tag   = '<span class="lib-tag lib-tag-edited">edited</span>';
    reset = '<button class="btn-lib" data-act="reset" title="Discard local edits and use the bundled version">&#8634;</button>';
  }
  return '' +
    '<div class="lib-row" data-id="' + id + '"' + (isRecent ? '' : ' id="lib-' + id + '"') + '>' +
      '<span class="card-eco lib-eco">' + escapeHtml(op.eco) + '</span>' +
      '<span class="lib-name">' + escapeHtml(op.name) + tag + '</span>' +
      '<span class="lib-moves">' + op.moves.length + '</span>' +
      '<div class="lib-actions">' +
        '<a class="btn-lib btn-lib-play" href="game.html?opening=' + eid + '&color=white" title="Play as White">&#9812;</a>' +
        '<a class="btn-lib btn-lib-edit" href="edit.html?id=' + eid + '" title="Edit opening">&#9998;</a>' +
        '<button class="btn-lib btn-lib-clone" data-act="clone" title="Clone / create variation">&#10064;</button>' +
        reset +
        '<button class="btn-lib btn-lib-delete" data-act="delete" title="Delete opening">&#10005;</button>' +
      '</div>' +
    '</div>';
}

function renderLibrary() {
  const categories = new Map();
  for (const op of Store.list()) {
    const cat = op.category || 'Other';
    if (!categories.has(cat)) categories.set(cat, []);
    categories.get(cat).push(op);
  }

  const section = (cat, ops, isRecent) =>
    '<section class="category-section">' +
      '<h2 class="category-title">' + escapeHtml(cat) + '</h2>' +
      '<div class="lib-table' + (isRecent ? ' lib-recent' : '') + '">' +
        '<div class="lib-header">' +
          '<span class="lh-eco">ECO</span><span class="lh-name">Opening</span>' +
          '<span class="lh-moves">Moves</span><span class="lh-actions">Actions</span>' +
        '</div>' +
        ops.map(op => libRowHtml(op, isRecent)).join('') +
      '</div></section>';

  const recent = Store.recentlyEdited();
  let html = recent.length ? section('Recent', recent, true) : '';
  for (const [cat, ops] of categories) html += section(cat, ops, false);
  document.getElementById('library-container').innerHTML = html;
  sortLibrary(currentSort);
  filterLibrary();
}

/** Show only openings matching the search box. Recent is hidden while searching. */
function filterLibrary() {
  const q = document.getElementById('lib-search').value.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll('#library-container .category-section').forEach(section => {
    const recent = !!section.querySelector('.lib-recent');
    const cat    = section.querySelector('.category-title').textContent.toLowerCase();
    let any = false;
    section.querySelectorAll('.lib-row').forEach(row => {
      const text = (row.querySelector('.lib-eco').textContent + ' ' +
                    row.querySelector('.lib-name').textContent + ' ' + cat).toLowerCase();
      const match = !q || (!recent && text.includes(q));
      row.style.display = match ? '' : 'none';
      if (match) any = true;
    });
    section.style.display = any ? '' : 'none';
    if (any) shown++;
  });
  document.getElementById('lib-no-results').style.display = q && !shown ? '' : 'none';
}

function sortLibrary(mode) {
  currentSort = mode;
  document.querySelectorAll('.btn-sort').forEach(b => b.classList.remove('active'));
  document.getElementById('sort-btn-' + mode).classList.add('active');

  document.querySelectorAll('.lib-table:not(.lib-recent)').forEach(table => {
    const rows = Array.from(table.querySelectorAll('.lib-row'));
    rows.sort((a, b) => {
      if (mode === 'alpha') {
        return a.querySelector('.lib-name').textContent.trim()
          .localeCompare(b.querySelector('.lib-name').textContent.trim());
      }
      const ma = parseInt(a.querySelector('.lib-moves').textContent.trim(), 10) || 0;
      const mb = parseInt(b.querySelector('.lib-moves').textContent.trim(), 10) || 0;
      return mode === 'moves-asc' ? ma - mb : mb - ma;
    });
    rows.forEach(row => table.appendChild(row));
  });
}

async function onRowAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const row = btn.closest('.lib-row');
  const id  = row.dataset.id;

  try {
    if (btn.dataset.act === 'clone') {
      const newId = await Store.clone(id);
      location.href = 'edit.html?id=' + encodeURIComponent(newId);
    } else if (btn.dataset.act === 'delete') {
      if (!confirm('Delete this opening? This cannot be undone.')) return;
      await Store.remove(id);
      row.style.transition = 'opacity 0.3s';
      row.style.opacity = '0';
      setTimeout(renderLibrary, 320);
    } else if (btn.dataset.act === 'reset') {
      if (!confirm('Discard your edits on this device and go back to the bundled version?')) return;
      Store.resetOpening(id);
      renderLibrary();
    }
  } catch (err) {
    alert('That did not work: ' + err.message);
  }
}

Store.ready.then(() => {
  const note = document.getElementById('lib-mode-note');
  if (Store.mode === 'local') {
    note.style.display = '';
    note.textContent = 'Editing on this device: your changes are saved here only. ' +
      'Make your main edits on the PC, then publish or import a backup to bring them over.';
  }
  renderLibrary();
  document.getElementById('lib-search').addEventListener('input', filterLibrary);
  document.getElementById('library-container').addEventListener('click', onRowAction);
  Backup.renderPanel(document.getElementById('backup-panel'));
}).catch(err => {
  document.getElementById('library-container').innerHTML =
    '<div class="no-results">' + escapeHtml(loadErrorText(err)) + '</div>';
});
