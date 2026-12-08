# 리코더 교실

초등학교 리코더 수업용 웹페이지입니다. 곡을 연주하면서 막을 구멍(운지)을 실시간으로 보여 줍니다.
악보 PDF를 올리면 브라우저 안에서 인식하며, 파일은 기기 밖으로 나가지 않습니다.

## 수업 기능
- 실시간 운지 그림(저먼식·바로크식, 소프라노·알토), 다음 음 미리 보기, 오선 위치
- 2성부 이상: "함께"를 고르면 성부별 운지를 나란히 보여 주고, 한 성부만 골라 연습할 수도 있음
- 연습곡 5곡: 인식 모델 없이 바로 사용
- 따라 부르기(두 마디 듣고 두 마디 불기), 구간 반복, 예비박, 박자 소리
- 빠르기 조절, 한 음씩 넘기기, 계이름 가리기, 전체 화면
- 운지표, 운지 학습지 인쇄
- 올린 악보 저장, 음 고치기, 곡 파일 내보내기(다른 컴퓨터에서 가져오기)
- 단축키: 스페이스 재생/멈춤, ←→ 또는 PageUp/PageDown 한 음씩

저장한 악보는 그 컴퓨터의 그 브라우저에만 남습니다.

## 배포 설정(처음 한 번)
1. **Settings → Pages → Source**를 **GitHub Actions**로 설정
2. **Settings → Environments → github-pages → Deployment branches and tags**에 `main` 허용

`main`에 코드가 올라가면 자동 배포됩니다.

## 악보 인식
선명한 오선보, 한 줄 선율에 맞습니다. 손글씨, 흐린 사진, 계이름만 적힌 악보는 어렵습니다.
한 보표에 겹쳐 적힌 두 성부(화음)는 위를 1성부, 아래를 2성부로 나눕니다. D.C., D.S., Coda는 지원하지 않습니다.
처음 한 번 인식 모델(약 140~190MB)을 내려받습니다. 수업 전에 미리 올려 저장해 두세요.

## 개발
`npm ci` → `npm test` → `npm run build` → `python3 scripts/fetch_models.py dist/models`

## 라이선스
AGPL-3.0. 악보 인식에 [homr-web](https://github.com/jymen/homr-web)과
[homr](https://github.com/liebharc/homr)(둘 다 AGPL-3.0)를 사용합니다.
함께 배포하는 숫자 인식 모델(tab-digits)은 CC BY-SA 3.0, 글자 인식 모델(PP-OCR)은 Apache-2.0입니다.
