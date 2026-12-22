// Short original practice tones. No commercial recordings or external services.
const clips = [
  ['01 - Morning Melody', 'Morning light', 'Melody', '', [0, 4, 7, 11, 9, 7, 4, 2]],
  ['02 - Kadhal', 'காதல்', 'Romantic', '', [2, 5, 9, 12, 11, 9, 5, 7]],
  ['03 - Rain', 'Window rain', 'Sad', '', [9, 7, 3, 2, 0, -2, -5, 0]],
  ['04 - Oor Kuthu', 'Oor Kuthu', '', '', [0, 0, 7, 0, 3, 0, 7, 10]],
  ['05 - Dawn', 'First light', 'Devotional', '', [0, 7, 12, 14, 12, 7, 5, 7]],
  ['06 - Village', 'Village roads', 'Folk', '', [0, 2, 7, 9, 7, 4, 2, 0]],
  ['07 - Run', 'Run to the hills', 'Motivational', '', [0, 4, 7, 9, 12, 14, 16, 19]],
  ['08 - Two Voices', 'Two voices', '', '', [0, 12, 4, 16, 7, 19, 4, 16]],
  ['09 - Radio', 'Old radio', '', '1994', [-5, 0, 4, 7, 9, 7, 4, 2]],
  ['10 - Harbour BGM', 'Harbour', '', '', [0, -5, 2, 4, 7, 4, 2, -5]],
  ['11 - Sketch', 'Evening sketch', '', '', [4, 7, 5, 2, 4, 7, 12, 11]],
];
function tone(name, notes) {
  const rate = 16000,
    block = 4800,
    frames = block * notes.length * 3;
  const buffer = new ArrayBuffer(44 + frames * 2),
    v = new DataView(buffer);
  const chars = (i, s) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  const short = (i, n) => v.setUint16(i, n, true);
  const int = (i, n) => v.setUint32(i, n, true);
  chars(0, 'RIFF');
  int(4, 36 + frames * 2);
  chars(8, 'WAVEfmt ');
  int(16, 16);
  short(20, 1);
  short(22, 1);
  int(24, rate);
  int(28, rate * 2);
  short(32, 2);
  short(34, 16);
  chars(36, 'data');
  int(40, frames * 2);
  for (let i = 0; i < frames; i++) {
    const note = notes[Math.floor(i / block) % notes.length],
      t = (i % block) / rate;
    const phase = 2 * Math.PI * t * 220 * 2 ** (note / 12);
    const env = Math.min(1, 100 * t, 40 * (block / rate - t)) * Math.exp(-6 * t);
    v.setInt16(44 + 2 * i, env * (6800 * Math.sin(phase) + 1800 * Math.sin(phase * 2)), true);
  }
  return new File([buffer], name, { type: 'audio/wav', lastModified: 0 });
}
export function demoFiles() {
  return clips.map(([stem, title, genre, year, notes], i) => {
    const name = stem + '.wav';
    const file = tone(name, notes);
    const tags = {
      title,
      genre,
      year,
      artist: i === 7 ? 'Tone A & Tone B' : 'Isai Studio',
      album: 'Practice clips',
    };
    return { name, rel: name, parent: '', tags, handle: { getFile: async () => file } };
  });
}
