// 반주 악기들: 피아노, 베이스, 현악, 드럼.
// 피아노·베이스·현악은 실제 악기를 녹음한 소리(soundfont 폴더)를 쓰고, 아직 받지 못했을 때는 합성음으로 대신한다.
// 드럼은 합성음이다. 반주는 리코더(소프라노는 약 500Hz 이상)와 겹치지 않게 낮은 음역을 맡는다.

const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);
const wave = (ctx, partials) => ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]));
// 녹음된 소리의 크기를 맞추는 값(합성음과 비슷한 크기가 되게)
const LEVEL = { piano: 3.2, bass: 2.6, strings: 2.4 };
const PIANO = [1, 0.5, 0.28, 0.16, 0.1, 0.06, 0.04, 0.02];
const BASS = [1, 0.7, 0.4, 0.22, 0.1];

// 악기별 소리 파일의 음역(MIDI 번호). 파일 이름이 음 번호다
const SETS = { piano: [43, 79], bass: [28, 55], strings: [43, 76] };
const samples = new Map(); // 악기 → Map(음 번호 → AudioBuffer)
let loading = null;

export const samplesReady = () => SETS && [...Object.keys(SETS)].every((set) => samples.get(set)?.size > 0);

// 반주를 처음 켤 때 한 번 받아 둔다(약 2MB). 실패하면 합성음으로 연주한다
export function loadSamples(base = new URL("soundfont/", document.baseURI).href) {
  loading ??= (async () => {
    const decoder = new OfflineAudioContext(2, 1, 44100);
    const jobs = Object.entries(SETS).flatMap(([set, [low, high]]) =>
      Array.from({ length: high - low + 1 }, (_, k) => low + k).map(async (midi) => {
        const response = await fetch(`${base}${set}/${midi}.mp3`);
        if (!response.ok) throw new Error(`${set}/${midi}`);
        const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
        if (!samples.has(set)) samples.set(set, new Map());
        samples.get(set).set(midi, buffer);
      }),
    );
    await Promise.allSettled(jobs);
    return samplesReady();
  })();
  return loading;
}

// 울림(리버브)용 잔향: 감쇠하는 잡음
function room(ctx, seconds = 1.7) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 1;
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed / 2147483647) * 2 - 1) * Math.exp((-3.4 * i) / length) * (1 - Math.exp((-i / ctx.sampleRate) * 90));
    }
  }
  return buffer;
}

function noise(ctx) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647) * 2 - 1;
  }
  return buffer;
}

