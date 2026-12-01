# Reeklo Web · 리클로 웹

리클로의 Vue 3 웹 클라이언트입니다. Phaser로 2D 광장과 캐릭터를 표시하고, Socket.IO로 채팅·이동·온라인 타자 게임을 연결합니다. 한국어와 영어는 `vue-i18n`으로 제공합니다.

이 저장소는 Next.js 프로젝트가 아닙니다. 백엔드는 별도 [reeklo-server](https://github.com/seemit99/reeklo-server)의 NestJS 애플리케이션입니다.

## 로컬 실행

Node.js 22와 npm, 로컬에서 실행 중인 Reeklo 백엔드가 필요합니다. 먼저 백엔드의 README에 따라 PostgreSQL과 서버를 준비하고, 서버의 환경 변수에 `PORT=8080`을 설정하세요.

```sh
npm ci
npm run dev
```

브라우저에서 `http://localhost:5173/`를 엽니다. 개발 서버는 `/api`, `/uploads`, `/ws` 요청을 `localhost:8080`으로 전달합니다. 기본 설정으로 공식 운영 서버에 연결하지 않습니다. 백엔드의 기본 포트 3000을 그대로 쓴다면 `vite.config.js`의 프록시 대상도 함께 바꿔야 합니다.

주요 진입점:

| 경로 | 화면 |
| --- | --- |
| `/` | 광장 웹 앱 |
| `/en/` | 영어 진입 페이지 |
| `/game/` | 온라인 타자 땅따먹기 |
| `/en/game/` | 타자 게임 영어 진입 페이지 |

광장 앱의 내부 이동에는 해시 라우팅을 사용합니다. 회원가입, 로그인, 게스트 입장, 채팅과 게임에는 실행 중인 백엔드가 필요합니다. 빈 데이터베이스의 광장·아이템 데이터 준비 방법은 백엔드 README를 확인하세요.

## API 및 실시간 연결

같은 출처의 프록시를 사용하는 위 설정에서는 프런트엔드 환경 변수가 필요하지 않습니다. 다른 로컬 서버를 연결할 때만 저장소 루트의 `.env`에 다음 변수를 설정할 수 있습니다.

| 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | 빈 문자열, 현재 출처 | REST API 서버의 출처. `/api`를 뒤에 붙이지 않습니다. |
| `VITE_WS_URL` | API 출처 또는 현재 출처 | 광장 Socket.IO 서버의 출처. 소켓 경로는 `/ws`입니다. |

예: `VITE_API_BASE_URL=http://localhost:8080`. 환경 변수 변경 후 개발 서버를 다시 시작하세요. `VITE_*` 값은 브라우저에 전달되므로 비밀번호나 서버 API 키를 넣지 마세요.

타자 게임은 현재 출처의 `/typing-game` 네임스페이스와 `/ws` 경로를 사용하며 위 소켓 환경 변수를 읽지 않습니다. 따라서 개발 시에는 Vite의 `/ws` 프록시를, 배포 시에는 같은 도메인의 WebSocket 프록시를 유지해야 합니다. 업로드 이미지도 `/uploads` 경로로 제공해야 합니다.

## 캐릭터와 배경 자산

기존 캐릭터·배경 이미지는 소유자의 허가를 받아 저장소에 포함되어 있습니다. 코드의 AGPL-3.0-only 라이선스가 이미지를 같은 조건으로 재라이선스하는 것은 아닙니다. 자산의 이용·수정·재배포에는 별도로 명시된 라이선스 또는 소유자의 허락이 적용됩니다. 자세한 범위는 [LICENSE_SCOPE.md](LICENSE_SCOPE.md)를 확인하세요.

광장 표시에는 아래 파일이 필요합니다.

```text
public/character/base/head.png
public/character/base/body.png
public/character/base/left_arm.png
public/character/base/right_arm.png
public/character/base/left_leg.png
public/character/base/right_leg.png
public/maps/plaza-background-v1.jpg
```

캐릭터 파츠는 360×480 투명 캔버스에서 각 신체 부위가 제자리에 배치된 PNG 형식입니다. 배경은 1920×1440 게임 영역에 맞춰 표시됩니다. 대체 자산을 사용할 때도 위 경로와 캔버스 배치를 유지하세요. 마켓·사용자 꾸미기 이미지는 별도로 자신의 백엔드와 업로드 저장소에서 제공해야 합니다.

## 빌드와 확인

```sh
npm run build
node --test
```

빌드 결과는 `dist/`입니다. `npm run preview`는 정적 결과를 확인하는 도구이며, API·업로드·WebSocket 프록시가 있는 운영 서버를 대신하지 않습니다.

배포할 때는 `/api`와 `/uploads`를 백엔드로 전달하고 `/ws`에 WebSocket 업그레이드를 지원하는 프록시를 설정하세요. HTML의 canonical·공유 메타데이터와 `public/robots.txt`, `public/sitemap.xml`은 자신의 도메인에 맞춰 변경하세요. 음성 채팅에는 마이크 권한이 필요하며, 실제 도메인에서는 HTTPS를 사용해야 합니다.

GitHub CI는 빌드와 테스트만 수행합니다. 저장소의 변경 사항을 운영 서버에 자동 배포하거나 유료 외부 리뷰 API를 호출하지 않습니다.

## Electron 데스크톱 앱

`electron/main.js`, `electron/preload.js`와 `electron-builder.yml`이 데스크톱 셸을 구성합니다. `npm run dev:electron`은 로컬 Vite 화면을 열고, `npm run build:electron`은 Electron 셸을 패키징합니다.

패키징된 앱은 `dist/`를 내장해 실행하는 방식이 아니라 웹사이트를 엽니다. 기본 주소는 `https://reeklo.com`이며, 자신의 서비스를 연결하려면 앱 실행 환경에 `REEKLO_URL`을 지정하세요. 이 값은 Vite 빌드 변수가 아니라 Electron 실행 시 읽는 환경 변수입니다.

## 구조

| 경로 | 역할 |
| --- | --- |
| `src/views/`, `src/components/` | 화면과 UI |
| `src/game/` | Phaser 광장·캐릭터 |
| `src/stores/`, `src/services/` | 상태 관리·API·실시간 통신 |
| `src/typing-game/` | 타자 땅따먹기 클라이언트 |
| `src/i18n/` | 한국어·영어 메시지 |
| `electron/`, `electron-builder.yml` | 데스크톱 셸·패키징 설정 |
| `test/` | Node.js 테스트 |

## 라이선스와 기여

리클로의 원본 소스 코드는 **AGPL-3.0-only**로 제공합니다. 전체 조건은 [LICENSE](LICENSE)를 확인하세요. 수정 버전을 네트워크 서비스로 운영할 때에는 그 버전의 대응 소스를 서비스 이용자가 받을 수 있도록 제공해야 합니다. 제3자 라이브러리와 별도 라이선스가 표시된 자료에는 각각의 라이선스가 적용됩니다. 리클로 이름·로고 및 사용자 업로드에 대한 권리가 이 코드 라이선스로 자동 부여되지는 않습니다.

기여 방법은 [CONTRIBUTING.md](CONTRIBUTING.md)를 참고하세요.

## English quick start

Reeklo Web is a Vue 3 / Vite / Phaser client, with a separate NestJS backend. Use Node.js 22, run your own backend on port 8080, then run `npm ci` and `npm run dev`. Open `http://localhost:5173/`; Vite proxies API, uploads and Socket.IO requests to your local backend. No production service is required by the default development configuration.

Run `npm run build` and `node --test` before contributing. GitHub CI only builds and tests; it does not deploy production or call paid review APIs. The typing game uses the same-origin `/ws` endpoint. Existing plaza artwork is included with its owner's authorization and is governed separately from the AGPL-3.0-only code license; see [LICENSE_SCOPE.md](LICENSE_SCOPE.md). Third-party notices remain applicable.

Electron development opens local Vite. The packaged Electron shell opens `REEKLO_URL`, defaulting to `https://reeklo.com`; it does not bundle the Vite `dist/` application.
