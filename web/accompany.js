// 선율을 보고 어울리는 화음을 골라 피아노 반주(쿵짝) 음표를 만든다.
import { startsOf, within } from "./engine.js";
import { partsOf } from "./songs.js";

const EPS = 1e-3;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10, 11]; // 이끎음 포함
const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
// 으뜸음에서의 거리, 화음 모양, 평소에 쓰는 정도
const CHORDS = {
  major: [[0, [0, 4, 7], 0.6], [7, [0, 4, 7], 0.35], [5, [0, 4, 7], 0.3], [9, [0, 3, 7], 0.1], [2, [0, 3, 7], 0.05]],
  minor: [[0, [0, 3, 7], 0.6], [7, [0, 4, 7], 0.35], [5, [0, 3, 7], 0.3], [3, [0, 4, 7], 0.15], [8, [0, 4, 7], 0.1]],
};
const mod = (n) => ((n % 12) + 12) % 12;

export function findKey(song) {
  const parts = partsOf(song).map((notes) => notes.filter((n) => n.midi !== null)).filter((notes) => notes.length);
  let best = { tonic: 0, mode: "major", score: -Infinity };
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ["major", "minor"]) {
      const scale = mode === "major" ? MAJOR : MINOR;
      let score = mode === "major" ? 0.5 : 0;
      for (const n of parts.flat()) score += scale.includes(mod(n.midi - tonic)) ? n.beats : -2 * n.beats;
      // 곡은 대개 으뜸음으로 끝난다
      for (const [k, notes] of parts.entries()) {
        if (mod(notes.at(-1).midi - tonic) === 0) score += k === 0 ? 6 : 3;
        if ([0, 7, mode === "major" ? 4 : 3].includes(mod(notes[0].midi - tonic))) score += 1;
      }
      if (score > best.score) best = { tonic, mode, score };
    }
  }
  return { tonic: best.tonic, mode: best.mode };
}

// 마디의 시작과 끝(박). 붙임줄로 합쳐져 사라진 마디는 앞 마디에 이어진다
function barSpans(notes) {
  const starts = startsOf(notes);
  const end = starts.at(-1) + notes.at(-1).beats;
  const firsts = notes.flatMap((n, i) => (i === 0 || notes[i - 1].bar !== n.bar ? [starts[i]] : []));
  return firsts.map((from, k) => ({ from, to: firsts[k + 1] ?? end }));
}

// 화음을 정할 구간. 4/4는 반 마디마다, 그 밖에는 한 마디마다
export function harmonize(song) {
  const cap = song.beatsPerBar;
  const size = cap === 4 ? 2 : cap;
  const { tonic, mode } = findKey(song);
  const segments = [];
  for (const [k, bar] of barSpans(song.notes).entries()) {
    if (k === 0 && bar.to - bar.from < cap - EPS) continue; // 못갖춘마디는 반주 없이
    for (let from = bar.from; from < bar.to - EPS; from += size) {
      segments.push({ from, to: Math.min(bar.to, from + size), place: (from - bar.from) % cap });
    }
  }

  let previous = null;
  return segments.map((segment, k) => {
    const heard = partsOf(song).flatMap((notes) =>
      within(notes, segment.from, segment.to, true)
        .filter((hit) => notes[hit.j].midi !== null)
        .map((hit) => ({
          pc: mod(notes[hit.j].midi),
          weight: Math.min(hit.beats, segment.to - segment.from - hit.offset) * (hit.offset < EPS ? 1.5 : 1),
        })),
    );
    const length = segment.to - segment.from;
    let chord = previous, top = -Infinity;
    if (heard.length || !previous) {
      for (const [degree, shape, usual] of CHORDS[mode]) {
        const root = mod(tonic + degree);
        let score = usual * length * 0.5;
        for (const { pc, weight } of heard) {
          const above = mod(pc - root);
          score += weight * (shape.includes(above) ? 1 : degree === 7 && above === 10 ? 0.6 : -0.6);
        }
        if (previous?.root === root) score += 0.25 * length;
        if (degree === 0 && (k === 0 || k === segments.length - 1)) score += 2 * length;
        if (score > top) [chord, top] = [{ root, shape }, score];
      }
    }
    previous = chord;
    return { ...segment, root: chord.root, shape: chord.shape, name: NAMES[chord.root] + (chord.shape[1] === 3 ? "m" : "") };
  });
}

// [{ beat, beats, midis, volume }] — 첫 박은 낮은 음(쿵), 나머지 박은 화음(짝)
export function accompaniment(song) {
  const compound = song.time === "6/8";
  const pulse = compound ? 0.5 : 1;
  const events = [];
  for (const { from, to, place, root, shape } of harmonize(song)) {
    const low = 48 + root > 55 ? 36 + root : 48 + root;
    const upper = shape.map((step) => 55 + mod(root + step - 55)).sort((a, b) => a - b);
    for (let beat = from; beat < to - EPS; beat += pulse) {
      const at = place + beat - from; // 마디 안에서의 위치
      const strong = compound ? at % 1.5 < EPS : song.beatsPerBar === 4 ? at % 2 < EPS : at < EPS;
      const beats = Math.min(pulse, to - beat);
      if (!strong) events.push({ beat, beats, midis: upper, volume: 0.045 });
      else events.push({ beat, beats, midis: [at < EPS || low + 7 > 55 ? low : low + 7], volume: 0.12 });
    }
  }
  return events;
}
