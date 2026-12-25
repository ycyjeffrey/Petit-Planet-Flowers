"""Server tests. Run from the project folder with:  python3 -m unittest discover tests"""
import http.client
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from server import MAX_BODY, Store, make_server  # noqa: E402

BLUSH = {"color": "Blush", "species": "Amaryllis", "tier": "blue", "img": "", "at": 1, "ways": [{"a": "white", "b": "red"}]}


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.db = Path(self.folder.name) / "data" / "flowers.db"
        self.server = make_server(Store(self.db), 0)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def ask(self, method, path, body=None, headers=None):
        link = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            link.request(method, path, body if isinstance(body, (str, bytes)) or body is None else json.dumps(body), headers or {})
            reply = link.getresponse()
            return reply.status, reply.read()
        finally:
            link.close()

    def data(self):
        return json.loads(self.ask("GET", "/api/data")[1])

    def test_starts_empty(self):
        self.assertEqual(self.data(), {"flowers": [], "rarities": None})

    def test_saved_flower_survives_a_restart(self):
        self.assertEqual(self.ask("PUT", "/api/flowers/blush", BLUSH)[0], 200)
        self.assertEqual(Store(self.db).load()["flowers"], [{**BLUSH, "id": "blush"}])

    def test_saving_again_replaces(self):
        self.ask("PUT", "/api/flowers/blush", BLUSH)
        self.ask("PUT", "/api/flowers/blush", {**BLUSH, "color": "Rosé"})
        self.assertEqual([f["color"] for f in self.data()["flowers"]], ["Rosé"])

    def test_delete(self):
        self.ask("PUT", "/api/flowers/blush", BLUSH)
        self.assertEqual(self.ask("DELETE", "/api/flowers/blush")[0], 200)
        self.assertEqual(self.data()["flowers"], [])

    def test_rarities(self):
        tiers = [{"id": "normal", "name": "Normal", "c": "#c9c9c2"}]
        self.assertEqual(self.ask("PUT", "/api/rarities", tiers)[0], 200)
        self.assertEqual(self.data()["rarities"], tiers)
        self.assertEqual(self.ask("PUT", "/api/rarities", [])[0], 400)

    def test_bad_flowers_are_refused(self):
        for bad in ({**BLUSH, "color": " "}, {**BLUSH, "ways": "x"}, [], "{oops"):
            self.assertEqual(self.ask("PUT", "/api/flowers/blush", bad)[0], 400, bad)
        self.assertEqual(self.ask("PUT", "/api/flowers/a%2Fb", BLUSH)[0], 404)
        self.assertEqual(self.ask("PUT", "/api/flowers/x", headers={"Content-Length": str(MAX_BODY + 1)})[0], 413)
        self.assertEqual(self.data()["flowers"], [])

    def test_only_app_files_are_served(self):
        self.assertEqual(self.ask("GET", "/")[0], 200)
        self.assertEqual(self.ask("GET", "/js/flowerCutter.js")[0], 200)
        for path in ("/../server.py", "/../data/flowers.db", "/%2e%2e/server.py", "/nope.js", "//etc/passwd"):
            self.assertEqual(self.ask("GET", path)[0], 404, path)

    def test_other_websites_are_refused(self):
        self.assertEqual(self.ask("PUT", "/api/flowers/x", BLUSH, {"Origin": "https://example.com"})[0], 403)
        self.assertEqual(self.ask("GET", "/api/data", headers={"Host": "example.com"})[0], 403)
        self.assertEqual(self.ask("PUT", "/api/flowers/x", BLUSH, {"Origin": f"http://127.0.0.1:{self.port}"})[0], 200)

    def test_daily_backup(self):
        self.ask("PUT", "/api/flowers/blush", BLUSH)
        folder = self.db.parent / "backups"
        folder.mkdir()
        for day in range(10, 25):
            (folder / f"flowers-2020-01-{day}.db").touch()
        store = Store(self.db)
        store.backup()
        store.backup()
        copies = sorted(folder.iterdir())
        self.assertEqual(len(copies), 10)
        self.assertEqual(len(Store(copies[-1]).load()["flowers"]), 1)


if __name__ == "__main__":
    unittest.main()
