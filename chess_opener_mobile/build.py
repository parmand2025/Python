"""
Build the publishable offline web app.

    python build.py

Copies www/ to docs/ at the ROOT OF THE GIT REPOSITORY (the folder above this
project that contains .git) and stamps docs/sw.js with a build id and the list
of every file to cache for offline use.  An empty docs/.nojekyll is written so
GitHub Pages serves the files as they are.

The build id is a hash of EVERYTHING that is published: every file's path and
contents (including the service worker's own code).  Change, add, rename or
delete any app file and the id changes; rebuild with no changes and it stays
the same.  Installed phones see a new sw.js, download the new files into a new
cache and discard the old one, so they update the next time they are online.

Publish with GitHub Pages "main / docs" (or drag the folder onto Netlify), then
open the site once on your phone and choose "Install app".

    python build.py --check     reports whether docs/ is out of date (builds nothing;
                                exits 1 if you forgot to rebuild after a change)

Note: this script owns docs/ — files in it that are not part of the app are
deleted on each build, so don't keep anything else there.
"""
import hashlib
import os
import re
import shutil
import sys
import tempfile

BASE = os.path.dirname(os.path.abspath(__file__))
SRC  = os.path.join(BASE, "www")


def find_repo_root(start):
    """Walk up from `start` to the folder that contains .git."""
    folder = os.path.abspath(start)
    while True:
        if os.path.exists(os.path.join(folder, ".git")):
            return folder
        parent = os.path.dirname(folder)
        if parent == folder:
            raise SystemExit("build.py: no git repository found above " + start)
        folder = parent


SKIP_SUFFIXES = (".tmp",)
BUILD_ID_RE   = re.compile(r"const BUILD_ID = '([^']*)';")
PRECACHE_RE   = re.compile(r"const PRECACHE = \[\];")


def all_files(root):
    for folder, _dirs, files in os.walk(root):
        for name in sorted(files):
            if name.endswith(SKIP_SUFFIXES):
                continue
            yield os.path.join(folder, name)


def previous_build_id(out):
    """The build id currently stamped in out/sw.js, or None."""
    try:
        with open(os.path.join(out, "sw.js"), encoding="utf-8") as f:
            m = BUILD_ID_RE.search(f.read())
        return m.group(1) if m else None
    except OSError:
        return None


def sync(src, out):
    """
    Make `out` match `src` by copying files over and deleting stale ones.
    (Deleting the whole folder is unreliable inside OneDrive, which can
    hold a directory open for a moment.)
    """
    os.makedirs(out, exist_ok=True)
    wanted = set()
    for path in all_files(src):
        rel = os.path.relpath(path, src)
        wanted.add(rel)
        dest = os.path.join(out, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(path, dest)

    for path in all_files(out):
        rel = os.path.relpath(path, out)
        if rel not in wanted and rel != ".nojekyll":
            os.remove(path)

    # tidy up folders that became empty (best effort)
    for folder, _dirs, _files in os.walk(out, topdown=False):
        if folder != out:
            try:
                os.rmdir(folder)
            except OSError:
                pass


def build(src, out):
    """Build the site from `src` into `out`. Returns (build_id, previous_id, n_cached_files)."""
    previous = previous_build_id(out)
    sync(src, out)

    # Hidden files (like .nojekyll) are not part of the app and some hosts
    # don't serve them — a single failed download would break the offline cache.
    files = sorted(
        os.path.relpath(p, out).replace(os.sep, "/")
        for p in all_files(out)
        if not os.path.basename(p).startswith(".")
    )

    # Build id = hash of every published file's path and bytes. sw.js is included
    # in its un-stamped (template) form: sync() just copied it fresh, so the hash
    # is the same on every rebuild of the same sources.
    h = hashlib.sha256()
    for rel in files:
        h.update(rel.encode("utf-8") + b"\0")
        with open(os.path.join(out, rel), "rb") as f:
            h.update(f.read() + b"\0")
    build_id = h.hexdigest()[:12]

    # Cache every file except the worker itself; "./" covers the bare site URL.
    precache = ["./"] + [f for f in files if f != "sw.js"]

    sw_path = os.path.join(out, "sw.js")
    with open(sw_path, encoding="utf-8") as f:
        sw = f.read()
    sw, n1 = BUILD_ID_RE.subn(f"const BUILD_ID = '{build_id}';", sw)
    sw, n2 = PRECACHE_RE.subn("const PRECACHE = " + repr(precache).replace("'", '"') + ";", sw)
    if n1 != 1 or n2 != 1:
        raise SystemExit("sw.js placeholders not found — was it edited?")
    with open(sw_path, "w", encoding="utf-8") as f:
        f.write(sw)

    # GitHub Pages: don't run the site through Jekyll.
    open(os.path.join(out, ".nojekyll"), "w").close()

    return build_id, previous, len(precache) - 1


TEXT_SUFFIXES = (".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".md", ".txt")


def _same_file(a, b):
    """Same bytes — ignoring CRLF vs LF for text files (git on Windows may convert)."""
    with open(a, "rb") as fa, open(b, "rb") as fb:
        da, db = fa.read(), fb.read()
    if da == db:
        return True
    if a.endswith(TEXT_SUFFIXES):
        return da.replace(b"\r\n", b"\n") == db.replace(b"\r\n", b"\n")
    return False


def stale_files(src, out):
    """
    Build `src` into a scratch folder and compare with `out`. Returns the list of files
    in `out` that are missing, extra or different — i.e. what a rebuild would change.
    An empty list means `out` is exactly what build.py would produce right now.
    """
    scratch = tempfile.mkdtemp(prefix="build_check_")
    try:
        build(src, scratch)
        fresh = {os.path.relpath(p, scratch) for p in all_files(scratch)} | {".nojekyll"}
        have  = {os.path.relpath(p, out) for p in all_files(out)} if os.path.isdir(out) else set()
        have |= {".nojekyll"} if os.path.exists(os.path.join(out, ".nojekyll")) else set()
        problems = []
        for rel in sorted(fresh | have):
            a, b = os.path.join(scratch, rel), os.path.join(out, rel)
            name = rel.replace(os.sep, "/")
            if rel not in have:
                problems.append(f"missing from docs/: {name}")
            elif rel not in fresh:
                problems.append(f"extra in docs/: {name}")
            elif not _same_file(a, b):
                problems.append(f"differs: {name}")
        return problems
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def main():
    out = os.path.join(find_repo_root(BASE), "docs")

    if "--check" in sys.argv[1:]:
        # Does NOT build: reports whether docs/ is out of date with www/.
        problems = stale_files(SRC, out)
        if problems:
            print("docs/ is OUT OF DATE - run `python build.py` before you commit/publish:")
            for p in problems:
                print("  " + p)
            sys.exit(1)
        print("docs/ is up to date with www/ (service worker included).")
        return

    build_id, previous, n = build(SRC, out)
    print(f"Built {out}")
    print(f"  {n} files cached for offline use")
    if previous is None or previous == "dev":
        print(f"  build id {build_id}  (first build)")
    elif previous == build_id:
        print(f"  build id {build_id}  (UNCHANGED - nothing in the app changed, phones keep their copy)")
    else:
        print(f"  build id {build_id}  (was {previous} - phones will update)")


if __name__ == "__main__":
    main()
