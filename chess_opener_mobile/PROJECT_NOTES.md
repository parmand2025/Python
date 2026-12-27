# Chess Opening Trainer — project notes

Written 2026-12-27. Covers the **mobile edition** (`chess_opener_mobile/`). For day-to-day commands see
`README.md`; this file is the bigger picture.

## 1. What it is

A web app for **learning and drilling chess openings**. You pick an opening and a colour, play your side on a
board, and the computer plays the book replies. A wrong move is rejected with a hint; a right move shows the
idea behind it. The library holds 54 openings (5 categories) that you can edit, extend and branch.

The mobile edition is a copy of the original `chess_opener` Flask app, reworked so the same code also runs
**offline on an Android phone** as an installable web app (PWA). The original folder is untouched and still
works on its own.

## 2. Features

**Trainer**
- Play any opening as White or Black; the computer answers with the book move; Back and Restart.
- Wrong moves are refused with the move's hint; both half-moves' comments show after Black replies.
- **Branch points** (a move with alternative lines): pick the line from a picker, or use the
  **At branch points: Let me choose / Random** setting. In Random mode every opening picks the main line or a
  branch with equal probability and tells you which; the picker also has a one-off "Random line" button.
- **Recent** category at the top of the home page: the last 10 openings you practised, newest first.
  An opening counts once you make a move in it.
- Search, random opening (either colour), random variation within an opening family.
- Practice progress per opening and colour: completions, clean runs (no wrong moves), mistakes, last practised.
  Shown as a badge on the cards.
- Personal notes on any move (White's and Black's both shown), saved per board position.
- Edit a book move's text from the game page (main line only).