export function createBand(ctx, destination = ctx.destination) {
  const input = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  const verb = ctx.createConvolver();
  const wet = ctx.createGain();
  compressor.threshold.value = -16;
  compressor.knee.value = 12;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.2;
  verb.buffer = room(ctx);
  wet.gain.value = 0.2;
  input.connect(compressor);
  input.connect(verb).connect(wet).connect(compressor);
  compressor.connect(destination);
  const hiss = noise(ctx);
  const waves = { piano: wave(ctx, PIANO), bass: wave(ctx, BASS) };

  // 소리 하나를 start에 시작해 end에 닫는 공통 틀
  function voice(osc, filter, start, end, peak, attack, decay) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    if (decay) gain.gain.setTargetAtTime(peak * 0.12, start + attack, decay);
    gain.gain.setTargetAtTime(0, end, 0.06);
    osc.connect(filter).connect(gain).connect(input);
    osc.start(start);
    osc.stop(end + 0.5);
  }

  function synthPiano(midi, start, length, velocity) {
    const f = frequency(midi);
    const end = start + Math.max(0.12, length);
    const ring = Math.max(0.35, 2.4 - (midi - 36) / 28); // 낮은 음일수록 오래 울린다
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(7000, f * (3 + velocity * 9)), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(f * 1.6, 500), start + 0.7);
    for (const detune of [-5, 5]) {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(waves.piano);
      osc.frequency.value = f;
      osc.detune.value = detune;
      voice(osc, filter, start, end, velocity * 0.1, 0.004, ring / 3.2);
    }
    // 건반을 치는 순간의 '톡' 소리
    const knock = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    knock.buffer = hiss;
    band.type = "bandpass";
    band.frequency.value = Math.min(4000, f * 3);
    band.Q.value = 1.2;
    gain.gain.setValueAtTime(velocity * 0.06, start);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.03);
    knock.connect(band).connect(gain).connect(input);
    knock.start(start);
    knock.stop(start + 0.05);
  }

  function synthBass(midi, start, length, velocity) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    osc.setPeriodicWave(waves.bass);
    osc.frequency.value = frequency(midi);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1100, start);
    filter.frequency.exponentialRampToValueAtTime(400, start + 0.25);
    voice(osc, filter, start, start + Math.max(0.1, length * 0.92), velocity * 0.2, 0.008, 0.9);
  }

  // 현악기처럼 서서히 커지는 길게 끄는 소리
  function synthPad(midi, start, length, velocity) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = Math.min(2200, frequency(midi) * 4);
    const end = start + length;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(velocity * 0.035, start + 0.22);
    gain.gain.setTargetAtTime(0, end, 0.18);
    filter.connect(gain).connect(input);
    for (const detune of [-9, 9]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = frequency(midi);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(start);
      osc.stop(end + 1.2);
    }
  }

  // 녹음된 소리를 가장 가까운 음에서 가져와 높낮이만 맞춘다
  function played(set, midi, start, length, { velocity, attack, release, pan = 0, ring = 1 }) {
    const [low, high] = SETS[set];
    const near = Math.min(high, Math.max(low, midi));
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    source.buffer = samples.get(set).get(near);
    source.playbackRate.value = 2 ** ((midi - near) / 12);
    const end = start + Math.max(0.1, length) * ring;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(velocity, start + attack);
    gain.gain.setTargetAtTime(0, end, release);
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(input);
    source.start(start);
    source.stop(end + release * 6);
  }

  const real = () => samplesReady();
  const piano = (midi, start, length, velocity) =>
    real()
      ? played("piano", midi, start, length, { velocity: velocity * LEVEL.piano, attack: 0.003, release: 0.12, pan: -0.12, ring: 1.5 })
      : synthPiano(midi, start, length, velocity);
  const bass = (midi, start, length, velocity) =>
    real()
      ? played("bass", midi, start, length, { velocity: velocity * LEVEL.bass, attack: 0.004, release: 0.1 })
      : synthBass(midi, start, length, velocity);
  const strings = (midi, start, length, velocity) =>
    real()
      ? played("strings", midi, start, length, { velocity: velocity * LEVEL.strings, attack: 0.14, release: 0.35, pan: Math.max(-0.4, Math.min(0.4, (midi - 60) / 14)) })
      : synthPad(midi, start, length, velocity);

  function drum(kind, start, velocity) {
    if (kind === "crash") {
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      source.buffer = hiss;
      source.loop = true;
      filter.type = "highpass";
      filter.frequency.value = 4800;
      gain.gain.setValueAtTime(velocity * 0.11, start);
      gain.gain.setTargetAtTime(0, start + 0.03, 0.35);
      source.connect(filter).connect(gain).connect(input);
      source.start(start);
      source.stop(start + 2);
      return;
    }
    if (kind === "kick") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(140, start);
      osc.frequency.exponentialRampToValueAtTime(48, start + 0.12);
      gain.gain.setValueAtTime(velocity * 0.32, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain).connect(input);
      osc.start(start);
      osc.stop(start + 0.25);
      return;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = hiss;
    filter.type = "highpass";
    const snare = kind === "snare";
    filter.frequency.value = snare ? 1800 : 7500;
    const length = snare ? 0.14 : 0.04;
    gain.gain.setValueAtTime(velocity * (snare ? 0.14 : 0.06), start);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + length);
    source.connect(filter).connect(gain).connect(input);
    source.start(start);
    source.stop(start + length + 0.02);
    if (snare) {
      const body = ctx.createOscillator();
      const tone = ctx.createGain();
      body.frequency.value = 190;
      tone.gain.setValueAtTime(velocity * 0.12, start);
      tone.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      body.connect(tone).connect(input);
      body.start(start);
      body.stop(start + 0.1);
    }
  }

  return {
    // 1.0이 기본 크기. 리코더와 합쳐도 소리가 깨지지 않게 여유를 둔다
    setVolume: (volume) => (input.gain.value = volume * 0.8),
    // event: { kind, midis, beats, velocity }
    play({ kind, midis = [], beats, velocity }, when, spb) {
      const length = beats * spb;
      // 기계적으로 들리지 않게 시작을 아주 조금씩 다르게 한다
      const late = (kind === "piano" || kind === "bass" ? 0.012 : 0) * ((Math.sin(when * 91.7) + 1) / 2);
      if (kind === "piano") midis.forEach((midi, k) => piano(midi, when + late + k * 0.012, length, velocity));
      else if (kind === "bass") bass(midis[0], when + late, length, velocity);
      else if (kind === "pad") for (const midi of midis) strings(midi, when, length, velocity);
      else drum(kind, when, velocity);
    },
  };
}
