import { $, norm, create, progress, fmt } from './shared.js';
const AUDIO =
  /\.(mp3|wav|aac|flac|m4a|m4b|wma|ogg|oga|opus|aiff?|alac|ape|amr|mka|mp2|ac3|dts|dsf|wv|mid|midi|weba)$/i;
const clean = (x) =>
  typeof x === 'string'
    ? x
        .replace(/[\x00-\x1f]/g, ' ')
        .trim()
        .slice(0, 300)
    : '';
function tagsFor(file) {
  if (!/\.(mp3|m4a|m4b|flac|aac|alac)$/i.test(file.name) || !window.jsmediatags)
    return Promise.resolve({});
  return new Promise((resolve) => {
    let timer = setTimeout(() => resolve({}), 5500);
    const done = (v = {}) => {
      clearTimeout(timer);
      resolve(v);
    };
    try {
      new jsmediatags.Reader(file)
        .setTagsToRead(['title', 'album', 'artist', 'genre', 'year', 'TMOO', 'TDRC', 'TXXX'])
        .read({
          onSuccess: (r) => done(r.tags),
          onError: () => done(),
        });
    } catch {
      done();
    }
  });
}

export async function identifier(text) {
  const data = new TextEncoder().encode(text);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest.slice(0, 10), (x) => x.toString(16).padStart(2, '0')).join('');
}
async function readSong(t) {
  const f = await t.handle.getFile();
  // Preserve the ID format used by the original single-file organizer.
  t.id = await identifier(t.rel + '\0' + f.size);
  t.size = f.size;
  t.modified = f.lastModified;
  const tags = t.tags || (await tagsFor(f));
  t.title = clean(tags.title);
  t.album = clean(tags.album);
  t.artist = clean(tags.artist);
  t.genre = clean(tags.genre);
  t.year = String(tags.year || tags.TDRC?.data || '').match(/\b(19\d\d|20[0-2]\d)\b/)?.[0] || '';
  let custom = [tags.TXXX].flat().find((x) => norm(x?.data?.user_description) === 'mood');
  t.mood = clean(tags.TMOO?.data) || clean(custom?.data?.data);
  t.search = norm([t.rel, t.title, t.album, t.artist, t.year, t.genre].join(' '));

  return t;
}
export async function scan(root, categories, signal, demo = []) {
  let files = demo,
    failed = [],
    ignored = 0;
  async function walk(d, base = '') {
    try {
      for await (const h of d.values()) {
        if (signal.aborted) return;
        if (h.kind === 'directory') {
          if (/^(?:System Volume Information|\$RECYCLE\.BIN)$/i.test(h.name)) continue;
          if (/^Tamil Songs(?: \(\d+\))?$/i.test(h.name)) {
            let isOutput = true;
            for (const sub of categories)
              try {
                await h.getDirectoryHandle(sub);
              } catch {
                isOutput = false;
                break;
              }
            if (isOutput) {
              ignored++;
              continue;
            }
          }
          await walk(h, base + h.name + '/');
        } else if (AUDIO.test(h.name)) {
          files.push({ name: h.name, parent: base.slice(0, -1), rel: base + h.name, handle: h });
          if (files.length % 50 === 0)
            $('waitInfo').textContent = fmt(files.length) + ' audio files found';
        }
      }
    } catch (e) {
      failed.push([base || d.name, e.message]);
    }
  }
  if (root) await walk(root);
  let next = 0,
    finished = 0;
  async function worker() {
    while (!signal.aborted && next < files.length) {
      const t = files[next++];
      try {
        await readSong(t);
        t.ready = true;
      } catch (e) {
        failed.push([t.rel, e.message]);
      }
      finished++;
      if (finished % 8 === 0 || finished === files.length)
        progress(finished, files.length, 'Checking titles and tags');
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));

  const good = files.filter((t) => t.ready);
  return { failed, ignored, good };
}
function safeCell(v) {
  let s = String(v ?? '')
    .replace(/[\t\r\n\0]+/g, ' ')
    .trim();
  if (/^[=+@-]/.test(s)) s = "'" + s;
  return s;
}
export function saveText(name, rows) {
  const content = rows.map((r) => r.map(safeCell).join('\t')).join('\r\n');
  const a = create('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob(['\ufeff', content], { type: 'text/plain;charset=utf-8' }));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function readList(s, tracks, categories) {
  const lines = s
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((x) => x.trim());
  const head = (lines.shift() || '').split('\t').map(norm);
  const id = head.indexOf('id'),
    cat = head.indexOf('category');
  if (id < 0 || cat < 0) throw new Error('Choose a tab-separated list with ID and Category columns.');
  const index = new Map(tracks.map((t) => [t.id, t]));
  const changes = new Map();
  let ignored = 0,
    matched = 0;
  for (const line of lines) {
    const fields = line.split('\t');
    const t = index.get((fields[id] || '').trim());
    const label = norm(fields[cat]);
    const c = categories.findIndex((x) => norm(x) === label);
    if (!t || c < 0) {
      ignored++;
      continue;
    }
    matched++;
    if (t.cat === c) {
      changes.delete(t);
      continue;
    }
    changes.set(t, c);
  }
  return { changes: Array.from(changes), ignored, matched };
}
function withCount(name, k) {
  if (k === 1) return name;
  const pos = name.lastIndexOf('.'),
    stem = pos > 0 ? name.slice(0, pos) : name,
    ext = pos > 0 ? name.slice(pos) : '';
  const suffix = ' (' + k + ')' + ext;
  return (
    Array.from(stem)
      .slice(0, Math.max(1, 230 - suffix.length))
      .join('') + suffix
  );
}
async function exists(parent, name) {
  try {
    await parent.getFileHandle(name);
    return true;
  } catch (e) {
    if (e.name === 'NotFoundError') return false;
    if (e.name === 'TypeMismatchError') return true;
    throw e;
  }
}
async function newSubfolder(dest) {
  for (let n = 1; n < 20000; n++) {
    const name = withCount('Tamil Songs', n);
    if (!(await exists(dest, name))) return await dest.getDirectoryHandle(name, { create: true });
  }
  throw new Error('Choose another destination folder.');
}
async function copySong(t, dir, used) {
  const f = await t.handle.getFile();
  if (f.size !== t.size || f.lastModified !== t.modified)
    throw new Error('Source changed. Scan the music folder again.');
  let name = t.name,
    k = 1;
  while (used.has(name.toLowerCase()) || (await exists(dir, name))) {
    if (++k > 50000) throw new Error('Too many copies with this name.');
    name = withCount(t.name, k);
  }
  used.add(name.toLowerCase());
  const out = await dir.getFileHandle(name, { create: true });
  if ((await out.getFile()).size !== 0) throw new Error('Destination changed. File skipped.');
  const writer = await out.createWritable();
  try {
    await writer.write(f);
    await writer.close();
  } catch (e) {
    try {
      await writer.abort();
    } catch {}
    throw e;
  }
  if ((await out.getFile()).size !== f.size)
    throw new Error('Copied size did not match. Please check ' + name);
  return name;
}

// Always use a fresh root. Never ask for write access to the selected source.
export async function copyAll(dest, tracks, categories, signal) {
  let root,
    count = 0,
    renamed = 0,
    attempted = 0,
    failed = [],
    fatal = '';
  try {
    root = await newSubfolder(dest);
    const folders = [];
    for (const c of categories) folders.push(await root.getDirectoryHandle(c, { create: true }));
    const used = categories.map(() => new Set());
    for (const t of tracks) {
      if (signal.aborted) break;
      progress(attempted, tracks.length, t.name);
      attempted++;
      try {
        const saved = await copySong(t, folders[t.cat], used[t.cat]);
        if (saved !== t.name) renamed++;
        count++;
      } catch (e) {
        failed.push([t.rel, e.message || String(e)]);
        if (['QuotaExceededError', 'NotAllowedError', 'NoModificationAllowedError'].includes(e.name))
          throw e;
      }
    }
  } catch (e) {
    fatal = e.message || String(e);
    failed.push(['Destination', fatal]);
  }

  return { count, renamed, attempted, failed, fatal, rootName: root?.name || '' };
}
