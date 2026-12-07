// 소리와 박자. 화면은 건드리지 않고 콜백으로만 알린다.

// 재생 순서를 만든다. 따라 부르기는 두 마디를 들려준 뒤 같은 두 마디를 소리 없이 반복한다.
export function buildQueue(notes, { from = 0, to = notes.length - 1, echo = false } = {}) {
  const range = [];
  for (let i = from; i <= to; i++) range.push(i);
  if (!echo) return range.map((i) => ({ i, mine: false }));
  const phrases = [];
  let bars = new Set();
  for (const i of range) {
    if (!phrases.length || (!bars.has(notes[i].bar) && bars.size === 2)) {
      phrases.push([]);
      bars = new Set();
    }
    bars.add(notes[i].bar);
    phrases.at(-1).push(i);
  }
  return phrases.flatMap((p) => [...p.map((i) => ({ i, mine: false })), ...p.map((i) => ({ i, mine: true }))]);
}

let preview = null;

// 리코더와 비슷한 음색: 약한 배음 + 부드러운 시작 + 옅은 떨림
function tone(ctx, midi, start, length) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.12, 0.18, 0.04])));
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
  for (const o of [osc, lfo]) {
    o.start(start);
    o.stop(end);
  }
}

function click(ctx, time, accent) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  gain.gain.setValueAtTime(0.18, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.06);
}

// 음 하나 들어보기
export function playOne(midi) {
  preview?.close();
  preview = new AudioContext();
  tone(preview, midi, preview.currentTime + 0.02, 0.7);
}

export function createPlayer({ settings, onNote, onCount, onEnd }) {
  let ctx = null, timer = null, timeouts = [], wake = null;

  const later = (time, fn) => timeouts.push(setTimeout(fn, Math.max(0, (time - ctx.currentTime) * 1000)));

  function stop() {
    clearInterval(timer);
    timeouts.forEach(clearTimeout);
    timeouts = [];
    ctx?.close();
    ctx = null;
    wake?.release().catch(() => {});
    wake = null;
  }

  function start(notes, queue, position, beatsPerBar) {
    stop();
    preview?.close();
    preview = null;
    ctx = new AudioContext();
    // 수업 중 화면이 꺼지지 않게 한다
    navigator.wakeLock?.request("screen").then((lock) => (ctx ? (wake = lock) : lock.release())).catch(() => {});

    let time = ctx.currentTime + 0.1;
    let beat = 0;
    const first = settings();
    if (first.countIn) {
      const total = Math.min(6, Math.max(2, Math.round(beatsPerBar)));
      for (let n = 0; n < total; n++) {
        click(ctx, time, n === 0);
        later(time, () => onCount(n + 1));
        time += 60 / first.bpm;
      }
    }

    timer = setInterval(() => {
      while (time < ctx.currentTime + 0.2) {
        const options = settings(); // 재생 중에 바꾼 설정도 바로 반영
        if (position >= queue.length) {
          if (!options.loop) break;
          position = 0;
        }
        const item = queue[position];
        const note = notes[item.i];
        const spb = 60 / options.bpm;
        if (notes[item.i - 1]?.bar !== note.bar) beat = 0;
        if (options.metronome) {
          for (let k = Math.ceil(beat - 1e-6); k < beat + note.beats - 1e-6; k++) click(ctx, time + (k - beat) * spb, k === 0);
        }
        if (note.midi !== null && options.sound && !item.mine) tone(ctx, note.midi + options.octave, time, note.beats * spb);
        const at = position;
        later(time, () => onNote(item.i, item.mine, at));
        time += note.beats * spb;
        beat += note.beats;
        position++;
      }
      if (position >= queue.length && !settings().loop && ctx.currentTime > time) {
        stop();
        onEnd();
      }
    }, 25);
  }

  return { start, stop, get playing() { return ctx !== null; } };
}
