import { RIG_SPEC } from './rigSpec'

// DB 파츠 타입 → 리그 슬롯
const TYPE_TO_SLOT = {
  HEAD: 'head',
  BODY: 'body',
  ARM_L: 'left_arm',
  ARM_R: 'right_arm',
  LEG_L: 'left_leg',
  LEG_R: 'right_leg',
  ACCESSORY: 'accessory'   // 기본 텍스처 없음 — 파츠 적용 시에만 표시, 머리를 따라 움직임
}

// 기본 레이어 순서 (뒤 → 앞)
export const DEFAULT_LAYER_ORDER = ['ARM_R', 'BODY', 'LEG_R', 'LEG_L', 'ARM_L', 'HEAD', 'ACCESSORY']

/**
 * 종이인형(퍼펫) 방식 캐릭터 리그.
 * 모든 파츠는 360x480 표준 캔버스에 제자리 배치된 PNG (public/character/base/*).
 * 같은 규격으로 만든 커스텀 파츠는 슬롯 텍스처 교체만으로 동일하게 애니메이션된다.
 */
export default class CharacterRig {
  static preload(scene) {
    for (const slot of RIG_SPEC.zOrder) {
      if (!scene.textures.exists('base_' + slot)) {
        scene.load.image('base_' + slot, '/character/base/' + slot + '.png')
      }
    }
  }

  constructor(scene, x, y, { scale = 0.12 } = {}) {
    this.scene = scene
    this.baseScale = scale
    this.container = scene.add.container(x, y)
    this.images = {}
    this.basePos = {}
    this.t = 0
    this.moveAmount = 0   // 0=idle ↔ 1=walk (부드러운 전환)
    this.flipped = false

    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    for (const slot of [...RIG_SPEC.zOrder, 'accessory']) {
      const pivot = RIG_SPEC.parts[slot].pivot
      // 악세서리는 기본 파츠가 없음 — 빈 텍스처로 만들어 숨겨두고 파츠 적용 시 표시
      const img = slot === 'accessory'
        ? scene.add.image(0, 0, '__DEFAULT').setVisible(false)
        : scene.add.image(0, 0, 'base_' + slot)
      // origin을 관절 피벗에 두고, 피벗이 캔버스 상 제 위치(컨테이너 중심 기준)에 오도록 배치
      img.setOrigin(pivot.x / CW, pivot.y / CH)
      const px = pivot.x - CW / 2
      const py = pivot.y - CH / 2
      img.setPosition(px, py)
      this.images[slot] = img
      this.basePos[slot] = { x: px, y: py }
      this.container.add(img)
    }
    this.container.setScale(scale)
  }

  /**
   * 부위별 레이어 순서 적용 (뒤 → 앞 타입 배열, 예: ['HEAD','BODY',...]).
   * 빠진 슬롯은 기본 순서로 뒤에 보충된다.
   */
  setLayerOrder(order) {
    if (!order?.length) return
    const valid = order.filter(t => TYPE_TO_SLOT[t])
    const full = [...valid, ...DEFAULT_LAYER_ORDER.filter(t => !valid.includes(t))]
    full.forEach(t => this.container.bringToTop(this.images[TYPE_TO_SLOT[t]]))
  }

  setPosition(x, y) { this.container.setPosition(x, y) }
  setDepth(d) { this.container.setDepth(d); return this }

  setFlipX(flip) {
    if (this.flipped === flip) return
    this.flipped = flip
    this.container.scaleX = (flip ? -1 : 1) * this.baseScale
  }

