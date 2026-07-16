const FADE_START_DISTANCE = 320
const FADE_END_DISTANCE = 680
const MIN_ALPHA = 0.3

/** 가까운 상대는 선명하게, 멀리 있는 상대는 서서히 반투명하게 표시한다. */
export function getDistanceAlpha(distance) {
  if (distance <= FADE_START_DISTANCE) return 1
  if (distance >= FADE_END_DISTANCE) return MIN_ALPHA

  const t = (distance - FADE_START_DISTANCE) / (FADE_END_DISTANCE - FADE_START_DISTANCE)
  // 경계가 눈에 띄지 않도록 smoothstep 곡선을 사용한다.
  const smooth = t * t * (3 - 2 * t)
  return 1 - (1 - MIN_ALPHA) * smooth
}
