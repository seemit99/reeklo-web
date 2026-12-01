export const BASE_SLOTS = { HEAD: 'head', BODY: 'body', ARM_L: 'left_arm', ARM_R: 'right_arm', LEG_L: 'left_leg', LEG_R: 'right_leg' }
export function basePartUrl(slot) {
  return `/character/base/${slot}.png`
}
export function baseAppearanceParts() {
  return Object.entries(BASE_SLOTS).map(([type, slot]) => ({ type, url: basePartUrl(slot) }))
}
