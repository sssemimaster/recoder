// 올린 파일(PDF·그림·MusicXML)을 MusicXML 문서 목록으로 바꾼다. 모든 처리는 브라우저 안에서 한다.
import { createRecognizer } from "homr-web";
import { unzipSync, strFromU8 } from "fflate";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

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

let recognizer = null;

export async function readScore(file, report) {
  const name = file.name.toLowerCase();
  const asIs = (doc) => ({ documents: [doc], skipped: [], images: [] });
  if (name.endsWith(".mxl")) return asIs(readMxl(new Uint8Array(await file.arrayBuffer())));
  if (name.endsWith(".musicxml") || name.endsWith(".xml")) return asIs(parseXml(await file.text()));

  report("악보를 읽을 준비를 하고 있어요.");
  recognizer ??= await createRecognizer({ baseUrl: asset("models/") });
  const pages = name.endsWith(".pdf") ? pdfPages(file) : [{ image: file, number: 1, total: 1 }];
  const documents = [];
  const skipped = [];
  const images = [];
  for await (const { image, number, total } of pages) {
    images.push(image);
    const where = `${number}/${total}쪽`;
    report(`${where} 읽는 중이에요. 처음에는 몇 분 걸릴 수 있어요.`);
    const result = await recognizer.recognizePage(image, {
      ocr: false,
      onProgress: ({ done, total: steps }) => report(`${where} 읽는 중이에요.`, steps ? done / steps : null),
    });
    if (result.ok) documents.push(parseXml(result.musicXml));
    else if (result.error === "not_music") skipped.push(number);
    else {
      if (result.error === "worker_lost") recognizer = null;
      console.error(result.error, result.log);
      throw new Error(`${where} 인식에 실패했습니다 (${result.error}).`);
    }
  }
  if (!documents.length) throw new Error("악보(오선)를 찾지 못했습니다.");
  return { documents, skipped, images };
}
