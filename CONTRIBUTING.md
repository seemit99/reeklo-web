# 리클로 웹 기여 안내

버그 수정, 번역, 접근성 개선과 기능 제안을 환영합니다. 큰 동작 변경은 구현 전에 이슈로 목적과 예상 동작을 설명해 주세요.

## 개발 흐름

1. [README](README.md)에 따라 자신의 로컬 백엔드와 웹 개발 서버를 실행합니다.
2. 작업 브랜치를 만들고 하나의 문제에 집중합니다.
3. 수정한 화면을 확인하고 `npm run build`, `node --test`를 실행합니다. 기존 테스트가 다루지 않는 동작 변경에는 필요한 검증을 추가합니다.
4. PR에 문제, 변경 후 동작, 확인 방법을 적습니다. 화면 변경은 필요한 경우 개인정보 없는 스크린샷을 첨부합니다.

실제 운영 계정이나 운영 서버를 테스트 대상으로 사용하지 마세요. `.env`, 인증 정보, 사용자 채팅·업로드 및 로컬 빌드 결과는 PR에 포함하지 않습니다.

## 코드와 번역

- 기존 Vue Composition API, Pinia와 서비스 모듈 구조를 따릅니다.
- 사용자에게 보이는 문구는 `src/i18n/`의 한국어·영어 메시지에 함께 반영합니다.
- 채팅·게임 변경은 입장, 퇴장, 재접속과 다른 이용자에게 보이는 동작을 확인합니다.
- API나 소켓 이벤트를 변경하면 백엔드에 필요한 변경을 PR에 함께 설명합니다.
- 설명과 테스트 결과는 한국어나 영어로 작성해도 됩니다.

## 코드 및 자산의 권리

공개할 권한이 있는 기여만 제출해 주세요. 리클로의 원본 코드에 대한 기여는 프로젝트의 **AGPL-3.0-only** 조건으로 제공하며, 기존 제3자 코드의 저작권 표시와 라이선스를 유지합니다. 다른 라이선스의 코드를 포함할 때에는 출처와 적용 조건을 명확히 적고 호환 여부를 확인합니다.

이미지·폰트·음원은 코드와 별도로 출처, 작성자, 재배포 가능한 라이선스를 제시해야 합니다. 사용자 업로드나 출처가 확인되지 않은 게임 자산을 추가하지 마세요. 리클로의 코드 라이선스만으로 이름·로고나 별도 자산을 재사용할 권리를 얻는 것은 아닙니다.

## English

Use your own local backend, keep each PR focused, and describe the problem, resulting behavior and verification. Run `npm run build` and `node --test`. Update Korean and English messages together. Contributions to original project code are provided under AGPL-3.0-only; retain third-party notices and document independently licensed assets. Do not include credentials, production user data or artwork without redistribution rights.
