import { test } from "node:test";
import assert from "node:assert/strict";
import { findStaves } from "../web/staves.js";
import { findBoxes } from "../web/tofu.js";

// 간격 20px 오선 한 줄을 그린 흰 그림
function page(draw) {
  const width = 1000, height = 300, ink = new Uint8Array(width * height);
  const fill = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ink[y * width + x] = 1;
  };
  for (let k = 0; k < 5; k++) fill(50, 100 + 20 * k, 950, 101 + 20 * k);
  const box = (x0, y0, w, h) => {
    fill(x0, y0, x0 + w, y0 + 2);
    fill(x0, y0 + h - 2, x0 + w, y0 + h);
    fill(x0, y0, x0 + 2, y0 + h);
    fill(x0 + w - 2, y0, x0 + w, y0 + h);
  };
  draw({ fill, box });
  const pixels = { width, height, dark: (x, y) => x < width && ink[y * width + x] === 1 };
  return findBoxes(pixels, findStaves(pixels));
}

test("줄 앞의 큰 네모는 음자리표, 가운데의 작은 네모는 4분쉼표", () => {
  const found = page(({ box }) => {
    box(70, 114, 46, 82);
    box(600, 114, 30, 53);
  });
  assert.deepEqual(found.map((b) => b.kind), ["clef", "rest"]);
});

test("세로줄, 겹세로줄, 기둥과 빔은 네모로 보지 않는다", () => {
  const found = page(({ fill }) => {
    fill(300, 100, 302, 181);
    fill(900, 100, 902, 181);
    fill(930, 100, 936, 181);
    fill(500, 90, 502, 150); // 8분음표 두 개
    fill(530, 90, 532, 150);
    fill(500, 90, 532, 97);
    fill(480, 145, 501, 158);
    fill(510, 145, 531, 158);
  });
  assert.deepEqual(found, []);
});
