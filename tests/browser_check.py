"""Optional Chromium integration check. Uses a temporary browser filesystem."""

import argparse
import base64
import io
import sys
import tempfile
import threading
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from app import build_server


# Only replace the native chooser. The browser performs real directory and file operations.
PREPARE = """
async ({mp3, wav, count}) => {
  const fs = await navigator.storage.getDirectory();
  const src = await fs.getDirectoryHandle('Input', {create: true});
  const dest = await fs.getDirectoryHandle('Destination', {create: true});
  const write = async (dir, name, content) => {
    const h = await dir.getFileHandle(name, {create: true});
    const out = await h.createWritable();
    await out.write(content);
    await out.close();
  };
  const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  for (const album of ['A', 'B']) {
    const sub = await src.getDirectoryHandle(album, {create: true});
    await write(sub, '01.mp3', decode(mp3));
  }
  const raw = decode(wav);
  const names = ['Vaseegara', 'அன்பில் அவன்', 'Arabic Kuthu', 'Devotional',
                 'Folk', 'Motivational', 'Duet version', '1995 Track', 'Rain BGM'];
  while (names.length < count - 2) names.push('Track ' + names.length);
  for (let i = 0; i < names.length; i += 8) {
    await Promise.all(names.slice(i, i+8).map(n => write(src, n+'.wav', raw)));
  }
  await write(src, 'ignored.txt', 'ignore');
  await write(dest, 'Tamil Songs', 'original');
  window.testHandles = {src, dest};
  window.showDirectoryPicker = async ({mode}) => mode === 'read' ? src : dest;
}
"""

VERIFY = """
async () => {
  const {src, dest} = window.testHandles;
  const root = await dest.getDirectoryHandle('Tamil Songs (2)');
  const folders = [];
  let total = 0;
  for await (const dir of root.values()) {
    folders.push(dir.name);
    for await (const name of dir.keys()) total++;
  }
  const bucket = await root.getDirectoryHandle('Sad Songs');
  const original = await src.getDirectoryHandle('A');
  const bytes = async (dir, name) => {
    const file = await (await dir.getFileHandle(name)).getFile();
    return new Uint8Array(await file.arrayBuffer());
  };
  const a = await bytes(original, '01.mp3');
  const b = await bytes(bucket, '01 (2).mp3');
  const same = a.length === b.length && a.every((n, i) => n === b[i]);
  const originalText = await (await (await dest.getFileHandle('Tamil Songs')).getFile()).text();
  return {same, folders, total, originalText};
}
"""


def samples(count):
    silence = io.BytesIO()
    with wave.open(silence, "wb") as sample:
        sample.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
        sample.writeframes(bytes(1600))
    tone = (HERE / "fixtures" / "tone.mp3").read_bytes()
    return {"mp3": base64.b64encode(tone).decode(),
            "wav": base64.b64encode(silence.getvalue()).decode(), "count": count}


def check(page, url, count):
    errors = []
    page.on("pageerror", lambda e: errors.append(e))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(60000)
    page.goto(url)
    page.evaluate(PREPARE, samples(count))
    page.locator("#start").click()
    page.locator("#workspace").wait_for()
    print(page.locator("#stats").inner_text(), flush=True)
    row = page.locator(".song").first
    assert row.locator(".track").inner_text() == "கனவே கனவே"
    assert row.locator("select").input_value() == "2"
    row.locator(".play").click()
    page.keyboard.press("1")
    assert row.locator("select").input_value() == "0"
    page.locator("#undo").click()
    page.locator("#close").click()
    assert row.locator("select").input_value() == "2"
    page.locator("#search").fill("Track 10")
    page.locator("#bulk").select_option("1")
    assert row.locator("select").input_value() == "1"
    page.locator("#home").click()
    page.locator("#start").click()
    page.locator("#workspace").wait_for()
    page.locator("#search").fill("Track 10")
    assert row.locator("select").input_value() == "1"
    page.locator("#search").fill("")
    page.locator("#copy").click()
    page.locator("#choose").click()
    page.locator("#done").wait_for(timeout=600000)
    print(page.locator("#done").inner_text(), flush=True)
    result = page.evaluate(VERIFY)
    assert len(result["folders"]) == 11 and result["total"] == count, result
    assert result["same"] and result["originalText"] == "original", result
    page.locator("#history").click()
    page.locator("#log .run").first.wait_for()
    assert f"{count} of {count} copied" in page.locator("#runs").inner_text()
    page.locator("#clear").click()
    page.locator("#history").click()
    page.locator("#log").wait_for()
    assert "No copies yet" in page.locator("#runs").inner_text()
    assert not errors, errors
    print("PASS: copies, filenames, original bytes, edits and history")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=32)
    parser.add_argument("--chromium", help="Optional path to a local Chromium executable")
    args = parser.parse_args()
    if not 14 <= args.count <= 5000:
        parser.error("Use a count between 14 and 5000.")
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
        with build_server(0, Path(tmp) / "test.db") as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                browser = playwright.chromium.launch(executable_path=args.chromium)
                try:
                    check(browser.new_page(), server.origin, args.count)
                finally:
                    browser.close()
            finally:
                server.shutdown()
                worker.join()


if __name__ == "__main__":
    main()
