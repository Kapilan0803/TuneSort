import { $, api, colors, create, fmt, folder, icon, norm, note, progress, size } from './shared.js';
import { copyAll, identifier, readList, saveText, scan } from './files.js';
import { demoFiles } from './demo.js';

let categories = [],
  options = '',
  cutoff = 2000,
  skipIntro = true;
let tracks = [],
  filtered = [],
  filter = -1,
  undo = [],
  shown = 0;
let collection = '',
  label = '',
  scanIssues = [],
  issues = [],
  task = null;
let current = null,
  playURL = '',
  ticket = 0;
let pending = Promise.resolve(),
  unsaved = false,
  saving = 0;
const audio = $('audio');

async function initialize() {
  for (const i of document.querySelectorAll('[data-icon]')) {
    i.outerHTML = icon(i.dataset.icon);
  }
  const cfg = await api('config');
  categories = cfg.folders;
  cutoff = cfg.cutoff;
  const choices = categories.map((name, i) => new Option(name, i));
  options = choices.map((opt) => opt.outerHTML).join('');
  $('bulk').replaceChildren(new Option('Set filtered songs…', ''), ...choices);
  for (const year of cfg.cutoffs) $('cutoff').add(new Option(year || 'Off', year));
  for (const [i, name] of categories.entries()) {
    const box = create('div', 'folder');
    box.innerHTML = folder(i, true);
    box.append(create('span', '', name));
    $('examples').append(box);
  }
  const help = create('button', 'folder detailsLink', 'How songs are sorted');
  help.insertAdjacentHTML('beforeend', icon('ArrowRight'));
  help.onclick = () => $('guide').showModal();
  $('examples').append(help);
  $('start').disabled = $('demo').disabled = false;
  if (!window.showDirectoryPicker)
    note(
      'Open this address in Chrome or Edge on a computer for folder access. You can try the demo here.'
    );
}
function begin(title, info) {
  closePlayer();
  note();
  task = new AbortController();
  $('intro').hidden = $('workspace').hidden = $('done').hidden = true;
  $('wait').hidden = false;
  $('waitTitle').textContent = title;
  $('waitInfo').textContent = info;
  $('progress').removeAttribute('value');
  $('stop').disabled = false;
  $('stop').textContent = 'Stop';
  $('history').disabled = $('settings').disabled = true;
  return task.signal;
}
function finish() {
  task = null;
  $('wait').hidden = true;
  $('intro').hidden = tracks.length > 0;
  $('workspace').hidden = !tracks.length;
  $('history').disabled = $('settings').disabled = false;
}
$('stop').onclick = () => {
  task?.abort();
  $('stop').disabled = true;
  $('stop').textContent = 'Stopping…';
};
window.addEventListener('beforeunload', (e) => {
  if (task || saving || unsaved) {
    e.preventDefault();
    e.returnValue = true;
  }
});
$('dismiss').onclick = () => note();
function report(title, body, errors) {
  issues = errors;
  $('done').hidden = false;
  $('doneTitle').textContent = title;
  $('result').textContent = body;
  $('saveIssues').hidden = !issues.length;
}

