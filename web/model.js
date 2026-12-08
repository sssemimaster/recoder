// 악보 편집용 데이터. parts[성부][마디] = [{ midi, beats, flat?, tie? }]. midi가 null이면 쉼표.
import { partsOf } from "./songs.js";

const EPS = 1e-3;
export const LENGTHS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
const NATURALS = [0, 2, 4, 5, 7, 9, 11];

export const total = (bar) => bar.reduce((sum, n) => sum + n.beats, 0);
export const noteAt = (model, { p, b, i }) => model.parts[p]?.[b]?.[i];

// 도(가온 도 = 28)부터 센 온음 번호를 MIDI 번호로
export const midiOf = (diatonic) => 12 * (Math.floor(diatonic / 7) + 1) + NATURALS[((diatonic % 7) + 7) % 7];

function rests(beats) {
  const out = [];
  for (const length of [4, 3, 2, 1, 0.5, 0.25]) {
    while (beats >= length - EPS) {
      out.push({ midi: null, beats: length });
      beats -= length;
    }
  }
  if (beats > EPS) out.push({ midi: null, beats });
  return out;
}

export function toBars(song) {
  const cap = song.beatsPerBar;
  const barOf = (n) => Math.min(999, Math.max(0, Math.round(n.bar)));
  const sources = partsOf(song);
  const count = Math.max(...sources.map((notes) => Math.max(...notes.map(barOf)) + 1));
  const parts = sources.map((notes) => {
    const bars = Array.from({ length: count }, () => []);
    for (const n of notes) bars[barOf(n)].push({ midi: n.midi, beats: n.beats, ...(n.flat ? { flat: true } : {}) });
    // 마디를 넘는 긴 음은 붙임줄로 나눠 보여 준다
    for (let b = 0; b + 1 < count; b++) {
      const over = total(bars[b]) - cap;
      const last = bars[b].at(-1);
      if (over > EPS && last.midi !== null && last.beats - over > EPS && total(bars[b + 1]) + Math.min(over, cap) <= cap + EPS) {
        bars[b + 1].unshift({ ...last, beats: over });
        last.beats -= over;
        last.tie = true;
      }
    }
    return bars;
  });
  for (let b = 0; b < count; b++) for (const bars of parts) if (!bars[b].length) bars[b].push({ midi: null, beats: cap });
  return { title: song.title, tempo: song.tempo, beatsPerBar: cap, time: song.time ?? `${cap}/4`, parts };
}

// 연주·저장용 { notes, more? }. at은 편집 화면에서의 위치
export function fromBars({ parts, beatsPerBar }) {
  const silent = (b) => parts.every((bars) => bars[b].every((n) => n.midi === null));
  let count = parts[0].length;
  while (count > 1 && silent(count - 1)) count--; // 끝의 빈 마디는 버린다
  const lengths = Array.from({ length: count }, (_, b) => Math.max(...parts.map((bars) => total(bars[b]))) || beatsPerBar);
  const [notes, ...more] = parts.map((bars, p) => {
    const out = [];
    for (let b = 0; b < count; b++) {
      const list = bars[b].map((n, i) => ({ ...n, at: { p, b, i } }));
      const short = lengths[b] - total(bars[b]);
      // 여러 성부는 마디 길이를 맞춰야 박이 어긋나지 않는다
      if (short > EPS && (parts.length > 1 || !list.length)) list.push({ midi: null, beats: short });
      for (const note of list) {
        const prev = out.at(-1);
        if (prev?.tie && prev.midi !== null && prev.midi === note.midi) {
          prev.beats += note.beats;
          prev.tie = note.tie;
        } else out.push({ ...note, bar: b });
      }
    }
    return out.map(({ tie, ...note }) => note);
  });
  return { notes, ...(more.length ? { more } : {}) };
}

// from부터 이어진 쉼표에서 beats만큼 덜어 낸다
function take(bar, from, beats) {
  while (beats > EPS && bar[from]?.midi === null) {
    const used = Math.min(bar[from].beats, beats);
    const left = bar[from].beats - used;
    beats -= used;
    bar.splice(from, 1, ...(left > EPS ? rests(left) : []));
  }
}

