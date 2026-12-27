"""
Chess Opening Trainer — PC authoring server.

The app itself is a set of static files in www/ (it also runs as an offline
website on a phone, see build.py).  This server is what you use on the PC:
it serves those files and saves your opening edits straight into
www/data/openings.json.

Every save first copies the previous openings.json into backups/ (newest 40 kept).
"""
import copy
import json
import os
import re
import shutil
import time

from flask import Flask, abort, jsonify, request, send_from_directory

BASE_DIR      = os.path.dirname(os.path.abspath(__file__))
WWW_DIR       = os.path.join(BASE_DIR, "www")
OPENINGS_FILE = os.path.join(WWW_DIR, "data", "openings.json")
BACKUP_DIR    = os.path.join(BASE_DIR, "backups")
MAX_BACKUPS   = 40

app = Flask(__name__, static_folder=WWW_DIR, static_url_path="")


# ── Storage ───────────────────────────────────────────────────────────────────

def load_openings():
    with open(OPENINGS_FILE, encoding="utf-8") as f:
        return json.load(f)


def _backup_current_file():
    if not os.path.exists(OPENINGS_FILE):
        return
    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = time.strftime("%Y%m%d_%H%M%S")
    shutil.copy2(OPENINGS_FILE, os.path.join(BACKUP_DIR, f"openings_{stamp}.json"))
    old = sorted(f for f in os.listdir(BACKUP_DIR) if f.startswith("openings_"))
    for name in old[:-MAX_BACKUPS]:
        os.remove(os.path.join(BACKUP_DIR, name))


def save_openings(openings):
    _backup_current_file()
    tmp = OPENINGS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(openings, f, ensure_ascii=False, indent=2)
    os.replace(tmp, OPENINGS_FILE)      # atomic: never leaves a half-written file


def find_opening(openings, opening_id):
    return next((o for o in openings if o["id"] == opening_id), None)


def unique_id(base, existing):
    new_id, counter = base, 2
    while new_id in existing:
        new_id = f"{base}_{counter}"
        counter += 1
    return new_id


# ── Pages (static files; no caching so edits show up immediately) ─────────────

@app.after_request
def no_cache(resp):
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/")
def home():
    return send_from_directory(WWW_DIR, "index.html")


# ── API ───────────────────────────────────────────────────────────────────────

@app.route("/api/ping")
def ping():
    """The front-end calls this to learn it is running under the PC server."""
    return jsonify({"app": "chess_opener", "mode": "server"})


@app.route("/api/openings", methods=["GET"])
def list_openings():
    return jsonify(load_openings())


@app.route("/api/openings", methods=["POST"])
def create_opening():
    data = request.get_json(silent=True) or {}
    name = data.get("name", "").strip()
    if not name:
        return jsonify({"error": "Name is required"}), 400
    openings = load_openings()
    raw_id = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    new_id = unique_id(raw_id, {o["id"] for o in openings})
    openings.append({
        "id": new_id,
        "name": name,
        "eco": data.get("eco", "").strip(),
        "category": data.get("category", "Other").strip() or "Other",
        "description": data.get("description", "").strip(),
        "moves": data.get("moves", []),
    })
    save_openings(openings)
    return jsonify({"id": new_id})


@app.route("/api/library", methods=["PUT"])
def replace_library():
    """Used by Import backup. save_openings() backs up the old file first."""
    data = request.get_json(silent=True)
    if not (isinstance(data, list) and data and all(
            isinstance(o, dict) and o.get("id") and o.get("name")
            and isinstance(o.get("moves"), list) for o in data)):
        return jsonify({"error": "Not a valid opening library"}), 400
    save_openings(data)
    return jsonify({"ok": True})


@app.route("/api/openings/<opening_id>", methods=["PUT"])
def update_opening(opening_id):
    data = request.get_json(silent=True) or {}
    openings = load_openings()
    opening = find_opening(openings, opening_id)
    if not opening:
        abort(404)
    for field in ("name", "eco", "category", "description", "moves"):
        if field in data:
            opening[field] = data[field]
    save_openings(openings)
    return jsonify({"ok": True})


@app.route("/api/openings/<opening_id>", methods=["DELETE"])
def delete_opening(opening_id):
    openings = load_openings()
    remaining = [o for o in openings if o["id"] != opening_id]
    if len(remaining) == len(openings):
        abort(404)
    save_openings(remaining)
    return jsonify({"ok": True})


@app.route("/api/openings/<opening_id>/clone", methods=["POST"])
def clone_opening(opening_id):
    openings = load_openings()
    source = find_opening(openings, opening_id)
    if not source:
        abort(404)
    new_opening = copy.deepcopy(source)
    new_opening["id"] = unique_id(source["id"] + "_var", {o["id"] for o in openings})
    new_opening["name"] = source["name"] + " (copy)"
    openings.append(new_opening)
    save_openings(openings)
    return jsonify({"id": new_opening["id"]})


@app.route("/api/opening/<opening_id>/move/<int:move_idx>", methods=["PATCH"])
def patch_move(opening_id, move_idx):
    openings = load_openings()
    opening = find_opening(openings, opening_id)
    if not opening:
        abort(404)
    if move_idx < 0 or move_idx >= len(opening["moves"]):
        abort(400)
    data = request.get_json(silent=True) or {}
    for field in ("san", "comment", "wrong_hint"):
        if field in data:
            opening["moves"][move_idx][field] = data[field]
    save_openings(openings)
    return jsonify({"ok": True})


if __name__ == "__main__":
    app.run(debug=True, port=5001)
