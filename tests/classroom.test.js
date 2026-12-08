import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQueue, soundingAt, within } from "../web/engine.js";
import { fingering } from "../web/fingering.js";
import { spell } from "../web/notes.js";
import { BUILT_IN, cleanSong, parseTune } from "../web/songs.js";

test("운지: 기본 음", () => {
  assert.equal(fingering(71), "xxoooooo"); // 시: 엄지 + 1
  assert.equal(fingering(69), "xxxooooo"); // 라: 엄지 + 12
  assert.equal(fingering(67), "xxxxoooo"); // 솔: 엄지 + 123
  assert.equal(fingering(74), "ooxooooo"); // 높은 레: 2
  assert.equal(fingering(60), "xxxxxxxx"); // 낮은 도: 모두 막기
});

test("운지: 저먼식과 바로크식의 파", () => {
  assert.equal(fingering(65, "german"), "xxxxxooo");
  assert.equal(fingering(65, "baroque"), "xxxxxoxx");
});

test("운지: 알토는 완전 4도 아래 표를 쓰고, 음역 밖은 없음", () => {
  assert.equal(fingering(65, "german", "alto"), fingering(60));
  assert.equal(fingering(59), null);
  assert.equal(fingering(87), null);
  assert.equal(fingering(null), null);
});

test("계이름은 악보의 올림·내림을 따른다", () => {
  assert.equal(spell({ midi: 70, flat: true }).name + spell({ midi: 70, flat: true }).sign, "시♭");
  assert.equal(spell({ midi: 70 }).name + spell({ midi: 70 }).sign, "라♯");
  assert.equal(spell({ midi: 74 }).register, "높은");
});

test("따라 부르기는 두 마디씩 들려주고 따라 한다", () => {
  const notes = parseTune("C4 | D4 | E4");
  const queue = buildQueue(notes, { echo: true });
  assert.deepEqual(queue.map((q) => [q.i, q.mine]), [[0, false], [1, false], [0, true], [1, true], [2, false], [2, true]]);
});

test("구간만 재생", () => {
  assert.deepEqual(buildQueue(parseTune("C4 D4 E4 F4"), { from: 1, to: 2 }).map((q) => q.i), [1, 2]);
});

test("연습곡은 모두 운지가 있고 마디 길이가 4박", () => {
  for (const song of BUILT_IN) {
    const bars = new Map();
    for (const note of song.notes) {
      assert.ok(note.midi === null || fingering(note.midi), `${song.title}: ${note.midi}`);
      bars.set(note.bar, (bars.get(note.bar) ?? 0) + note.beats);
    }
    assert.ok([...bars.values()].every((beats) => beats === 4), song.title);
    assert.ok(cleanSong(song));
  }
});

test("잘못된 곡 파일은 거절", () => {
  assert.equal(cleanSong({ title: "x", notes: [{ midi: "60", beats: 1 }] }), null);
  assert.equal(cleanSong({ title: "x", notes: [] }), null);
});

test("다른 성부는 같은 박에 맞춰 울린다", () => {
  const notes = parseTune("C4:2 D4 E4");
  assert.deepEqual(within(notes, 0, 1).map((h) => h.j), [0]);
  assert.deepEqual(within(notes, 1, 2), []); // 이미 울리는 음은 다시 시작하지 않는다
  assert.deepEqual(within(notes, 1, 2, true), [{ j: 0, offset: 0, beats: 1 }]); // 중간부터 재생하면 남은 길이만
  assert.deepEqual(within(notes, 2, 4).map((h) => [h.j, h.offset]), [[1, 0], [2, 1]]);
  assert.equal(soundingAt(notes, 1), 0);
});
