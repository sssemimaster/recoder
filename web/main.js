import { convert } from "./musicxml.js";
import { setSong } from "./player.js";
import { readScore } from "./score.js";

const input = document.getElementById("file");
const drop = document.getElementById("drop");
const message = document.getElementById("message");
const report = (text) => (message.textContent = text);
let busy = false;

async function open(file) {
  if (!file || busy) return;
  busy = input.disabled = true;
  setSong(null);
  try {
    const { documents, skipped } = await readScore(file, report);
    setSong(convert(documents));
    const note = skipped.length ? ` (악보가 없어 건너뛴 쪽: ${skipped.join(", ")})` : "";
    report(`${file.name} 준비 완료${note}`);
  } catch (error) {
    console.error(error);
    report(`열지 못했습니다: ${error.message}`);
  } finally {
    busy = input.disabled = false;
    input.value = "";
  }
}

input.onchange = () => open(input.files[0]);
drop.ondragover = (event) => event.preventDefault();
drop.ondrop = (event) => {
  event.preventDefault();
  open(event.dataTransfer.files[0]);
};
