"""
Checks that build.py changes the service-worker cache version whenever the app changes.

    python tools/test_build.py

Works on temporary copies — your real www/ and docs/ are not touched.
"""
import json
import os
import re
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
sys.path.insert(0, PROJECT)
import build  # noqa: E402

failures = []


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name + (("  -> " + str(detail)) if detail and not cond else ""))
    if not cond:
        failures.append(name)


def read(path):
    """Exact bytes (text mode would silently convert CRLF line endings)."""
    with open(path, "rb") as f:
        return f.read()


def write(path, data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    with open(path, "wb") as f:
        f.write(data)


def precache_of(out):
    text = read(os.path.join(out, "sw.js")).decode("utf-8")
    return json.loads(re.search(r"const PRECACHE = (\[.*?\]);", text, re.S).group(1))


tmp = tempfile.mkdtemp(prefix="build_test_")
try:
    src, out = os.path.join(tmp, "www"), os.path.join(tmp, "docs")
    shutil.copytree(os.path.join(PROJECT, "www"), src)
    sw_src = os.path.join(src, "sw.js")
    original_sw_template = read(sw_src)

    id1, prev1, n1 = build.build(src, out)
    check("first build produces an id", bool(re.fullmatch(r"[0-9a-f]{12}", id1)), id1)
    check("first build has no previous id", prev1 is None, prev1)

    id2, prev2, _ = build.build(src, out)
    check("rebuild with no changes keeps the same id", id2 == id1, (id1, id2))
    check("rebuild reports the previous id", prev2 == id1, prev2)

    # change an app file
    js = os.path.join(src, "js", "game.js")
    original_js = read(js)
    write(js, original_js + b"\n// edit\n")
    id3, prev3, _ = build.build(src, out)
    check("editing a JS file changes the id", id3 != id1, id3)
    check("... and reports the old id as previous", prev3 == id1, prev3)

    # change the data file
    data = os.path.join(src, "data", "openings.json")
    original_data = read(data)
    write(data, original_data + b" ")
    id4, _, _ = build.build(src, out)
    check("editing openings.json changes the id", id4 not in (id1, id3), id4)
    write(data, original_data)

    # change only the service worker's own code
    write(js, original_js)
    write(sw_src, original_sw_template + b"\n// tweak\n")
    id5, _, _ = build.build(src, out)
    check("editing sw.js itself changes the id", id5 != id1, id5)
    write(sw_src, original_sw_template)

    # revert everything -> original id comes back (fully deterministic)
    id6, _, _ = build.build(src, out)
    check("reverting all edits restores the original id", id6 == id1, (id1, id6))

    # add a file
    extra = os.path.join(src, "js", "extra.js")
    write(extra, "console.log('hi');\n")
    id7, _, n7 = build.build(src, out)
    check("adding a file changes the id", id7 != id1, id7)
    check("... and the new file is in the offline cache list", "js/extra.js" in precache_of(out))
    check("... and the cached-file count went up by one", n7 == n1 + 1, (n1, n7))

    # rename it (same bytes, different path)
    extra2 = os.path.join(src, "js", "extra2.js")
    os.rename(extra, extra2)
    id8, _, _ = build.build(src, out)
    check("renaming a file changes the id", id8 != id7, id8)
    check("... old name removed from docs/ and the cache list",
          not os.path.exists(os.path.join(out, "js", "extra.js"))
          and "js/extra.js" not in precache_of(out))

    # delete it
    os.remove(extra2)
    id9, _, n9 = build.build(src, out)
    check("deleting a file returns to the original id", id9 == id1, (id1, id9))
    check("... and the cache list shrinks back", n9 == n1, (n1, n9))

    # shape of the output
    stamped = read(os.path.join(out, "sw.js")).decode("utf-8")
    check("sw.js is stamped with the id", f"const BUILD_ID = '{id9}';" in stamped)
    check("every cached file exists in docs/",
          all(os.path.exists(os.path.join(out, p)) for p in precache_of(out) if p != "./"))
    check("sw.js is not in its own cache list", "sw.js" not in precache_of(out))
    check(".nojekyll exists, is empty, and is not cached",
          os.path.getsize(os.path.join(out, ".nojekyll")) == 0
          and not any(p.startswith(".") for p in precache_of(out) if p != "./"))
    check("the source sw.js keeps its placeholders (build never edits www/)",
          read(sw_src) == original_sw_template and b"const BUILD_ID = 'dev';" in read(sw_src))
    # ── EVERY published file: changing it alone must change the id AND the stamped sw.js ──
    base_id, _, _ = build.build(src, out)
    base_sw = read(os.path.join(out, "sw.js"))
    all_src = sorted(build.all_files(src))
    not_detected = []
    for path in all_src:
        rel = os.path.relpath(path, src).replace(os.sep, "/")
        original = read(path)
        write(path, original + b"\n")                 # smallest possible change
        new_id, _, _ = build.build(src, out)
        if new_id == base_id or read(os.path.join(out, "sw.js")) == base_sw:
            not_detected.append(rel)
        write(path, original)                          # restore exact bytes
    after_id, _, _ = build.build(src, out)
    check(f"changing ANY ONE of the {len(all_src)} published files changes the id and sw.js",
          not not_detected, not_detected)
    check("... and restoring them all returns to the original id", after_id == base_id, (base_id, after_id))

    # ── `build.py --check` notices a stale docs/ ──
    check("--check: fresh build is reported up to date", build.stale_files(src, out) == [], build.stale_files(src, out))
    write(js, original_js + b"\n// forgot to rebuild\n")
    stale = build.stale_files(src, out)
    check("--check: an edit without a rebuild is reported", any("js/game.js" in s for s in stale) and any("sw.js" in s for s in stale), stale)
    write(js, original_js)
    os.remove(os.path.join(out, "css", "style.css"))
    check("--check: a missing docs/ file is reported", any("missing" in s and "style.css" in s for s in build.stale_files(src, out)))
    build.build(src, out)
    write(os.path.join(out, "stray.txt"), "x")
    check("--check: a stray file in docs/ is reported", any("extra" in s and "stray.txt" in s for s in build.stale_files(src, out)))
    build.build(src, out)       # a rebuild removes it again
    check("--check: clean again after a rebuild", build.stale_files(src, out) == [] and not os.path.exists(os.path.join(out, "stray.txt")))
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print("\n" + ("ALL PASSED" if not failures else f"{len(failures)} FAILED: {failures}"))
sys.exit(1 if failures else 0)
