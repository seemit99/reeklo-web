# Reeklo WEP 개발 안내서

이 문서는 현재 저장소의 코드를 기준으로 작성한 독립 개발용 지도다. 먼저 1~5장을 읽고, 이후 수정하려는 기능의 파일 설명을 찾아보면 된다.

## 1. 프로젝트 한눈에 보기

Reeklo WEP은 Vue 3 화면 안에 Phaser 3 게임 장면을 띄우고, Pinia로 상태를 공유하는 클라이언트다. 브라우저와 Electron 데스크톱 앱으로 실행할 수 있다.

```text
사용자 입력
  → Vue View/Component
  → Pinia Store
  → Axios REST 또는 Socket.IO
  → 백엔드

PlazaView
  → PhaserCanvas
  → GameScene
  → Player / OtherPlayer / CharacterRig / MapManager
```

주요 기술은 Vue 3, Vue Router, Pinia, Axios, Phaser, Socket.IO client, Vite, Electron이다. 패키지가 `dependencies`가 아니라 모두 `devDependencies`에 들어 있으므로 배포 설치 시 `--omit=dev`를 사용하면 실행 파일 빌드에 필요한 모듈이 빠진다.

## 2. 실행 준비

필요 도구:

- Node.js 18 이상(권장: 현재 LTS)
- npm
- API 서버(기본 주소 `http://localhost:8080`)

```powershell
cd C:\reeklo-web
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 연다. Electron 개발 모드는 `npm run dev:electron`, 웹 빌드는 `npm run build`, 설치 패키지는 `npm run build:electron`이다.

환경 변수 예시(`.env.local`, Git에 커밋하지 않음):

```dotenv
VITE_API_BASE_URL=http://localhost:8080
VITE_WS_URL=http://localhost:8080
```

현재 `api.js`는 `VITE_API_BASE_URL`을 읽지만, Socket.IO 주소는 `socketStore.js`에서 `VITE_WS_URL`을 읽는다. 개발 중 `/api`, `/uploads`, `/ws`는 `vite.config.js` 프록시도 사용할 수 있다.

## 3. 시작부터 화면 표시까지

1. `index.html`의 `#app`에 `src/main.js`가 Vue 앱을 마운트한다.
2. `main.js`가 Pinia, Router, 전역 CSS를 등록한다.
3. `App.vue`가 `RouterView`, Electron 제목 표시줄, 친구 패널을 배치한다.
4. `router/index.js`의 전역 가드가 인증 필요 화면을 막는다.
5. 로그인 성공 시 JWT를 `localStorage.token`에 저장한다.
6. Axios 요청 인터셉터가 `Authorization: Bearer <token>`을 붙인다.
7. 광장 진입 시 `PlazaView`가 REST 데이터, 소켓, 캐릭터 프리셋, Phaser 장면을 묶는다.

라우트:

| URL | 화면 | 인증 | 역할 |
|---|---|---:|---|
| `/login` | `LoginView` | 아니요 | 로그인, 가입, 이메일 인증, 비밀번호 초기화 |
| `/lobby` | `LobbyView` | 예 | 광장 목록, 출석, 첫 사용자 온보딩 |
| `/plaza/:id` | `PlazaView` | 예 | 2D 광장, 채팅, 음성, 방, 소셜 |
| `/room/:id` | `RoomView` | 예 | 방 채팅과 음성 |
| `/character` | `CharacterView` | 예 | 파츠 업로드·장착·리그 편집 |
| `/settings` | `SettingsView` | 예 | 프로필, 환경 설정, 비밀번호 |
| `/marketplace` | `MarketplaceView` | 예 | 캐릭터 파츠 구매 |
| `/guilds` | `GuildView` | 예 | 길드 조회·가입·관리·채팅 |

## 4. 상태와 통신 규칙

### REST 응답

대부분의 기존 코드는 `res.data.data`를 기대한다. 즉 백엔드 공통 응답은 대략 `{ success, data, message }`여야 한다. 다만 캐릭터/아이템 API 일부는 Java API에서 원시 배열·객체를 반환하므로 호출부별로 확인해야 한다.

### 인증

- 토큰 저장: `localStorage.token`
- 로그인 상태: JWT payload의 `exp`만 클라이언트에서 검사
- 401 응답: 토큰 삭제 후 `#/login` 이동
- 보안 판단은 반드시 서버에서 다시 해야 한다. 클라이언트 검사는 UX 용도다.

