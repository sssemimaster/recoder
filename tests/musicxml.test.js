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

const staffNote = (step, staff, duration = 1) =>
  `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${duration}</duration><voice>${staff}</voice><staff>${staff}</staff></note>`;
const names = (notes) => notes.map((n) => n.midi);

test("보표 두 개는 두 성부", () => {
  const song = convert([doc(staffNote("E", 1) + "<backup><duration>1</duration></backup>" + staffNote("C", 2))]);
  assert.deepEqual(names(song.notes), [76]);
  assert.deepEqual(song.more.map(names), [[72]]);
});

test("한 보표의 화음은 위가 1성부, 아래가 2성부이고 홑음은 함께 분다", () => {
  const song = convert([doc(note("C") + note("G", "<chord/>") + note("D"))]);
  assert.deepEqual(names(song.notes), [79, 74]);
  assert.deepEqual(song.more.map(names), [[72, 74]]);
});

test("파트 두 개도 두 성부", () => {
  const xml = `<score-partwise><part id="P1"><measure>${note("E")}</measure></part><part id="P2"><measure>${note("C")}</measure></part></score-partwise>`;
  const song = convert([new DOMParser().parseFromString(xml, "application/xml")]);
  assert.deepEqual([names(song.notes), ...song.more.map(names)], [[76], [72]]);
});

test("제창 마디와 2부 마디가 섞여도 박이 맞는다", () => {
  const duet = staffNote("E", 1, 2) + "<backup><duration>2</duration></backup>" + staffNote("C", 2);
  const song = convert([doc(note("G")), doc(duet)]);
  assert.deepEqual(names(song.notes), [79, 76]);
  assert.deepEqual(names(song.more[0]), [79, 72, null]); // 2성부의 빈 박은 쉼표
  const beats = (notes) => notes.reduce((sum, n) => sum + n.beats, 0);
  assert.equal(beats(song.notes), beats(song.more[0]));
});

test("한 성부 곡에는 more가 없다", () => {
  assert.equal(convert([doc(note("C"))]).more, undefined);
});

test("성부별로 나눠 읽은 쪽은 문서 배열로 합친다", () => {
  const long = note("C") + note("C");
  const song = convert([[doc(note("E") + note("D"), note("E")), doc(long)]]);
  assert.deepEqual(names(song.notes), [76, 74, 76]);
  assert.deepEqual(names(song.more[0]), [72, 72, 76]); // 모자란 마디는 함께 분다
});
