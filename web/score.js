// 올린 파일(PDF·그림·MusicXML)을 MusicXML 문서 목록으로 바꾼다. 모든 처리는 브라우저 안에서 한다.
import { createRecognizer } from "homr-web";
import { unzipSync, strFromU8 } from "fflate";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { findStaves, partBands } from "./staves.js";
import { findBoxes } from "./tofu.js";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

const PAGE_WIDTH = 1920;
const asset = (path) => new URL(path, document.baseURI).href;
const parseXml = (source) => new DOMParser().parseFromString(source, "application/xml");

async function* pdfPages(file) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: asset("pdfjs/cmaps/"),
    standardFontDataUrl: asset("pdfjs/standard_fonts/"),
    wasmUrl: asset("pdfjs/wasm/"),
  });
  const pdf = await task.promise;
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "white" }).promise;
      const image = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      yield { image, number: n, total: pdf.numPages };
    }
  } finally {
    await task.destroy();
  }
}

function readMxl(bytes) {
  const files = unzipSync(bytes);
  const container = parseXml(strFromU8(files["META-INF/container.xml"]));
  const path = container.getElementsByTagName("rootfile")[0].getAttribute("full-path");
  return parseXml(strFromU8(files[path]));
}

const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

// 깨진 네모를 지우고 그 자리에 기호를 다시 그린다. 크기는 오선 간격에 맞춘다.
const GLYPHS = {
  clef: { text: "\u{1D11E}", top: -1.4, bottom: 5.6 },
  rest: { text: "\u{1D13D}", top: 0.5, bottom: 3.5 },
};

async function repair(context, boxes) {
  await document.fonts.load('100px "Noto Music"', GLYPHS.clef.text + GLYPHS.rest.text);
  for (const { kind, x0, x1, y0, y1, staff } of boxes) {
    const { top, space } = staff;
    const margin = Math.ceil(0.12 * space);
    context.fillStyle = "white";
    context.fillRect(x0 - margin, y0 - margin, x1 - x0 + 2 * margin + 1, y1 - y0 + 2 * margin + 1);
    // 함께 지워진 오선은 네모 왼쪽의 한 칸을 늘여 되살린다
    for (let k = 0; k < 5; k++) {
      const y = Math.round(top + k * space - 0.2 * space);
      const tall = Math.round(0.4 * space);
      context.drawImage(context.canvas, x0 - margin - 2, y, 1, tall, x0 - margin - 1, y, x1 - x0 + 2 * margin + 3, tall);
    }
    const glyph = GLYPHS[kind];
    context.save();
    context.font = '100px "Noto Music"';
    context.fillStyle = "black";
    const size = context.measureText(glyph.text);
    const scale = ((glyph.bottom - glyph.top) * space) / (size.actualBoundingBoxAscent + size.actualBoundingBoxDescent);
    const middle = (size.actualBoundingBoxRight - size.actualBoundingBoxLeft) / 2;
    context.translate((x0 + x1) / 2 - middle * scale, top + glyph.top * space + size.actualBoundingBoxAscent * scale);
    context.scale(scale, scale);
    context.fillText(glyph.text, 0, 0);
    context.restore();
  }
}

// 깨진 기호를 고치고, 여러 성부 쪽이면 성부별 그림으로 나눈다
async function prepare(image) {
  const bitmap = await createImageBitmap(image);
  const { width, height } = bitmap;
  const source = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  source.fillStyle = "white";
  source.fillRect(0, 0, width, height);
  source.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = source.getImageData(0, 0, width, height);
  const dark = (x, y) => x < width && data[(y * width + x) * 4] + data[(y * width + x) * 4 + 1] + data[(y * width + x) * 4 + 2] < 480;
  const pixels = { width, height, dark };
  const boxes = findBoxes(pixels, findStaves(pixels));
  const parts = partBands(pixels);
  if (boxes.length) await repair(source, boxes);
  const repaired = boxes.length;
  if (!parts) return { parts: [repaired ? await source.canvas.convertToBlob({ type: "image/png" }) : image], repaired };

  const split = await Promise.all(parts.map((bands) => {
    const gap = Math.round(3 * bands[0].space);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = bands.reduce((sum, b) => sum + b.to - b.from + gap, gap);
    const out = canvas.getContext("2d");
    out.fillStyle = "white";
    out.fillRect(0, 0, canvas.width, canvas.height);
    let y = gap;
    for (const b of bands) {
      out.drawImage(source.canvas, 0, b.from, width, b.to - b.from, 0, y, width, b.to - b.from);
      // 묶음표와 단을 잇는 세로줄 조각을 지운다
      const edge = b.left + 0.4 * b.space;
      out.fillRect(0, y, Math.max(0, b.left - 0.3 * b.space), b.to - b.from);
      out.fillRect(0, y, edge, Math.max(0, b.top - b.from - 1.5));
      out.fillRect(0, y + b.bottom - b.from + 1.5, edge, Math.max(0, b.to - b.bottom - 1.5));
      y += b.to - b.from + gap;
    }
    return toBlob(canvas);
  }));
  return { parts: split, repaired };
}

let recognizer = null;

async function recognize(image, where, report) {
  const result = await recognizer.recognizePage(image, {
    ocr: false,
    onProgress: ({ done, total }) => report(`${where} 읽는 중이에요.`, total ? done / total : null),
  });
  if (result.ok) return parseXml(result.musicXml);
  if (result.error === "not_music") return null;
  if (result.error === "worker_lost") recognizer = null;
  console.error(result.error, result.log);
  throw new Error(`${where} 인식에 실패했습니다 (${result.error}).`);
}

// 보고 베껴 쓸 원본(PDF·그림)을 쪽 그림으로
export async function pageImages(file) {
  if (!file.name.toLowerCase().endsWith(".pdf")) return [file];
  const images = [];
  for await (const { image } of pdfPages(file)) images.push(image);
  return images;
}

export async function readScore(file, report) {
  const name = file.name.toLowerCase();
  const asIs = (doc) => ({ documents: [doc], skipped: [], images: [], repaired: 0 });
  if (name.endsWith(".mxl")) return asIs(readMxl(new Uint8Array(await file.arrayBuffer())));
  if (name.endsWith(".musicxml") || name.endsWith(".xml")) return asIs(parseXml(await file.text()));

  report("악보를 읽을 준비를 하고 있어요.");
  recognizer ??= await createRecognizer({ baseUrl: asset("models/") });
  const pages = name.endsWith(".pdf") ? pdfPages(file) : [{ image: file, number: 1, total: 1 }];
  const documents = [];
  const skipped = [];
  const images = [];
  let repaired = 0;
  for await (const { image, number, total } of pages) {
    images.push(image);
    const where = `${number}/${total}쪽`;
    report(`${where} 읽는 중이에요. 처음에는 몇 분 걸릴 수 있어요.`);
    const prepared = await prepare(image);
    const { parts } = prepared;
    repaired += prepared.repaired;
    const found = [];
    for (const [k, part] of parts.entries()) {
      recognizer ??= await createRecognizer({ baseUrl: asset("models/") });
      const label = parts.length > 1 ? `${where} ${k + 1}성부` : where;
      const doc = await recognize(part, label, report);
      if (doc) found.push(doc);
    }
    if (found.length) documents.push(found); // 한 쪽 = 성부별 문서 목록
    else skipped.push(number);
  }
  if (!documents.length) throw new Error("악보(오선)를 찾지 못했습니다.");
  return { documents, skipped, images, repaired };
}
