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

// 한 마디를 읽는다. 화음이나 여러 성부는 가장 높은 음 하나만 남긴다
function readMeasure(measure, state) {
  const events = new Map();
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
    const key = start.toFixed(4);
    const old = events.get(key);
    if (!old || (midi ?? -1) > (old.midi ?? -1)) events.set(key, { start, midi, flat, beats: length, tied, slurStart: slur("start"), slurStop: slur("stop") });
  }
  return [...events.values()].sort((a, b) => a.start - b.start);
}

// 문서 여러 개(PDF의 쪽들)를 이어 붙여 { tempo, beatsPerBar, notes }를 돌려준다
export function convert(documents) {
  const measures = [];
  const parsed = [];
  let tempo = null;
  let beatsPerBar = null;
  for (const doc of documents) {
    const part = first(doc, "part-list") ? all(doc, "part").find((p) => first(p, "measure")) : first(doc, "part");
    if (!part) continue;
    const state = { divisions: 1 };
    for (const measure of all(part, "measure")) {
      measures.push(measure);
      parsed.push(readMeasure(measure, state));
      tempo ??= findTempo(measure);
      const time = first(measure, "time");
      if (time) beatsPerBar ??= (Number(text(time, "beats")) * 4) / Number(text(time, "beat-type")) || null;
    }
  }
  const notes = [];
  let slurOpen = false; // 바로 앞 음에서 이음줄이 시작됐는지
  for (const [bar, i] of playOrder(measures).entries()) {
    for (const ev of parsed[i]) {
      const prev = notes.at(-1);
      if (prev && ev.midi !== null && prev.midi === ev.midi && (ev.tied || (slurOpen && ev.slurStop))) prev.beats += ev.beats;
      else notes.push({ midi: ev.midi, beats: ev.beats, bar, ...(ev.flat ? { flat: true } : {}) });
      slurOpen = ev.slurStart;
    }
  }
  if (!notes.some((n) => n.midi !== null)) throw new Error("음표를 찾지 못했습니다.");
  return { tempo: Math.round(tempo ?? DEFAULT_TEMPO), beatsPerBar: beatsPerBar ?? 4, notes };
}
