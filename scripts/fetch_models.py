"""악보 인식 모델을 내려받아 SHA-256을 확인하고 <출력폴더>/<해시>/<파일명>에 둔다.

브라우저는 GitHub 릴리스 파일을 직접 받을 수 없어서(CORS) 웹사이트에 함께 올린다.
"""
import hashlib
import io
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

HOMR = "https://github.com/liebharc/homr/releases/download/onnx_checkpoints"
SEGNET = "segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f"
ENCODER = "encoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903"
DECODER = "decoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903"

MODELS = {
    f"{SEGNET}.onnx": "6ed36640db4ef5d223098b6d5efe4eda97c66b24a2c72faab8a018c749003a8d",
    f"{SEGNET}_fp16.onnx": "60f495496cb41473c0521d0811d8f44b9d5cff892d287974a8aebb3eaee2fa83",
    f"{ENCODER}.onnx": "4c16df852b3789f2676b0d49f0545dab0740e4005f7b472c5252add642f5d5eb",
    f"{ENCODER}_fp16.onnx": "9db62d5a6a13c8df2df321af3bcf72c7f81a95d4f876d4f0c202b28f8658087e",
    f"{DECODER}.onnx": "3e10fd5ae52d0b86792721922fcd954c283a7ed365de7446425bdabe38f3e57d",
}
OCR_MODELS = {
    "PP-OCRv6_det_small.onnx": "090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f",
    "PP-OCRv6_rec_small.onnx": "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884",
    "ch_ppocr_mobile_v2.0_cls_mobile.onnx": "e47acedf663230f8863ff1ab0e64dd2d82b838fceb5957146dab185a89d6215c",
}


# 오선 아래 숫자 같은 표시가 있으면 타브 악보인지 확인하려고 이 파일을 읽는다(없으면 그 쪽 인식이 실패)
TAB_DIGITS = "tab-digits-037fac028e12.onnx"
TAB_DIGITS_URL = f"https://github.com/jymen/homr-web/releases/download/models-homr0.7.0/{TAB_DIGITS}"
TAB_DIGITS_SHA256 = "037fac028e121b4d133e5f6bcd1099a1914e692e68ed90f7d3e1bb94d5bdcda3"


def save(out, name, data, expected):
    actual = hashlib.sha256(data).hexdigest()
    if actual != expected:
        raise SystemExit(f"{name}: SHA-256 불일치 ({actual})")
    target = out / expected / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    print(f"확인 완료: {name}")


def main(out):
    for name, digest in MODELS.items():
        url = f"{HOMR}/{name.removesuffix('.onnx')}.zip"
        with urllib.request.urlopen(url, timeout=600) as response:
            archive = zipfile.ZipFile(io.BytesIO(response.read()))
        save(out, name, archive.read(name), digest)
    with urllib.request.urlopen(TAB_DIGITS_URL, timeout=600) as response:
        save(out, TAB_DIGITS, response.read(), TAB_DIGITS_SHA256)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([sys.executable, "-m", "pip", "download", "-q", "--no-deps",
                        "rapidocr==3.9.2", "-d", tmp], check=True)
        wheel = zipfile.ZipFile(next(Path(tmp).glob("*.whl")))
        for name, digest in OCR_MODELS.items():
            save(out, name, wheel.read(f"rapidocr/models/{name}"), digest)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
