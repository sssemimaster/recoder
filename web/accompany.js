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
    const dominant = chord.root === mod(tonic + 7) && chord.shape[1] === 4;
    const shape = dominant ? [...chord.shape, 10] : chord.shape;
    return { ...segment, root: chord.root, shape, name: NAMES[chord.root] + (chord.shape[1] === 3 ? "m" : "") + (dominant ? "7" : "") };
  });
}

const GRID = 0.5; // 반주는 8분음표 칸으로 짠다
const STYLES = ["auto", "pop", "march", "ballad"];

// 마디의 박자에 맞는 반주 모양
function pick(style, song) {
  const cap = song.beatsPerBar;
  if (song.time === "6/8") return "roll";
  if (cap === 3) return style === "ballad" ? "roll" : "waltz";
  if (cap === 2) return style === "ballad" ? "ballad2" : "march";
  if (style === "auto") return "pop";
  return style;
}

// 앞 화음과 가장 가깝게 이어지는 가운데 음역(50~69)의 화음 배치
function voicing(root, shape, previous) {
  let best = null, cost = Infinity;
  const choices = shape.map((step) => [mod(root + step) + 48, mod(root + step) + 60].filter((m) => m >= 50 && m <= 69));
  const walk = (k, picked) => {
    if (k === choices.length) {
      const sorted = [...picked].sort((a, b) => a - b);
      const mean = sorted.reduce((sum, m) => sum + m, 0) / sorted.length;
      const span = sorted.at(-1) - sorted[0];
      const c = Math.abs(mean - (previous ? previous.mean : 60)) * 2 + Math.max(0, span - 12) * 3 + Math.abs(mean - 60) * 0.3;
      if (c < cost) [best, cost] = [{ notes: sorted, mean }, c];
      return;
    }
    for (const m of choices[k]) walk(k + 1, [...picked, m]);
  };
  walk(0, []);
  return best;
}

const bassOf = (root) => 36 + root; // 36~47
const fifthOf = (root) => (bassOf(root) + 7 <= 52 ? bassOf(root) + 7 : bassOf(root) - 5);

// 칸마다 조금씩 다른 세기(기계 같지 않게)
const feel = (beat, strong) => Math.min(1, Math.max(0.2, (strong ? 0.85 : 0.55) + 0.08 * Math.sin(beat * 12.9898)));