**Library / editor** (PC and phone)
- Add, edit, clone, delete, sort (A–Z, # moves) openings.
- Build lines by clicking the board, with a comment and wrong-move hint per move.
- Branches: create, rename, delete, edit a branch's moves, annotate branch moves, nest branches
  (branch inside a branch), step back and forth through a branch, confirm-on-cancel for unsaved branch work.
- Saved personal notes are shown (read-only) under each move.

**Data safety**
- **Backup & restore** (home and library pages): export/import one JSON file with notes, progress, settings,
  on-device edits and a snapshot of the library.
- PC server keeps rolling backups of `openings.json` (newest 40 in `backups/`).

**Phone / offline**
- Installable from Chrome ("Install app"); works with no signal.
- Board sized from the screen width; touch-sized buttons; landscape layout.
- Updates are picked up automatically the next time the phone is online.

## 3. Two ways it runs

| | PC authoring | Phone / website |
|---|---|---|
| Start | `start.bat` → http://127.0.0.1:5001 | open the published site, install it |
| Served by | `app.py` (Flask) | any static host (GitHub Pages) |
| Opening edits saved to | `www/data/openings.json` | this browser only, layered on the bundled openings |
| Service worker | removed on purpose (so edits show at once) | active (offline + updates) |

`www/js/store.js` decides at start-up: if `GET api/ping` answers `{"app":"chess_opener"}` it is in **server**
mode, otherwise **local** mode. Every page calls `await Store.ready` before using data.

## 4. File structure

```
chess_opener_mobile/
  app.py                 PC server: serves www/, JSON API, rolling backups of openings.json
  build.py               builds the publishable site into <repo root>/docs/ ; `--check` = is docs/ stale?
  start.bat              pip-installs Flask if needed, starts app.py on port 5001
  requirements.txt       flask
  README.md              how to run / publish / back up / troubleshoot
  PROJECT_NOTES.md       this file
  tools/
    make_icons.py        regenerates the app icons (pure Python, no libraries)
    test_build.py        checks that ANY published-file change changes the build id and sw.js
    export_notes_from_original.js   console snippet to rescue notes saved by the original app
  www/                   THE APP (plain HTML/CSS/JS, no build step)
    index.html  game.html  library.html  edit.html      the four pages
    sw.js  manifest.webmanifest  icons/                 offline + install
    css/style.css
    data/openings.json   the openings (54; 6 moves have branches)
    vendor/chess.min.js  chess.js 0.10.3 (rules + SAN)
    img/pieces/*.svg     12 piece images (bundled so nothing needs the internet)
    js/store.js          data layer: PC-server vs on-device, CRUD, service-worker registration
    js/game.js           the trainer (moves, branches, comments, notes, progress hooks)
    js/editor.js         the opening/branch editor (largest file)
    js/index.js          home page: cards, Recent, search, random
    js/library.js        library list, sort, clone/delete/reset
    js/notes.js          personal notes keyed by board position (+ old move-number migration)
    js/progress.js       practice progress + recent list
    js/settings.js       preferences (branch mode) and the toggle control
    js/backup.js         export / import
(repo root)/
  docs/                  BUILD OUTPUT — what gets published. Owned by build.py; don't edit by hand.
  chess_opener/          the ORIGINAL app (git-ignored, untouched)
```

## 5. How data is saved

| What | Where | Key / file | In a backup? | Survives an app update? |
|---|---|---|---|---|
| Openings (PC) | disk | `www/data/openings.json` (+ `backups/`) | snapshot | n/a (you control the file) |
| Openings: edits, new, deleted (phone) | localStorage | `chess_opener_edits` | yes | yes |
| Personal notes | localStorage | `chess_ann_<openingId>` → `{positionKey: text}` | yes | yes |
| Practice progress + recents | localStorage | `chess_opener_progress` → `{id:{white,black}}` | yes | yes |
| Settings | localStorage | `chess_opener_settings` | yes | yes |
| Last-backup time | localStorage | `chess_opener_last_backup` | no | yes |
| App files (phone) | Cache Storage | `chess-opener-<buildId>` | no | replaced each update |

- **Position key** = first three fields of the FEN after the annotated move (pieces, side to move, castling).
  Notes follow the *position*, not the move number, so each branch keeps its own notes.
- localStorage is **per address, browser and profile**: `localhost:5001` ≠ `127.0.0.1:5001`, Chrome ≠ Edge,
  PC ≠ phone. The backup panel shows which address you are looking at.
- Updating never clears localStorage (verified by test, see §6). Only importing a backup replaces notes/progress.
- Bundled-data updates: a phone's own edit of an opening wins over new bundled text; unedited openings get
  the new text; new bundled openings appear; the phone's own deletions stay.

## 6. Build and deploy

```
python build.py            # www/ -> <repo root>/docs/, stamps sw.js, writes empty docs/.nojekyll
python build.py --check    # is docs/ stale? (builds nothing; exit 1 if you forgot to rebuild)
python tools/test_build.py # build-id logic, incl. "any one of the 32 files changes the id and sw.js"
```

**How updates reach phones:** `build.py` hashes the path and contents of every published file (including
`sw.js`'s own code) into a build id and stamps it into `docs/sw.js` with the list of files to cache. A new id
means a different `sw.js`; the browser installs it, downloads the files into a new cache (bypassing the HTTP
cache), deletes the old cache, and the next launch uses the new files. The app also asks for an update on every
page load. Unchanged app → unchanged id → phones keep what they have.

**Publish**
1. `python build.py` (and `--check` should say up to date).
2. From the repo root: `git add docs`, commit, `git push origin main`.
3. GitHub → repo Settings → Pages → *Deploy from branch*, `main`, folder `/docs`. Expected address:
   `https://parmand2025.github.io/python/` (relative paths, so the sub-folder is fine).
4. On the phone, open it once in Chrome while online → menu → **Install app**.

**Testing done so far** (headless Edge via the DevTools protocol, phone emulation): PC mode, plain-website mode,
full offline use with the web server stopped, branch picker and random branches, Recent list, backup round
trips, the update flow, and user-data survival across two published updates. Those browser tests live in a
temporary folder outside the repo (see §7); only `tools/test_build.py` is in the project.

## 7. Known problems and limitations

- **Not yet verified on a physical Android phone.** Everything was tested in desktop Edge with phone
  emulation and an offline mode. Install behaviour, the app icon and touch feel still need a real-device check.
- **No sync between devices.** PC and phone data are separate; moving notes/progress/library is manual
  (export → import). Edits made on the phone are not sent back.
- **Browser storage can be lost** if you clear site data or uninstall; only exported backups survive. The app
  asks the browser to keep its data, but that is a request, not a guarantee.
- **Notes are shared across move orders**: the same position reached two ways shares one note. Old
  move-number notes convert using the main line only (branch notes written before that change can't be placed).
- **Progress and Recent are per opening + colour, not per branch line.**
- **Renaming an opening's `id` in `openings.json` orphans its notes and progress** (they are filed under the id).
- **Editing a book move from the game page doesn't work inside a branch** (it would hit the wrong main-line
  move, so it is refused); use the library editor.
- **Updates apply on the next launch**, not instantly, and there is no "update available" banner. A page that
  was already open keeps its old files until reloaded.
- **Editor on a phone is usable but desktop-oriented** (long single column).
- **Repo housekeeping:** `chess_opener_mobile/docs/` (an old, now-stale copy of the build) and
  `chess_opener_mobile/__pycache__/app.cpython-314.pyc` are tracked in git; the real output is `<root>/docs/`.
  GitHub also reports the repo moved to `.../Python.git` (pushes still work through the redirect).
- **Browser test suite is not in the repo** (it lives in a temp folder and will be lost); only the build-id
  tests are saved.
- **Cosmetic:** the branch icon (`&#9135;`) is a plain dash in some fonts; line-ending warnings from git on Windows
  are harmless (the build id is computed over the bytes in the working copy).
- **Dependencies/licences:** chess.js is pinned at 0.10.3 (old; a newer version has a different API). The piece
  images are Colin M. L. Burnett's set via Lichess — keep the attribution and check the licence terms if the
  site is made widely public.
- **Single-user assumptions:** `openings.json` is rewritten whole on each save with no locking; `app.py` runs
  with `debug=True` (fine on your PC, never expose it to a network).

## 8. Ideas (suggestions only — nothing here is started)

- Move the browser tests into the repo (`tools/browser_tests/`) and document how to run them.
- Per-branch progress, and a "review what's due" mode using the last-practised dates (spaced repetition).
- A small "new version available — reload" banner when an update is ready.
- Easier device transfer: share/receive the backup file with the phone's Share sheet, or a one-tap sync file.
- Export/import for notes only, and per-opening reset of progress.
- Tidy the repo: delete the stale `chess_opener_mobile/docs/` and the tracked `.pyc`, add a `.gitignore`.
- Quiz modes: random opening from Recent, drill only the lines you get wrong most often.
- Mobile-first editor layout.
