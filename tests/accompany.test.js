import { test } from "node:test";
import assert from "node:assert/strict";
import { accompaniment, findKey, harmonize } from "../web/accompany.js";
import { BUILT_IN, parseTune } from "../web/songs.js";

const song = (tune, beatsPerBar = 4) => ({ title: "시험", tempo: 90, beatsPerBar, notes: parseTune(tune) });
const chords = (entry) => harmonize(entry).map((c) => c.name).join(" ");

test("조를 알아낸다", () => {
  const key = (id) => findKey(BUILT_IN.find((s) => s.id === id));
  assert.deepEqual(key("airplane"), { tonic: 7, mode: "major" });
  assert.deepEqual(key("star"), { tonic: 0, mode: "major" });
  assert.deepEqual(findKey(song("A4 C5 E5 C5 | D5 B4 G#4 B4 | A4:4")), { tonic: 9, mode: "minor" });
});

test("작은 별의 화음", () => {
  const star = BUILT_IN.find((s) => s.id === "star");
  assert.equal(chords(star).split(" ").slice(0, 8).join(" "), "C C F C F C G C");
});

test("4/4는 낮은 음과 화음을 번갈아, 3/4는 첫 박만 낮은 음", () => {
  const low = (events) => events.map((e) => (e.midis.length === 1 ? "쿵" : "짝")).join("");
  assert.equal(low(accompaniment(song("C5 E5 G5 E5"))), "쿵짝쿵짝");
  assert.equal(low(accompaniment(song("C5 E5 G5 | C5:3", 3))), "쿵짝짝쿵짝짝");
  for (const event of accompaniment(song("C5 E5 G5 E5"))) assert.ok(event.midis.every((m) => m >= 36 && m <= 67));
});

test("못갖춘마디는 반주 없이 시작하고, 쉼표뿐인 구간은 앞 화음을 잇는다", () => {
  const events = accompaniment(song("G4 | C5 E5 G5 E5 | R:4 | C5:4"));
  assert.equal(events[0].beat, 1);
  assert.equal(events.at(-1).beat, 12);
});
