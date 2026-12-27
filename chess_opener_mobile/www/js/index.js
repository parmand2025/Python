/* Home page: builds the opening list from the Store and wires up search / random. */

/** "Ruy Lopez — Morphy Defense" → "Ruy Lopez" */
function baseName(op) {
  return (op.name || '').split(/\s+[—–-]\s+/)[0].trim();
}

function gameUrl(id, color) {
  return 'game.html?opening=' + encodeURIComponent(id) + '&color=' + color;
}

function progressLine(id) {
  const p = Progress.get(id);
  const bits = [];
  if (p.white.completed) bits.push('&#9812; ' + p.white.completed + '&times;' +
    (p.white.perfect ? ' (' + p.white.perfect + ' clean)' : ''));
  if (p.black.completed) bits.push('&#9818; ' + p.black.completed + '&times;' +
    (p.black.perfect ? ' (' + p.black.perfect + ' clean)' : ''));
  if (!bits.length) return '';
  const last = Math.max(p.white.last, p.black.last);
  const title = last ? 'Last practised ' + new Date(last).toLocaleDateString() : '';
  return '<div class="card-progress" title="' + escapeHtml(title) + '">&#10003; ' +
         bits.join(' &nbsp;·&nbsp; ') + '</div>';
}

/** "just now", "5 min ago", "2 hours ago", "yesterday", "3 days ago", or a date. */
function timeAgo(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' min ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.floor(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 7) return d + ' days ago';
  return 'on ' + new Date(t).toLocaleDateString();
}

function recentLine(r) {
  return '<div class="card-recent">&#128339; Practised ' + escapeHtml(timeAgo(r.last)) +
         ' &middot; ' + (r.color === 'white' ? '&#9812; White' : '&#9818; Black') + '</div>';
}

function cardHtml(op, extra) {
  return '' +
    '<div class="opening-card" data-name="' + escapeHtml((op.name || '').toLowerCase()) +
    '" data-desc="' + escapeHtml((op.description || '').toLowerCase()) + '">' +
      '<div class="card-eco">' + escapeHtml(op.eco) + '</div>' +
      '<div class="card-name">' + escapeHtml(op.name) + '</div>' +
      '<div class="card-desc">' + escapeHtml(op.description) + '</div>' +
      '<div class="card-move-count">' + op.moves.length + ' half-moves</div>' +
      (extra || '') +
      progressLine(op.id) +
      '<div class="card-actions">' +
        '<a class="btn-color btn-white" href="' + gameUrl(op.id, 'white') + '">&#9812; Play as White</a>' +
        '<a class="btn-color btn-black" href="' + gameUrl(op.id, 'black') + '">&#9818; Play as Black</a>' +
      '</div>' +
    '</div>';
}

function groupHeaderHtml(base) {
  // The variation is picked at click time, so every click gives a fresh one.
  return '' +
    '<div class="opening-group-header">' +
      '<span class="group-name">' + escapeHtml(base) + '</span>' +
      '<div class="group-rand-btns">' +
        '<a class="btn-group-rand btn-group-rand-white" href="#" data-base="' + escapeHtml(base) +
          '" data-color="white">&#127922; Random variation as &#9812; White</a>' +
        '<a class="btn-group-rand btn-group-rand-black" href="#" data-base="' + escapeHtml(base) +
          '" data-color="black">&#127922; Random variation as &#9818; Black</a>' +
      '</div>' +
    '</div>';
}

function renderHome() {
  // category → base name → [openings], keeping the order of the data
  const categories = new Map();
  for (const op of Store.list()) {
    const cat = op.category || 'Other';
    if (!categories.has(cat)) categories.set(cat, new Map());
    const groups = categories.get(cat);
    const base = baseName(op);
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push(op);
  }

  // "Recent": the last 10 openings you practised, newest first, above every category
  const byId   = new Map(Store.list().map(o => [o.id, o]));
  const recent = Progress.getRecent(10, id => byId.has(id));
  let html = '';
  if (recent.length) {
    html += '<section class="category-section recent-section"><h2 class="category-title">Recent</h2>' +
            '<div class="opening-group"><div class="opening-grid">' +
            recent.map(r => cardHtml(byId.get(r.id), recentLine(r))).join('') +
            '</div></div></section>';
  }
  for (const [cat, groups] of categories) {
    html += '<section class="category-section"><h2 class="category-title">' +
            escapeHtml(cat) + '</h2>';
    for (const [base, ops] of groups) {
      html += '<div class="opening-group">';
      if (ops.length > 1) html += groupHeaderHtml(base);
      html += '<div class="opening-grid">' + ops.map(cardHtml).join('') + '</div></div>';
    }
    html += '</section>';
  }
  document.getElementById('openings-container').innerHTML =
    html || '<div class="no-results">No openings yet — add one from Edit Library.</div>';
}

function filterOpenings() {
  const q = document.getElementById('search-input').value.toLowerCase().trim();
  let anyVisible = false;

  document.querySelectorAll('.opening-card').forEach(card => {
    const match = !q || card.dataset.name.includes(q) || card.dataset.desc.includes(q);
    card.style.display = match ? '' : 'none';
    if (match) anyVisible = true;
  });
  document.querySelectorAll('.opening-group').forEach(group => {
    const visible = [...group.querySelectorAll('.opening-card')].some(c => c.style.display !== 'none');
    group.style.display = visible ? '' : 'none';
  });
  document.querySelectorAll('.category-section').forEach(sec => {
    const visible = [...sec.querySelectorAll('.opening-group')].some(g => g.style.display !== 'none');
    sec.style.display = visible ? '' : 'none';
  });
  document.getElementById('no-results').classList.toggle('hidden', anyVisible);
}

function randomFrom(list) { return list[Math.floor(Math.random() * list.length)]; }

Store.ready.then(() => {
  renderHome();
  Settings.renderBranchToggle(document.getElementById('branch-mode'));
  Backup.renderPanel(document.getElementById('backup-panel'));

  // Coming back with the browser's Back button: refresh the Recent list
  window.addEventListener('pageshow', e => { if (e.persisted) renderHome(); });

  document.getElementById('search-input').addEventListener('input', filterOpenings);

  const all = Store.list();
  for (const color of ['white', 'black']) {
    document.getElementById('rand-' + color).addEventListener('click', e => {
      e.preventDefault();
      if (all.length) location.href = gameUrl(randomFrom(all).id, color);
    });
  }

  document.getElementById('openings-container').addEventListener('click', e => {
    const a = e.target.closest('.btn-group-rand');
    if (!a) return;
    e.preventDefault();
    const matches = Store.list().filter(o => baseName(o) === a.dataset.base);
    if (matches.length) location.href = gameUrl(randomFrom(matches).id, a.dataset.color);
  });
}).catch(err => {
  document.getElementById('openings-container').innerHTML =
    '<div class="no-results">' + escapeHtml(loadErrorText(err)) + '</div>';
});
