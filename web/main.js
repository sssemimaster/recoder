import "@fontsource/jua";
import "@fontsource/noto-music";
import "./style.css";
import { accompaniment } from "./accompany.js";
import { loadSamples, samplesReady } from "./band.js";
import { buildQueue, createPlayer, playOne, soundingAt, startsOf } from "./engine.js";
import { describe, fingering, recorderSvg } from "./fingering.js";
import { convert } from "./musicxml.js";
import { createComposer } from "./composer.js";
import { emptySong } from "./model.js";
import { REST_COLOR, spell, staffSvg } from "./notes.js";
import { loadPages, removePages, savePages } from "./pages.js";
import { readScore } from "./score.js";
import { BUILT_IN, cleanSong, partsOf, removeSong, saveSong, savedSongs } from "./songs.js";

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};

const PREFS = "recorder-class.prefs";
const prefs = { system: "german", instrument: "soprano", countIn: true, metronome: false, sound: true, backing: false, backingStyle: "auto", drums: true, backingVolume: 1.4, melodyVolume: 1 };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS) ?? "{}"));
} catch {}
const remember = () => {
  try {
    const { system, instrument, countIn, metronome, sound, backing, backingStyle, drums, backingVolume, melodyVolume } = prefs;
    localStorage.setItem(PREFS, JSON.stringify({ system, instrument, countIn, metronome, sound, backing, backingStyle, drums, backingVolume, melodyVolume }));
  } catch {}
};

const state = {
  song: null,
  images: [], // 올린 악보의 쪽 그림(저장하지 않음)
  repaired: 0, // 올린 악보에서 고쳐 읽은 깨진 기호 수
  current: 0,
  queuePos: 0, // 일시정지한 위치
  paused: false,
  section: null, // { from, to }
  choosing: null, // 구간을 고르는 중이면 [시작]
  echo: false,
  loop: false,
  hideNames: false,
  view: "all", // 여러 성부 곡: "all"(함께) 또는 성부 번호
  withOthers: false, // 한 성부만 볼 때 다른 성부 소리도 듣기
};

const multi = () => partsOf(state.song).length > 1;
const together = () => multi() && state.view === "all";
// 화면의 음 순서·구간·고치기의 기준이 되는 성부
const lead = () => (multi() && state.view !== "all" ? state.view : 0);
const leadNotes = () => partsOf(state.song)[lead()];
const otherParts = () => partsOf(state.song).map((notes, part) => ({ part, notes })).filter((p) => p.part !== lead());
const octave = () => (prefs.instrument === "soprano" ? 12 : 0); // 소프라노는 적힌 음보다 한 옥타브 높게 난다

const player = createPlayer({
  settings: () => ({
    bpm: Number($("tempo").value),
    countIn: prefs.countIn,
    metronome: prefs.metronome,
    sound: prefs.sound,
    backing: prefs.backing,
    drums: prefs.drums,
    backingVolume: prefs.backingVolume,
    melodyVolume: prefs.melodyVolume,
    loop: state.loop,
    octave: octave(),
    playOthers: together() || state.withOthers,
  }),
  onCount: (n) => {
    $("register").textContent = "준비";
    $("name").textContent = n;
    $("name").style.color = "var(--ink)";
  },
  onNote: (i, mine, position) => {
    state.queuePos = position;
    $("turn").hidden = !state.echo;
    $("turn").textContent = mine ? "내가 불 차례" : "잘 들어 보세요";
    $("turn").classList.toggle("mine", mine);
    show(i);
  },
  onOther: (part, j) => together() && showVoice(part, j),
  onEnd: () => reset(),
});

/* ---------- 연주 화면 ---------- */

function tipFor(note, code) {
  if (note.midi === null) return "쉬면서 숨을 쉬어요";
  if (!code) return "이 리코더로는 낼 수 없는 음이에요";
  if (code[0] === "h") return "엄지구멍을 아주 조금만 열어요";
  if (code.startsWith("xxxxxx")) return "구멍을 꼭 막고 살살 불어요";
  return "";
}

