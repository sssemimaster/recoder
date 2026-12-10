// 소리와 박자. 화면은 건드리지 않고 콜백으로만 알린다.
import { createBand } from "./band.js";

// 리코더·박자 소리·반주를 한데 모아 소리가 커져도 깨지지 않게 막는 마지막 관문
export function createMaster(ctx) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -4;
  limiter.knee.value = 3;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  limiter.connect(ctx.destination);
  const melody = ctx.createGain();
  melody.connect(limiter);
  return { input: limiter, melody };
}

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

// 각 음이 곡의 몇 번째 박에서 시작하는지
export function startsOf(notes) {
  let beat = 0;
  return notes.map((n) => (beat += n.beats) - n.beats);
}

// 다른 성부에서 [from, to) 구간에 시작하는 음. held면 from 전에 시작해 아직 울리는 음도 넣는다
export function within(notes, from, to, held = false) {
  const starts = startsOf(notes);
  return notes.flatMap((note, j) => {
    const begin = starts[j];
    if (begin > from - 1e-6 && begin < to - 1e-6) return [{ j, offset: Math.max(0, begin - from), beats: note.beats }];
    if (held && begin < from && begin + note.beats > from + 1e-6) return [{ j, offset: 0, beats: begin + note.beats - from }];
    return [];
  });
}

// 그 박에 울리고 있는 음의 번호(없으면 -1)
export const soundingAt = (notes, beat) => within(notes, beat, beat + 1e-3, true)[0]?.j ?? -1;

let preview = null;

// 리코더와 비슷한 음색: 약한 배음 + 부드러운 시작 + 옅은 떨림
export function tone(ctx, midi, start, length, volume = 0.25, out = ctx.destination) {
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
  gain.gain.linearRampToValueAtTime(volume, start + 0.03);
  gain.gain.setValueAtTime(volume, Math.max(start + 0.03, end - 0.04));
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain).connect(out);
  for (const o of [osc, lfo]) {
    o.start(start);
    o.stop(end);
  }
}

function click(ctx, time, accent, out = ctx.destination) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  gain.gain.setValueAtTime(0.18, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
  osc.connect(gain).connect(out);
  osc.start(time);
  osc.stop(time + 0.06);
}

// 음 들어보기(여러 개면 화음으로)
export function playOne(...midis) {
  preview?.close();
  preview = new AudioContext();
  for (const midi of midis) tone(preview, midi, preview.currentTime + 0.02, 0.7, midis.length > 1 ? 0.18 : 0.25);
}

export function createPlayer({ settings, onNote, onOther, onCount, onEnd }) {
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

  // others: 함께 가는 다른 성부 [{ part, notes }], backing: 반주 [{ kind, beat, beats, midis, velocity }]
  function start(notes, queue, position, beatsPerBar, others = [], backing = []) {
    stop();
    preview?.close();
    preview = null;
    ctx = new AudioContext();
    const master = createMaster(ctx);
    // 수업 중 화면이 꺼지지 않게 한다
    navigator.wakeLock?.request("screen").then((lock) => (ctx ? (wake = lock) : lock.release())).catch(() => {});

    let band = null;
    let time = ctx.currentTime + 0.1;
    let beat = 0;
    let previous = null; // 바로 앞에 예약한 음 번호
    const starts = startsOf(notes);
    const first = settings();
    if (first.countIn) {
      const total = Math.min(6, Math.max(2, Math.round(beatsPerBar)));
      for (let n = 0; n < total; n++) {
        click(ctx, time, n === 0, master.input);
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
        master.melody.gain.value = options.melodyVolume ?? 1;
        if (notes[item.i - 1]?.bar !== note.bar) beat = 0;
        if (options.metronome) {
          for (let k = Math.ceil(beat - 1e-6); k < beat + note.beats - 1e-6; k++) click(ctx, time + (k - beat) * spb, k === 0, master.input);
        }
        const audible = options.sound && !item.mine;
        const volume = options.playOthers && others.length ? 0.18 : 0.25;
        if (note.midi !== null && audible) tone(ctx, note.midi + options.octave, time, note.beats * spb, volume, master.melody);
        const at = position;
        later(time, () => onNote(item.i, item.mine, at));
        const jumped = previous !== item.i - 1;
        previous = item.i;
        for (const other of others) {
          for (const hit of within(other.notes, starts[item.i], starts[item.i] + note.beats, jumped)) {
            const { midi } = other.notes[hit.j];
            const when = time + hit.offset * spb;
            if (midi !== null && audible && options.playOthers) tone(ctx, midi + options.octave, when, hit.beats * spb, volume, master.melody);
            // 첫 음과 같은 순간의 표시는 onNote 뒤에 실행된다
            later(when, () => onOther(other.part, hit.j));
          }
        }
        // 반주는 리코더 소리를 끄거나 내가 불 차례에도 들려준다
        if (options.backing) {
          band ??= createBand(ctx, master.input);
          band.setVolume(options.backingVolume ?? 1);
          for (const event of backing) {
            const offset = event.beat - starts[item.i];
            if (offset < -1e-6 || offset >= note.beats - 1e-6) continue;
            if (!options.drums && ["kick", "snare", "hat"].includes(event.kind)) continue;
            band.play(event, time + offset * spb, spb);
          }
        }
        time += note.beats * spb;
        beat += note.beats;
        position++;
      }
      // 반주의 마지막 화음이 울려 퍼질 시간을 남긴다
      if (position >= queue.length && !settings().loop && ctx.currentTime > time + (settings().backing ? 2.2 : 0)) {
        stop();
        onEnd();
      }
    }, 25);
  }

  return { start, stop, get playing() { return ctx !== null; } };
}
