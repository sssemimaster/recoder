const NAMES = ["도", "도♯", "레", "레♯", "미", "파", "파♯", "솔", "솔♯", "라", "라♯", "시"];
const $ = (id) => document.getElementById(id);
let song = null, ctx = null, timer = null, uiTimers = [], index = 0, nextTime = 0;

const label = (midi) => (midi === null ? "쉼" : NAMES[midi % 12]);

function stop() {
  halt();
  index = 0;
  $("play").textContent = "▶ 재생";
  $("now").textContent = "";
  document.querySelectorAll("#notes .on").forEach((e) => e.classList.remove("on"));
}

function halt() {
  clearInterval(timer);
  uiTimers.forEach(clearTimeout);
  uiTimers = [];
  if (ctx) ctx.close();
  ctx = timer = null;
}

// 리코더와 비슷한 음색: 약한 배음 + 부드러운 시작 + 옅은 떨림
function tone(midi, start, length) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  osc.setPeriodicWave(ctx.createPeriodicWave(
    new Float32Array(5), new Float32Array([0, 1, 0.12, 0.18, 0.04])));
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  lfo.frequency.value = 5;
  depth.gain.value = osc.frequency.value * 0.004;
  lfo.connect(depth).connect(osc.frequency);
  const end = start + length * 0.92;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.25, start + 0.03);
  gain.gain.setValueAtTime(0.25, Math.max(start + 0.03, end - 0.04));
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain).connect(ctx.destination);
  for (const o of [osc, lfo]) { o.start(start); o.stop(end); }
}

function highlight(i) {
  document.querySelectorAll("#notes .on").forEach((e) => e.classList.remove("on"));
  const el = $("notes").children[i];
  if (el) el.classList.add("on");
  $("now").textContent = label(song.notes[i].midi);
}

// 조금씩 미리 예약해서, 재생 중에 빠르기를 바꿔도 바로 반영되게 한다
function schedule() {
  while (index < song.notes.length && nextTime < ctx.currentTime + 0.2) {
    const note = song.notes[index];
    const length = note.beats * 60 / Number($("tempo").value);
    if (note.midi !== null) tone(note.midi + Number($("kind").value), nextTime, length);
    const i = index;
    uiTimers.push(setTimeout(() => highlight(i), (nextTime - ctx.currentTime) * 1000));
    nextTime += length;
    index++;
  }
  if (index >= song.notes.length && ctx.currentTime > nextTime) stop();
}

$("play").onclick = async () => {
  if (!song) return;
  if (ctx) {
    // 일시정지: 지금 울리는 음의 위치를 기억해 두고, 이어 재생할 때 그 음부터 시작한다
    const current = [...$("notes").children].findIndex((e) => e.classList.contains("on"));
    halt();
    index = Math.max(current, 0);
    $("play").textContent = "▶ 계속";
    return;
  }
  ctx = new AudioContext();
  nextTime = ctx.currentTime + 0.1;
  timer = setInterval(schedule, 25);
  $("play").textContent = "⏸ 일시정지";
};

$("stop").onclick = stop;
$("tempo").oninput = () => ($("bpm").textContent = $("tempo").value);

async function choose(entry) {
  stop();
  song = null;
  $("notes").replaceChildren();
  $("message").textContent = entry.error || "";
  if (!entry.file) return;
  song = await (await fetch(entry.file)).json();
  $("tempo").value = song.tempo;
  $("tempo").oninput();
  for (const note of song.notes) {
    const span = document.createElement("span");
    span.textContent = label(note.midi);
    $("notes").append(span);
  }
}

(async () => {
  const songs = await (await fetch("data/songs.json", { cache: "no-store" })).json();
  if (!songs.length) {
    $("message").textContent = "scores 폴더에 악보 PDF를 올려 주세요.";
    return;
  }
  for (const entry of songs) $("song").add(new Option(entry.title));
  $("song").onchange = () => choose(songs[$("song").selectedIndex]);
  choose(songs[0]);
})();
