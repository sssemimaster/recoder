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

test("작은 별의 화음: 딸림화음은 7화음", () => {
  const star = BUILT_IN.find((s) => s.id === "star");
  assert.equal(chords(star).split(" ").slice(0, 8).join(" "), "C C F C F C G7 C");
});

const kinds = (events) => events.reduce((count, e) => ({ ...count, [e.kind]: (count[e.kind] ?? 0) + 1 }), {});
const at = (events, kind) => [...new Set(events.filter((e) => e.kind === kind).map((e) => e.beat))];

test("동요풍 4/4: 1·3박 베이스, 2·4박 피아노, 킥은 1·3박, 스네어는 2·4박", () => {
  const events = accompaniment(song("C5 E5 G5 E5 | C5 E5 G5 E5 | C5:4"), { style: "pop" });
  assert.deepEqual(at(events, "bass").slice(0, 4), [0, 2, 4, 6]);
  assert.deepEqual(at(events, "kick").slice(0, 3), [0, 2, 4]);
  assert.deepEqual(at(events, "snare").slice(0, 2), [1, 3]);
  assert.deepEqual(at(events, "piano").filter((b) => Number.isInteger(b)).slice(0, 2), [1, 3]);
  assert.ok(kinds(events).pad > 0 && kinds(events).hat > 0);
});

test("행진곡풍은 박마다 베이스, 잔잔하게는 8분음표 아르페지오", () => {
  const tune = "C5 E5 G5 E5 | C5 E5 G5 E5 | C5:4";
  assert.deepEqual(at(accompaniment(song(tune), { style: "march" }), "bass").slice(0, 4), [0, 1, 2, 3]);
  const ballad = accompaniment(song(tune), { style: "ballad" });
  assert.deepEqual(at(ballad, "piano").slice(0, 4), [0, 0.5, 1, 1.5]);
  assert.equal(kinds(ballad).snare, undefined);
});

test("3/4는 왈츠, 6/8은 흐르는 아르페지오", () => {
  const waltz = accompaniment(song("C5 E5 G5 | C5 E5 G5 | C5:3", 3));
  assert.deepEqual(at(waltz, "bass").slice(0, 2), [0, 3]);
  assert.deepEqual(at(waltz, "piano").slice(0, 2), [1, 2]);
  const six = accompaniment({ ...song("C5 E5 G5 | C5 E5 G5 | C5:3", 3), time: "6/8" });
  assert.deepEqual(at(six, "piano").slice(0, 3), [0, 0.5, 1]);
});

test("음역: 베이스는 낮게, 피아노·패드는 가운데 음역", () => {
  for (const tune of BUILT_IN) {
    for (const e of accompaniment(tune)) {
      if (e.kind === "bass") assert.ok(e.midis[0] >= 36 && e.midis[0] <= 59, `${tune.title} 베이스 ${e.midis}`);
      if (e.kind === "pad") assert.ok(e.midis.every((m) => m >= 50 && m <= 69), `${tune.title} ${e.kind} ${e.midis}`);
      if (e.kind === "piano") assert.ok(e.midis.every((m) => m >= 38 && m <= 81), `${tune.title} ${e.kind} ${e.midis}`);
      assert.ok(e.velocity > 0 && e.velocity <= 1);
    }
  }
});

test("마지막 마디는 화음을 길게 울리며 끝난다", () => {
  const events = accompaniment(song("C5 E5 G5 E5 | C5:4"));
  const end = events.filter((e) => e.beat === 4);
  assert.deepEqual(end.map((e) => e.kind).sort(), ["bass", "bass", "crash", "kick", "pad", "piano", "piano"]);
  assert.equal(events.at(-1).beat, 4);
});

test("못갖춘마디는 반주 없이 시작한다", () => {
  const events = accompaniment(song("G4 | C5 E5 G5 E5 | C5:4"));
  assert.equal(events[0].beat, 1);
});

test("구절(네 마디) 끝에는 필인, 다음 구절 첫 박에는 심벌", () => {
  const tune = Array.from({ length: 5 }, () => "C5 E5 G5 E5").join(" | ") + " | C5:4";
  const events = accompaniment(song(tune), { style: "pop" });
  assert.deepEqual(at(events, "crash"), [16, 20]);
  assert.ok(at(events, "snare").some((b) => b >= 14.5 && b < 16));
});

test("화음이 바뀌기 직전에 베이스 연결음이 걸어온다", () => {
  const events = accompaniment(song("C5 E5 G5 E5 | F5 A5 C5 A5 | C5:4"), { style: "pop" });
  assert.ok(events.some((e) => e.kind === "bass" && e.beat === 3.5), "3.5박 연결음");
});
