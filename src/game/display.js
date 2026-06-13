// 고해상도(Retina) 렌더링 설정 — 캔버스를 물리 픽셀 크기로 만들고 CSS로 줄여서 표시
// DPR을 곱한 만큼 카메라 줌도 곱해야 화면에 보이는 월드 범위가 동일하게 유지된다
export const DPR = Math.min(window.devicePixelRatio || 1, 3)

// Phaser Text는 자체 캔버스에 그려져 카메라 줌만큼 확대되면 흐려짐 — 미리 고해상도로 렌더
export const TEXT_RESOLUTION = Math.min(DPR * 2, 5)

// 광장 카메라 줌(사용자 체감 배율) 범위/기본값
export const ZOOM_MIN = 0.7
export const ZOOM_MAX = 4.0

// 모바일은 화면이 작아 같은 배율도 훨씬 가깝게 보임 → 기본 줌을 낮춤
export const IS_MOBILE = (typeof window !== 'undefined') &&
  (window.matchMedia?.('(max-width: 700px)').matches || 'ontouchstart' in window)
export const ZOOM_DEFAULT = IS_MOBILE ? 1.8 : 3.3
// 모바일에서 이 값보다 크게 저장돼 있으면(데스크톱 기본값이 넘어온 경우 등) 기본값으로 되돌림
export const ZOOM_MOBILE_MAX_DEFAULT = 2.5