export function insertNote(model, { p, b, i }, note) {
  const bar = model.parts[p][b];
  bar.splice(i, 0, note);
  take(bar, i + 1, note.beats);
}

export function setLength(model, { p, b, i }, beats) {
  const bar = model.parts[p][b];
  const full = Math.abs(total(bar) - model.beatsPerBar) < EPS;
  const change = beats - bar[i].beats;
  bar[i].beats = beats;
  delete bar[i].tie;
  if (change > 0) take(bar, i + 1, change);
  else if (full && change < 0) bar.splice(i + 1, 0, ...rests(-change));
}

// 음표는 쉼표가 되고, 쉼표(또는 넘치는 마디의 음표)는 사라진다
export function removeNote(model, { p, b, i }) {
  const bar = model.parts[p][b];
  const note = bar[i];
  if (note.midi !== null && total(bar) <= model.beatsPerBar + EPS) {
    bar[i] = { midi: null, beats: note.beats };
  } else {
    bar.splice(i, 1);
    if (!bar.length) bar.push({ midi: null, beats: model.beatsPerBar });
  }
}

export function setPitch(note, midi, flat = false) {
  note.midi = Math.min(100, Math.max(48, midi));
  if (flat) note.flat = true;
  else delete note.flat;
}

const alterOf = (note) => (NATURALS.includes(note.midi % 12) ? 0 : note.flat ? -1 : 1);

// ♯(1) 또는 ♭(-1)을 붙이거나, 이미 붙어 있으면 뗀다
export function toggleAlter(note, alter) {
  const natural = note.midi - alterOf(note);
  const next = alterOf(note) === alter ? 0 : alter;
  // 미♯, 파♭처럼 흰 건반이 되는 기호는 붙이지 않는다
  if (next && NATURALS.includes((natural + next) % 12)) return false;
  setPitch(note, natural + next, next < 0);
  return true;
}

export const nextPosition = (model, { p, b, i }) =>
  i + 1 < model.parts[p][b].length ? { p, b, i: i + 1 } : b + 1 < model.parts[p].length ? { p, b: b + 1, i: 0 } : null;

export const previousPosition = (model, { p, b, i }) =>
  i > 0 ? { p, b, i: i - 1 } : b > 0 ? { p, b: b - 1, i: model.parts[p][b - 1].length - 1 } : null;

// 붙임줄은 바로 뒤에 같은 음이 있어야 한다
export function toggleTie(model, at) {
  const note = noteAt(model, at);
  if (note.tie) {
    delete note.tie;
    return true;
  }
  const next = nextPosition(model, at);
  if (note.midi === null || !next || noteAt(model, next).midi !== note.midi) return false;
  note.tie = true;
  return true;
}

export function insertBar(model, b) {
  for (const bars of model.parts) bars.splice(b, 0, [{ midi: null, beats: model.beatsPerBar }]);
}

export function removeBar(model, b) {
  if (model.parts[0].length > 1) for (const bars of model.parts) bars.splice(b, 1);
}

export function addPart(model) {
  model.parts.push(model.parts[0].map(() => [{ midi: null, beats: model.beatsPerBar }]));
}

export function setMeter(model, time) {
  const [count, unit] = time.split("/").map(Number);
  const cap = (count * 4) / unit;
  for (const bars of model.parts) {
    for (const bar of bars) {
      if (bar.length === 1 && bar[0].midi === null && Math.abs(bar[0].beats - model.beatsPerBar) < EPS) bar[0].beats = cap;
    }
  }
  Object.assign(model, { time, beatsPerBar: cap });
}

export function shiftOctave(model, delta) {
  for (const note of model.parts.flat(2)) if (note.midi !== null) setPitch(note, note.midi + delta, note.flat);
}

export const emptySong = () => ({ title: "새 악보", tempo: 90, beatsPerBar: 4, notes: [0, 1, 2, 3].map((bar) => ({ midi: null, beats: 4, bar })) });

