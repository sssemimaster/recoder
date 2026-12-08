// 연습곡(저작권이 없는 선율과 직접 만든 연습)과 이 기기에 저장한 악보
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "B4 A4 | G4:2 R" 처럼 적는다. | 는 마디, :숫자는 박 수(없으면 1박)
export function parseTune(source) {
  return source.split("|").flatMap((bar, index) =>
    bar.trim().split(/\s+/).map((token) => {
      const [name, beats = "1"] = token.split(":");
      const note = { midi: null, beats: Number(beats), bar: index };
      if (name !== "R") {
        const [, letter, sign, octave] = name.match(/^([A-G])([#b]?)(\d)$/);
        note.midi = 12 * (Number(octave) + 1) + PITCH[letter] + (sign === "#" ? 1 : sign === "b" ? -1 : 0);
        if (sign === "b") note.flat = true;
      }
      return note;
    }),
  );
}

const song = (id, title, hint, tempo, tune, beatsPerBar = 4) => ({ id, title, hint, tempo, beatsPerBar, notes: parseTune(tune) });

export const BUILT_IN = [
  song("sila", "시 라 솔 연습", "왼손만 쓰는 첫 연습", 70,
    "B4 B4 B4:2 | A4 A4 A4:2 | G4 G4 G4:2 | B4 A4 G4:2 | G4 A4 B4:2 | B4 A4 G4:2"),
  song("airplane", "비행기", "시 라 솔과 높은 레", 90,
    "B4 A4 G4 A4 | B4 B4 B4:2 | A4 A4 A4:2 | B4 D5 D5:2 | B4 A4 G4 A4 | B4 B4 B4 B4 | A4 A4 B4 A4 | G4:4"),
  song("scale", "도레미 음계", "낮은 도부터 높은 도까지", 72,
    "C4 D4 E4 F4 | G4 A4 B4 C5 | C5 B4 A4 G4 | F4 E4 D4 C4"),
  song("star", "작은 별", "낮은 음을 막는 연습", 80,
    "C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | G4 G4 F4 F4 | E4 E4 D4:2 | C4 C4 G4 G4 | A4 A4 G4:2 | F4 F4 E4 E4 | D4 D4 C4:2"),
  song("joy", "환희의 송가", "베토벤", 96,
    "B4 B4 C5 D5 | D5 C5 B4 A4 | G4 G4 A4 B4 | B4:1.5 A4:0.5 A4:2 | B4 B4 C5 D5 | D5 C5 B4 A4 | G4 G4 A4 B4 | A4:1.5 G4:0.5 G4:2"),
];

const KEY = "recorder-class.songs";

// 파일에서 가져오거나 저장소에서 읽은 값을 확인한다
const validNotes = (notes) => Array.isArray(notes) && notes.length > 0 &&
  notes.every((n) => (n.midi === null || (Number.isInteger(n.midi) && n.midi >= 0 && n.midi <= 127)) && n.beats > 0 && n.beats <= 64);
const copyNotes = (notes) => notes.map((n) => ({ midi: n.midi, beats: Number(n.beats), bar: Number(n.bar) || 0, ...(n.flat ? { flat: true } : {}) }));

// 곡의 모든 성부. notes가 1성부, more가 나머지
export const partsOf = (entry) => [entry.notes, ...(entry.more ?? [])];

export function cleanSong(data) {
  const more = data?.more ?? [];
  const ok = data && typeof data.title === "string" && validNotes(data.notes) &&
    Array.isArray(more) && more.length < 8 && more.every(validNotes);
  if (!ok) return null;
  return {
    id: typeof data.id === "string" ? data.id : `my-${Date.now()}`,
    title: data.title.slice(0, 80),
    tempo: Math.min(200, Math.max(40, Number(data.tempo) || 90)),
    beatsPerBar: Number(data.beatsPerBar) || 4,
    ...(["2/4", "3/4", "4/4", "6/8"].includes(data.time) ? { time: data.time } : {}),
    notes: copyNotes(data.notes),
    ...(more.length ? { more: more.map(copyNotes) } : {}),
  };
}

export function savedSongs() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]").map(cleanSong).filter(Boolean);
  } catch {
    return [];
  }
}

function write(songs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(songs));
    return true;
  } catch {
    return false;
  }
}

export const saveSong = (entry) => write([entry, ...savedSongs().filter((s) => s.id !== entry.id)]);
export const removeSong = (id) => write(savedSongs().filter((s) => s.id !== id));
