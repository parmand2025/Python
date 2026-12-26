"""
Build the publishable offline web app.

    python build.py

Copies www/ to docs/ and stamps docs/sw.js with a build id and the list of
every file to cache for offline use.  Publish the contents of docs/ (GitHub
Pages "main / docs", or drag the docs folder onto Netlify), then open the
site once on your phone and choose "Install app".

Run this again after every change you want on the phone — the new build id
makes the phone replace its cached copy the next time it is online.
"""
import hashlib
import os
import re
import shutil

BASE = os.path.dirname(os.path.abspath(__file__))
SRC  = os.path.join(BASE, "www")
OUT  = os.path.join(BASE, "docs")

SKIP_SUFFIXES = (".tmp",)


def all_files(root):
    for folder, _dirs, files in os.walk(root):
        for name in sorted(files):
            if name.endswith(SKIP_SUFFIXES):
                continue
            yield os.path.join(folder, name)


def sync_to_docs():
    """
    Make docs/ match www/ by copying files over and deleting stale ones.
    (Deleting the whole folder is unreliable inside OneDrive, which can
    hold a directory open for a moment.)
    """
    os.makedirs(OUT, exist_ok=True)
    wanted = set()
    for path in all_files(SRC):
        rel = os.path.relpath(path, SRC)
        wanted.add(rel)
        dest = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(path, dest)

    for path in all_files(OUT):
        rel = os.path.relpath(path, OUT)
        if rel not in wanted and rel != ".nojekyll":
            os.remove(path)

    # tidy up folders that became empty (best effort)
    for folder, _dirs, _files in os.walk(OUT, topdown=False):
        if folder != OUT:
            try:
                os.rmdir(folder)
            except OSError:
                pass


def main():
    sync_to_docs()

    # Hidden files (like .nojekyll) are not part of the app and some hosts
    # don't serve them — a single failed download would break the offline cache.
    files = sorted(
        os.path.relpath(p, OUT).replace(os.sep, "/")
        for p in all_files(OUT)
        if not os.path.basename(p).startswith(".")
    )

    # Build id = hash of the content, so it only changes when something did.
    h = hashlib.sha256()
    for rel in files:
        if rel == "sw.js":
            continue
        h.update(rel.encode())
        with open(os.path.join(OUT, rel), "rb") as f:
            h.update(f.read())
    build_id = h.hexdigest()[:12]

    # Cache every file except the worker itself; "./" covers the bare site URL.
    precache = ["./"] + [f for f in files if f != "sw.js"]

    sw_path = os.path.join(OUT, "sw.js")
    with open(sw_path, encoding="utf-8") as f:
        sw = f.read()
    sw, n1 = re.subn(r"const BUILD_ID = '[^']*';", f"const BUILD_ID = '{build_id}';", sw)
    sw, n2 = re.subn(r"const PRECACHE = \[\];",
                     "const PRECACHE = " + repr(precache).replace("'", '"') + ";", sw)
    if n1 != 1 or n2 != 1:
        raise SystemExit("sw.js placeholders not found — was it edited?")
    with open(sw_path, "w", encoding="utf-8") as f:
        f.write(sw)

    # GitHub Pages: don't run the site through Jekyll.
    open(os.path.join(OUT, ".nojekyll"), "w").close()

    print(f"Built docs/  build {build_id}  ({len(precache) - 1} files cached for offline use)")


if __name__ == "__main__":
    main()
