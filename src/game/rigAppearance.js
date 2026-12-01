export const DEFAULT_LAYER_ORDER = ['ARM_L', 'LEG_R', 'LEG_L', 'BODY', 'ARM_R', 'HEAD', 'ACCESSORY']

// 사용자 뼈대 관절 좌표 CSV("HEAD:182:229,...") ↔ {HEAD:{x,y},...}
export function parseRigPivots(csv) {
  if (!csv) return {}
  const out = {}
  for (const tok of csv.split(',')) {
    const [t, x, y] = tok.split(':')
    if (DEFAULT_LAYER_ORDER.includes(t) && isFinite(+x) && isFinite(+y)) out[t] = { x: +x, y: +y }
  }
  return out
}
export function serializeRigPivots(map) {
  const toks = Object.entries(map || {}).map(([t, p]) => `${t}:${Math.round(p.x)}:${Math.round(p.y)}`)
  return toks.length ? toks.join(',') : null
}