// Send text fields only to the loopback server. Handles, file paths and audio stay here.
async function classify(items, scope, signal) {
  const results = [];
  for (let start = 0; start < items.length; start += 500) {
    if (signal.aborted) return;
    const songs = items
      .slice(start, start + 500)
      .map(({ id, title, artist, mood, name, genre, year, parent }) => ({
        id,
        title,
        artist,
        mood,
        name,
        genre,
        year,
        parent: parent.split('/').pop(),
      }));
    const batch = await api('classify', { collection: scope, songs });
    results.push(...batch.songs);
    progress(results.length, items.length, 'Matching categories');
  }
  if (signal.aborted) return;
  items.forEach((t, i) => {
    const { auto, reason, choice } = results[i];
    t.auto = auto;
    t.reason = reason;
    t.choice = choice;
    t.cat = choice ?? auto;
  });
}
async function start(root = null) {
  const signal = begin('Reading your collection', 'Looking for audio files…');
  try {
    const name = root ? root.name : 'Demo collection';
    const scope = await identifier(root ? 'folder/' + root.name : 'isai/demo');
    const { good, failed, ignored } = await scan(root, categories, signal, root ? [] : demoFiles());
    if (signal.aborted) {
      note('Scan stopped. No files were copied.');
      return;
    }
    if (!good.length) {
      note(
        failed.length
          ? 'Could not read the folder. ' + failed[0][1]
          : 'No audio files found. Choose a folder containing songs.' +
              (ignored ? ' Previous output folders were skipped.' : '')
      );
      return;
    }
    await classify(good, scope, signal);
    if (signal.aborted) {
      note('Scan stopped. No files were copied.');
      return;
    }
    tracks = good.sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }) || a.rel.localeCompare(b.rel)
    );
    collection = scope;
    label = name;
    scanIssues = failed;
    $('sourceName').textContent = name;
    undo = [];
    filter = -1;
    $('search').value = '';
    render(true);
    if (ignored) note('Skipped ' + fmt(ignored) + ' previously sorted folder(s) inside the source.');
    if (failed.length)
      report(
        'Some files couldn’t be scanned',
        fmt(failed.length) + ' items could not be read. Check the report before copying.',
        failed
      );
  } catch (e) {
    note(e.message);
  } finally {
    finish();
  }
}
$('start').onclick = async () => {
  if (task) return;
  if (!window.showDirectoryPicker) {
    note('Use desktop Chrome or Edge to select your music folder.');
    return;
  }
  try {
    const root = await window.showDirectoryPicker({ id: 'isai-source', mode: 'read' });
    await start(root);
  } catch (e) {
    if (e.name !== 'AbortError') note('Choose a music subfolder and allow read access. ' + e.message);
  }
};
$('demo').onclick = () => start();
$('home').onclick = async () => {
  if (task) return;
  await pending;
  if (unsaved && !confirm('Some choices were not saved. Leave this collection anyway?')) return;
  unsaved = false;
  closePlayer();
  note();
  tracks = [];
  filtered = [];
  undo = [];
  issues = [];
  scanIssues = [];
  $('songs').replaceChildren();
  $('filters').replaceChildren();
  $('done').hidden = true;
  finish();
  window.scrollTo(0, 0);
};

