// 고해상도(Retina) 렌더링 설정 — 캔버스를 물리 픽셀 크기로 만들고 CSS로 줄여서 표시
// DPR을 곱한 만큼 카메라 줌도 곱해야 화면에 보이는 월드 범위가 동일하게 유지된다
export const DPR = Math.min(window.devicePixelRatio || 1, 3)

// Phaser Text는 자체 캔버스에 그려져 카메라 줌만큼 확대되면 흐려짐 — 미리 고해상도로 렌더
export const TEXT_RESOLUTION = Math.min(DPR * 2, 5)

// 광장 카메라 줌(사용자 체감 배율) 범위/기본값
export const ZOOM_MIN = 0.7
export const ZOOM_MAX = 4.0

// 모바일은 화면이 작아 같은 배율도 훨씬 가깝게 보임 → 기본 줌을 크게 낮춤
export const IS_MOBILE = (typeof window !== 'undefined') &&
  (window.matchMedia?.('(pointer: coarse)').matches ||
   window.matchMedia?.('(max-width: 820px)').matches ||
   'ontouchstart' in window)
export const ZOOM_DEFAULT = IS_MOBILE ? 1.1 : 3.3
// 모바일에서 저장된 줌은 이 값으로 상한을 둔다 (과거 데스크톱 배율이 남아 너무 가깝던 문제)
export const ZOOM_MOBILE_MAX = 1.4