// 성부 하나의 운지·계이름·오선을 el 안의 칸에 그린다
function drawVoice(el, note) {
  const { name, sign, register, color } = spell(note);
  const code = fingering(note.midi, prefs.system, prefs.instrument);
  const hidden = state.hideNames && note.midi !== null;
  const part = (selector) => el.querySelector(selector);
  part(".fingering").innerHTML = recorderSvg(code, { color, missing: note.midi !== null && !code });
  part(".fingering").title = describe(code);
  part(".register").textContent = hidden ? "" : register;
  part(".name").textContent = hidden ? "?" : name + sign;
  part(".name").style.color = color;
  part(".staff").innerHTML = staffSvg(note);
  part(".tip").textContent = tipFor(note, code);
}

function showVoice(part, j) {
  const el = $("others").querySelector(`[data-part="${part}"]`);
  const note = partsOf(state.song)[part][j] ?? { midi: null, beats: 1 };
  if (el) drawVoice(el, note);
}

// 함께 보기에서 쓸 성부 칸을 만든다
function layoutVoices() {
  const board = document.querySelector(".board");
  board.classList.toggle("together", together());
  $("others").hidden = !together();
  $("part-label").hidden = !multi();
  $("part-label").textContent = `${lead() + 1}성부`;
  $("others").replaceChildren(
    ...(together() ? otherParts() : []).map(({ part }) => {
      const voice = make("div", undefined, "voice");
      voice.dataset.part = part;
      const info = make("div", undefined, "now");
      info.append(make("p", `${part + 1}성부`, "part-label"), make("p", "", "register"), make("p", "", "name"), make("div", undefined, "staff"), make("p", "", "tip"));
      voice.append(make("div", undefined, "fingering"), info);
      return voice;
    }),
  );
}

function show(i) {
  state.current = i;
  const notes = leadNotes();
  const note = notes[i];
  document.querySelector(".board").style.setProperty("--note", spell(note).color);
  drawVoice(document.querySelector(".board"), note);
  if (together()) {
    const beat = startsOf(notes)[i];
    for (const other of otherParts()) showVoice(other.part, soundingAt(other.notes, beat));
  }

  const next = notes[i + 1];
  const nextCode = next ? fingering(next.midi, prefs.system, prefs.instrument) : null;
  $("next-name").textContent = !next ? "끝" : state.hideNames && next.midi !== null ? "?" : spell(next).name + spell(next).sign;
  $("next-fingering").innerHTML = next ? recorderSvg(nextCode, { color: spell(next).color, labels: false, missing: next.midi !== null && !nextCode }) : "";

  const ribbon = $("ribbon");
  ribbon.querySelector(".on")?.classList.remove("on");
  const button = ribbon.children[i]?.firstChild;
  if (button) {
    button.classList.add("on");
    ribbon.scrollTo({ left: button.offsetLeft - ribbon.offsetLeft - ribbon.clientWidth / 3, behavior: "smooth" });
  }
}

function drawRibbon() {
  const notes = leadNotes();
  $("ribbon").replaceChildren(
    ...notes.map((note, i) => {
      const { name, sign, color, register } = spell(note);
      const item = make("li", undefined, notes[i - 1]?.bar !== note.bar ? "bar-start" : "");
      const button = make("button", state.hideNames && note.midi !== null ? "?" : name + sign);
      button.style.setProperty("--c", color);
      button.style.setProperty("--beats", Math.min(note.beats, 4));
      button.setAttribute("aria-label", `${register} ${name}${sign}, ${note.beats}박`);
      const { section } = state;
      if (section && i >= section.from && i <= section.to) button.classList.add("in-section");
      if (state.choosing?.[0] === i) button.classList.add("picked");
      button.onclick = () => pick(i);
      item.append(button);
      return item;
    }),
  );
  const missing = notes.filter((n) => n.midi !== null && !fingering(n.midi, prefs.system, prefs.instrument)).length;
  let warning = "";
  if (state.choosing) warning = state.choosing.length ? "이제 구간의 끝 음을 누르세요." : "구간의 시작 음을 누르세요.";
  else if (missing) warning = `리코더로 낼 수 없는 음이 ${missing}개 있어요. '악보 고치기'에서 옥타브를 옮겨 보세요.`;
  else if (state.repaired) warning = `악보에 깨진 기호(□)가 ${state.repaired}개 있어 높은음자리표와 4분쉼표로 바꿔 읽었어요. 수업 전에 한 번 들어 보세요.`;
  $("warning").hidden = !warning;
  $("warning").textContent = warning;
}

