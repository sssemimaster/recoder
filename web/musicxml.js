// MusicXML 단선율 악보를 재생용 음표 목록으로 바꾼다.
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const UNITS = { whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25 };
export const DEFAULT_TEMPO = 90;

const all = (el, tag) => Array.from(el.getElementsByTagName(tag));
const first = (el, tag) => el.getElementsByTagName(tag)[0];
const text = (el, tag) => first(el, tag)?.textContent.trim();
const children = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 1);

function findTempo(measure) {
  for (const sound of all(measure, "sound")) {
    const tempo = Number(sound.getAttribute("tempo"));
    if (tempo > 0) return tempo;
  }
  for (const metro of all(measure, "metronome")) {
    const unit = UNITS[text(metro, "beat-unit")];
    const perMinute = Number(text(metro, "per-minute"));
    if (unit && perMinute > 0) return perMinute * unit * (first(metro, "beat-unit-dot") ? 1.5 : 1);
  }
  return null;
}

// 도돌이표와 1번/2번 괄호를 펼쳐 실제 연주 순서(마디 번호 목록)를 만든다
function playOrder(measures) {
  const endings = new Map();
  let current = null;
  measures.forEach((m, i) => {
    const marks = all(m, "ending");
    for (const e of marks) {
      if (e.getAttribute("type") === "start") {
        current = (e.getAttribute("number") || "1").split(",").map(Number);
      }
    }
    if (current) endings.set(i, current);
    if (marks.some((e) => ["stop", "discontinue"].includes(e.getAttribute("type")))) current = null;
  });

  const order = [];
  const done = new Set();
  let i = 0, start = 0, pass = 1;
  while (i < measures.length) {
    const repeats = all(measures[i], "repeat");
    if (repeats.some((r) => r.getAttribute("direction") === "forward") && i !== start) {
      start = i;
      pass = 1;
    }
    if (endings.has(i) && !endings.get(i).includes(pass)) {
      i++;
      continue;
    }
    order.push(i);
    const back = repeats.find((r) => r.getAttribute("direction") === "backward");
    if (back && !done.has(i)) {
      if (pass < Number(back.getAttribute("times") || 2)) {
        pass++;
        i = start;
        continue;
      }
      done.add(i);
      if (!endings.has(i)) {
        start = i + 1;
        pass = 1;
      }
    }
    i++;
  }
  return order;
}

// 한 파트의 한 마디에 있는 음표를 시작 위치·보표·성부와 함께 읽는다
function readMeasure(measure, state, partIndex) {
  const events = [];
  let cursor = 0, lastStart = 0;
  for (const el of children(measure)) {
    if (el.tagName === "attributes" && text(el, "divisions")) {
      state.divisions = Number(text(el, "divisions"));
      continue;
    }
    const length = Number(text(el, "duration") || 0) / state.divisions;
    if (el.tagName === "backup") cursor -= length;
    if (el.tagName === "forward") cursor += length;
    if (el.tagName !== "note" || first(el, "grace") || first(el, "cue")) continue;

    const isChord = Boolean(first(el, "chord"));
    const start = isChord ? lastStart : cursor;
    if (!isChord) {
      lastStart = cursor;
      cursor += length;
    }
    const pitch = first(el, "pitch");
    const flat = Boolean(pitch) && Number(text(pitch, "alter") || 0) < 0;
    const midi = pitch
      ? 12 * (Number(text(pitch, "octave")) + 1) + STEPS[text(pitch, "step")] + Math.round(Number(text(pitch, "alter") || 0))
      : null;
    const tied = [...all(el, "tie"), ...all(el, "tied")].some((t) => t.getAttribute("type") === "stop");
    // 인식 엔진은 붙임줄을 이음줄(slur)로 적기도 한다: 같은 높이의 이웃한 두 음을 잇는 이음줄은 붙임줄이다
    const slur = (type) => all(el, "slur").some((s) => s.getAttribute("type") === type);
    events.push({
      staff: `${partIndex}:${text(el, "staff") || 1}`, voice: text(el, "voice") || "1",
      start, midi, flat, beats: length, tied, slurStart: slur("start"), slurStop: slur("stop"),
    });
  }
  return events;
}

const height = (e) => e.midi ?? -1;
const groupBy = (items, key) => {
  const groups = new Map();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
};
// 같은 시각에 시작하는 음 가운데 하나만 고른다
const line = (events, pick) =>
  groupBy(events, (e) => e.start.toFixed(4))
    .map((same) => same.reduce(pick))
    .sort((a, b) => a.start - b.start);