// Serialize changes so a quick Undo always follows the corresponding edit.
function persist(items) {
  const body = { collection, changes: Object.fromEntries(items.map((t) => [t.id, t.choice])) };
  saving++;
  pending = pending
    .then(() => api('choices', body))
    .catch((e) => {
      unsaved = true;
      note(
        'Your edits are on screen but some did not save. Download the song list before leaving. ' +
          e.message
      );
    })
    .finally(() => saving--);
}
function apply(changes) {
  if (!changes.length) return;
  $('done').hidden = true;
  undo.push(changes.map(([t]) => [t, t.choice]));
  if (undo.length > 100) undo.shift();
  assign(changes);
}
function assign(changes) {
  for (const [t, c] of changes) {
    t.choice = c;
    t.cat = c ?? t.auto;
  }
  persist(changes.map(([t]) => t));
  render();
}
$('undo').onclick = () => {
  if (undo.length) {
    $('done').hidden = true;
    assign(undo.pop());
  }
};
$('bulk').onchange = () => {
  const value = $('bulk').value;
  $('bulk').value = '';
  if (!filtered.length || value === '') return;
  if (confirm('Set all ' + fmt(filtered.length) + ' matching songs to “' + categories[+value] + '”?'))
    apply(filtered.map((t) => [t, +value]));
};
$('search').oninput = () => render(true);
function render(reset = false) {
  const counts = categories.map(() => 0);
  let total = 0;
  for (const t of tracks) {
    counts[t.cat]++;
    total += t.size;
  }
  $('stats').textContent =
    fmt(tracks.length) + ' songs  ·  ' + size(total) + '  ·  ' + fmt(counts[10]) + ' uncategorized';
  $('undo').disabled = !undo.length;
  const oldLeft = $('filters').scrollLeft;
  $('filters').replaceChildren();
  for (let i = -1; i < categories.length; i++) {
    const b = create('button', 'choice' + (filter === i ? ' active' : ''));
    const name = i < 0 ? 'All songs' : categories[i];
    b.innerHTML = i < 0 ? icon('ListMusic') : folder(i);
    b.append(create('span', '', name));
    if (i >= 0 && i < 10) {
      b.title = 'Player key ' + ((i + 1) % 10);
      const key = create('kbd', '', (i + 1) % 10);
      key.hidden = !current;
      b.append(key);
    }
    b.append(create('b', '', fmt(i < 0 ? tracks.length : counts[i])));
    b.setAttribute('aria-pressed', String(i === filter));
    b.onclick = () => {
      filter = i;
      render(true);
    };
    $('filters').append(b);
  }
  $('filters').scrollLeft = oldLeft;
  const q = norm($('search').value);
  filtered = tracks.filter((t) => (filter < 0 || t.cat === filter) && (!q || t.search.includes(q)));
  $('bulk').disabled = !filtered.length;
  const list = $('songs'),
    pos = reset ? 0 : list.scrollTop;
  const target = reset ? 55 : Math.max(55, shown);
  list.replaceChildren();
  shown = 0;
  more(target);
  list.scrollTop = pos;
  if (!filtered.length) {
    const empty = create('div', 'muted', 'No songs match this filter.');
    empty.id = 'noResult';
    list.append(empty);
  }
  $('shown').textContent =
    fmt(filtered.length) +
    ' songs  ·  ' +
    (filter < 0 ? 'All songs' : categories[filter]) +
    '  ·  Change any folder before copying.';
  syncPlayer();
}
function more(howMany = 55) {
  const frag = document.createDocumentFragment();
  for (let end = Math.min(shown + howMany, filtered.length); shown < end; shown++) {
    const t = filtered[shown],
      row = create('div', 'song');
    row.id = 'r' + t.id;
    const play = create('button', 'play');
    play.title = 'Play or pause ' + t.name;
    play.setAttribute('aria-label', play.title);
    play.innerHTML = icon('Play');
    play.onclick = () => playSong(t);
    const cell = create('div', 'titleCell row'),
      data = create('div', 'meta');
    const title = create('span', 'track cut', t.title || t.name.replace(/\.[^.]+$/, ''));
    title.title = t.rel;
    const why = t.choice === null ? t.reason : 'Your choice';
    const detail = create(
      'small',
      'cut',
      [t.artist, t.album, t.year].filter(Boolean).join(' · ') || t.rel
    );
    detail.title = [t.rel, t.album, t.artist, t.year, t.genre, why].filter(Boolean).join(' — ');
    data.append(title, detail);
    cell.append(play, data);
    const reason = create('div', 'reason cut', why);
    reason.title = why;
    const s = create('select');
    s.innerHTML = options;
    s.value = t.cat;
    s.style.setProperty('--hue', colors[t.cat]);
    s.setAttribute('aria-label', 'Folder for ' + t.name);
    s.onchange = () => apply([[t, +s.value]]);
    row.append(cell, reason, s);
    frag.append(row);
  }
  $('songs').append(frag);
}
$('songs').onscroll = () => {
  const l = $('songs');
  if (l.scrollTop + l.clientHeight > l.scrollHeight - 500 && shown < filtered.length) more();
};

