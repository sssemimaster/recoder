import { test } from "node:test";
import assert from "node:assert/strict";
import * as m from "../web/model.js";
import { BUILT_IN, parseTune } from "../web/songs.js";

const song = (...tunes) => {
  const [notes, ...more] = tunes.map(parseTune);
  return { title: "시험", tempo: 90, beatsPerBar: 4, notes, ...(more.length ? { more } : {}) };
};
const plain = (notes) => notes.map(({ midi, beats, bar }) => [midi, beats, bar]);
const shape = (bar) => bar.map((n) => [n.midi, n.beats]);

test("편집 모델로 바꿨다가 되돌려도 연습곡이 그대로다", () => {
  for (const tune of BUILT_IN) {
    const back = m.fromBars(m.toBars(tune));
    assert.deepEqual(plain(back.notes), plain(tune.notes), tune.title);
  }
});

test("마디를 넘는 긴 음은 붙임줄로 나눴다가 다시 합친다", () => {
  const source = { title: "붙임", tempo: 90, beatsPerBar: 4, notes: [{ midi: 72, beats: 2, bar: 0 }, { midi: 74, beats: 4, bar: 0 }, { midi: 76, beats: 2, bar: 1 }] };
  const model = m.toBars(source);
  assert.deepEqual(shape(model.parts[0][0]), [[72, 2], [74, 2]]);
  assert.equal(model.parts[0][0][1].tie, true);
  assert.deepEqual(plain(m.fromBars(model).notes), plain(source.notes));
});

test("빈 마디의 쉼표에 음을 넣으면 남은 박은 쉼표다", () => {
  const model = m.toBars(m.emptySong());
  m.insertNote(model, { p: 0, b: 0, i: 0 }, { midi: 72, beats: 1 });
  assert.deepEqual(shape(model.parts[0][0]), [[72, 1], [null, 3]]);
  m.insertNote(model, { p: 0, b: 0, i: 1 }, { midi: 74, beats: 2 });
  assert.deepEqual(shape(model.parts[0][0]), [[72, 1], [74, 2], [null, 1]]);
});

test("길이를 줄이면 쉼표가 생기고, 늘리면 뒤 쉼표를 먹는다", () => {
  const model = m.toBars(song("C5 D5 E5 F5"));
  m.setLength(model, { p: 0, b: 0, i: 0 }, 0.5);
  assert.deepEqual(shape(model.parts[0][0]).slice(0, 2), [[72, 0.5], [null, 0.5]]);
  m.setLength(model, { p: 0, b: 0, i: 0 }, 1);
  assert.deepEqual(shape(model.parts[0][0]), [[72, 1], [74, 1], [76, 1], [77, 1]]);
});

test("지우면 쉼표가 되고, 넘치는 마디에서는 음이 빠진다", () => {
  const model = m.toBars(song("C5 D5 E5 F5"));
  m.removeNote(model, { p: 0, b: 0, i: 1 });
  assert.deepEqual(shape(model.parts[0][0])[1], [null, 1]);
  const over = m.toBars(song("C5 D5 E5 F5 G5"));
  m.removeNote(over, { p: 0, b: 0, i: 4 });
  assert.equal(m.total(over.parts[0][0]), 4);
});

test("여러 성부는 저장할 때 마디 길이를 맞추고, 끝의 빈 마디는 버린다", () => {
  const model = m.toBars(song("C5:4 | D5:4", "A4:4 | B4:4"));
  m.removeNote(model, { p: 1, b: 0, i: 0 });
  m.removeNote(model, { p: 1, b: 0, i: 0 }); // 쉼표까지 지우면 빈 마디 대신 온쉼표
  m.setLength(model, { p: 1, b: 1, i: 0 }, 2);
  model.parts[1][1].splice(1); // 두 박 모자란 마디
  m.insertBar(model, 2);
  const { notes, more } = m.fromBars(model);
  assert.deepEqual(plain(notes), [[72, 4, 0], [74, 4, 1]]);
  assert.deepEqual(plain(more[0]), [[null, 4, 0], [71, 2, 1], [null, 2, 1]]);
});

test("반음 기호, 붙임줄, 박자 바꾸기", () => {
  const note = { midi: 74, beats: 1 };
  m.toggleAlter(note, 1);
  assert.equal(note.midi, 75);
  m.toggleAlter(note, -1);
  assert.deepEqual([note.midi, note.flat], [73, true]);
  m.toggleAlter(note, -1);
  assert.deepEqual([note.midi, note.flat], [74, undefined]);
  assert.equal(m.toggleAlter({ midi: 76, beats: 1 }, 1), false);

  const model = m.toBars(song("C5:4 | C5 D5 E5:2"));
  assert.equal(m.toggleTie(model, { p: 0, b: 0, i: 0 }), true);
  assert.equal(m.toggleTie(model, { p: 0, b: 1, i: 0 }), false);
  assert.equal(m.fromBars(model).notes[0].beats, 5);

  const empty = m.toBars(m.emptySong());
  m.setMeter(empty, "3/4");
  assert.deepEqual([empty.beatsPerBar, empty.parts[0][0][0].beats], [3, 3]);
  assert.equal(m.midiOf(28), 60);
  assert.equal(m.midiOf(38), 77);
});
