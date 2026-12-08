// 쪽 그림에서 오선을 찾아, 여러 성부 악보를 성부별 그림으로 나눌 위치를 정한다.
// 인식 엔진은 두 줄을 한꺼번에 읽으면 리듬이 다른 성부를 빠뜨릴 때가 있어, 한 줄씩 읽힌다.

// pixels: { width, height, dark(x, y) }
export function findStaves({ width, height, dark }) {
  const lines = []; // { y, left } 가로로 길게 이어진 줄
  let run = null;
  for (let y = 0; y < height; y++) {
    let best = 0, left = 0, length = 0;
    for (let x = 0; x < width; x++) {
      length = dark(x, y) ? length + 1 : 0;
      if (length > best) {
        best = length;
        left = x - length + 1;
      }
    }
    if (best > width * 0.3) {
      if (run && y - run.end === 1) run.end = y;
      else lines.push((run = { start: y, end: y, left }));
    }
  }
  const centers = lines.map((l) => ({ y: (l.start + l.end) / 2, left: l.left }));
  const staves = [];
  for (let i = 0; i + 4 < centers.length; i++) {
    const five = centers.slice(i, i + 5);
    const gaps = five.slice(1).map((l, k) => l.y - five[k].y);
    const space = (five[4].y - five[0].y) / 4;
    if (space > width / 40 || gaps.some((g) => Math.abs(g - space) > space * 0.3)) continue;
    staves.push({ top: five[0].y, bottom: five[4].y, space, left: Math.min(...five.map((l) => l.left)) });
    i += 4;
  }
  return staves;
}

// 왼쪽의 세로줄(묶음표)로 이어진 오선끼리 한 단으로 묶는다
export function groupSystems(staves, { width, dark }) {
  const joined = (a, b) => {
    const from = Math.ceil(a.bottom) + 2;
    const to = Math.floor(b.top) - 2;
    for (let x = Math.max(0, Math.round(a.left - 4 * a.space)); x <= Math.min(width - 1, a.left + a.space); x++) {
      let count = 0;
      for (let y = from; y <= to; y++) count += dark(x, y) || dark(x + 1, y) ? 1 : 0;
      if (to > from && count >= (to - from + 1) * 0.97) return true;
    }
    return false;
  };
  const systems = [];
  staves.forEach((staff, i) => {
    if (i && joined(staves[i - 1], staff)) systems.at(-1).push(staff);
    else systems.push([staff]);
  });
  return systems;
}

// 성부마다 잘라 낼 띠의 목록. 성부가 하나뿐이면 null
export function partBands(pixels) {
  const staves = findStaves(pixels);
  const systems = groupSystems(staves, pixels);
  const count = Math.max(0, ...systems.map((s) => s.length));
  if (count < 2) return null;
  const band = (staff) => {
    const i = staves.indexOf(staff);
    const reach = 6 * staff.space;
    const above = i ? (staves[i - 1].bottom + staff.top) / 2 : 0;
    const below = i + 1 < staves.length ? (staff.bottom + staves[i + 1].top) / 2 : pixels.height;
    return {
      ...staff,
      from: Math.round(Math.max(above, staff.top - reach, 0)),
      to: Math.round(Math.min(below, staff.bottom + reach, pixels.height)),
    };
  };
  // 한 줄짜리 단(제창 부분)은 모든 성부에 넣는다
  return Array.from({ length: count }, (_, k) => systems.map((s) => band(s[Math.min(k, s.length - 1)])));
}
