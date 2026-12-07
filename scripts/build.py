"""scores/ 안의 악보를 모두 변환해 웹페이지 폴더(dist/)를 만든다."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from musicxml_to_json import convert

ROOT = Path(__file__).resolve().parent.parent
SCORES, SITE, DIST = ROOT / "scores", ROOT / "site", ROOT / "dist"
AUDIVERIS = os.environ.get("AUDIVERIS", "/opt/audiveris/bin/Audiveris")
XML_TYPES = {".mxl", ".musicxml", ".xml"}


def recognize(pdf, workdir):
    subprocess.run([AUDIVERIS, "-batch", "-export", "-output", workdir, "--", str(pdf)],
                   check=True, timeout=900)
    found = sorted(Path(workdir).rglob("*.mxl"))
    if not found:
        raise ValueError("악보를 인식하지 못했습니다.")
    return found


def main():
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(SITE, DIST)
    (DIST / "data").mkdir()
    songs = []
    files = sorted(p for p in SCORES.iterdir() if p.suffix.lower() in XML_TYPES | {".pdf"})
    for number, source in enumerate(files, 1):
        entry = {"title": source.stem}
        try:
            with tempfile.TemporaryDirectory() as tmp:
                parts = recognize(source, tmp) if source.suffix.lower() == ".pdf" else [source]
                data = convert(parts)
            entry["file"] = f"data/{number}.json"
            (DIST / entry["file"]).write_text(json.dumps(data), encoding="utf-8")
            print(f"[성공] {source.name}: 음표 {len(data['notes'])}개")
        except Exception as error:  # 한 곡이 실패해도 나머지는 계속 만든다
            entry["error"] = "변환 실패 (Actions 로그를 확인하세요)"
            print(f"::warning::{source.name} 변환 실패: {error}")
        songs.append(entry)
    (DIST / "data" / "songs.json").write_text(json.dumps(songs, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
