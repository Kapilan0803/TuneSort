# Isai project guide

## Project summary

A large music collection can contain hundreds of filenames, inconsistent tags and multiple spellings of the same song. Isai proposes a folder for every track, explains the suggestion and lets a listener correct it before copying. A local database restores those corrections on later scans.

## Main components

| File | Responsibility |
| --- | --- |
| app.py | Starts the local HTTP server, serves static assets and accepts same-origin JSON requests |
| isai/api.py | Validates request fields and combines automatic suggestions with user choices |
| isai/classifier.py | Preserves Tamil combining marks, matches complete phrases and selects a folder |
| isai/rules.json | Contains ordered folder names, keywords, title hints and known title variants |
| isai/database.py | Uses SQLite transactions to save choices, settings and the last 50 job summaries |
| web/index.html and web/style.css | Provide the landing page, review screen, settings and progress views |
| web/js/app.js | Connects the player, filters, undo, choices, settings and copy workflow |
| web/js/files.js | Reads browser file handles and tags, imports and exports lists and makes copies |
| web/js/demo.js | Generates 11 short WAV examples in memory |
| web/js/shared.js | Formats text, renders icons and calls the local JSON API |
| tests | Covers the application rules, persistence, HTTP behavior and browser file operations |

## Processing a folder

The browser requests read access and recursively enumerates supported files. Six workers read available tags and calculate stable IDs from the relative filename and byte count. Only the tag fields, filename, immediate parent name and IDs needed by the classifier are sent to the Python process. Requests contain at most 500 tracks each.

The classifier normalizes spelling, punctuation and Unicode text. A lookup table groups phrases by their first word. Exact keyword boundaries keep words such as “gloves” from matching “love”. More specific title variants are preferred when multiple known titles match. The classifier returns the suggested category, a reason and any saved decision. The UI gives the saved decision priority.

A user can listen, edit individual rows or assign an entire filtered group. Changes are serialized so that undo operations follow edits in the same order. The last 100 edits in the current session can be undone.

After confirmation, the browser creates a new root and all 11 folders. It checks the source size and modification time before each copy, numbers filename collisions and verifies the written file size. The routine compares sizes only. Stop takes effect between files. Error reports can be downloaded from the results screen.

## SQLite tables

| Table | Key | Stored values |
| --- | --- | --- |
| decisions | collection and track | Selected folder name |
| settings | name | Integer cutoff, with 0 disabling the automatic year rule |
| runs | id | Creation time, source label, total, copied, numbered, issues and stopped flag |

To keep exports compatible with the original tool, each track uses the first 20 hexadecimal characters of the SHA-256 digest of its UTF-8 relative path, a null separator and decimal byte count. The collection ID is generated separately from the source folder name. These are matching keys for the application. They are unsuitable for detecting whether two recordings are identical.

## Local API

Each route is a same-origin POST under **/api/** and expects JSON. The app rejects requests sent from another web origin. The server never accepts arbitrary file paths for copying. The desktop browser grants that permission through the folder chooser.

| Route | Request | Response |
| --- | --- | --- |
| config | Empty object | Ordered folder names, year options and current cutoff |
| classify | Collection ID and a list of song records | Automatic folder index, reason and any manual choice for each record |
| choices | Collection ID and a mapping of track IDs to category indices or null | Confirmation after a successful transaction |
| settings | Integer cutoff | Confirmation after saving |
| run | Copy counts, source label and stop flag | Confirmation after inserting a summary |
| history | Empty object | Copy summaries in reverse chronological order |
| clear-history | Empty object | Confirmation after clearing summaries |

The project is intended for one person on a local machine. Database files are stored separately from the source tree. Restarting the app does not require setting up tables by hand.

## Change a rule

1. Open **isai/rules.json** and find the folder under **titles**.
2. Add an alternate spelling as a JSON string in the array. Prefer recognizable titles over broad single words.
3. Preserve the folder names and order. Player shortcuts and menu colors rely on the same ordering.
4. Restart Isai. Rescan the collection and try a test filename. A saved manual assignment still overrides the new suggestion.
5. Add a test case in **tests/test_project.py** and rerun the suite.

## Optional browser verification

The main program and Python tests use the standard library. For the additional end-to-end check, install Playwright in a separate development environment.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests\browser_check.py --count 916
```

The test replaces the native folder picker with temporary browser storage. Chromium creates sample files, scans them, edits a category, rescans the source, copies the collection and checks the results. It verifies the folder count, the existing destination, the bytes of a duplicate file and the history screen. The default is 32 samples. The MP3 fixture is an original short sine tone carrying a Tamil test title. All generated WAV fixtures contain silence. These tests check software behavior and cannot measure real-world mood accuracy or the time required to copy full-length music.

## Demonstration for a project review

1. Open Isai and select **Try demo**. Explain why a local workflow suits a large collection.
2. Point to the reason column and compare a tag match, a year match and an unmatched song.
3. Search for **Evening sketch**, play it, select a category and try Undo.
4. Change the Old Classics year from 2000 to 1990 and find **Old radio** to show how the cutoff works.
5. Save a song list. Select a temporary destination for the demo and show the resulting folders.
6. Open History to show the copy summary. Explain that the music remained on the computer.

## Scope and possible extensions

The current project is a rule-based classifier with user corrections. A future experiment could compare its suggestions against a manually labeled collection, record disagreements for each category and consider a separate audio-based model if the results justify it. Another extension could detect identical content across different filenames before copying.