### 실시간 통신

기준 백엔드는 `C:\reeklo-server`의 NestJS + Socket.IO 서버다. WEP은 `socket.io-client`를 사용하고, `/topic/...`, `/app/...` 형태의 기존 호출을 `socketProtocol.js`가 `plaza:join`, `plaza:positions` 같은 Socket.IO 이벤트로 변환한다. `reeklo-api`의 Spring STOMP 서버는 이전 구현이며 현재 WEP의 기준 서버가 아니다.

## 5. 기능을 수정할 때 따라갈 경로

- 로그인: `LoginView` → `userStore` → `services/api.js` → `/api/auth/*`
- 광장 목록: `LobbyView` → `roomStore` → `/api/plazas`
- 광장 실시간: `PlazaView` → `socketStore` → `socketProtocol` → 소켓 서버
- 캐릭터 렌더링: `CharacterView/PlazaView` → `characterStore` → `CharacterRig`
- 이동: `Player.update` → `GameScene` 위치 콜백 → `PlazaView.onPositionUpdate` → 소켓 publish
- 다른 사용자 이동: 소켓 subscribe → `GameScene.updateOtherPlayer` → `OtherPlayer.updatePosition`
- 근접 음성: `ProximityDetector` → `PlazaView` → `webrtcService.connectTo/disconnectFrom`
- 친구: `FriendsPanel` → `friendStore` → REST 및 소켓
- 방: `PlazaView/RoomView` → `roomStore` → REST, `socketStore` → 채팅/입퇴장

## 6. 파일별 설명

### 루트와 빌드

- `package.json`: npm 명령과 전체 의존성. 이름은 `reeklo`, Electron 진입점은 `electron/main.js`다.
- `package-lock.json`: 정확한 npm 의존성 버전을 고정한다. 직접 편집하지 말고 `npm install`로 갱신한다.
- `index.html`: Vite HTML 진입점. `#app`과 `/src/main.js`를 연결한다.
- `vite.config.js`: Vue 플러그인, `@ → src` 별칭, 개발 포트 5173, API/업로드/웹소켓 프록시, `dist` 출력을 정의한다.
- `electron-builder.yml`: Electron 패키징 대상, 앱 ID, 산출물, 포함 파일을 정의한다.
- `CLAUDE.md`: 초기 아키텍처 메모. 일부 내용은 현재 코드(Socket.IO 전환 등)보다 오래되었으므로 이 문서를 우선한다.
- `docs/HANDOFF-2026-06-12.md`: 특정 시점의 인수인계 기록. 변경 배경을 찾을 때 Git 로그와 함께 본다.
- `scripts/gen-icon.js`: Electron용 아이콘 생성 보조 스크립트다.

### Electron

- `electron/main.js`: Electron 메인 프로세스. `BrowserWindow`를 생성하고 개발 서버 또는 빌드된 `dist/index.html`을 연다. 창 제어 IPC와 외부 링크 처리도 이곳에서 담당한다.
- `electron/preload.js`: 격리된 렌더러에 허용된 IPC만 `window.electronAPI`로 노출한다. 새 OS 기능을 추가할 때 메인과 preload 양쪽을 수정한다.

### Vue 앱 기반

- `src/main.js`: `createApp` → Pinia → Router → mount 순서의 진입점.
- `src/App.vue`: 모든 화면의 공통 껍데기. 로그인 상태에 따라 소켓·친구 데이터를 초기화하며 제목 표시줄과 친구 패널 표시 여부를 제어한다.
- `src/router/index.js`: Hash Router와 라우트 표, `requiresAuth` 가드. Electron 정적 파일에서도 서버 rewrite 없이 동작하도록 hash history를 쓴다.
- `src/assets/styles/global.css`: 색상 변수, reset, body, 공통 스크롤바 등 앱 전체 스타일.

### 공통 컴포넌트

