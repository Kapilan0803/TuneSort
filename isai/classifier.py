"""Explainable folder suggestions for Tamil music, with no audio upload."""

import json
import re
import unicodedata
from pathlib import Path

RULES = json.loads(Path(__file__).with_name("rules.json").read_text(encoding="utf-8"))
FOLDERS = tuple(RULES["folders"])
UNSORTED = FOLDERS.index("Uncategorized")
CLASSICS = FOLDERS.index("Old Classics")
CUTOFFS = (0, 1980, 1990, 2000, 2005, 2010, 2015)
YEAR = re.compile(r"\b(?:19[0-9]{2}|20[0-9]{2})\b")


def normalize(value):
    """Preserve Tamil vowel signs and other combining marks as part of the word."""
    text = unicodedata.normalize("NFC", value).casefold()
    letters = (c if unicodedata.category(c)[0] in "LMN" else " " for c in text)
    return " ".join("".join(letters).split())


def compile_rules(group):
    """Index by first word and retain the priority order of the rule file."""
    index = {}
    for priority, (folder, phrases) in enumerate(RULES[group].items()):
        for phrase in phrases:
            key = normalize(phrase)
            if key:
                entry = (priority, -len(key), key, FOLDERS.index(folder))
                index.setdefault(key.split()[0], []).append(entry)
    return index


KEYWORDS = compile_rules("keywords")
TITLES = compile_rules("titles")
HINTS = compile_rules("hints")


def match(text, rules, longest=False):
    padded = f" {text} "
    hits = (hit for word in set(text.split()) for hit in rules.get(word, ())
            if f" {hit[2]} " in padded)
    key = (lambda item: (item[1], item[0], item[2])) if longest else None
    return min(hits, default=None, key=key)


def suggest(track, cutoff=2000):
    """Return (category index, explanation). A user's saved choice overrides this later."""
    title = normalize(track.get("title", ""))
    filename = track.get("name", "").rsplit(".", 1)[0]
    stem = normalize(re.sub(r"^\s*\d{1,3}[. _)-]+", "", filename))
    parent = normalize(track.get("parent", "").replace("\\", "/").split("/")[-1])
    by_name = f"{title} {stem}".strip()
    fields = [
        ("Mood tag", normalize(track.get("mood", ""))),
        ("Genre tag", normalize(track.get("genre", ""))),
        ("Subfolder", parent),
        ("Title or file", by_name),
    ]
    for reason, text in fields:
        hit = match(text, KEYWORDS)
        if hit:
            return hit[3], f"{reason} · {hit[2]}"

    if "theme" in by_name.split():
        return FOLDERS.index("Instrumental & BGM"), "Theme in title"
    hint = match(by_name, HINTS)
    if hint and hint[3] == FOLDERS.index("Devotional Songs"):
        return hint[3], f"Title hint · {hint[2]}"

    year = YEAR.search(track.get("year", "")) or YEAR.search(stem)
    if year and int(year.group()) < cutoff:
        return CLASSICS, f"Year · {year.group()}"
    hit = match(title, TITLES, True) or match(stem, TITLES, True)
    if hit and (hit[3] != CLASSICS or (not year and cutoff >= 2000)):
        return hit[3], f"Known title · {hit[2]}"
    if hint:
        return hint[3], f"Title hint · {hint[2]}"

    artists = [name for name in re.split(r"[,;&/]|\band\b", track.get("artist", ""),
                                        flags=re.I) if name.strip()]
    if len(artists) == 2:
        return FOLDERS.index("Duet Songs"), "Two artist credits · check duet"
    return UNSORTED, "No matching rule"
