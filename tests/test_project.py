"""Run from the project directory with python -m unittest discover -s tests -v."""

import json
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

from app import build_server
from isai.api import API
from isai.classifier import FOLDERS, normalize, suggest
from isai.database import Store


class SuggestionTests(unittest.TestCase):
    def test_all_eleven_categories(self):
        examples = [
            ("வசீகரா", "Melody Songs"),
            ("Anbil Avan", "Love Songs"),
            ("கனவே கனவே", "Sad Songs"),
            ("03 Arabic Kuthu", "Mass & Kuthu Songs"),
            ("கந்த சஷ்டி", "Devotional Songs"),
            ("Othayadi Pathayila", "Folk Songs"),
            ("Singappenney", "Motivational Songs"),
            ("Duet version", "Duet Songs"),
            ("1999 track", "Old Classics"),
            ("Instrumental", "Instrumental & BGM"),
            ("Unknown 1", "Uncategorized"),
        ]
        self.assertEqual(len(examples), len(FOLDERS))
        for name, expected in examples:
            with self.subTest(name=name):
                self.assertEqual(FOLDERS[suggest({"name": name + ".mp3"})[0]], expected)

    def test_tamil_signs_and_spacing(self):
        self.assertEqual(normalize("  காதல்--பாடல்  "), "காதல் பாடல்")
        self.assertEqual(normalize("Vaa_En_Anbe"), "vaa en anbe")

    def test_year_boundary_and_disabled(self):
        self.assertEqual(suggest({"year": "2000"})[0], 10)
        self.assertEqual(suggest({"year": "1999"})[0], 8)
        self.assertEqual(suggest({"year": "1979"}, 0)[0], 10)

    def test_tags_before_filename_and_year(self):
        row = {"name": "Love_song.mp3", "genre": "Devotional", "year": "1989"}
        self.assertEqual(suggest(row)[0], 4)
        self.assertEqual(suggest({**row, "mood": "sad"})[0], 2)

    def test_explicit_version_before_title(self):
        self.assertEqual(suggest({"name": "Vaseegara Karaoke.mp3"})[0], 9)

    def test_keywords_are_whole_words(self):
        self.assertEqual(suggest({"name": "gloves.mp3"})[0], 10)
        self.assertEqual(suggest({"name": "Massachusetts.wav"})[0], 10)

    def test_possible_duet(self):
        self.assertEqual(suggest({"artist": "A & B"})[0], 7)
        self.assertEqual(suggest({"artist": "A, B and C"})[0], 10)

    def test_subfolder(self):
        self.assertEqual(suggest({"parent": "My songs/Folk Songs"})[0], 5)


class PersistenceTests(unittest.TestCase):
    collection = "a" * 20
    track = "b" * 20

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "store.db"
        self.store = Store(self.path)
        self.api = API(self.store)

    def update(self, changes):
        return self.api.handle("choices", {"collection": self.collection, "changes": changes})

    def test_choice_survives_reopen_and_undo(self):
        self.update({self.track: 1})
        fresh = Store(self.path)
        self.assertEqual(fresh.choices(self.collection), {self.track: 1})
        self.assertEqual(fresh.choices("c" * 20), {})
        self.update({self.track: None})
        self.assertEqual(fresh.choices(self.collection), {})

    def test_bad_batch_cannot_save_partial_choices(self):
        with self.assertRaises(ValueError):
            self.update({self.track: 3, "d" * 20: 13})
        self.assertEqual(self.store.choices(self.collection), {})

    def test_manual_choice_separate_from_classification(self):
        self.update({self.track: 0})
        self.api.handle("settings", {"cutoff": 2010})
        data = {"collection": self.collection, "songs": [{"id": self.track, "year": "2001"}]}
        result = self.api.handle("classify", data)["songs"][0]
        self.assertEqual((result["auto"], result["choice"]), (8, 0))
        self.assertEqual(Store(self.path).cutoff(), 2010)

    def test_validate_setting(self):
        with self.assertRaises(ValueError):
            self.api.handle("settings", {"cutoff": "bad"})
        self.assertEqual(self.store.cutoff(), 2000)

    def test_last_fifty_and_clear(self):
        self.update({self.track: 2})
        for i in range(52):
            self.api.handle("run", dict(label=str(i), total=5, copied=3,
                                         numbered=0, issues=1, stopped=True))
        history = self.store.history()
        self.assertEqual(len(history), 50)
        self.assertEqual(history[0]["label"], "51")
        self.api.handle("clear-history", {})
        self.assertEqual(self.store.history(), [])
        self.assertEqual(self.store.choices(self.collection), {self.track: 2})

    def test_large_batch(self):
        rows = [{"name": "Vaathi Coming.mp3", "id": f"{i:020x}"} for i in range(1000)]
        output = self.api.handle("classify", {"collection": self.collection, "songs": rows})
        self.assertEqual(len(output["songs"]), len(rows))
        self.assertTrue(all(r["auto"] == 3 for r in output["songs"]))


class LocalServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.server = build_server(0, Path(cls.temp.name) / "test.db")
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()
        cls.temp.cleanup()

    def request(self, path, post=False, origin=None):
        conn = HTTPConnection("127.0.0.1", self.server.server_port, timeout=8)
        self.addCleanup(conn.close)
        headers = {"Content-Type": "application/json", "Origin": origin or self.server.origin}
        conn.request("POST" if post else "GET", path, "{}" if post else None, headers)
        response = conn.getresponse()
        return response.status, response.read()

    def test_page_and_assets(self):
        for path in ("/", "/style.css", "/images/album.svg", "/fonts/manrope.woff2",
                     "/vendor/jsmediatags.min.js", "/js/app.js", "/js/files.js"):
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 200)

    def test_valid_config(self):
        status, data = self.request("/api/config", True)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["folders"], list(FOLDERS))

    def test_different_origin_denied(self):
        self.assertEqual(self.request("/api/config", True, "https://example.org")[0], 403)

    def test_only_static_files_are_served(self):
        self.assertEqual(self.request("/app.py")[0], 404)
        self.assertEqual(self.request("/isai/rules.json")[0], 404)


if __name__ == "__main__":
    unittest.main()