function pick(i) {
  if (state.choosing) {
    state.choosing.push(i);
    if (state.choosing.length === 2) {
      const [a, b] = state.choosing;
      state.section = { from: Math.min(a, b), to: Math.max(a, b) };
      state.choosing = null;
      state.loop = true;
    }
    sync();
    drawRibbon();
    return;
  }
  reset(i);
  const beat = startsOf(leadNotes())[i];
  const heard = together() ? otherParts().map((o) => o.notes[soundingAt(o.notes, beat)]) : [];
  const midis = [leadNotes()[i], ...heard].filter((n) => n && n.midi !== null).map((n) => n.midi + octave());
  if (midis.length && prefs.sound) playOne(...midis);
}

// 재생을 멈추고 지정한 음(없으면 시작 위치)을 보여 준다
function reset(i = state.section?.from ?? 0) {
  player.stop();
  state.paused = false;
  state.queuePos = 0;
  $("turn").hidden = true;
  $("play").textContent = "▶ 재생";
  $("stage").classList.remove("playing");
  if (state.song) show(i);
}

let preparing = false;
// 반주 악기 소리를 처음 켤 때 한 번 받아 둔다. 오래 걸리면 합성음으로 먼저 시작한다
async function prepareBand() {
  if (!prefs.backing || samplesReady() || preparing) return;
  preparing = true;
  const label = $("play").textContent;
  $("play").textContent = "악기 준비 중…";
  await Promise.race([loadSamples().catch(() => false), new Promise((done) => setTimeout(done, 6000))]);
  preparing = false;
  $("play").textContent = label;
}

async function toggle() {
  if (preparing) return;
  if (!player.playing && prefs.backing && !samplesReady()) await prepareBand();
  if (player.playing) {
    player.stop();
    state.paused = true;
    $("play").textContent = "▶ 계속";
    $("stage").classList.remove("playing");
    show(state.current); // 예비박 중에 멈춰도 음 표시로 되돌린다
    return;
  }
  const notes = leadNotes();
  const { beatsPerBar } = state.song;
  const queue = buildQueue(notes, { ...state.section, echo: state.echo });
  // 멈춘 곳에서 이어서. 음을 직접 골랐다면 그 음부터
  let position = state.paused ? state.queuePos : queue.findIndex((q) => q.i === state.current);
  if (position < 0 || (!state.paused && state.current === notes.length - 1)) position = 0;
  state.paused = false;
  state.queuePos = position;
  $("play").textContent = "⏸ 멈춤";
  $("stage").classList.add("playing");
  player.start(notes, queue, position, beatsPerBar, multi() ? otherParts() : [], accompaniment(state.song, { style: prefs.backingStyle }));
}

function step(delta) {
  const last = leadNotes().length - 1;
  pick(Math.min(last, Math.max(0, state.current + delta)));
}

