// 악보 만들기·고치기 화면: 오선 위에서 직접 누르고, 원본 악보를 옆에 두고 본다.
import { buildQueue, createPlayer, playOne } from "./engine.js";
import { BLOCK, BOTTOM, STEP, engrave } from "./engrave.js";
import * as m from "./model.js";
import { spell } from "./notes.js";
import { loadPages, savePages } from "./pages.js";
import { pageImages } from "./score.js";
import { BUILT_IN, cleanSong, partsOf, saveSong, savedSongs } from "./songs.js";

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);
const HINT = "빈 곳을 누르면 음표가 들어가요. 음표를 누르면 골라지고, ▲▼(마우스는 끌기)로 높이를 바꿔요.";

// octave: 소리를 낼 때 더할 값, onHome/onDone: 화면 옮기기
export function createComposer({ octave, onHome, onDone }) {
  let model, id, sel, part, length, high, undone, redone, images, systems, zoom, drag;

  const player = createPlayer({
    settings: () => ({ bpm: model.tempo, countIn: false, metronome: false, sound: true, loop: false, octave: octave(), playOthers: true }),
    onNote: (i) => light(0, playing.notes[i]),
    onOther: (p, j) => light(p, playing.more[p - 1][j]),
    onCount: () => {},
    onEnd: () => stop(),
  });
  let playing = null;

  function light(p, note) {
    for (const el of all(`#c-sheet [data-key^="${p}-"].playing`)) el.classList.remove("playing");
    if (!note?.at) return;
    const el = document.querySelector(`#c-sheet [data-key="${note.at.p}-${note.at.b}-${note.at.i}"]`);
    el?.classList.add("playing");
    if (p === 0) el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function stop() {
    player.stop();
    for (const el of all("#c-sheet .playing")) el.classList.remove("playing");
    $("c-play").textContent = "▶ 들어 보기";
  }

  function play(fromBar = 0) {
    if (player.playing) return stop();
    playing = m.fromBars(model);
    const from = Math.max(0, playing.notes.findIndex((n) => n.bar >= fromBar));
    const others = (playing.more ?? []).map((notes, k) => ({ part: k + 1, notes }));
    $("c-play").textContent = "■ 멈춤";
    player.start(playing.notes, buildQueue(playing.notes, { from }), 0, model.beatsPerBar, others);
  }

  const hear = (note) => note?.midi != null && playOne(note.midi + octave());
  const say = (text = HINT) => ($("c-hint").textContent = text);
  const picked = () => sel && m.noteAt(model, sel);
  // 음표(쉼표 말고)를 고른 상태인지
  const pickedNote = () => (picked()?.midi != null ? picked() : null);

  function song() {
    return cleanSong({ id, title: model.title.trim() || "새 악보", tempo: model.tempo, beatsPerBar: model.beatsPerBar, time: model.time, ...m.fromBars(model) });
  }

  function save() {
    // 연습곡을 고치면 우리 반 악보에 사본으로 남긴다
    if (BUILT_IN.some((s) => s.id === id)) {
      id = `my-${Date.now()}`;
      model.title = `${model.title} (고친 것)`;
      $("c-title").value = model.title;
    }
    const entry = song();
    const sounding = partsOf(entry).some((notes) => notes.some((n) => n.midi !== null));
    if (!sounding && !savedSongs().some((s) => s.id === id)) return;
    if (!saveSong(entry)) say("이 브라우저에는 저장할 수 없어요.");
    else if (images.length) savePages(id, images);
  }

  const snapshot = () => JSON.stringify({ model, sel });
  function restore(from, to) {
    if (!from.length) return;
    stop();
    to.push(snapshot());
    ({ model, sel } = JSON.parse(from.pop()));
    save();
    draw();
  }

  // 모델을 바꾸는 모든 일은 여기를 거친다(되돌리기·저장·다시 그리기)
  function change(action) {
    stop();
    const before = snapshot();
    say();
    if (action() === false) return;
    undone.push(before);
    if (undone.length > 200) undone.shift();
    redone = [];
    save();
    draw();
  }

  function select(at, sound = true) {
    sel = at;
    if (at) {
      part = at.p;
      const note = picked();
      if (note.midi !== null) {
        length = note.beats;
        high = note.midi >= 72;
        if (sound) hear(note);
      }
    }
    draw();
  }

  // 음을 넣은 뒤에는 이어서 쓸 수 있게 다음 쉼표로 옮긴다
  function enter(at, note) {
    m.insertNote(model, at, note);
    hear(note);
    if (at.b === model.parts[0].length - 1 && m.total(model.parts[at.p][at.b]) >= model.beatsPerBar && !m.nextPosition(model, at)) m.insertBar(model, at.b + 1);
    const next = m.nextPosition(model, at);
    sel = next && m.noteAt(model, next).midi === null ? next : null;
    part = at.p;
  }

  // 계이름 단추: 고른 음표는 높이를 바꾸고, 쉼표 자리에는 새 음을 넣는다
  function pressStep(step) {
    change(() => {
      const midi = m.midiOf((high ? 35 : 28) + step);
      const note = pickedNote();
      if (note) {
        m.setPitch(note, midi);
        hear(note);
        return;
      }
      let at = sel;
      if (!at) {
        for (const [b, bar] of model.parts[part].entries()) {
          const i = bar.findIndex((n) => n.midi === null);
          if (i >= 0) {
            at = { p: part, b, i };
            break;
          }
        }
      }
      if (!at) {
        m.insertBar(model, model.parts[0].length);
        at = { p: part, b: model.parts[0].length - 1, i: 0 };
      }
      enter(at, { midi, beats: length });
    });
  }

  function move(steps) {
    const note = pickedNote();
    if (!note) return say("먼저 바꿀 음표를 누르세요.");
    change(() => {
      m.setPitch(note, m.midiOf(spell(note).diatonic + steps));
      high = note.midi >= 72;
      hear(note);
    });
  }

  function remove() {
    if (!sel) return say("먼저 지울 음표를 누르세요.");
    change(() => {
      m.removeNote(model, sel);
      sel = { ...sel, i: Math.min(sel.i, model.parts[sel.p][sel.b].length - 1) };
    });
  }

  function sync() {
    for (const b of all("[data-length]")) b.setAttribute("aria-pressed", Number(b.dataset.length) === length);
    const note = pickedNote();
    const spelled = note && spell(note);
    for (const b of all("[data-step]")) b.setAttribute("aria-pressed", spelled?.step === Number(b.dataset.step));
    for (const b of all("[data-alter]")) b.setAttribute("aria-pressed", spelled?.sign === (b.dataset.alter === "1" ? "♯" : "♭"));
    $("c-high").setAttribute("aria-pressed", high);
    $("c-tie").setAttribute("aria-pressed", Boolean(note?.tie));
    $("c-undo").disabled = !undone.length;
    $("c-redo").disabled = !redone.length;
    $("c-part-remove").disabled = model.parts.length < 2;
    $("c-part-add").disabled = model.parts.length >= 4;
    $("c-time").value = model.time;
    if (document.activeElement !== $("c-tempo")) $("c-tempo").value = model.tempo;
  }

  function draw() {
    const sheet = $("c-sheet");
    const top = sheet.scrollTop;
    systems = engrave(model, Math.max(300, sheet.clientWidth - 24));
    sheet.innerHTML = systems.map((s) => s.svg).join("");
    sheet.scrollTop = top;
    if (sel) sheet.querySelector(`[data-key="${sel.p}-${sel.b}-${sel.i}"]`)?.classList.add("sel");
    sync();
  }

  // 누른 곳 → 성부, 마디, 음 번호, 높이
  function locate(event) {
    const svg = event.target.closest("svg");
    if (!svg) return null;
    const system = systems[[...$("c-sheet").children].indexOf(svg)];
    const box = svg.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const bar = system.bars.find((b) => x >= b.x0 && x < b.x1);
    if (!bar) return null;
    const p = Math.min(model.parts.length - 1, Math.max(0, Math.floor(y / BLOCK)));
    const xs = bar.notes[p];
    const inside = y - p * BLOCK;
    const diatonic = Math.min(45, Math.max(26, 30 + Math.round((BOTTOM - inside) / STEP)));
    let hit = -1;
    xs.forEach((nx, i) => {
      if (Math.abs(nx - x) < 15 && (hit < 0 || Math.abs(nx - x) < Math.abs(xs[hit] - x))) hit = i;
    });
    const before = xs.filter((nx) => nx < x).length;
    return { p, b: bar.b, hit, before, diatonic, inside, x, xs };
  }

  function click(event) {
    if (drag?.moved) return (drag = null);
    const spot = locate(event);
    if (!spot) return;
    const { p, b, hit, before, diatonic, inside } = spot;
    const bar = model.parts[p][b];
    const note = bar[hit];
    if (note?.midi != null) {
      const same = sel && sel.p === p && sel.b === b && sel.i === hit;
      return select(same ? null : { p, b, i: hit });
    }
    // 쉼표 그림을 정확히 누르면 쉼표를 고르고, 그 밖에는 그 높이에 음을 넣는다
    if (note && Math.abs(inside - (BOTTOM - 4 * STEP)) < 11) return select({ p, b, i: hit });
    let i = note ? hit : before;
    // 쉼표 뒤의 넓은 빈 곳도 그 쉼표 자리다
    if (!note && bar[i - 1]?.midi === null) i -= 1;
    // 온쉼표만 있는 마디는 어디를 눌러도 첫 박에 넣는다
    if (bar.length === 1 && bar[0].midi === null) i = 0;
    // 꽉 찬 마디에 실수로 음이 늘어나지 않게 한다
    if (bar[i]?.midi !== null && m.total(bar) >= model.beatsPerBar - 1e-3) return say("이 마디는 꽉 찼어요. 음표를 지우거나 길이를 줄인 뒤 넣어 주세요.");
    change(() => enter({ p, b, i }, { midi: m.midiOf(diatonic), beats: length }));
  }

  function press(event) {
    drag = null;
    if (event.pointerType === "touch" || event.button !== 0) return; // 손가락은 화면 넘기기
    const spot = locate(event);
    const note = spot && model.parts[spot.p][spot.b][spot.hit];
    if (note?.midi == null) return;
    const at = { p: spot.p, b: spot.b, i: spot.hit };
    drag = { at, y: event.clientY, diatonic: spell(note).diatonic, before: snapshot(), moved: false };
  }

  function dragTo(event) {
    if (!drag || !(event.buttons & 1)) return;
    const diatonic = Math.min(45, Math.max(26, drag.diatonic + Math.round((drag.y - event.clientY) / STEP)));
    const note = m.noteAt(model, drag.at);
    if (diatonic === spell(note).diatonic) return;
    if (!drag.moved) {
      stop();
      undone.push(drag.before);
      redone = [];
      drag.moved = true;
    }
    m.setPitch(note, m.midiOf(diatonic));
    sel = drag.at;
    high = note.midi >= 72;
    hear(note);
    save();
    draw();
  }

  function showSource(on) {
    $("c-source").hidden = !on;
    $("c-original").setAttribute("aria-pressed", on);
    draw();
  }

  let urls = [];
  function drawSource() {
    urls.forEach(URL.revokeObjectURL);
    urls = images.map((blob) => URL.createObjectURL(blob));
    $("c-pages").replaceChildren(
      ...urls.map((src, i) => Object.assign(document.createElement("img"), { src, alt: `원본 악보 ${i + 1}쪽` })),
    );
    if (!urls.length) $("c-pages").textContent = "보고 만들 악보가 있으면 '악보 사진·PDF 열기'를 누르세요.";
    $("c-pages").style.setProperty("--zoom", zoom);
  }

  /* ---------- 연결 ---------- */

  $("c-sheet").addEventListener("click", click);
  $("c-sheet").addEventListener("pointerdown", press);
  window.addEventListener("pointermove", dragTo);
  for (const b of all("[data-step]")) b.onclick = () => pressStep(Number(b.dataset.step));
  for (const b of all("[data-length]")) {
    b.onclick = () => {
      length = Number(b.dataset.length);
      if (pickedNote()) change(() => m.setLength(model, sel, length));
      else sync();
    };
  }
  for (const b of all("[data-alter]")) {
    b.onclick = () => {
      const note = pickedNote();
      if (!note) return say("먼저 바꿀 음표를 누르세요.");
      change(() => {
        if (!m.toggleAlter(note, Number(b.dataset.alter))) return say("이 음에는 붙일 수 없어요."), false;
        hear(note);
      });
    };
  }
  $("c-high").onclick = () => {
    const note = pickedNote();
    high = !high;
    if (note) change(() => (m.setPitch(note, note.midi + (high ? 12 : -12), note.flat), hear(note)));
    else sync();
  };
  $("c-up").onclick = () => move(1);
  $("c-down").onclick = () => move(-1);
  $("c-rest").onclick = () => {
    if (!picked()) return say("쉼표로 바꿀 음표를 누르세요.");
    change(() => {
      const { beats } = picked();
      model.parts[sel.p][sel.b][sel.i] = { midi: null, beats: pickedNote() ? beats : length };
    });
  };
  $("c-tie").onclick = () => {
    if (!sel) return say("붙임줄을 시작할 음표를 누르세요.");
    change(() => m.toggleTie(model, sel) || (say("붙임줄은 바로 뒤에 같은 높이의 음이 있어야 해요."), false));
  };
  $("c-delete").onclick = remove;
  $("c-undo").onclick = () => restore(undone, redone);
  $("c-redo").onclick = () => restore(redone, undone);
  $("c-bar-add").onclick = () =>
    change(() => {
      const b = sel ? sel.b + 1 : model.parts[0].length;
      m.insertBar(model, b);
      sel = { p: part, b, i: 0 };
    });
  $("c-bar-remove").onclick = () => {
    if (!sel) return say("지울 마디의 음표를 누르세요.");
    change(() => {
      if (model.parts[0].length < 2) return false;
      m.removeBar(model, sel.b);
      sel = null;
    });
  };
  $("c-part-add").onclick = () =>
    change(() => {
      m.addPart(model);
      part = model.parts.length - 1;
      sel = { p: part, b: 0, i: 0 };
    });
  $("c-part-remove").onclick = () => {
    const p = sel ? sel.p : model.parts.length - 1;
    if (!confirm(`${p + 1}성부를 지울까요?`)) return;
    change(() => {
      model.parts.splice(p, 1);
      sel = null;
      part = 0;
    });
  };
  $("c-octave-up").onclick = () => change(() => m.shiftOctave(model, 12));
  $("c-octave-down").onclick = () => change(() => m.shiftOctave(model, -12));
  $("c-title").oninput = () => {
    model.title = $("c-title").value;
    save();
  };
  $("c-time").onchange = () => change(() => m.setMeter(model, $("c-time").value));
  $("c-tempo").onchange = () => {
    change(() => void (model.tempo = Math.min(200, Math.max(40, Number($("c-tempo").value) || 90))));
    $("c-tempo").value = model.tempo;
  };
  $("c-play").onclick = () => play(0);
  $("c-play-here").onclick = () => (stop(), play(sel?.b ?? 0));
  $("c-original").onclick = () => showSource($("c-source").hidden);
  $("c-zoom-in").onclick = () => $("c-pages").style.setProperty("--zoom", (zoom = Math.min(3, zoom + 0.25)));
  $("c-zoom-out").onclick = () => $("c-pages").style.setProperty("--zoom", (zoom = Math.max(0.5, zoom - 0.25)));
  $("c-file").onchange = async () => {
    const file = $("c-file").files[0];
    if (!file) return;
    $("c-pages").textContent = "여는 중이에요.";
    try {
      images = await pageImages(file);
      save();
    } catch (error) {
      console.error(error);
      say("이 파일은 열지 못했어요.");
    }
    drawSource();
    $("c-file").value = "";
  };
  $("c-home").onclick = () => {
    stop();
    onHome();
  };
  $("c-done").onclick = () => {
    stop();
    const entry = song();
    if (!partsOf(entry).some((notes) => notes.some((n) => n.midi !== null))) return say("음표를 하나 이상 넣어 주세요.");
    save();
    onDone(entry, images);
  };

  document.addEventListener("keydown", (event) => {
    if ($("composer").hidden || event.target.matches("input, select")) return;
    const command = event.ctrlKey || event.metaKey;
    const step = "CDEFGAB".indexOf(event.code.replace("Key", ""));
    if (command && event.code === "KeyZ") restore(event.shiftKey ? redone : undone, event.shiftKey ? undone : redone);
    else if (command && event.code === "KeyY") restore(redone, undone);
    else if (command) return;
    else if (event.code.startsWith("Key") && step >= 0) pressStep(step);
    else if (event.key === "ArrowUp") move(event.shiftKey ? 7 : 1);
    else if (event.key === "ArrowDown") move(event.shiftKey ? -7 : -1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const at = sel && (event.key === "ArrowLeft" ? m.previousPosition : m.nextPosition)(model, sel);
      select(at || sel || { p: part, b: 0, i: 0 });
    } else if (event.key === "Delete" || event.key === "Backspace") remove();
    else if (event.key === "Escape") select(null);
    else if (event.key === " ") play(0);
    else return;
    event.preventDefault();
  });

  let width = 0;
  new ResizeObserver(() => {
    const now = $("c-sheet").clientWidth;
    if (!$("composer").hidden && model && now !== width) {
      width = now;
      draw();
    }
  }).observe($("c-sheet"));

  return {
    stop,
    async open(entry, pages = []) {
      model = m.toBars(entry);
      id = entry.id ?? `my-${Date.now()}`;
      images = pages;
      [part, length, high, undone, redone, zoom] = [0, 1, false, [], [], 1];
      sel = entry.id ? null : { p: 0, b: 0, i: 0 };
      $("composer").hidden = false;
      $("c-title").value = model.title;
      say();
      showSource(images.length > 0 && innerWidth > 900);
      drawSource();
      await document.fonts.load('40px "Noto Music"', "\u{1D11E}\u{1D13D}");
      draw();
      if (!images.length && entry.id) {
        const stored = await loadPages(entry.id);
        if (stored.length && id === entry.id) {
          images = stored;
          drawSource();
          showSource(innerWidth > 900);
        }
      }
    },
  };
}
