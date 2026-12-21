# TheFifthElementCity

[**▶ 브라우저에서 바로 플레이 · Play in your browser**](https://t9t9.github.io/TheFifthElementCity/play/) · [웹 소스와 빌드 방법 · Web source and build instructions](web/)

[▶ 트레일러와 갤러리 · Watch the trailer and browse screenshots](https://t9t9.github.io/TheFifthElementCity/)

**23세기 뉴욕의 공중택시 시뮬레이터 · A flying taxi simulator set in 23rd-century New York**

[**Windows 64비트 다운로드 · Download**](https://github.com/t9t9/TheFifthElementCity/releases/download/v1.0.0/TheFifthElementCity-Win64.zip) · [FHD Trailer · 02:08](https://github.com/t9t9/TheFifthElementCity/releases/download/v1.0.0/TheFifthElementCity-Trailer-FHD.mp4) · [Full GIF](https://github.com/t9t9/TheFifthElementCity/releases/download/v1.0.0/TheFifthElementCity-Trailer.gif)

<a href="https://github.com/t9t9/TheFifthElementCity/releases/download/v1.0.0/TheFifthElementCity-Trailer-FHD.mp4"><img src="media/flight.gif" width="800" height="450" alt="Between the Towers — B90 flight highlights"></a>

[한국어](#한국어) · [English](#english) · [스크린샷 12장 · Screenshots](#screenshots)

## 웹 버전 · Web edition

<a href="https://t9t9.github.io/TheFifthElementCity/play/"><img src="media/web/flight.gif" width="800" height="450" alt="B90 web flight from the avenue to the rooftops"></a>

[20초 FHD 비행 영상 · 20-second FHD flight](media/web/flight.mp4) · [웹 스크린샷 12장 · Web screenshots](#web-gallery)

영문 메인 화면에서 **Start flight**를 누르거나 **Enter**를 누르면 상공 300m에서 노란 B90으로 출발합니다. **Esc → Main menu**를 선택하면 대기 화면으로 돌아갑니다. 창가에 비친 택시를 보려면 우클릭으로 시점을 돌리고, E와 Shift를 함께 눌러 지붕 위까지 올라가세요. T로 낮과 밤을 바꿀 수 있습니다. 상단 **AUTO** 메뉴에서 품질을 고정하거나 자동으로 되돌릴 수 있습니다.

Select **Start flight** or press **Enter** to take off 300 m above New York. Press **Esc** and choose **Main menu** to return to the title screen. Right-drag to catch the B90’s reflection in an office window, then hold E and Shift to climb above the rooftops. Press T to switch between day and night. Open **AUTO** to choose a graphics preset or return to adaptive quality.

대기 화면은 Windows RTX 버전에서 촬영한 낮과 밤의 FHD 스크린샷을 사용합니다. 비행 중에는 WebGL 2로 화면을 그리며, 지원 기기에서는 WebGPU로 도시의 간접광을 계산합니다. 외벽은 비행 경로를 따라 구역별로 불러옵니다. 기기 성능에 따라 그림자, 반사, 안개와 블룸을 조절합니다.

WebGL 2 draws the scene. WebGPU computes indirect lighting when available, with a CPU fallback. Facade details stream in as you fly. The renderer adjusts shadows, reflections, fog and bloom to suit your device.

The title screen uses full HD stills from the Windows RTX edition. Choose day or night before takeoff. The web game and gallery use English throughout.

## 한국어

뉴욕 상공 300m. 노란 B90 공중택시 27호의 운전석에서 오늘의 비행을 시작합니다. 유리 보행교 아래로 내려가면 초가지붕을 얹은 공중 시장선이 지나갑니다. 기수를 들어 빌딩 숲 위로 올라가면 강을 가로지르는 현수교와 시계탑이 한눈에 들어옵니다.

영화 *제5원소*의 미래 뉴욕에서 영감을 받은 비공식 3D 자유 비행 프로젝트입니다. 택시를 어디로 몰고 갈지, 어느 높이에서 도시를 바라볼지는 플레이어가 정합니다.

### 추천 비행 코스

1. **도심 항로** — 철제 비상계단과 돌출 간판 사이로 천천히 비행해 보세요. 창가를 지날 때 유리에 비친 맞은편 빌딩과 사무실 안쪽의 가구가 서로 다른 속도로 움직입니다.
2. **공중 시장** — 시장선 옆에서 속도를 줄이면 붉은 나무 선체 아래의 추진기와 조리대에서 피어오르는 김까지 볼 수 있습니다.
3. **해질녘 스카이라인** — 기수를 들고 부스터를 켜세요. 카메라가 택시의 기울기를 따라갑니다. 옥상 위에서 카메라를 돌리면 택시 너머로 도시의 불빛이 펼쳐집니다.

### 개발 노트

- **도시** — 약 3.94 × 4.13km의 비행 구역에 건물 2,256동과 원경 타워 11,658동을 배치했습니다. 거리에 따라 모델의 세부 수준을 조절합니다.
- **그래픽과 물리** — Godot 4.8에 C++ 도시 생성 모듈과 Rust 비행 물리를 통합했습니다. RTX 버전은 경로 추적과 DLSS Ray Reconstruction을 사용하며, 표준 버전은 Forward+로 렌더링합니다.
- **사운드** — 오리지널 음악 *Between the Towers* 위로 주변 차량의 엔진음과 경적, 세 가지 순찰차 사이렌이 들립니다. 차량의 위치와 상대 속도에 따라 소리의 방향과 높낮이가 달라집니다.

### 실행과 조작

Windows판은 Windows 64비트와 Vulkan 지원 그래픽 카드가 필요합니다. ZIP을 모두 풀고 폴더 안의 `TheFifthElementCity.exe`를 실행하세요. RTX 기능을 사용할 수 없다면 `TheFifthElementCity-Standard.exe`를 선택하세요.

**WASD** 비행 · **E / Q** 상승과 하강 · **Shift** 기수 방향으로 부스트 · **Space** 제동 · **우클릭 드래그** 카메라 회전 · **휠** 확대와 축소 · **F1** 도움말

---

## English

Your shift starts 300 metres above New York in a yellow B90, cab No. 27. Drop below the glass skybridges and you might pass a floating food stall under a thatched roof. Pull up above the towers and the clock tower comes into view, with a suspension bridge stretching across the river.

TheFifthElementCity is an unofficial 3D free-flight project inspired by the future New York of *The Fifth Element*. You choose the route, the altitude and the view.

### A first flight

1. **Downtown** — Cruise past iron fire escapes and projecting signs. As you pass an office window, watch the reflection of the opposite building slide across the furniture behind the glass.
2. **The floating market** — Slow down beside the food boat. Look for steam rising from the counter and the turbines tucked beneath the red wooden hull.
3. **The skyline at dusk** — Pitch up and engage the booster. The camera follows the tilt of the cab. Once you clear the rooftops, orbit the taxi to see the city lights behind it.

### Development notes

- **City** — The flight area spans roughly 3.94 × 4.13 km, with 2,256 buildings and 11,658 distant towers. Models switch levels of detail as the camera moves.
- **Rendering and physics** — Godot 4.8 integrates a C++ city generator and Rust flight physics. The RTX edition uses path tracing and DLSS Ray Reconstruction. The standard edition uses Forward+.
- **Sound** — Passing engines, occasional horns and three distinct police sirens share the soundscape with the original score, *Between the Towers*. Direction and pitch change with each vehicle’s position and relative speed.

### Launch and controls

The desktop edition requires 64-bit Windows and a Vulkan-capable GPU. Extract the entire ZIP and run `TheFifthElementCity.exe`. For systems without RTX support, use `TheFifthElementCity-Standard.exe`.

**WASD** Fly · **E / Q** Climb and descend · **Shift** Boost along the nose · **Space** Brake · **Right drag** Orbit · **Wheel** Zoom · **F1** Help

## Screenshots

1920 × 1080 · Windows


| 300m 출발 · Downtown | B90 택시 · Cab 27 |
|---|---|
| [![300m 출발 · Downtown](media/01.png)](media/01.png) | [![B90 택시 · Cab 27](media/02.png)](media/02.png) |

| 부스터 · Boost | 강변 · River |
|---|---|
| [![부스터 · Boost](media/03.png)](media/03.png) | [![강변 · River](media/04.png)](media/04.png) |

| 비상계단 · Fire escapes | 사무실 · Offices |
|---|---|
| [![비상계단 · Fire escapes](media/05.png)](media/05.png) | [![사무실 · Offices](media/06.png)](media/06.png) |

| 공중 시장선 · Market boat | 공중 교통 · Traffic |
|---|---|
| [![공중 시장선 · Market boat](media/07.png)](media/07.png) | [![공중 교통 · Traffic](media/08.png)](media/08.png) |

| 순찰차 · Patrol | 하강 · Descent |
|---|---|
| [![순찰차 · Patrol](media/09.png)](media/09.png) | [![하강 · Descent](media/10.png)](media/10.png) |

| 시계탑 · Clock tower | 해질녘 · Dusk |
|---|---|
| [![시계탑 · Clock tower](media/11.png)](media/11.png) | [![해질녘 · Dusk](media/12.png)](media/12.png) |

<a id="web-gallery"></a>

## 웹 플레이 화면 · Web screenshots

1920 × 1080 · Chrome · ULTRA

| 야간 출발 · Night shift | 순찰차 · Patrol |
|---|---|
| [![야간 출발 · Night shift](media/web/01.png)](media/web/01.png) | [![순찰차 · Patrol](media/web/02.png)](media/web/02.png) |

| 부스트 · Boost | 외벽 · Facades |
|---|---|
| [![부스트 · Boost](media/web/03.png)](media/web/03.png) | [![외벽 · Facades](media/web/04.png)](media/web/04.png) |

| 정면 · Front view | 아침 · Daylight |
|---|---|
| [![정면 · Front view](media/web/05.png)](media/web/05.png) | [![아침 · Daylight](media/web/06.png)](media/web/06.png) |

| 공중교 · Skybridge | 상승 · Climb |
|---|---|
| [![공중교 · Skybridge](media/web/07.png)](media/web/07.png) | [![상승 · Climb](media/web/08.png)](media/web/08.png) |

| 빌딩 사이 · Above the avenue | 지붕 위 · Rooftops |
|---|---|
| [![빌딩 사이 · Above the avenue](media/web/09.png)](media/web/09.png) | [![지붕 위 · Rooftops](media/web/10.png)](media/web/10.png) |

| 야경 · Skyline | 원경 · Wide view |
|---|---|
| [![야경 · Skyline](media/web/11.png)](media/web/11.png) | [![원경 · Wide view](media/web/12.png)](media/web/12.png) |
