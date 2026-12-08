import { test } from "node:test";
import assert from "node:assert/strict";
import { findStaves, groupSystems, partBands } from "../web/staves.js";

// 오선 네 개(위 두 개만 왼쪽 세로줄로 연결)를 그린 가짜 쪽
function page(joins) {
  const tops = [50, 130, 250, 330];
  const dark = (x, y) =>
    (x >= 40 && x < 360 && tops.some((t) => [0, 8, 16, 24, 32].includes(y - t))) ||
    (x === 40 && joins.some(([a, b]) => y >= tops[a] && y <= tops[b] + 32));
  return { width: 400, height: 420, dark };
}

test("오선과 단 묶음 찾기", () => {
  const pixels = page([[0, 1], [2, 3]]);
  const staves = findStaves(pixels);
  assert.deepEqual(staves.map((s) => s.top), [50, 130, 250, 330]);
  assert.deepEqual(groupSystems(staves, pixels).map((s) => s.length), [2, 2]);
  assert.deepEqual(partBands(pixels).map((p) => p.map((b) => b.top)), [[50, 250], [130, 330]]);
});

test("연결선이 없으면 한 성부", () => {
  assert.equal(partBands(page([])), null);
});

test("제창 단은 두 성부 모두에 들어간다", () => {
  assert.deepEqual(partBands(page([[2, 3]])).map((p) => p.map((b) => b.top)), [[50, 130, 250], [50, 130, 330]]);
});
