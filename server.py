"""Petit Planet flower dictionary: a tiny local server.

Serves the page in app/ and keeps the flowers in one SQLite file, data/flowers.db.
Needs only Python 3.8 or later. Start it with:  python3 server.py
"""
import argparse
import json
import re
import sqlite3
import threading
import webbrowser
from contextlib import closing
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
APP = ROOT / "app"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2"}
MAX_BODY = 1_000_000  # bytes; one flower with its picture is about 10 KB
KEEP_BACKUPS = 10
FLOWER_URL = re.compile(r"/api/flowers/([\w-]{1,80})", re.ASCII)


class Store:
    """Flowers and rarities, each kept as a JSON document in SQLite."""

    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        with self.lock, closing(self._open()) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS flowers (id TEXT PRIMARY KEY, body TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, body TEXT NOT NULL)")

    def _open(self):
        return sqlite3.connect(self.path)

    def _set(self, table, key, body):
        with self.lock, closing(self._open()) as db, db:
            db.execute(f"INSERT OR REPLACE INTO {table} VALUES (?, ?)", (key, json.dumps(body, ensure_ascii=False)))

    def load(self):
        with self.lock, closing(self._open()) as db:
            flowers = [{**json.loads(body), "id": key} for key, body in db.execute("SELECT id, body FROM flowers ORDER BY id")]
            row = db.execute("SELECT body FROM settings WHERE id = 'rarities'").fetchone()
        return {"flowers": flowers, "rarities": json.loads(row[0]) if row else None}

    def save_flower(self, key, body):
        self._set("flowers", key, body)

    def save_rarities(self, rarities):
        self._set("settings", "rarities", rarities)

    def delete_flower(self, key):
        with self.lock, closing(self._open()) as db, db:
            db.execute("DELETE FROM flowers WHERE id = ?", (key,))

    def backup(self):
        """Copy the database once a day into data/backups, keeping the newest few."""
        folder = self.path.parent / "backups"
        folder.mkdir(exist_ok=True)
        target = folder / f"flowers-{date.today().isoformat()}.db"
        if not target.exists():
            with self.lock, closing(self._open()) as db, closing(sqlite3.connect(target)) as copy:
                db.backup(copy)
        for old in sorted(folder.glob("flowers-*.db"))[:-KEEP_BACKUPS]:
            old.unlink()


def flower_problem(body):
    if not isinstance(body, dict):
        return "A flower must be an object."
    for field in ("color", "species", "tier"):
        if not isinstance(body.get(field), str) or not body[field].strip():
            return f"A flower needs a {field}."
    if not isinstance(body.get("img", ""), str) or not isinstance(body.get("ways", []), list):
        return "That flower is not in the right shape."
    return None


class Handler(BaseHTTPRequestHandler):
    store = None

    def do_GET(self):
        if not self._local():
            return
        path = urlsplit(self.path).path
        if path == "/api/data":
            return self._json(200, self.store.load())
        file = (APP / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if APP not in file.parents or not file.is_file() or file.suffix not in TYPES:
            return self._json(404, {"error": "Not found."})
        self._send(200, TYPES[file.suffix], file.read_bytes())

    def do_PUT(self):
        if not self._local():
            return
        body, path = self._body(), urlsplit(self.path).path
        if body is None:
            return
        flower = FLOWER_URL.fullmatch(path)
        if flower:
            problem = flower_problem(body)
            if problem:
                return self._json(400, {"error": problem})
            body.pop("id", None)
            self.store.save_flower(flower[1], body)
        elif path == "/api/rarities":
            if not isinstance(body, list) or not body or not all(isinstance(t, dict) and t.get("id") and t.get("name") for t in body):
                return self._json(400, {"error": "Rarities must be a list with names."})
            self.store.save_rarities(body)
        else:
            return self._json(404, {"error": "Not found."})
        self._json(200, {"ok": True})

    def do_DELETE(self):
        if not self._local():
            return
        flower = FLOWER_URL.fullmatch(urlsplit(self.path).path)
        if not flower:
            return self._json(404, {"error": "Not found."})
        self.store.delete_flower(flower[1])
        self._json(200, {"ok": True})

    def _local(self):
        """Refuse other websites that try to reach this server through the browser."""
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        if urlsplit("//" + host).hostname in ("localhost", "127.0.0.1") and origin in (None, "http://" + host):
            return True
        self.close_connection = True
        self._json(403, {"error": "Only this computer can use the dictionary."})
        return False

    def _body(self):
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            size = -1
        if not 0 <= size <= MAX_BODY:
            self.close_connection = True
            self._json(413, {"error": "That is too large to save."})
            return None
        try:
            body = json.loads(self.rfile.read(size))
        except ValueError:
            body = None
        if body is None:
            self._json(400, {"error": "That is not valid JSON."})
        return body

    def _json(self, status, body):
        self._send(status, "application/json; charset=utf-8", json.dumps(body, ensure_ascii=False).encode())

    def _send(self, status, kind, data):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def make_server(store, port):
    return ThreadingHTTPServer(("127.0.0.1", port), type("BoundHandler", (Handler,), {"store": store}))


def main():
    options = argparse.ArgumentParser(description="Petit Planet flower dictionary")
    options.add_argument("--port", type=int, default=5178)
    options.add_argument("--db", default=ROOT / "data" / "flowers.db")
    options.add_argument("--no-open", action="store_true", help="do not open the browser")
    options = options.parse_args()
    url = f"http://localhost:{options.port}"
    try:
        server = make_server(Store(options.db), options.port)
    except OSError:
        print(f"Port {options.port} is in use. If the dictionary is already running, open {url}\nOtherwise try: python3 server.py --port {options.port + 1}")
        raise SystemExit(1)
    server.RequestHandlerClass.store.backup()
    print(f"Flower dictionary is running at {url}\nPress Control-C to stop.")
    if not options.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