// 반주를 [{ kind, beat, beats, midis, velocity }]로 만든다. kind: piano·bass·pad·kick·snare·hat
export function accompaniment(song, { style = "auto" } = {}) {
  const cap = song.beatsPerBar;
  const kind = pick(STYLES.includes(style) ? style : "auto", song);
  const chords = harmonize(song);
  if (!chords.length) return [];
  const spans = barSpans(song.notes).filter((bar, k) => !(k === 0 && bar.to - bar.from < cap - EPS));
  const events = [];
  let dyn = 1; // 네 마디 한 구절 안에서 점점 커졌다가 다시 작아지는 세기
  const add = (type, beat, beats, midis, velocity) => events.push({ kind: type, beat, beats, midis, velocity: Math.min(1, velocity * dyn) });

  let c = 0;
  let previous = null;
  const chordAt = (beat) => {
    while (c + 1 < chords.length && chords[c + 1].from <= beat + EPS) c++;
    return chords[c];
  };
  const shapes = new Map();
  const shapeOf = (chord) => {
    if (!shapes.has(chord)) shapes.set(chord, (previous = voicing(chord.root, chord.shape, previous)));
    return shapes.get(chord);
  };

  for (const [k, bar] of spans.entries()) {
    const last = k === spans.length - 1;
    const steps = Math.round((bar.to - bar.from) / GRID);
    const chord = chordAt(bar.from);
    dyn = 0.9 + 0.1 * ((k % 4) / 3) + (k % 4 === 3 ? 0.04 : 0);
    const nextChord = spans[k + 1] ? chords.findLast((x) => x.from <= spans[k + 1].from + EPS) : null; // 현재 칸 찾기에 영향이 없게 따로 찾는다
    const phraseEnd = (k + 1) % 4 === 0 && k + 2 < spans.length; // 구절 끝에는 필인(꾸밈 연주)을 넣는다
    if (k > 0 && k % 4 === 0 && kind !== "ballad") add("crash", bar.from, 2, [], 0.5);
    if (last) {
      // 마지막 마디: 화음을 길게 울리며 끝낸다
      const { notes } = shapeOf(chord);
      add("piano", bar.from, 4, notes, 0.9);
      add("bass", bar.from, 4, [bassOf(chord.root)], 0.95);
      add("bass", bar.from, 4, [bassOf(chord.root) + 12], 0.5);
      add("pad", bar.from, bar.to - bar.from + 1.5, notes.slice(0, 3), 1);
      add("kick", bar.from, 0.5, [], 0.7);
      add("crash", bar.from, 2, [], 0.9);
      add("piano", bar.from, 4, notes.slice(0, 2).map((m) => m - 12).filter((m) => m >= 38), 0.6);
      continue;
    }
    for (let e = 0; e < steps; e++) {
      const beat = bar.from + e * GRID;
      const now = chordAt(beat);
      const { notes } = shapeOf(now);
      const root = now.root;
      const onBeat = e % 2 === 0;
      const b = e / 2; // 마디 안의 몇 번째 박인지(8분 칸은 .5)
      const fresh = beat - now.from < EPS; // 화음이 바뀌는 첫 칸
      // 길게 끄는 현악기 소리는 화음마다 한 번
      if (fresh && kind !== "march") add("pad", beat, now.to - now.from + 0.05, notes.slice(0, 3), kind === "pop" ? 0.7 : 1);

      if (kind === "pop") {
        if (b === 0) {
          add("bass", beat, 1.8, [bassOf(root)], feel(beat, true));
          add("bass", beat, 1.8, [bassOf(root) + 12], 0.35); // 옥타브 겹침으로 묵직하게
        }
        if (b === 2) add("bass", beat, 1.8, [fifthOf(root)], feel(beat, false));
        if (b === 1 || b === 3) add("piano", beat, 0.6, notes, feel(beat, true));
        if (e === 3 || e === 7) add("piano", beat, 0.3, notes.slice(1), 0.35);
        if (e === 0 || e === 4) add("kick", beat, 0.2, [], feel(beat, true));
        if (e === 2 || e === 6) add("snare", beat, 0.2, [], 0.5);
        add("hat", beat, 0.1, [], onBeat ? 0.55 : 0.35);
        // 다음 화음으로 넘어가는 연결음(반 음 아래에서 걸어 올라간다)
        if (e === steps - 1 && nextChord && nextChord.root !== root) add("bass", beat, 0.45, [bassOf(nextChord.root) - 1 < 36 ? bassOf(nextChord.root) + 11 : bassOf(nextChord.root) - 1], 0.6);
      } else if (kind === "march") {
        if (onBeat) add("bass", beat, 0.8, [b % 2 === 0 ? bassOf(root) : fifthOf(root)], feel(beat, b === 0));
        else add("piano", beat, 0.4, notes, feel(beat, true));
        if (onBeat && b % 2 === 0) add("kick", beat, 0.2, [], feel(beat, true));
        if (onBeat && b % 2 === 1) add("snare", beat, 0.2, [], 0.6);
        if (e === steps - 1 && nextChord && nextChord.root !== root) add("bass", beat, 0.4, [bassOf(nextChord.root) - 1 < 36 ? bassOf(nextChord.root) + 11 : bassOf(nextChord.root) - 1], 0.55);
      } else if (kind === "waltz") {
        if (e === 0) add("bass", beat, 2.6, [bassOf(root)], feel(beat, true));
        if (e === 2 || e === 4) add("piano", beat, 0.7, notes, feel(beat, false));
        if (e === 0) add("kick", beat, 0.2, [], 0.7);
        if (e === 2 || e === 4) add("hat", beat, 0.1, [], 0.4);
      } else {
        // 잔잔한 아르페지오: 낮은 음부터 올라갔다 내려온다
        const row = steps === 6 ? [0, 1, 2, 1, 2, 1] : [0, 1, 2, 1, 0, 1, 2, 1];
        const tone = notes[Math.min(row[e % row.length], notes.length - 1)];
        add("piano", beat, 0.9, [tone], feel(beat, onBeat));
        if (e === 0) add("bass", beat, cap - 0.3, [bassOf(root)], 0.9);
        if (steps === 6 && e === 3) add("bass", beat, 1.4, [fifthOf(root)], 0.6);
        if (e === 0) add("kick", beat, 0.2, [], 0.45);
      }
    }
    if (phraseEnd && (kind === "pop" || kind === "march") && steps >= 4) {
      // 구절 끝 필인: 마지막 한 박 반을 스네어 연타와 피아노 오르내림으로 채운다
      const from = bar.to - 1.5;
      for (let n = 0; n < 3; n++) add("snare", from + n * 0.5, 0.2, [], 0.45 + n * 0.12);
      const { notes } = shapeOf(chordAt(bar.from));
      const run = [...notes, notes[0] + 12, notes[1] + 12].slice(0, 5);
      run.forEach((m, n) => add("piano", bar.to - 1.25 + n * 0.25, 0.3, [m], 0.5 + n * 0.06));
    }
  }
  return events.sort((a, b) => a.beat - b.beat);
}