  /** 매 프레임 호출. moving=true면 걷기, 아니면 idle 애니메이션 */
  update(deltaMs, moving) {
    this.t += deltaMs
    const target = moving ? 1 : 0
    this.moveAmount += (target - this.moveAmount) * Math.min(1, deltaMs / 120)
    const m = this.moveAmount
    const tSec = this.t / 1000
    const DEG = Math.PI / 180

    const walk = tSec * 11          // 걷기 스윙 주기
    const idle = tSec * 2.2         // idle 주기

    // 팔: 걷기 스윙(좌우 반대 위상) + idle 살랑임
    const armSwing = Math.sin(walk) * 24 * m + Math.sin(idle) * 3 * (1 - m)
    this.images.left_arm.rotation = armSwing * DEG
    this.images.right_arm.rotation = -armSwing * DEG

    // 다리: 걷기 스윙만
    const legSwing = Math.sin(walk) * 16 * m
    this.images.left_leg.rotation = -legSwing * DEG
    this.images.right_leg.rotation = legSwing * DEG

    // 머리: idle 갸웃 + 걷기 미세 흔들림 (악세서리는 머리에 붙어 같이 움직임)
    this.images.head.rotation = (Math.sin(idle * 0.7) * 2.5 * (1 - m) + Math.sin(walk) * 1.2 * m) * DEG
    this.images.accessory.rotation = this.images.head.rotation

    // 몸통/머리/팔/악세서리 바운스 (캔버스 좌표 기준, 다리는 고정)
    const bob = Math.abs(Math.sin(walk)) * -7 * m + Math.sin(idle) * -2.5 * (1 - m)
    for (const slot of ['body', 'head', 'left_arm', 'right_arm', 'accessory']) {
      this.images[slot].y = this.basePos[slot].y + bob
    }
  }

  /**
   * 커스텀 파츠 적용 — 표준 규격(360x480 제자리 배치) 이미지의 슬롯 텍스처 교체.
   * parts = [{ type: 'HEAD'|..., url }]
   */
  applyParts(parts) {
    if (!parts || parts.length === 0) return
    const valid = parts.filter(p => p.url && TYPE_TO_SLOT[p.type])
    if (valid.length === 0) return

    const texKey = (url) => 'cp_' + url.replace(/[^a-z0-9]/gi, '_')
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    const apply = () => {
      valid.forEach(p => {
        const key = texKey(p.url)
        if (!this.scene.textures.exists(key)) return
        // 표준 규격(가로:세로 = 3:4) 이미지만 적용 — 아니면 기본 파츠 유지
        const src = this.scene.textures.get(key).getSourceImage()
        const ratio = src.width / src.height
        if (Math.abs(ratio - CW / CH) > 0.01) {
          console.warn(`[CharacterRig] 규격(${CW}x${CH}) 미달 파츠 무시: ${p.type} ${src.width}x${src.height}`)
          return
        }
        const slot = TYPE_TO_SLOT[p.type]
        const img = this.images[slot]
        if (img) {
          img.setTexture(key)
          img.setVisible(true)        // 악세서리는 기본 숨김 상태에서 표시 전환
          img.setDisplaySize(CW, CH)  // 고해상도 규격(720x960 등)도 동일 좌표계로
          // 파츠별 관절(피벗) 오버라이드 — 없으면 rigSpec 기본값
          const pivot = (p.pivotX != null && p.pivotY != null)
            ? { x: p.pivotX, y: p.pivotY }
            : RIG_SPEC.parts[slot].pivot
          img.setOrigin(pivot.x / CW, pivot.y / CH)
          const px = pivot.x - CW / 2
          const py = pivot.y - CH / 2
          img.setPosition(px, py)
          this.basePos[slot] = { x: px, y: py }
        }
      })
    }
    const needLoad = valid.filter(p => !this.scene.textures.exists(texKey(p.url)))
    if (needLoad.length > 0) {
      needLoad.forEach(p => this.scene.load.image(texKey(p.url), p.url))
      this.scene.load.once('complete', apply)
      this.scene.load.start()
    } else {
      apply()
    }
  }

  resetParts() {
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    this.images.accessory.setVisible(false)
    for (const slot of RIG_SPEC.zOrder) {
      const img = this.images[slot]
      img.setTexture('base_' + slot)
      // 커스텀 피벗 적용분 원복
      const pivot = RIG_SPEC.parts[slot].pivot
      img.setOrigin(pivot.x / CW, pivot.y / CH)
      const px = pivot.x - CW / 2
      const py = pivot.y - CH / 2
      img.setPosition(px, py)
      this.basePos[slot] = { x: px, y: py }
    }
  }

  destroy() {
    this.container.destroy()  // 자식 이미지도 함께 파괴됨
  }
}
