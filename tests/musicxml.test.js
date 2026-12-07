import { test } from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";
import { convert } from "../web/musicxml.js";

const note = (step, extra = "", alter = 0) =>
  `<note><pitch><step>${step}</step><alter>${alter}</alter><octave>5</octave></pitch><duration>1</duration>${extra}</note>`;
const doc = (...measures) =>
  new DOMParser().parseFromString(
    `<score-partwise><part-list/><part id="P1">${measures.map((m) => `<measure>${m}</measure>`).join("")}</part></score-partwise>`,
    "application/xml",
  );
const midis = (...docs) => convert(docs).notes.map((n) => n.midi);

const FWD = '<barline><repeat direction="forward"/></barline>';
const BACK = '<barline><repeat direction="backward"/></barline>';
const ending = (number, type, extra = "") => `<barline><ending number="${number}" type="${type}"/>${extra}</barline>`;

test("음높이, 임시표, 쉼표, 빠르기", () => {
  const result = convert([doc(`<direction><sound tempo="100"/></direction>${note("C")}${note("F", "", 1)}<note><rest/><duration>1</duration></note>`)]);
  assert.deepEqual(result.notes.map((n) => n.midi), [72, 78, null]);
  assert.equal(result.tempo, 100);
});

test("붙임줄은 한 음으로 합친다", () => {
  const result = convert([doc(note("C", '<tie type="start"/>'), note("C", '<tie type="stop"/>'))]);
  assert.deepEqual(result.notes.map((n) => n.beats), [2]);
});

test("같은 음을 잇는 이음줄은 붙임줄, 다른 음이면 그대로", () => {
  const slur = (type) => `<notations><slur type="${type}"/></notations>`;
  assert.deepEqual(midis(doc(note("D", slur("start")), note("D", slur("stop")))), [74]);
  assert.deepEqual(midis(doc(note("D", slur("start")), note("E", slur("stop")))), [74, 76]);
});

test("도돌이표", () => {
  assert.deepEqual(midis(doc(note("C"), FWD + note("D") + BACK, note("E"))), [72, 74, 74, 76]);
});

test("1번·2번 괄호", () => {
  const score = doc(
    note("C"),
    ending(1, "start") + note("D") + ending(1, "stop", '<repeat direction="backward"/>'),
    ending(2, "start") + note("E") + ending(2, "discontinue"),
    note("F"),
  );
  assert.deepEqual(midis(score), [72, 74, 72, 76, 77]);
});

test("쪽을 넘는 도돌이표", () => {
  assert.deepEqual(midis(doc(FWD + note("C")), doc(note("D") + BACK)), [72, 74, 72, 74]);
});

test("화음은 가장 높은 음", () => {
  assert.deepEqual(midis(doc(note("C") + note("G", "<chord/>"))), [79]);
});

test("음표가 없으면 오류", () => {
  assert.throws(() => convert([doc("")]), /음표를 찾지 못했습니다/);
});