function sync() {
  for (const b of all("[data-system]")) b.setAttribute("aria-pressed", b.dataset.system === prefs.system);
  for (const b of all("[data-backing]")) b.setAttribute("aria-pressed", b.dataset.backing === prefs.backingStyle);
  $("backing-volume").value = Math.round(prefs.backingVolume * 100);
  $("melody-volume").value = Math.round(prefs.melodyVolume * 100);
  for (const b of all("[data-toggle]")) {
    const key = b.dataset.toggle;
    b.setAttribute("aria-pressed", Boolean(key in prefs ? prefs[key] : state[key]));
  }
  $("section").setAttribute("aria-pressed", Boolean(state.section || state.choosing));
  $("instrument").value = prefs.instrument;
  $("bpm").textContent = $("tempo").value;
  for (const b of all("[data-speed]")) b.setAttribute("aria-pressed", state.song && Math.round(state.song.tempo * Number(b.dataset.speed)) === Number($("tempo").value));
  for (const b of all("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view) === String(state.view));
  $("with-others").hidden = !multi() || together();
}

function drawParts() {
  const views = multi() ? ["all", ...partsOf(state.song).keys()] : [];
  $("parts").hidden = !views.length;
  $("parts").replaceChildren(
    ...views.map((view) => {
      const button = make("button", view === "all" ? "함께" : `${view + 1}성부`);
      button.dataset.view = view;
      button.onclick = () => {
        reset(0);
        Object.assign(state, { view, section: null, choosing: null, loop: false, current: 0 });
        layoutVoices();
        sync();
        drawRibbon();
        reset(0);
      };
      return button;
    }),
  );
}

function openSong(song, images = [], repaired = 0) {
  player.stop();
  Object.assign(state, { song: structuredClone(song), images, repaired, section: null, choosing: null, view: "all", current: 0 });
  $("home").hidden = true;
  $("stage").hidden = false;
  $("title").textContent = song.title;
  $("tempo").value = song.tempo;
  $("score-open").hidden = !images.length;
  drawParts();
  layoutVoices();
  sync();
  drawRibbon();
  reset(0);
  scrollTo(0, 0);
  // 저장해 둔 원본이 있으면 불러온다
  if (!images.length) {
    const opened = state.song;
    loadPages(song.id).then((stored) => {
      if (state.song !== opened || !stored.length) return;
      state.images = stored;
      $("score-open").hidden = false;
    });
  }
}

function showHome() {
  $("stage").hidden = $("composer").hidden = true;
  $("home").hidden = false;
  drawHome();
}

const composer = createComposer({
  octave,
  onHome: showHome,
  onDone: (song, images) => {
    $("composer").hidden = true;
    openSong(song, images);
  },
});

function openComposer(song, images) {
  $("home").hidden = $("stage").hidden = true;
  composer.open(song, images);
}

/* ---------- 첫 화면 ---------- */

function songItem(song, removable) {
  const item = make("li");
  const open = make("button", undefined, "open");
  const first = song.notes.find((n) => n.midi !== null);
  open.style.setProperty("--note", first ? spell(first).color : REST_COLOR);
  const voices = partsOf(song).length;
  open.append(make("strong", song.title), make("small", song.hint ?? (voices > 1 ? `${voices}성부` : `음 ${song.notes.length}개`)));
  open.onclick = () => openSong(song);
  item.append(open);
  if (removable) {
    const remove = make("button", "지우기");
    remove.onclick = () => {
      if (!confirm(`'${song.title}' 악보를 지울까요?`)) return;
      removeSong(song.id);
      removePages(song.id);
      drawHome();
    };
    item.append(remove);
  }
  return item;
}

function drawHome() {
  $("builtin").replaceChildren(...BUILT_IN.map((s) => songItem(s, false)));
  $("saved").replaceChildren(...savedSongs().map((s) => songItem(s, true)));
}

function report(text, ratio) {
  $("message").textContent = text;
  if (ratio === undefined) return;
  if (ratio === null) $("progress").removeAttribute("value");
  else $("progress").value = ratio;
}

let busy = false;
async function openFile(file) {
  if (!file || busy) return;
  busy = $("file").disabled = true;
  $("progress").hidden = false;
  $("progress").removeAttribute("value");
  try {
    let song;
    let images = [];
    let skipped = [];
    let repaired = 0;
    if (file.name.toLowerCase().endsWith(".json")) {
      song = cleanSong(JSON.parse(await file.text()));
      if (!song) throw new Error("곡 파일의 형식이 달라요.");
    } else {
      const result = await readScore(file, report);
      ({ images, skipped, repaired } = result);
      const title = file.name.replace(/\.[^.]+$/, "");
      song = cleanSong({ id: `my-${Date.now()}`, title, ...convert(result.documents) });
    }
    const kept = saveSong(song);
    if (images.length) savePages(song.id, images);
    drawHome();
    const note = skipped.length ? ` 악보가 없어 건너뛴 쪽: ${skipped.join(", ")}.` : "";
    report(`'${song.title}'을(를) ${kept ? "우리 반 악보에 저장했어요" : "열었어요(이 브라우저에는 저장할 수 없어요)"}.${note}`);
    openSong(song, images, repaired);
  } catch (error) {
    console.error(error);
    report(`열지 못했어요. ${error.message}`);
  } finally {
    busy = $("file").disabled = false;
    $("progress").hidden = true;
    $("file").value = "";
  }
}

/* ---------- 창: 운지표, 올린 악보, 학습지 ---------- */

function openChart() {
  reset(state.current);
  const alto = prefs.instrument === "alto";
  $("chart-title").textContent = `${alto ? "알토" : "소프라노"} ${prefs.system === "german" ? "저먼식" : "바로크식"} 운지표`;
  const buttons = [];
  for (let midi = alto ? 65 : 60; fingering(midi, prefs.system, prefs.instrument); midi++) {
    const { name, sign, register, color } = spell({ midi });
    const button = make("button");
    button.style.setProperty("--c", color);
    button.innerHTML = recorderSvg(fingering(midi, prefs.system, prefs.instrument), { color, labels: false });
    button.append(`${register} ${name}${sign}`.trim());
    button.onclick = () => playOne(midi + (alto ? 0 : 12));
    buttons.push(button);
  }
  $("chart-grid").replaceChildren(...buttons);
  $("chart").showModal();
}

let pageUrls = [];
function openScore() {
  pageUrls.forEach(URL.revokeObjectURL);
  pageUrls = state.images.map((blob) => URL.createObjectURL(blob));
  $("score-pages").replaceChildren(...pageUrls.map((src, i) => Object.assign(make("img"), { src, alt: `올린 악보 ${i + 1}쪽` })));
  $("score").showModal();
}

function noteList(notes) {
  const list = make("ol");
  notes.forEach((note, i) => {
    const { name, sign, register, color } = spell(note);
    const item = make("li", undefined, notes[i - 1]?.bar !== note.bar ? "bar-start" : "");
    const code = fingering(note.midi, prefs.system, prefs.instrument);
    item.innerHTML = recorderSvg(code, { color, labels: false, missing: note.midi !== null && !code });
    item.append(`${register} ${name}${sign}`.trim());
    list.append(item);
  });
  return list;
}

// 함께 보기면 모든 성부를, 아니면 고른 성부만 인쇄한다
function printSheet() {
  const parts = partsOf(state.song);
  const chosen = together() ? [...parts.keys()] : [lead()];
  const body = chosen.flatMap((k) => (multi() ? [make("h2", `${k + 1}성부`), noteList(parts[k])] : [noteList(parts[k])]));
  $("sheet").replaceChildren(make("h1", `${state.song.title}  (${prefs.system === "german" ? "저먼식" : "바로크식"})`), make("p", "이름:"), ...body);
  window.print();
}

function exportSong() {
  const link = make("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state.song)], { type: "application/json" }));
  link.download = `${state.song.title.replace(/[\\/:*?"<>|]/g, "_")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- 연결 ---------- */

$("play").onclick = toggle;
$("stop").onclick = () => reset();
$("prev").onclick = () => step(-1);
$("next-note").onclick = () => step(1);
$("back").onclick = () => {
  reset();
  $("settings").hidden = true;
  $("settings-open").setAttribute("aria-expanded", false);
  showHome();
};
$("tempo").oninput = sync;
for (const b of all("[data-speed]")) {
  b.onclick = () => {
    $("tempo").value = Math.round(state.song.tempo * Number(b.dataset.speed));
    sync();
  };
}
for (const b of all("[data-system]")) {
  b.onclick = () => {
    prefs.system = b.dataset.system;
    remember();
    sync();
    drawRibbon();
    show(state.current);
  };
}
for (const b of all("[data-toggle]")) {
  b.onclick = () => {
    const key = b.dataset.toggle;
    const target = key in prefs ? prefs : state;
    target[key] = !target[key];
    remember();
    sync();
    if (key === "backing" && prefs.backing) loadSamples().catch(() => {});
    // 재생 순서나 화면이 바뀌는 설정은 멈추고 다시 그린다
    if (key === "echo" || key === "hideNames") {
      reset(state.current);
      drawRibbon();
      show(state.current);
    }
  };
}
for (const b of all("[data-backing]")) {
  b.onclick = () => {
    prefs.backingStyle = b.dataset.backing;
    prefs.backing = true;
    remember();
    sync();
    loadSamples().catch(() => {});
    // 모양이 바뀐 반주는 처음부터 다시 들려준다
    if (player.playing) {
      reset(state.current);
      toggle();
    }
  };
}
$("backing-volume").oninput = () => {
  prefs.backingVolume = Number($("backing-volume").value) / 100;
  remember();
};
$("melody-volume").oninput = () => {
  prefs.melodyVolume = Number($("melody-volume").value) / 100;
  remember();
};
$("section").onclick = () => {
  reset(state.current);
  if (state.section || state.choosing) {
    state.section = state.choosing = null;
    state.loop = false;
  } else state.choosing = [];
  sync();
  drawRibbon();
  show(state.current);
};
$("instrument").onchange = () => {
  prefs.instrument = $("instrument").value;
  remember();
  drawRibbon();
  show(state.current);
};
$("chart-open").onclick = openChart;
$("compose-open").onclick = () => {
  reset(state.current);
  openComposer(state.song, state.images);
};
$("new-score").onclick = () => openComposer(emptySong(), []);
$("score-open").onclick = openScore;
$("print").onclick = printSheet;
$("export").onclick = exportSong;
for (const b of all("[data-close]")) b.onclick = () => b.closest("dialog").close();
$("settings-open").onclick = () => {
  const open = $("settings").hidden;
  $("settings").hidden = !open;
  $("settings-open").setAttribute("aria-expanded", open);
};

// 전체 화면: 학생이 볼 것만 남긴다. 재생 단추는 연주 중에 가만히 두면 사라진다.
let idleTimer;
function wake() {
  $("stage").classList.remove("idle");
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => $("stage").classList.add("idle"), 2500);
}
function setFocus(on) {
  $("stage").classList.toggle("focus", on);
  // 전체 화면을 지원하지 않는 기기에서도 설정은 숨긴다
  if (on) document.documentElement.requestFullscreen?.()?.catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
  document.activeElement?.blur();
  wake();
  show(state.current);
}
$("fullscreen").onclick = () => setFocus(true);
$("focus-exit").onclick = () => setFocus(false);
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && $("stage").classList.contains("focus")) setFocus(false);
});
for (const type of ["pointermove", "pointerdown"]) document.addEventListener(type, wake);

// 키보드와 발표용 리모컨: 스페이스 재생/멈춤, 화살표·PageUp/Down 한 음씩
document.addEventListener("keydown", (event) => {
  if ($("stage").hidden || document.querySelector("dialog[open]") || event.target.matches("input, select, summary")) return;
  if (event.key === " ") toggle();
  else if (event.key === "ArrowRight" || event.key === "PageDown") step(1);
  else if (event.key === "ArrowLeft" || event.key === "PageUp") step(-1);
  else return;
  event.preventDefault();
});

$("file").onchange = () => openFile($("file").files[0]);
$("drop").ondragover = (event) => event.preventDefault();
$("drop").ondrop = (event) => {
  event.preventDefault();
  openFile(event.dataTransfer.files[0]);
};

$("mascot").innerHTML = recorderSvg(fingering(71), { color: spell({ midi: 71 }).color, labels: false });
drawHome();
