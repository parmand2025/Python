// Paste this into the browser console (F12 → Console) on a page of the ORIGINAL
// app, at the same address where you wrote your notes (e.g. http://localhost:5001).
// It downloads "notes_from_original.json", which you can load with
// "Backup & restore → Import backup" in the mobile edition.
(() => {
  const notes = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('chess_ann_')) {
      try { notes[k.slice('chess_ann_'.length)] = JSON.parse(localStorage.getItem(k)); } catch (e) {}
    }
  }
  const count = Object.values(notes).reduce((n, o) => n + Object.keys(o).length, 0);
  const data = { app: 'chess_opener', format: 1, exported: new Date().toISOString(),
                 mode: 'original', notes: notes };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = 'notes_from_original.json';
  document.body.appendChild(a); a.click(); a.remove();
  console.log('Exported ' + count + ' notes on ' + Object.keys(notes).length + ' openings from ' + location.origin);
})();
