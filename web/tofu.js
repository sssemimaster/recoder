// 글꼴이 깨진 악보는 기호 자리에 빈 네모(□)가 찍힌다. 인식 엔진은 이것을 다른 음자리표나
// 없는 음표로 읽으므로, 읽히기 전에 네모를 찾아 원래 기호가 무엇이었는지 정한다.

// pixels: { width, height, dark(x, y) }, staves: findStaves()의 결과
// 돌려주는 값: [{ kind: "clef" | "rest", x0, x1, y0, y1, staff }]
export function findBoxes({ width, height, dark }, staves) {
  const boxes = [];
  for (const staff of staves) {
    const { top, space, left } = staff;
    const from = Math.max(0, Math.floor(top - 1.5 * space));
    const to = Math.min(height - 1, Math.ceil(staff.bottom + 1.5 * space));
    const lines = [0, 1, 2, 3, 4].map((k) => top + k * space);
    const near = (y, reach) => lines.some((line) => Math.abs(y - line) <= reach);

    // 오선 두 칸보다 긴 세로획
    const strokes = [];
    for (let x = Math.round(left); x < width; x++) {
      let best = 0, end = 0, length = 0;
      for (let y = from; y <= to; y++) {
        length = dark(x, y) ? length + 1 : 0;
        if (length > best) [best, end] = [length, y];
      }
      if (best < 2 * space) continue;
      const y0 = end - best + 1;
      const last = strokes.at(-1);
      if (last && x - last.x1 === 1 && Math.abs(y0 - last.y0) < 0.2 * space && Math.abs(end - last.y1) < 0.2 * space) last.x1 = x;
      else strokes.push({ x0: x, x1: x, y0, y1: end });
    }

    const filled = (x0, x1, y) => {
      let count = 0;
      for (let x = x0; x <= x1; x++) count += dark(x, y) ? 1 : 0;
      return count >= (x1 - x0 + 1) * 0.97;
    };
    const edge = (x0, x1, y, step) => {
      for (let i = -1; i <= 0.25 * space; i++) if (filled(x0, x1, y + i * step)) return true;
      return false;
    };
    const hollow = (x0, x1, y0, y1) => {
      let count = 0, all = 0;
      for (let y = Math.round(y0 + 0.3 * space); y <= y1 - 0.3 * space; y++) {
        if (near(y, 0.18 * space)) continue;
        for (let x = x0 + 2; x <= x1 - 2; x++, all++) count += dark(x, y) ? 1 : 0;
      }
      return all > 0 && count <= all * 0.02;
    };

    for (let i = 0; i + 1 < strokes.length; i++) {
      const a = strokes[i], b = strokes[i + 1];
      const inner = b.x0 - a.x1 - 1;
      const tall = a.y1 - a.y0;
      if (inner < 0.6 * space || inner > 3 * space || tall < 1.2 * (b.x1 - a.x0)) continue;
      if (Math.abs(a.y0 - b.y0) > 0.2 * space || Math.abs(a.y1 - b.y1) > 0.2 * space) continue;
      if (near(a.y0, 0.12 * space) && near(a.y1, 0.12 * space)) continue; // 겹세로줄
      if (!edge(a.x1 + 1, b.x0 - 1, a.y0, 1) || !edge(a.x1 + 1, b.x0 - 1, a.y1, -1)) continue;
      if (!hollow(a.x1 + 1, b.x0 - 1, a.y0, a.y1)) continue;

      const box = { x0: a.x0, x1: b.x1, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), staff };
      const size = (box.y1 - box.y0) / space;
      const atStart = box.x0 - left < 4 * space;
      const middle = Math.abs((box.y0 + box.y1) / 2 - lines[2]) < 0.4 * space;
      if (atStart && size >= 3.2 && size <= 5.5) boxes.push({ ...box, kind: "clef" });
      else if (!atStart && size >= 2 && size < 3.2 && middle) boxes.push({ ...box, kind: "rest" });
      i++;
    }
  }
  return boxes;
}