- `src/components/TitleBar.vue`: Electron용 드래그 영역과 최소화/최대화/닫기 버튼. `electronAPI`가 없으면 웹 환경에 맞게 처리한다.
- `src/components/social/FriendsPanel.vue`: 친구·요청·차단 목록, 귓속말, 초대, 친구 광장 방문 UI. `friendStore`, `socketStore`, `roomStore`를 조합하며 `/api/plazas/user/{id}`도 호출한다.
- `src/components/plaza/PhaserCanvas.vue`: Vue DOM에 Phaser.Game을 생성하고 제거하는 경계 컴포넌트. 부모 콜백을 GameScene에 전달하며 resize를 처리한다. Phaser 객체를 Vue reactive 객체에 넣지 않는 편이 안전하다.
- `src/components/plaza/ChatPanel.vue`: 광장 채팅 입력·메시지 표시. Enter 포커스, Escape 해제, 자동 스크롤을 처리하고 `send` 이벤트를 부모로 올린다.

### Pinia stores

- `src/stores/userStore.js`: JWT 유효성, 로그인·가입·내 정보 조회·로그아웃. 인증 기능의 단일 진입점으로 유지한다.
- `src/stores/socketStore.js`: Socket.IO 연결 생명주기, 재연결 콜백, 구독·발행 어댑터. 서버 이벤트를 바꾸면 `socketProtocol.js`와 함께 수정한다.
- `src/stores/roomStore.js`: 광장과 방의 목록/상세/생성/입장/퇴장/삭제 REST 작업과 현재 선택 상태.
- `src/stores/characterStore.js`: 파츠 목록, 프리셋, 레이어 순서와 pivot 직렬화, 업로드 후 파츠 생성, 삭제.
- `src/stores/friendStore.js`: 친구·요청·차단 병렬 조회, 친구 작업, 귓속말 대화/읽지 않음, 초대, 소켓 이벤트 바인딩.
- `src/stores/settingsStore.js`: 기본 설정, 서버 설정 병합, 업데이트, WebRTC 음량·마이크 적용. 서버 실패 시 로컬 기본값으로 계속 동작한다.

### services

- `src/services/api.js`: Axios 인스턴스. base URL, Bearer 토큰 요청 인터셉터, 401 처리. 공통 오류 변환을 추가하기 좋은 위치다.
- `src/services/socketProtocol.js`: 과거 STOMP 스타일 destination을 현재 Socket.IO 이벤트 이름으로 매핑하는 호환 계층. 서버 gateway와 반드시 함께 변경한다.
- `src/services/webrtc.js`: 마이크 획득, peer connection, offer/answer/ICE 신호, 원격 오디오와 볼륨, TURN credential 조회를 담당하는 singleton. 컴포넌트 해제 시 연결과 스트림을 정리해야 한다.

### Phaser 게임 계층

- `src/game/GameScene.js`: Phaser의 중심 오케스트레이터. 맵·내 캐릭터·타 사용자 Map·카메라·입력·위치 throttle·우클릭·장식·이모트를 관리한다.
- `src/game/Player.js`: 로컬 캐릭터. WASD/방향키 이동, 방향, 이름표, 채팅 말풍선, 이모트, 캐릭터 리그를 제어한다.
- `src/game/OtherPlayer.js`: 원격 캐릭터. 네트워크 좌표를 tween으로 부드럽게 보간하고 프리셋·이름표·말풍선을 갱신한다.
- `src/game/CharacterRig.js`: 여러 PNG 파츠를 하나의 관절형 캐릭터로 조립한다. 레이어 순서, pivot CSV, 좌우 방향, 걷기 애니메이션, 동적 texture와 LOD를 담당한다. 파츠 규격 변경 시 `rigSpec.js`와 같이 수정한다.
- `src/game/rigSpec.js`: 각 신체 파츠의 기준 크기, 위치, 회전 중심 등 리그 상수.
- `src/game/MapManager.js`: 타일 바닥, 경계, 중앙 구조물 등 현재 코드 생성형 맵과 world bounds를 만든다.
- `src/game/ProximityDetector.js`: 내 좌표와 원격 사용자 거리로 enter/leave 콜백을 발생시킨다. 기본 음성 반경 정책이 들어가는 곳이다.
- `src/game/display.js`: DPR, 텍스트 해상도, 데스크톱/모바일 줌 상수.
- `src/game/emote.js`: 사용 가능한 이모트 목록과 캐릭터 머리 위 표시 애니메이션.
- `src/game/decor.js`: 배치 가능한 장식 카탈로그와 emoji lookup.

### 화면