function syncPlayer() {
  for (const row of document.querySelectorAll('.song.current')) {
    row.classList.remove('current');
    row.querySelector('.play').innerHTML = icon('Play');
  }
  for (const k of document.querySelectorAll('kbd')) k.hidden = !current;
  const row = current && $('r' + current.id),
    i = filtered.indexOf(current);
  $('previous').disabled = i <= 0;
  $('next').disabled = i < 0 || i === filtered.length - 1;
  if (row) {
    row.classList.add('current');
    row.querySelector('.play').innerHTML = icon(audio.paused ? 'Play' : 'Pause');
  }
}
audio.onplay = audio.onpause = audio.onended = syncPlayer;
function closePlayer() {
  ticket++;
  current = null;
  audio.pause();
  audio.onloadedmetadata = null;
  audio.removeAttribute('src');
  audio.load();
  if (playURL) URL.revokeObjectURL(playURL);
  playURL = '';
  $('listen').hidden = true;
  syncPlayer();
}
$('close').onclick = closePlayer;
async function playSong(t) {
  if (current === t && playURL && !audio.error) {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch {
      $('playHint').textContent = 'Use the audio controls to continue.';
    }
    return;
  }
  closePlayer();
  const request = ticket;
  current = t;
  $('listen').hidden = false;
  $('nowName').textContent = t.title || t.name;
  $('playHint').textContent = 'Press 1–9 or 0 to sort and play the next song.';
  syncPlayer();
  try {
    const f = await t.handle.getFile();
    if (request !== ticket) return;
    playURL = URL.createObjectURL(f);
    audio.src = playURL;
    audio.onloadedmetadata = () => {
      if (skipIntro && audio.duration > 55) audio.currentTime = Math.min(38, audio.duration * 0.25);
    };
    await audio.play();
  } catch (e) {
    if (request === ticket)
      $('playHint').textContent =
        e.name === 'NotAllowedError'
          ? 'Use the play button to continue.'
          : 'Preview unavailable. You can still choose a category.';
  }
}
function jump(t) {
  const n = filtered.indexOf(t);
  if (n < 0) return;
  if (n >= shown) more(n - shown + 1);
  $('r' + t.id)?.scrollIntoView({ block: 'nearest' });
  playSong(t);
}
$('previous').onclick = () => jump(filtered[filtered.indexOf(current) - 1]);
$('next').onclick = () => jump(filtered[filtered.indexOf(current) + 1]);
document.addEventListener('keydown', (e) => {
  if (
    !current ||
    task ||
    document.querySelector('dialog[open]') ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.repeat
  )
    return;
  if (e.key === 'Escape') {
    closePlayer();
    return;
  }
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || !/^\d$/.test(e.key)) return;
  const idx = filtered.indexOf(current);
  if (idx < 0) return;
  e.preventDefault();
  const t = current,
    next = filtered[idx + 1];
  closePlayer();
  apply([[t, (Number(e.key) + 9) % 10]]);
  if (next) jump(next);
});

$('saveList').onclick = () =>
  saveText('Tamil-Song-List.txt', [
    ['ID', 'Filename', 'Title', 'Album', 'Artist', 'Year', 'Category'],
    ...tracks.map((t) => [t.id, t.name, t.title, t.album, t.artist, t.year, categories[t.cat]]),
  ]);
