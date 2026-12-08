// 편집 모델을 오선 악보(SVG)로 그린다. 누른 곳을 알 수 있게 위치 정보도 함께 돌려준다.
import { total } from "./model.js";
import { REST_COLOR, spell } from "./notes.js";

export const STEP = 6; // 줄 간격의 절반
export const BLOCK = 150; // 성부 하나가 차지하는 높이
export const BOTTOM = 94; // 성부 칸 안에서 첫째 줄(미)의 위치
const TOP = BOTTOM - 8 * STEP;
const MIDDLE = BOTTOM - 4 * STEP;
const EPS = 1e-3;
const INK = "#58627c";
const LINE = "#aab2c5";

const pathLine = (x1, y1, x2, y2, color = LINE, width = 1.3) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" stroke-width="${width}"/>`;
const label = (x, y, text, size, color = INK, extra = "") => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${extra}>${text}</text>`;
const music = (x, y, glyph, size, color = INK) => label(x, y, glyph, size, color, `font-family="'Noto Music'" text-anchor="middle"`);
const dotted = (beats) => [3, 1.5, 0.75].some((d) => Math.abs(beats - d) < EPS);
const flags = (beats) => (beats < 0.5 - EPS ? 2 : beats < 1 - EPS ? 1 : 0);

// 마디 안에서 음이 시작하는 시각마다 가로 자리를 정해 성부끼리 줄을 맞춘다
function columns(model, b) {
  const times = new Set([0]);
  let end = 0;
  for (const bars of model.parts) {
    let t = 0;
    for (const n of bars[b]) {
      times.add(Math.round(t * 1000) / 1000);
      t += n.beats;
    }
    end = Math.max(end, t);
  }
  const sorted = [...times].sort((a, c) => a - c);
  const at = new Map();
  let x = 18;
  sorted.forEach((t, k) => {
    at.set(t, x);
    x += 22 + 24 * Math.sqrt(Math.max(0.25, (sorted[k + 1] ?? end) - t));
  });
  return { at, width: Math.max(96, x) };
}

function restShape(x, y0, note, whole) {
  const y = (v) => y0 + v;
  if (whole || note.beats >= 4 - EPS) return `<rect x="${x - 9}" y="${y(TOP + 2 * STEP)}" width="18" height="6" fill="${REST_COLOR}"/>`;
  let svg;
  if (note.beats >= 2 - EPS) svg = `<rect x="${x - 9}" y="${y(MIDDLE) - 6}" width="18" height="6" fill="${REST_COLOR}"/>`;
  else if (note.beats >= 1 - EPS) svg = music(x, y(BOTTOM - 4), "\u{1D13D}", 44, REST_COLOR);
  else if (note.beats >= 0.5 - EPS) svg = music(x, y(BOTTOM - 8), "\u{1D13E}", 44, REST_COLOR);
  else svg = music(x, y(BOTTOM - 4), "\u{1D13F}", 44, REST_COLOR);
  if (dotted(note.beats)) svg += `<circle cx="${x + 13}" cy="${y(MIDDLE) - 5}" r="2.6" fill="${REST_COLOR}"/>`;
  return svg;
}

// 한 박 안에 이어진 8분·16분음표를 묶는다
function beamGroups(bar, unit) {
  const groups = [];
  let t = 0, open = null;
  bar.forEach((n, i) => {
    const beat = Math.floor(t / unit + EPS);
    if (n.midi !== null && flags(n.beats)) {
      if (open?.beat === beat) open.items.push(i);
      else groups.push((open = { beat, items: [i] }));
    } else open = null;
    t += n.beats;
  });
  return groups.filter((g) => g.items.length > 1).map((g) => g.items);
}

function drawBar(bar, p, b, xs, y0, model) {
  const heads = bar.map((n, i) => ({ n, i, x: xs[i], y: n.midi === null ? y0 + MIDDLE : y0 + BOTTOM - (spell(n).diatonic - 30) * STEP }));
  const beams = new Map();
  for (const items of beamGroups(bar, model.time === "6/8" ? 1.5 : 1)) {
    const group = items.map((i) => heads[i]);
    const up = group.reduce((sum, h) => sum + spell(h.n).diatonic, 0) / group.length < 34;
    const y = up ? Math.min(...group.map((h) => h.y)) - 32 : Math.max(...group.map((h) => h.y)) + 32;
    for (const h of group) beams.set(h.i, { up, y, group });
  }

  let svg = "";
  for (const { n, i, x, y } of heads) {
    svg += `<g data-key="${p}-${b}-${i}"><rect class="halo" x="${x - 13}" y="${y0 + 8}" width="26" height="${BLOCK - 14}" rx="9"/>`;
    if (n.midi === null) {
      const whole = bar.length === 1;
      svg += restShape(x, y0, n, whole) + "</g>";
      continue;
    }
    const { name, sign, color, diatonic } = spell(n);
    for (let line = BOTTOM + 2 * STEP; y0 + line <= y; line += 2 * STEP) svg += pathLine(x - 12, y0 + line, x + 12, y0 + line);
    for (let line = TOP - 2 * STEP; y0 + line >= y; line -= 2 * STEP) svg += pathLine(x - 12, y0 + line, x + 12, y0 + line);
    const hollow = n.beats >= 2 - EPS;
    svg += `<ellipse cx="${x}" cy="${y}" rx="7.5" ry="5.4" transform="rotate(-18 ${x} ${y})" fill="${hollow ? "#fff" : color}" stroke="${color}" stroke-width="2.4"/>`;
    const beam = beams.get(i);
    if (n.beats < 4 - EPS) {
      const up = beam ? beam.up : diatonic < 34;
      const stem = up ? x + 7 : x - 7;
      const end = beam ? beam.y : up ? y - 32 : y + 32;
      svg += pathLine(stem, y, stem, end, color, 2);
      if (!beam) {
        for (let k = 0; k < flags(n.beats); k++) {
          const from = end + (up ? k * 7 : -k * 7);
          svg += `<path d="M${stem} ${from} q11 ${up ? 7 : -7} 7 ${up ? 18 : -18}" fill="none" stroke="${color}" stroke-width="2.4"/>`;
        }
      }
    }
    if (dotted(n.beats)) svg += `<circle cx="${x + 13}" cy="${y - 3}" r="2.6" fill="${color}"/>`;
    if (sign) svg += label(x - 20, y + 6, sign, 19, color);
    svg += label(x, y0 + BLOCK - 8, name + sign, 15, color, `text-anchor="middle" class="solfege"`) + "</g>";
  }

  for (const { up, y, group } of new Set(beams.values())) {
    const stem = (h) => h.x + (up ? 7 : -7);
    svg += pathLine(stem(group[0]), y, stem(group.at(-1)), y, INK, 4.5);
    group.forEach((h, k) => {
      if (flags(h.n.beats) < 2) return;
      const inner = y + (up ? 8 : -8);
      const other = group[k + 1] ?? group[k - 1];
      svg += pathLine(stem(h), inner, stem(h) + (other.x > h.x ? 12 : -12), inner, INK, 4.5);
    });
  }
  return svg;
}

