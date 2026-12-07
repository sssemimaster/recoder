// pdf.js가 실행 중에 읽는 글꼴·이미지 해독 파일을 배포 폴더에 복사한다
import { cpSync } from "node:fs";

for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  cpSync(`node_modules/pdfjs-dist/${dir}`, `dist/pdfjs/${dir}`, { recursive: true });
}
