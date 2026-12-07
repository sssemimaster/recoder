// 리코더 운지표. 글자 8개 = 엄지(뒤), 1~7번 구멍. x 막기, o 열기, h 반만 막기.
// 번호는 악보에 적힌 음의 MIDI 값(60 = 낮은 도).
const BAROQUE = {
  60: "xxxxxxxx", 61: "xxxxxxxh", 62: "xxxxxxxo", 63: "xxxxxxho", 64: "xxxxxxoo", 65: "xxxxxoxx",
  66: "xxxxoxxo", 67: "xxxxoooo", 68: "xxxoxxho", 69: "xxxooooo", 70: "xxoxxooo", 71: "xxoooooo",
  72: "xoxooooo", 73: "oxxooooo", 74: "ooxooooo", 75: "ooxxxxxo", 76: "hxxxxxoo", 77: "hxxxxoxo",
  78: "hxxxoxoo", 79: "hxxxoooo", 80: "hxxoxooo", 81: "hxxooooo", 82: "hxxoxxxo", 83: "hxxoxxoo",
  84: "hxooxxoo", 85: "hxoxxxox", 86: "hxoxxoxx",
};
// 저먼식은 파, 파♯, 높은 파, 높은 파♯, 높은 솔♯만 다르다
const GERMAN = { ...BAROQUE, 65: "xxxxxooo", 66: "xxxxoxxx", 77: "hxxxxooo", 78: "hxxxoxox", 80: "hxxxoxxx" };

export function fingering(midi, system = "german", instrument = "soprano") {
  if (midi === null) return null;
  const key = instrument === "alto" ? midi - 5 : midi;
  return (system === "baroque" ? BAROQUE : GERMAN)[key] ?? null;
}

const HOLE_Y = [150, 204, 258, 336, 390, 446, 506]; // 1~7번
const FINGERS = ["검지", "중지", "약지", "검지", "중지", "약지", "새끼"];

function hole(x, y, r, state, color) {
  const fill = state === "x" ? color : "#fff";
  let svg = `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#17233f" stroke-width="3"/>`;
  if (state === "h") {
    svg += `<path d="M${x} ${y - r} A${r} ${r} 0 0 0 ${x} ${y + r} Z" fill="${color}" stroke="#17233f" stroke-width="3"/>`;
  }
  return svg;
}

// code가 null이면 구멍을 흐리게 그린다(쉼표). missing이면 ✕를 겹쳐 "낼 수 없는 음"임을 알린다
export function recorderSvg(code, { color = "#17233f", labels = true, missing = false } = {}) {
  const states = code ?? "oooooooo";
  const view = labels ? "0 0 260 600" : "20 0 150 600";
  let svg = `<svg viewBox="${view}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${describe(code)}">
    <path d="M99 8 Q130 -2 143 10 L152 92 L90 92 Z" fill="#f3e3bd" stroke="#17233f" stroke-width="3"/>
    <rect x="90" y="92" width="62" height="450" rx="8" fill="#fff4d8" stroke="#17233f" stroke-width="3"/>
    <rect x="106" y="66" width="30" height="14" rx="4" fill="#17233f"/>
    <path d="M90 542 L80 592 L162 592 L152 542 Z" fill="#f3e3bd" stroke="#17233f" stroke-width="3"/>
    <rect x="86" y="96" width="70" height="12" rx="5" fill="#e6cf98" stroke="#17233f" stroke-width="3"/>
    <path d="M70 150 L90 150" stroke="#17233f" stroke-width="3" stroke-dasharray="4 4"/>`;
  svg += `<g opacity="${code ? 1 : 0.2}">` + hole(50, 150, 19, states[0], color);
  HOLE_Y.forEach((y, i) => {
    const state = states[i + 1];
    if (i < 5) svg += hole(121, y, 17, state, color);
    // 6, 7번은 작은 구멍 두 개: 반막기는 한 개만 막는다
    else svg += hole(108, y, 11, state === "o" ? "o" : "x", color) + hole(134, y, 11, state === "x" ? "x" : "o", color);
  });
  svg += "</g>";
  if (missing) svg += `<text x="121" y="360" text-anchor="middle" font-size="110" fill="#d92d3a">✕</text>`;
  if (labels) {
    svg += `<g font-size="19" fill="#17233f" text-anchor="middle"><text x="50" y="190">뒤 엄지</text></g>
      <g font-size="18" fill="#17233f">`;
    HOLE_Y.forEach((y, i) => (svg += `<text x="164" y="${y + 6}">${FINGERS[i]}</text>`));
    svg += `</g>
      <path d="M208 136 h10 v136 h-10 M208 322 h10 v198 h-10" fill="none" stroke="#17233f" stroke-width="3"/>
      <g font-size="21" fill="#17233f" font-weight="700">
        <text x="226" y="196" writing-mode="tb">왼손</text><text x="226" y="404" writing-mode="tb">오른손</text>
      </g>`;
  }
  return svg + "</svg>";
}

export function describe(code) {
  if (!code) return "누를 구멍이 없어요";
  const thumb = { x: "엄지 막기", h: "엄지 반만 막기", o: "엄지 열기" }[code[0]];
  const closed = [...code.slice(1)].flatMap((s, i) => (s === "x" ? [`${i + 1}번`] : s === "h" ? [`${i + 1}번 반`] : []));
  return `${thumb}, ${closed.length ? closed.join(" ") + " 구멍 막기" : "앞 구멍은 모두 열기"}`;
}
