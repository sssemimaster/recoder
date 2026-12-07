# 리코더 자동 연주

`scores/` 폴더에 악보 PDF를 올리면 GitHub Actions가 악보를 인식하고,
GitHub Pages 웹페이지에서 재생 버튼으로 연주해 줍니다.

## 처음 한 번만
저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿉니다.
(무료 계정은 공개 저장소에서만 Pages를 쓸 수 있고, 페이지는 누구나 볼 수 있습니다.)

## 사용법
1. `scores/` 폴더에서 **Add file → Upload files**로 PDF를 올리고 `main`에 커밋합니다.
2. **Actions** 탭의 작업이 끝날 때까지 몇 분 기다립니다.
3. 작업 화면에 표시되는 페이지 주소를 열고 곡을 골라 **재생**을 누릅니다.

## 잘 되는 악보
- 악보 프로그램에서 만든 선명한 PDF, 오선보, 한 줄 선율
- 손글씨, 흐린 사진, 계이름만 적힌 악보는 인식이 어렵습니다.
- 화음은 가장 높은 음만 연주합니다. D.C., D.S., Coda는 지원하지 않습니다.

인식이 틀리면 MuseScore 등에서 고친 뒤 MusicXML(`.mxl`, `.musicxml`) 파일을
`scores/`에 대신 올릴 수 있습니다.

## 테스트
`python3 -m unittest discover tests`
