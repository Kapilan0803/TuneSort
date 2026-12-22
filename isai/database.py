"""SQLite stores decisions and run totals only. Audio stays in the browser."""

import sqlite3
from contextlib import closing
from pathlib import Path

from .classifier import FOLDERS


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS decisions(
                    collection TEXT NOT NULL,
                    track TEXT NOT NULL,
                    folder TEXT NOT NULL,
                    PRIMARY KEY(collection, track)
                );
                CREATE TABLE IF NOT EXISTS settings(
                    name TEXT PRIMARY KEY,
                    value INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS runs(
                    id INTEGER PRIMARY KEY,
                    created TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                    label TEXT NOT NULL,
                    total INTEGER NOT NULL,
                    copied INTEGER NOT NULL,
                    numbered INTEGER NOT NULL,
                    issues INTEGER NOT NULL,
                    stopped INTEGER NOT NULL
                );
            """)

    def connect(self):
        return sqlite3.connect(self.path, timeout=8)

    def choices(self, collection):
        with closing(self.connect()) as db:
            rows = db.execute("SELECT track, folder FROM decisions WHERE collection=?",
                              (collection,))
            return {track: FOLDERS.index(folder) for track, folder in rows if folder in FOLDERS}

    def save(self, collection, changes):
        with closing(self.connect()) as db, db:
            for track, category in changes.items():
                if category is None:
                    db.execute("DELETE FROM decisions WHERE collection=? AND track=?",
                               (collection, track))
                else:
                    db.execute("INSERT OR REPLACE INTO decisions VALUES (?,?,?)",
                               (collection, track, FOLDERS[category]))

    def cutoff(self):
        with closing(self.connect()) as db:
            row = db.execute("SELECT value FROM settings WHERE name='cutoff'").fetchone()
            return row[0] if row else 2000

    def set_cutoff(self, cutoff):
        with closing(self.connect()) as db, db:
            db.execute("INSERT OR REPLACE INTO settings VALUES ('cutoff',?)", (cutoff,))

    def record(self, run):
        with closing(self.connect()) as db, db:
            db.execute("""INSERT INTO runs(label,total,copied,numbered,issues,stopped)
                          VALUES(:label,:total,:copied,:numbered,:issues,:stopped)""", run)
            db.execute("DELETE FROM runs WHERE id NOT IN (SELECT id FROM runs ORDER BY id DESC LIMIT 50)")

    def history(self):
        with closing(self.connect()) as db:
            db.row_factory = sqlite3.Row
            return [dict(row) for row in db.execute("SELECT * FROM runs ORDER BY id DESC")]

    def clear_history(self):
        with closing(self.connect()) as db, db:
            db.execute("DELETE FROM runs")
