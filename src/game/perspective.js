const MIN_SCALE = 0.72
const MAX_SCALE = 1.28
const PERSPECTIVE_STRENGTH = 0.56

/**
 * 내 캐릭터를 원근 기준점(항상 1배)으로 삼는다.
 * 기준점보다 화면 위에 있는 대상은 작게, 아래에 있는 대상은 크게 보인다.
 */
export function getPerspectiveScale(y, focusY, visibleWorldHeight) {
  if (!(visibleWorldHeight > 0)) return 1
  const relativeY = (y - focusY) / visibleWorldHeight
  const scale = 1 + relativeY * PERSPECTIVE_STRENGTH
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale))
}