- `src/views/LoginView.vue`: 로그인·회원가입·비밀번호 초기화의 폼 상태와 이메일 코드 흐름. 대응 서버는 NestJS `auth` 모듈이다.
- `src/views/LobbyView.vue`: 광장 카드, 내 광장 이동, 로그아웃, 첫 로그인 주력 게임 선택, 출석 보상. 대응 서버는 `plazas`와 `users` 모듈이다.
- `src/views/PlazaView.vue`: 가장 중요한 통합 화면. REST 입장, 모든 광장 소켓 구독, roster 동기화, Phaser 이벤트, 음성, 방 목록, 사용자 메뉴, 신고, 장식, 줌, 재연결을 묶는다. 기능 추가 시 lifecycle 정리(`onUnmounted`) 누락을 특히 주의한다.
- `src/views/RoomView.vue`: 방 상세, 입퇴장, 채팅, 방 삭제, WebRTC 연결과 정리. 별도로 만든 소켓 구독을 모두 해제하는지 점검해야 한다.
- `src/views/CharacterView.vue`: 파츠 선택·장착, SVG 기반 리그 미리보기, pivot/레이어 편집, 이미지 정렬·내보내기, 업로드·삭제·프리셋 저장. 크기가 매우 커서 향후 `RigPreview`, `PartInventory`, `PartUploader`로 분리하기 좋다.
- `src/views/SettingsView.vue`: 프로필/게임/상태 메시지, 음성·표시 설정, 비밀번호 변경. 대응 서버는 `users`와 `auth` 모듈이다.
- `src/views/MarketplaceView.vue`: 공개 파츠와 내 보유 아이템을 합쳐 구매 가능 여부를 표시하고 코인을 갱신한다.
- `src/views/GuildView.vue`: 길드 목록·생성·가입·탈퇴·강퇴·역할·채팅. 현재 Java API에는 길드 기능이 없다.

### public 정적 파일

- `public/favicon.svg`: 앱 favicon.
- `public/test-character.html`: 캐릭터 PNG를 빠르게 확인하는 독립 테스트 페이지.
- `public/character/base/_preview.png`: 기본 캐릭터 합성 참고 이미지.
- `public/character/base/head.png`, `body.png`, `left_arm.png`, `right_arm.png`, `left_leg.png`, `right_leg.png`: 기본 리그 파츠. URL은 `/character/base/...`로 접근한다.

## 7. 올바른 서버 저장소

- 현재 기준: `C:\reeklo-server` — NestJS, Prisma, Socket.IO, 기본 포트 3000
- 이전 구현: `C:\reeklo-api` — Spring Boot, MyBatis, STOMP, 기본 포트 8080

WEP의 현재 기능 계약은 `reeklo-server`와 대응한다. Vite proxy 기본값은 아직 8080이므로 Node 서버를 기본 포트 3000으로 실행한다면 `.env.local`의 URL과 Vite proxy target을 3000으로 맞추거나, 서버를 `PORT=8080`으로 실행해야 한다.

## 8. 안전한 개발 절차

1. 관련 View에서 사용자 이벤트를 찾는다.
2. Store/Service를 따라 실제 HTTP 또는 소켓 계약을 찾는다.
3. API 컨트롤러와 DTO가 같은 경로·필드·응답 wrapper를 쓰는지 확인한다.
4. 작은 단위로 수정하고 `npm run build`로 문법/번들 오류를 확인한다.
5. 브라우저 Network에서 REST status/body, 소켓 연결과 이벤트를 확인한다.
6. 광장/방 기능은 두 브라우저 세션으로 입장·이동·퇴장·재접속을 시험한다.
7. Electron 전용 기능은 웹 성공 후 `npm run dev:electron`에서 별도 확인한다.

디버깅 우선순위는 브라우저 Console → Network → Pinia 상태 → 서버 로그 → DB 순서가 효율적이다.

## 9. 권장 리팩터링 순서

1. 실시간 프로토콜을 STOMP 또는 Socket.IO 하나로 통일한다.
2. WEP과 NestJS 서버의 REST/Socket.IO 계약을 OpenAPI 및 이벤트 표로 확정한다.
3. `CharacterView.vue`와 `PlazaView.vue`를 기능 컴포넌트/composable로 분리한다.
4. 응답 형식을 `ApiResponse<T>` 하나로 통일한다.
5. Vitest로 store/service 단위 테스트, Playwright로 로그인→광장 smoke test를 추가한다.
6. 환경별 URL, TURN, CORS, 업로드 설정을 명시적 환경 변수로 관리한다.
