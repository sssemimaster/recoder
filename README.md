# 리코더 자동 연주

웹페이지에 악보 PDF를 올리면 브라우저 안에서 악보를 인식해 연주해 줍니다.
서버가 없고, 올린 파일은 기기 밖으로 나가지 않습니다.

## 처음 한 번만
저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
`main`에 코드가 올라갈 때마다 자동으로 배포됩니다.

## 사용법
1. 배포된 웹페이지를 엽니다.
2. 악보 PDF(또는 PNG·JPG, MusicXML)를 고릅니다.
3. 인식이 끝나면 **재생**을 누릅니다.

처음 한 번은 인식 모델(약 140~190MB)을 내려받습니다. 와이파이를 권장합니다.
최신 PC용 Chrome처럼 WebGPU를 지원하는 브라우저가 가장 빠릅니다.

## 잘 되는 악보
- 선명한 오선보, 한 줄 선율
- 손글씨, 흐린 사진, 계이름만 적힌 악보는 인식이 어렵습니다.
- 화음은 가장 높은 음만 연주합니다. D.C., D.S., Coda는 지원하지 않습니다.

## 개발
`npm ci` → `npm test` → `npm run build` → `python3 scripts/fetch_models.py dist/models`

## 라이선스
AGPL-3.0. 악보 인식에 [homr-web](https://github.com/jymen/homr-web)과
[homr](https://github.com/liebharc/homr)(둘 다 AGPL-3.0)를 사용합니다.
