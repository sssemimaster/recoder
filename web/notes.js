// 계이름, 색, 오선 그림
const SOLFEGE = ["도", "레", "미", "파", "솔", "라", "시"];
// 음악 수업에서 흔히 쓰는 음별 색(도 빨강 … 시 보라)
const COLORS = ["#d92d3a", "#e8710a", "#d9a400", "#2f9244", "#0c8f93", "#3560d6", "#8a3fc4"];
const NATURAL = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
export const REST_COLOR = "#7b8499";

export function spell(note) {
  if (note.midi === null) return { name: "쉼", sign: "", register: "", color: REST_COLOR, step: null };
  const pc = ((note.midi % 12) + 12) % 12;
  const octave = Math.floor(note.midi / 12) - 1;
  let step = NATURAL[pc];
  let sign = "";
  if (step === undefined) {
    sign = note.flat ? "♭" : "♯";
    step = NATURAL[note.flat ? pc + 1 : pc - 1];
  }
  const register = note.midi >= 72 ? "높은" : note.midi < 60 ? "낮은" : "";
  return { name: SOLFEGE[step], sign, register, color: COLORS[step], step, diatonic: octave * 7 + step };
}

export function staffSvg(note) {
  let svg = `<svg viewBox="0 0 170 130" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
  for (let y = 45; y <= 85; y += 10) svg += `<path d="M6 ${y}H164" stroke="#17233f" stroke-width="1.5"/>`;
  svg += `<text x="10" y="86" font-size="44" font-family="'Noto Music'" fill="#17233f">𝄞</text>`;
  if (!note) return svg + "</svg>";
  if (note.midi === null) return svg + `<rect x="92" y="60" width="26" height="10" fill="${REST_COLOR}"/><text x="105" y="112" text-anchor="middle" font-size="15">쉼표</text></svg>`;

  const { diatonic, sign, color } = spell(note);
  const y = 85 - (diatonic - 30) * 5; // 30 = 첫째 줄의 미
  for (let line = 95; line <= y; line += 10) svg += `<path d="M90 ${line}H122" stroke="#17233f" stroke-width="1.5"/>`;
  for (let line = 35; line >= y; line -= 10) svg += `<path d="M90 ${line}H122" stroke="#17233f" stroke-width="1.5"/>`;
  const hollow = note.beats >= 2;
  svg += `<ellipse cx="106" cy="${y}" rx="8.5" ry="6" transform="rotate(-18 106 ${y})" fill="${hollow ? "none" : color}" stroke="${color}" stroke-width="3"/>`;
  if (note.beats < 4) {
    const up = diatonic < 34;
    const x = up ? 114 : 98;
    const end = up ? y - 32 : y + 32;
    svg += `<path d="M${x} ${y}V${end}" stroke="${color}" stroke-width="2.5"/>`;
    if (note.beats < 1) svg += `<path d="M${x} ${end} q12 ${up ? 8 : -8} 8 ${up ? 20 : -20}" fill="none" stroke="${color}" stroke-width="3"/>`;
  }
  if ([0.75, 1.5, 3].includes(note.beats)) svg += `<circle cx="123" cy="${y - 3}" r="2.8" fill="${color}"/>`;
  if (sign) svg += `<text x="78" y="${y + 7}" font-size="24" fill="${color}">${sign}</text>`;
  return svg + "</svg>";
}