const highest = (a, b) => (height(b) > height(a) ? b : a);
const lowest = (a, b) => (b.midi !== null && (a.midi === null || b.midi < a.midi) ? b : a);

// 마디의 음표를 성부별 줄로 나눈다. 보표가 여럿이면 보표마다, 한 보표면 성부 번호나 화음으로 나눈다
function splitLines(events) {
  const staves = groupBy(events, (e) => e.staff).sort((a, b) => a[0].staff.localeCompare(b[0].staff));
  if (staves.length > 1) return staves.map((staff) => line(staff, highest));
  const voices = groupBy(events, (e) => e.voice);
  if (voices.length > 1) {
    const mean = (v) => v.reduce((sum, e) => sum + height(e), 0) / v.length;
    return voices.sort((a, b) => mean(b) - mean(a)).map((v) => line(v, highest));
  }
  const top = line(events, highest);
  return top.length < events.length ? [top, line(events, lowest)] : [top];
}

// 빈 곳은 쉼표로 채워 모든 성부의 마디 길이를 맞춘다
function fill(events, length) {
  const out = [];
  let cursor = 0;
  const rest = (beats) => out.push({ midi: null, beats, tied: false });
  for (const ev of events) {
    if (ev.start - cursor > 1e-3) rest(ev.start - cursor);
    out.push(ev);
    cursor = ev.start + ev.beats;
  }
  if (length - cursor > 1e-3) rest(length - cursor);
  return out;
}

// 도돌이표를 펼치면서 붙임줄로 이어진 음을 합친다
function unfold(order, bars, voice) {
  const notes = [];
  let slurOpen = false; // 바로 앞 음에서 이음줄이 시작됐는지
  for (const [bar, i] of order.entries()) {
    // 성부가 적은 마디(제창 부분 등)는 마지막 줄을 함께 부른다
    for (const ev of bars[i][Math.min(voice, bars[i].length - 1)] ?? []) {
      const prev = notes.at(-1);
      if (prev && ev.midi !== null && prev.midi === ev.midi && (ev.tied || (slurOpen && ev.slurStop))) prev.beats += ev.beats;
      else notes.push({ midi: ev.midi, beats: ev.beats, bar, ...(ev.flat ? { flat: true } : {}) });
      slurOpen = ev.slurStart;
    }
  }
  return notes;
}

// 문서 여러 개(PDF의 쪽들)를 이어 붙여 { tempo, beatsPerBar, notes, more? }를 돌려준다.
// notes는 1성부, more는 2성부부터의 목록. 한 쪽을 성부별로 나눠 읽었으면 그 쪽은 문서의 배열이다
export function convert(documents) {
  const measures = []; // 도돌이표를 읽을 첫 파트의 마디
  const bars = []; // 마디마다 성부별 음표
  let tempo = null;
  let beatsPerBar = null;
  for (const page of documents) {
    const parts = [page].flat().flatMap((doc) => all(doc, "part").filter((p) => first(p, "measure")).map((p) => all(p, "measure")));
    if (!parts.length) continue;
    const states = parts.map(() => ({ divisions: 1 }));
    const count = Math.max(...parts.map((p) => p.length));
    Array.from({ length: count }, (_, m) => {
      const measure = parts[0][m] ?? parts.find((p) => p[m])[m];
      measures.push(measure);
      const events = parts.flatMap((part, k) => (part[m] ? readMeasure(part[m], states[k], k) : []));
      const length = Math.max(0, ...events.map((e) => e.start + e.beats));
      bars.push(splitLines(events).map((l) => fill(l, length)));
      tempo ??= findTempo(measure);
      const time = first(measure, "time");
      if (time) beatsPerBar ??= (Number(text(time, "beats")) * 4) / Number(text(time, "beat-type")) || null;
    });
  }
  const order = playOrder(measures);
  const count = Math.max(1, ...bars.map((b) => b.length));
  const sounding = (notes) => notes.some((n) => n.midi !== null);
  const voices = Array.from({ length: count }, (_, k) => unfold(order, bars, k)).filter(sounding);
  if (!voices.length) throw new Error("음표를 찾지 못했습니다.");
  const [notes, ...rest] = voices;
  const more = rest.filter((v) => JSON.stringify(v) !== JSON.stringify(notes));
  return { tempo: Math.round(tempo ?? DEFAULT_TEMPO), beatsPerBar: beatsPerBar ?? 4, notes, ...(more.length ? { more } : {}) };
}
