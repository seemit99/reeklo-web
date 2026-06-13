# Reeklo Frontend — Claude 개발 가이드

## 프로젝트 개요
게이머 특화 2D 가상 소셜 공간의 프론트엔드. Vue.js + Phaser.js 기반 2D 멀티플레이어 클라이언트.
Electron으로 데스크탑 앱 빌드 가능.

## 기술 스택
- **프레임워크**: Vue 3.4 + Vue Router 4 + Pinia 2
- **2D 엔진**: Phaser 3.60 (Arcade Physics)
- **실시간**: @stomp/stompjs + sockjs-client
- **음성**: WebRTC (RTCPeerConnection)
- **HTTP**: Axios
- **빌드**: Vite 5
- **데스크탑**: Electron 28

## 프로젝트 구조
```
src/
├── main.js                  # Vue 앱 엔트리
├── App.vue                  # 루트 (RouterView)
├── game/
│   ├── GameScene.js         # 메인 Phaser 씬
│   ├── Player.js            # 내 캐릭터 (보라색, speed 180)
│   ├── OtherPlayer.js       # 다른 유저 (주황색)
│   ├── MapManager.js        # 맵 (40x30 타일, 48px)
│   └── ProximityDetector.js # 근접 감지 (200px)
├── components/plaza/
│   ├── PhaserCanvas.vue     # Phaser 마운트 컴포넌트
│   └── ChatPanel.vue        # 채팅 패널
├── views/
│   ├── LoginView.vue        # 로그인/회원가입
│   ├── LobbyView.vue        # 광장 목록
│   ├── PlazaView.vue        # 광장 (게임 + 채팅 + 방목록)
│   ├── RoomView.vue         # 방 (채팅 + 음성)
│   └── CharacterView.vue    # 캐릭터 커스터마이징
├── stores/
│   ├── userStore.js         # 인증, 유저 정보
│   ├── socketStore.js       # STOMP 연결 관리
│   ├── characterStore.js    # 캐릭터 파츠/프리셋
│   └── roomStore.js         # 광장/방 상태
├── services/
│   ├── api.js               # Axios 인스턴스 (인터셉터)
│   └── webrtc.js            # WebRTC 피어 연결
├── router/index.js          # 라우팅 + 인증 가드
└── assets/styles/global.css # CSS 변수
```

## 라우트
| 경로 | 컴포넌트 | 인증 |
|------|---------|------|
| `/login` | LoginView | X |
| `/lobby` | LobbyView | O |
| `/plaza/:id` | PlazaView | O |
| `/room/:id` | RoomView | O |
| `/character` | CharacterView | O |

## Phaser 게임 아키텍처
- **GameScene**: 메인 씬. Player + Map + OtherPlayers + ProximityDetector 관리
- **Player**: WASD/방향키 이동, 파츠 이미지 레이어링, 채팅 버블
- **OtherPlayer**: STOMP으로 위치 수신, tween 기반 부드러운 이동 (80ms)
- **MapManager**: 1920x1440px 월드, 체커보드 바닥, 중앙 광장 존
- **ProximityDetector**: 200px 이내 접근 시 onEnter/onLeave 콜백 → WebRTC 트리거
- **위치 동기화**: 50ms 간격 throttle로 STOMP publish

## WebSocket (STOMP) 패턴
```javascript
// 구독
socketStore.subscribe('/topic/plaza/{id}/positions', callback)
// 발행
socketStore.publish('/app/plaza/{id}/position', { x, y, direction })
```

## 코딩 컨벤션
- **상태 관리**: Pinia store (Composition API 스타일)
- **컴포넌트**: Vue 3 `<script setup>` + Composition API
- **스타일**: `<style scoped>`, CSS 변수 사용
- **색상 팔레트**: primary=#7c3aed, bg=#1a1a2e, surface=#16213e
- **API 호출**: stores에서 api.js 인스턴스 사용
- **에러 처리**: API 인터셉터에서 401 자동 처리

## Electron
- `electron/main.js` — 메인 프로세스, BrowserWindow
- `electron/preload.js` — contextBridge로 IPC 노출
- `window.electronAPI.startVoice(userId)` 등

## 환경변수
```
VITE_API_BASE_URL=http://localhost:8080
VITE_WS_URL=ws://localhost:8080/ws
VITE_APP_NAME=GamerSpace
```

## 빌드 & 실행
```bash
npm install
npm run dev              # 개발 서버 (localhost:5173)
npm run dev:electron     # Electron 개발 모드
npm run build            # 프로덕션 빌드
npm run build:electron   # Electron 패키징
```

## Vite 프록시
- `/api` → `http://localhost:8080`
- `/uploads` → `http://localhost:8080`
- `/ws` → `ws://localhost:8080`

## 앞으로 구현할 기능
1. **WebRTC 음성 완성** — ProximityDetector + 실제 음성 스트림 연결/해제 UI
2. **캐릭터 파츠 고도화** — 업로드, 미리보기, 애니메이션
3. **파티 모집 깃발 UI** — 광장에 클릭 가능한 깃발 오브젝트
4. **마켓플레이스 뷰** — 검색, 필터, 구매 UI
5. **광고판 오브젝트** — 맵 내 인터랙티브 배너
