export const $ = (id) => document.getElementById(id);
export const norm = (s) =>
  String(s || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
export const fmt = (n) => n.toLocaleString('en-IN');
export const size = (n) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(2) + ' GB'
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + ' MB'
      : Math.ceil(n / 1024) + ' KB';
export function create(tag, cl, label) {
  const e = document.createElement(tag);
  if (cl) e.className = cl;
  if (label !== undefined) e.textContent = label;
  return e;
}
export function icon(name, cl = '') {
  return (
    '<svg aria-hidden="true" class="' + cl + '"><use href="/images/icons.svg#' + name + '"/></svg>'
  );
}
export const colors = [
  '#419e8a',
  '#e96782',
  '#638fd1',
  '#ef8148',
  '#df9c37',
  '#81a34e',
  '#a465bd',
  '#8072d0',
  '#ae7952',
  '#398fad',
  '#879895',
];
const glyph = [
  'Music2',
  'Heart',
  'Waves',
  'Flame',
  'Flower2',
  'Sprout',
  'Zap',
  'UsersRound',
  'Disc3',
  'AudioLines',
  'CircleDashed',
];
export function folder(i, large = false) {
  return (
    '<span aria-hidden="true" class="folderPic" style="color:' +
    colors[i] +
    '"><svg class="shape" viewBox="0 0 46 40"><path opacity=".72" d="M1 8a5 5 0 0 1 5-5h11l5 5h18a5 5 0 0 1 5 5v7H1z"/><rect x="1" y="12" width="44" height="26" rx="5"/></svg>' +
    (large ? icon(glyph[i], 'glyph') : '') +
    '</span>'
  );
}
export function note(message = '') {
  $('message').textContent = message;
  $('notice').hidden = !message;
  if (message) $('notice').scrollIntoView({ block: 'nearest' });
}
export async function api(route, body = {}) {
  let r;
  try {
    r = await fetch('/api/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('The local server is unavailable. Save your song list, then restart Isai.');
  }
  const reply = await r.json();
  if (!r.ok) throw new Error(reply.error || 'The local server could not process this request.');
  return reply;
}
export function progress(n, total, msg) {
  $('progress').max = total || 1;
  $('progress').value = n;
  $('waitInfo').textContent = fmt(n) + ' of ' + fmt(total) + '  ·  ' + msg;
}