// 붙임줄: 다음 음까지 얕은 호를 긋는다
function drawTies(model, places) {
  let svg = "";
  for (const [p, bars] of model.parts.entries()) {
    for (const [b, bar] of bars.entries()) {
      for (const [i, n] of bar.entries()) {
        if (!n.tie || n.midi === null) continue;
        const from = places.get(`${p}-${b}-${i}`);
        const to = places.get(i + 1 < bar.length ? `${p}-${b}-${i + 1}` : `${p}-${b + 1}-0`);
        const end = to?.system === from.system ? to.x - 8 : from.x + 30;
        const y = from.y + (spell(n).diatonic < 34 ? 10 : -10);
        const bend = spell(n).diatonic < 34 ? 9 : -9;
        from.out.push(`<path d="M${from.x + 8} ${y} Q${(from.x + end) / 2} ${y + bend} ${end} ${y}" fill="none" stroke="${INK}" stroke-width="2"/>`);
      }
    }
  }
  return svg;
}

export function engrave(model, width) {
  const count = model.parts[0].length;
  const layout = Array.from({ length: count }, (_, b) => columns(model, b));
  const head = (first) => (first ? 74 : 48);

  const lines = [];
  for (let b = 0, used = 0; b < count; b++) {
    if (!lines.length || used + layout[b].width > width - head(lines.length === 1) - 4) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1).push(b);
    used += layout[b].width;
  }

  const places = new Map();
  const systems = lines.map((barsInLine, s) => {
    const start = head(s === 0);
    const natural = barsInLine.reduce((sum, b) => sum + layout[b].width, 0);
    const fit = (width - start - 4) / natural;
    const stretch = s === lines.length - 1 ? Math.min(1, fit) : fit;
    const scale = Math.max(1, stretch);
    const height = model.parts.length * BLOCK;
    const system = { bars: [], height, width: Math.max(width, start + natural * scale + 4), out: [] };
    const out = system.out;

    let x = start;
    for (const b of barsInLine) {
      const w = layout[b].width * scale;
      const bar = { b, x0: x, x1: x + w, notes: [] };
      const length = Math.max(...model.parts.map((bars) => total(bars[b])));
      model.parts.forEach((bars, p) => {
        let t = 0;
        const xs = bars[b].map((n) => {
          let at = x + layout[b].at.get(Math.round(t * 1000) / 1000) * scale;
          t += n.beats;
          if (bars[b].length === 1 && n.midi === null) at = x + w / 2; // 온쉼표는 가운데
          return at;
        });
        bar.notes.push(xs);
        xs.forEach((nx, i) => {
          const n = bars[b][i];
          const y = p * BLOCK + (n.midi === null ? MIDDLE : BOTTOM - (spell(n).diatonic - 30) * STEP);
          places.set(`${p}-${b}-${i}`, { x: nx, y, system: s, out });
        });
        out.push(drawBar(bars[b], p, b, xs, p * BLOCK, model));
        const over = total(bars[b]) - model.beatsPerBar;
        // 첫 마디가 짧은 것은 못갖춘마디라 알리지 않는다
        if (over > EPS || (over < -EPS && b > 0)) {
          const amount = Math.round(Math.abs(over) * 100) / 100;
          out.push(label(x + w - 4, p * BLOCK + 16, `${amount}박 ${over > 0 ? "넘침" : "모자람"}`, 12, "#c2410c", `text-anchor="end"`));
        }
      });
      out.push(pathLine(x + w, TOP, x + w, (model.parts.length - 1) * BLOCK + BOTTOM, LINE, length ? 1.5 : 1));
      system.bars.push(bar);
      x += w;
    }

    let frame = "";
    model.parts.forEach((_, p) => {
      const y0 = p * BLOCK;
      for (let k = 0; k < 5; k++) frame += pathLine(4, y0 + TOP + 2 * STEP * k, x, y0 + TOP + 2 * STEP * k);
      frame += label(8, y0 + BOTTOM + 1, "\u{1D11E}", 52, INK, `font-family="'Noto Music'"`);
      if (s === 0) {
        const [top, unit] = model.time.split("/");
        frame += label(56, y0 + MIDDLE - 2, top, 26, INK, `text-anchor="middle" class="meter"`) + label(56, y0 + BOTTOM - 2, unit, 26, INK, `text-anchor="middle" class="meter"`);
      }
      if (model.parts.length > 1) frame += label(4, y0 + 16, `${p + 1}성부`, 13, INK);
    });
    frame += pathLine(4, TOP, 4, (model.parts.length - 1) * BLOCK + BOTTOM, INK, 2);
    frame += label(start + 2, 16, barsInLine[0] + 1, 12, REST_COLOR);
    system.frame = frame;
    return system;
  });

  drawTies(model, places);
  for (const system of systems) {
    system.svg = `<svg width="${system.width}" height="${system.height}" viewBox="0 0 ${system.width} ${system.height}" xmlns="http://www.w3.org/2000/svg">${system.frame}${system.out.join("")}</svg>`;
  }
  return systems;
}
