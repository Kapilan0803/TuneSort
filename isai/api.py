"""Small JSON interface for the local browser client."""

import re

from .classifier import CUTOFFS, FOLDERS, suggest

HEX_ID = re.compile(r"[0-9a-f]{20}")
FIELDS = ("title", "name", "genre", "mood", "parent", "artist", "year")
LIMIT = 5000


def require(condition, message="Invalid request."):
    if not condition:
        raise ValueError(message)


def valid_id(value):
    return isinstance(value, str) and HEX_ID.fullmatch(value)


class API:
    def __init__(self, store):
        self.store = store

    def handle(self, route, data):
        require(isinstance(data, dict))
        if route == "config":
            return {"folders": FOLDERS, "cutoff": self.store.cutoff(), "cutoffs": CUTOFFS}
        if route == "history":
            return {"runs": self.store.history()}
        if route == "clear-history":
            self.store.clear_history()
        elif route == "settings":
            cutoff = data.get("cutoff")
            require(type(cutoff) is int and cutoff in CUTOFFS, "Invalid cutoff year.")
            self.store.set_cutoff(cutoff)
        elif route == "run":
            require(isinstance(data.get("label"), str) and len(data["label"]) <= 350)
            for key in ("total", "copied", "numbered", "issues"):
                require(type(data.get(key)) is int and 0 <= data[key] <= 10000000)
            require(data["numbered"] <= data["copied"] <= data["total"])
            require(type(data.get("stopped")) is bool)
            self.store.record(data)
        elif route in ("classify", "choices"):
            collection = data.get("collection")
            require(valid_id(collection), "Invalid collection ID.")
            if route == "classify":
                rows = data.get("songs")
                require(isinstance(rows, list) and 0 < len(rows) <= LIMIT)
                choices = self.store.choices(collection)
                cutoff = self.store.cutoff()
                output = []
                for row in rows:
                    require(isinstance(row, dict) and valid_id(row.get("id")))
                    for field in FIELDS:
                        value = row.get(field, "")
                        require(isinstance(value, str) and len(value) <= 1024)
                    cat, why = suggest(row, cutoff)
                    output.append({"auto": cat, "reason": why,
                                   "choice": choices.get(row["id"])})
                return {"songs": output}
            changes = data.get("changes")
            require(isinstance(changes, dict) and 0 < len(changes) <= 100000)
            for track, cat in changes.items():
                require(valid_id(track))
                require(cat is None or (type(cat) is int and 0 <= cat < len(FOLDERS)))
            self.store.save(collection, changes)
        else:
            raise ValueError("Unknown action.")
        return {"ok": True}
