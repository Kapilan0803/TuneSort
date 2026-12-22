# Isai • Tamil Music Organizer

Isai is a local full-stack project for organizing a large Tamil music collection on a Windows PC. Choose a folder, review the suggested categories and make a sorted copy. The app never moves or deletes the source songs.

## Start on Windows

1. Extract the ZIP. Open the **Isai** folder that contains **app.py**.
2. Double-click **start-windows.bat**. Keep the terminal open while using Isai.
3. The launcher opens your default browser. If needed, copy the printed address into **Google Chrome** or **Microsoft Edge** on the same computer.
4. Choose **Try demo** for 11 short practice clips. No personal files are needed.
5. Click **Start over**, then **Choose music folder** to open your own collection.

Use Python 3.10 or newer with SQLite. A standard Windows Python installation includes the required modules. No package installation, JavaScript build, API keys or separate database server are needed to run the app.

## Run in VS Code

Choose **File → Open Folder** and pick the extracted directory containing **app.py**. Choose **Terminal → New Terminal** and run the following command.

```powershell
python app.py
```

If your installation uses the Python launcher, run `py -3 app.py`. With the VS Code Python debugger installed, you can also press F5 and choose **Run Isai**.

Keep the terminal running. Press Ctrl+C when you are finished. To choose a fixed port and open the address yourself, use `python app.py --port 8765 --no-browser`. Launch through Python so the browser can reach the local API.

## Sort a real collection

1. Select the source folder and grant read access. Isai includes its subfolders and skips previous output folders it recognizes.
2. Check the suggested folders and the reasons for each match. Start with **Uncategorized**. Change individual songs with the drop-down menu.
3. Search by song, movie, singer or filename. **Set filtered songs** changes all current matches, including rows outside the visible area. Confirm the count before applying. **Undo** reverses the last edit in the current session.
4. Click **Save song list** for a text backup. You can edit its Category column and use **Load song list** after scanning the same source again. A list exported by the earlier standalone sorter is also supported.
5. Select **Create folders & copy**. Review the estimated space required. **All scanned songs** are included, even if you have a search or folder filter active.
6. Select a destination folder and allow writing. Isai creates a new **Tamil Songs** folder with 11 subfolders. Check the summary and save the error report if any entries failed.

A second copy uses a numbered folder such as **Tamil Songs (2)**. Two tracks named **01.mp3** assigned to the same folder become **01.mp3** and **01 (2).mp3**. The app preserves both files. It does not identify duplicate audio by sound.

If you stop midway, copies already written remain in the destination. Check for incomplete files after an interruption. A new run starts a fresh output folder. Allow enough free space for the whole collection.

## Playback shortcuts

Start a preview with the play button. Click outside any text field or drop-down and press a number to assign the playing song and advance to the next match. Esc closes the player. **Uncategorized** is available in the folder menu.

| Key | Destination folder | Key | Destination folder |
| --- | --- | --- | --- |
| 1 | Melody Songs | 6 | Folk Songs |
| 2 | Love Songs | 7 | Motivational Songs |
| 3 | Sad Songs | 8 | Duet Songs |
| 4 | Mass & Kuthu Songs | 9 | Old Classics |
| 5 | Devotional Songs | 0 | Instrumental & BGM |

## How suggestions work

The Python classifier checks music tags, folder names, Tamil and English keywords, dates, known titles and artist credits. The rules are editable in **isai/rules.json**. Each track receives one category and one reason. The initial year cutoff for Old Classics is 2000, exclusive. Change it in **Settings**. Explicit tags, keywords and saved edits can take priority over the year.

The classifier uses text rules. It cannot hear a song or understand lyrics. A duet might also be a love song. Two artist credits can include a composer. A tag may record a reissue year. Use the player to resolve uncertain suggestions. A file such as **Track 001.wav** with no useful tags usually goes to **Uncategorized**.

## Data and privacy

The Python service binds to 127.0.0.1 and serves the interface on your computer. The browser reads audio locally. Only selected text metadata and identifiers go to the local classifier. No music files are sent to an external service. Icons, fonts and the tag reader are included.

On Windows the SQLite database is stored in **%LOCALAPPDATA%/Isai/library.sqlite3**. It contains category choices, a year preference and up to 50 copy summaries including the source folder name. **History → Clear history** clears only those summaries. The skip-intro preference lasts for the open page.

Reselect the source folder after restarting. Choices match by the source folder name, relative file path and size. Moving or renaming a song can break the match. Two folders with the same name, relative filenames and file sizes can share choices. Export your list before reorganizing files. The text export contains filenames, title, album, artist, year, ID and category. Review it before sharing.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| The launcher cannot find Python | Install Python 3.10 or newer for Windows with the PATH option. Open a new terminal and check `python --version`. |
| Folder selection is unavailable | Open the exact 127.0.0.1 address printed in the terminal in desktop Chrome or Edge. Avoid a file preview or Live Server. |
| The browser rejects a folder | Choose a music subfolder and a writable output folder. Avoid drive roots and system directories. |
| Many songs are uncategorized | Check title tags and names. Filter, preview, assign in batches or import an edited song list. |
| A song does not play | The browser may lack its codec. It can still be categorized and copied. |
| A copy fails | Check available space, permissions, source changes and path length. Use the error report to identify the affected files. |

## Development

Run the included Python tests from the project directory.

```powershell
python -m unittest discover -s tests -v
```

See [Project guide](docs/PROJECT.md) for the architecture, database, API, folder rules, optional browser test and a presentation walkthrough. Bundled components and their licenses are listed in [Third-party notices](THIRD_PARTY.md).
