const MIN_SCALE = 0.72
const MAX_SCALE = 1.28

/**
 * 화면 위쪽은 멀리, 아래쪽은 가까이 보이게 만드는 2D 원근 배율.
 * 실제 월드 좌표는 바꾸지 않고 캐릭터의 표시 크기만 변경한다.
 */
export function getPerspectiveScale(y, worldHeight) {
  if (!(worldHeight > 0)) return 1
  const t = Math.max(0, Math.min(1, y / worldHeight))
  return MIN_SCALE + (MAX_SCALE - MIN_SCALE) * t
}
