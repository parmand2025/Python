# Chess Opening Trainer — mobile edition

A copy of the original `chess_opener` app that also runs as an **offline app on an Android phone**.
The original folder is untouched. This one is the one to keep developing.

## Two ways to run it

| | Where | Opening edits are saved to |
|---|---|---|
| **PC (authoring)** | `start.bat` → http://127.0.0.1:5001 | `www/data/openings.json` (rolling backups in `backups/`) |
| **Phone / any website** | the contents of `docs/`, installed from Chrome | this browser only, on top of the bundled openings |

Notes, practice progress and (on the phone) edits are kept in the **browser's storage**, not in a file.
**Use Backup → Export on the home page regularly.** That file restores everything (see below).

## Everyday work on the PC

1. Double-click `start.bat` and open http://127.0.0.1:5001.
2. Edit openings in the library editor; change code under `www/` (plain HTML/CSS/JS, no build step).
3. Refresh the browser to see changes (the PC server disables caching).

> The original app also used port 5001 and the same browser storage, so your existing notes show up
> here automatically. Run only one of the two at a time.

## Getting changes onto the phone

1. `python build.py` — creates `docs/` **at the root of the git repository** (the folder above this
   project), a complete offline copy stamped with a new build id, plus an empty `.nojekyll`.
   `docs/` belongs to the build script: anything else you put there is deleted on the next build.
2. Publish the **contents of `docs/`** to any HTTPS static host
   (GitHub Pages "main / docs", Netlify drag-and-drop, Cloudflare Pages…).
3. On the phone open the site in Chrome once (online) → menu → **Install app**. It then works with no signal.
4. After each new publish, open the app once while online; it picks up the new version on the next launch.

Before you commit, `python build.py --check` tells you whether `docs/` is out of date (it builds nothing and
exits with an error if you changed the app but forgot to rebuild). `python tools/test_build.py` verifies that
changing *any* published file changes the build id and the service worker.

**Updating never touches your data.** An update only swaps the cached app files (the `chess-opener-*` caches).
Your notes, practice progress, settings and on-device edits live in the browser's localStorage, which the app
never clears on update. If a new build changes the bundled openings, your own edits still win and your own
openings and deletions stay as they are. The one thing to avoid: renaming an opening's `id` in `openings.json`
— progress and notes are filed under the id, so they would stop showing for that opening.

Phones only run service workers over HTTPS, which is why a host is needed for the first visit.

## Where to edit

**Use the PC Python app as the main place for editing.**

- Library edits go into a real file, `openings.json`, not only browser storage.
- The old library is copied into `backups/` before each save (newest 40 kept).
- You can publish openings to the website and phone without transferring a file.
- Committed versions of `openings.json` stay on GitHub, so you can go back to one.

| | PC Python app | Website or phone app |
|---|---|---|
| Library edits saved in | `openings.json` on the PC | that browser's storage |
| Notes and progress saved in | that browser's storage | that browser's storage |
| Send openings elsewhere by | publishing or backup file | backup file |
| Send notes and progress elsewhere by | backup file | backup file |

The website is https://parmand2025.github.io/Python/

## Moving data between devices

1. **Export backup** (home page) on the device where you made the change. It saves a `.json` file
   (openings, notes, progress, settings) in that device's **Downloads** folder.
2. Get the file to the other device (Google Drive, email, USB).
3. There, **Import backup** and choose:
   - **Merge**: adds new openings. A differing opening is added as an "(imported)" copy; yours stays.
     Notes are combined; progress takes the higher counts.
   - **Replace**: openings, notes and progress match the file, including deletions.
   - **Cancel**: nothing changes.

Import works in all three apps. Settings are exported but not restored.
Merge cannot tell which version is newer, and can bring back things you deleted.

## Publishing openings from the PC

From this folder: `python build.py`, then `git add -A :/`, `git commit -m "describe the change"`,
`git push`. Check `git status` first if there may be private files. Publishing does not send notes.
An opening already changed on the phone or website keeps that version; tap ↺ to discard it.

## "My notes don't show up"

Notes live in the browser's storage, and **each address, browser and Chrome profile has its own**:
`http://localhost:5001` and `http://127.0.0.1:5001` are different places. Open **💾 Backup & restore**
(top of the home page) — it shows which address the current notes belong to.

To bring notes over from where the original app saved them:

1. Open the original app (run its `start.bat`) at the **same address and browser where you wrote the notes**.
2. Press F12 → Console, paste the contents of `tools/export_notes_from_original.js`, press Enter.
   A file `notes_from_original.json` downloads.
3. In the mobile edition: 💾 Backup & restore → **Import backup** → pick that file.

Also: open the app through `start.bat` (http://127.0.0.1:5001). Double-clicking `index.html` does not work.

## Recent list and random branches

- **Recent** (top of the home page): the last 10 openings you practised, newest first. An opening counts as
  practised once you make a move in it (just opening it does not count).
- **At branch points: Let me choose / Random** (home page and game page): in Random mode every opening picks
  a line at random at each branch point — the main line and the branches are equally likely — and tells you
  which one. The branch picker also has a one-off **Random line** button. Both settings are saved on the
  device and included in backups.

## Folder map

```
app.py          PC server: serves www/ and saves openings.json
build.py        builds ../docs/ (repository root) for publishing
start.bat       installs Flask if needed and starts the PC server
www/            the app
  index.html game.html library.html edit.html
  js/store.js     data layer (PC server mode vs. on-device mode)
  js/notes.js     personal notes, keyed by board position
  js/progress.js  practice progress + recents    js/settings.js  preferences    js/backup.js  export / import
  js/game.js editor.js index.js library.js
  data/openings.json   the openings
  sw.js manifest.webmanifest icons/   offline + install support
  vendor/chess.min.js img/pieces/     bundled so nothing needs the internet
tools/make_icons.py   regenerates the app icons
backups/        (created on first save) previous copies of openings.json
(repo root)/docs/   created by build.py — what you publish
```

## Things to know

- If you add a new file under `www/`, nothing else is needed — `build.py` caches every file it finds.
- If the phone seems stuck on an old version, open the site online and fully close/reopen the app.
- On the phone, "Edit Library" changes stay on that phone. "↺" on an edited opening discards them.