$('saveIssues').onclick = () => saveText('Tamil-Songs-Errors.txt', [['Item', 'Problem'], ...issues]);
$('loadList').onclick = () => $('loadFile').click();
$('loadFile').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 15000000) throw new Error('Choose a text list under 15 MB.');
    const { changes, ignored, matched } = readList(await file.text(), tracks, categories);
    const info = 'Matched rows · ' + fmt(matched) + '. Skipped rows · ' + fmt(ignored) + '.';
    if (!changes.length) {
      note(info + ' No changes.');
      return;
    }
    const quantity = fmt(changes.length) + (changes.length === 1 ? ' song' : ' songs');
    if (confirm(info + ' Update the folder for ' + quantity + '?')) {
      apply(changes);
      note(info + ' Updated ' + quantity + '.');
    }
  } catch (e) {
    note('Cannot read this song list. ' + e.message);
  }
};
$('copy').onclick = () => {
  const unassigned = tracks.filter((t) => t.cat === 10).length;
  $('copyInfo').textContent =
    'This copies all ' +
    fmt(tracks.length) +
    ' scanned songs into 11 folders, including ' +
    fmt(unassigned) +
    ' in Uncategorized. Allow at least ' +
    size(tracks.reduce((a, t) => a + t.size, 0)) +
    ' of free space.' +
    (scanIssues.length ? ' Some items were unreadable and will be skipped.' : '');
  $('confirm').showModal();
};
$('choose').onclick = async () => {
  $('confirm').close();
  if (!window.showDirectoryPicker) {
    note('Use desktop Chrome or Edge to copy songs.');
    return;
  }
  let dest;
  try {
    dest = await window.showDirectoryPicker({ id: 'isai-destination', mode: 'readwrite' });
  } catch (e) {
    if (e.name !== 'AbortError') note('Choose a folder that allows saving. ' + e.message);
    return;
  }
  const signal = begin('Copying your songs', 'Creating new folders…');
  try {
    const { count, renamed, attempted, failed, fatal, rootName } = await copyAll(
      dest,
      tracks,
      categories,
      signal
    );
    const errors = [...scanIssues, ...failed],
      remain = tracks.length - attempted;
    const stopped = Boolean(signal.aborted || fatal);
    const path = rootName ? dest.name + ' / ' + rootName : dest.name;
    report(
      (stopped ? 'Stopped · ' : '') + fmt(count) + ' of ' + fmt(tracks.length) + ' songs copied',
      'Destination — ' +
        path +
        '. ' +
        (renamed ? 'Duplicate names numbered · ' + fmt(renamed) + '. ' : '') +
        (remain ? fmt(remain) + ' not attempted. ' : '') +
        (errors.length ? 'Check the error report and any incomplete copies. ' : '') +
        fatal,
      errors
    );
    try {
      await api('run', {
        label,
        total: tracks.length,
        copied: count,
        numbered: renamed,
        issues: errors.length,
        stopped,
      });
    } catch {
      note('The copy result is shown here. The history could not be saved.');
    }
  } catch (e) {
    note(e.message);
  } finally {
    finish();
    $('done').scrollIntoView({ block: 'nearest' });
  }
};

for (const button of document.querySelectorAll('[data-close]'))
  button.onclick = () => button.closest('dialog').close();
$('help').onclick = () => $('guide').showModal();
$('settings').onclick = () => {
  $('cutoff').value = cutoff;
  $('skipIntro').checked = skipIntro;
  $('preferences').showModal();
};
$('apply').onclick = async () => {
  $('preferences').close();
  skipIntro = $('skipIntro').checked;
  const value = Number($('cutoff').value);
  if (value === cutoff) return;
  const signal = begin('Updating suggestions', 'Saving your settings…');
  $('stop').hidden = true;
  try {
    await pending;
    if (unsaved) throw new Error('Save the song list and restart before changing the year.');
    await api('settings', { cutoff: value });
    cutoff = value;
    if (tracks.length) {
      await classify(tracks, collection, signal);
      render(true);
    }
  } catch (e) {
    note(e.message);
  } finally {
    $('stop').hidden = false;
    finish();
  }
};
$('history').onclick = async () => {
  try {
    const { runs } = await api('history');
    $('runs').replaceChildren();
    $('clear').hidden = !runs.length;
    if (!runs.length)
      $('runs').append(
        create('p', '', 'No copies yet. Completed and stopped copy jobs will appear here.')
      );
    for (const r of runs) {
      const div = create('div', 'run');
      div.append(
        create('strong', '', r.label),
        create(
          'p',
          '',
          new Date(r.created).toLocaleString() +
            ' · ' +
            (r.stopped ? 'Stopped · ' : '') +
            r.copied +
            ' of ' +
            r.total +
            ' copied · ' +
            r.numbered +
            ' numbered · ' +
            r.issues +
            ' issues'
        )
      );
      $('runs').append(div);
    }
    $('log').showModal();
  } catch (e) {
    note(e.message);
  }
};
$('clear').onclick = async () => {
  if (!confirm('Clear all copy summaries? Your songs and category choices stay unchanged.')) return;
  $('log').close();
  try {
    await api('clear-history');
  } catch (e) {
    note(e.message);
  }
};
initialize().catch((e) => note('Isai could not start. ' + e.message));
