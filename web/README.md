# TheFifthElementCity · Web

[바로 플레이 · Play in your browser](https://t9t9.github.io/TheFifthElementCity/play/)

## 빌드와 테스트 · Build and test

Node.js 22 이상과 Python 3을 사용합니다. 저장소 루트에서 아래 명령을 실행하세요. 게임에 필요한 모델, 텍스처와 오디오는 이미 `play/`에 포함되어 있습니다.

Use Node.js 22+ and Python 3. Run these commands from the repository root. The browser edition uses the packaged models, textures and audio in `play/`.

```sh
cd web
npm ci
npm test
npm run build
python preview.py
```

[로컬 플레이 · Local preview](http://127.0.0.1:18766/play/)

서버를 실행해 둔 상태에서 별도 터미널의 `web/` 폴더에서 `npm run bench`로 Chrome 비행 경로를 측정할 수 있습니다. 개발 서버는 로컬 테스트용입니다.

With the server running, use `npm run bench` in another terminal in `web/` to measure a scripted flight in installed Chrome. Use `node check.mjs smoke AUTO stress` to test quality changes and context recovery.

## 구조 · Layout

- `game.js` — 비행과 카메라, 입력, 오디오 / simulation, camera, input and audio
- `city.js`, `sectors.js`, `page.mjs` — 도시와 외벽 스트리밍 / city layout and worker-built facade pages
- `graphics.js`, `engine/` — 자동 품질과 렌더 그래프 / adaptive quality, timing, backend and render graph
- `lightfield.js`, `shaders.js`, `coachwork.js`, `post.js` — 조명과 재질, 후처리 / light field, materials, reflections and post-processing
- `bundle.mjs` — 워커를 포함해 `../play/flight.js` 생성 / builds the game and inline worker into one script
- [HTML entry point and HUD](../play/index.html) · [Three.js license](../play/three-license.txt) · [Texture credits](../play/city/credits.txt)

웹 개발 소스와 브라우저용 에셋만 포함합니다. Windows 원본과 제작용 모델은 이 빌드에 필요하지 않습니다.

This directory contains the browser source. The Windows project and master art files are not required for this build.
