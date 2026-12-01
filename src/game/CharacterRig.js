import Phaser from 'phaser'
import { RIG_SPEC } from './rigSpec'
import { basePartUrl } from './baseAppearance'
export { DEFAULT_LAYER_ORDER, parseRigPivots, serializeRigPivots } from './rigAppearance'
import { DEFAULT_LAYER_ORDER } from './rigAppearance'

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

const SLOT_TO_TYPE = Object.fromEntries(Object.entries(TYPE_TO_SLOT).map(([type, slot]) => [slot, type]))

// 기본 레이어 순서 (뒤 → 앞) — 왼팔은 몸통(자켓) 뒤, 다리는 치마 뒤
/**
 * 종이인형(퍼펫) 방식 캐릭터 리그.
 * 모든 파츠는 360x480 표준 캔버스에 제자리 배치된 PNG (public/character/base/*).
 * 같은 규격으로 만든 커스텀 파츠는 슬롯 텍스처 교체만으로 동일하게 애니메이션된다.
 */
export default class CharacterRig {
  static preload(scene) {
    for (const slot of RIG_SPEC.zOrder) {
      const key = 'base_' + slot
      if (!scene.textures.exists(key)) scene.load.image(key, basePartUrl(slot))
    }
  }

  constructor(scene, x, y, { scale = 0.12 } = {}) {
    this.scene = scene
    this.baseScale = scale
    this.container = scene.add.container(x, y)
    this.images = {}
    this.basePos = {}
    this.customPivots = {}   // 사용자 뼈대 조정값 {HEAD:{x,y},...}
    this.partPivots = {}     // 현재 착용 파츠에 명시된 피벗 {slot:{x,y}}
    this.slotKey = {}        // 슬롯별 현재 논리 텍스처 키 (LOD 접미사 제외)
    this._camZoom = 1        // 마지막으로 전달받은 카메라 줌 (LOD 선택용)
    this.t = 0
    this.moveAmount = 0   // 0=idle ↔ 1=walk (부드러운 전환)
    this.flipped = false
    this.speaking = false

    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight

    // 말하는 중 초록 발광 아우라 (모든 파츠 뒤) — 기본 숨김
    this.glow = scene.add.image(0, CH * 0.1, CharacterRig._ensureGlowTexture(scene))
      .setOrigin(0.5)
      .setVisible(false)
      .setBlendMode(Phaser.BlendModes.ADD)
    this.glow.setDisplaySize(CW * 1.7, CH * 1.5)
    this.container.add(this.glow)

    for (const slot of [...RIG_SPEC.zOrder, 'accessory']) {
      const pivot = this._pivotFor(slot)
      // 악세서리는 기본 파츠가 없음 — 빈 텍스처로 만들어 숨겨두고 파츠 적용 시 표시
      const img = slot === 'accessory'
        ? scene.add.image(0, 0, '__DEFAULT').setVisible(false)
        : scene.add.image(0, 0, this.baseTexture(slot))
      // origin을 관절 피벗에 두고, 피벗이 캔버스 상 제 위치(컨테이너 중심 기준)에 오도록 배치
      img.setOrigin(pivot.x / CW, pivot.y / CH)
      const px = pivot.x - CW / 2
      const py = pivot.y - CH / 2
      img.setPosition(px, py)
      this.images[slot] = img
      this.basePos[slot] = { x: px, y: py }
      if (slot !== 'accessory') this.slotKey[slot] = this.baseTexture(slot)
      this.container.add(img)
    }
    this.container.setScale(scale)
  }

  /**
   * 고품질 사전 축소본(LOD) 생성 — WebGL 선형 필터는 큰 배율 축소에서 계단/뭉개짐이 심하다
   * (NPOT 텍스처라 밉맵 불가). level: 1=1/2, 2=1/4 크기.
   */
  static _ensureLod(scene, key, level) {
    const lodKey = `${key}_lod${level}`
    if (scene.textures.exists(lodKey)) return lodKey
    if (!scene.textures.exists(key)) return null
    const src = scene.textures.get(key).getSourceImage()
    if (!src?.width) return null
    let cur = src
    for (let i = 0; i < level; i++) {   // 절반씩 단계 축소 — 한 번에 줄이는 것보다 품질이 좋다
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(cur.width / 2))
      c.height = Math.max(1, Math.round(cur.height / 2))
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(cur, 0, 0, c.width, c.height)
      cur = c
    }
    scene.textures.addCanvas(lodKey, cur)
    return lodKey
  }

  /**
   * 카메라 줌에 맞는 LOD 텍스처 적용. 화면 샘플링 배율이 0.5~1.0 사이가 되는 단계를 고른다.
   * camZoom 생략 시 마지막 값으로 재적용 (파츠 교체 후 호출용).
   */
  updateLOD(camZoom) {
    if (camZoom != null) this._camZoom = camZoom
    const eff = this.baseScale * this._camZoom
    if (!(eff > 0)) return
    const level = Math.max(0, Math.min(2, Math.floor(Math.log2(1 / eff))))
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    for (const [slot, key] of Object.entries(this.slotKey)) {
      const img = this.images[slot]
      const want = (level > 0 && CharacterRig._ensureLod(this.scene, key, level)) || key
      if (img && img.texture.key !== want) {
        img.setTexture(want)
        img.setDisplaySize(CW, CH)   // LOD 크기와 무관하게 동일 좌표계 유지
      }
    }
  }

  /** 슬롯 관절(피벗) 재적용 — origin/배치/바운스 기준점을 함께 갱신 */
  _applyPivot(slot, pivot) {
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    const img = this.images[slot]
    img.setOrigin(pivot.x / CW, pivot.y / CH)
    const px = pivot.x - CW / 2
    const py = pivot.y - CH / 2
    img.setPosition(px, py)
    this.basePos[slot] = { x: px, y: py }
  }

  _pivotFor(slot) {
    return this.partPivots[slot]
      ?? this.customPivots[SLOT_TO_TYPE[slot]]
      ?? RIG_SPEC.parts[slot].pivot
  }

  /**
   * 사용자 뼈대 조정값 적용 ({HEAD:{x,y},...}).
   * 현재 파츠 자체 피벗 > 사용자 조정값 > 공통 기본 피벗 순서를 유지한다.
   */
  setPivots(pivotMap) {
    this.customPivots = pivotMap || {}
    for (const slot of Object.values(TYPE_TO_SLOT)) {
      this._applyPivot(slot, this._pivotFor(slot))
    }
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

  /** 초록 발광 텍스처 1회 생성 (라디얼 그라데이션) */
  static _ensureGlowTexture(scene) {
    const key = 'speak_glow'
    if (scene.textures.exists(key)) return key
    const size = 256
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(74, 222, 128, 0.9)')
    g.addColorStop(0.45, 'rgba(34, 197, 94, 0.45)')
    g.addColorStop(1, 'rgba(34, 197, 94, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    scene.textures.addCanvas(key, c)
    return key
  }

  /** 말하는 중 상태 토글 — 초록 아우라 표시/숨김 */
  setSpeaking(on) {
    if (this.speaking === on) return
    this.speaking = on
    this.glow.setVisible(on)
  }

  /** 캐릭터 영역 우클릭 콜백 등록 (컨텍스트 메뉴용) */
  makeInteractive(onRightClick) {
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    this.container.setInteractive(
      new Phaser.Geom.Rectangle(-CW / 2, -CH / 2, CW, CH),
      Phaser.Geom.Rectangle.Contains
    )
    this.container.on('pointerdown', (pointer) => {
      if (pointer.rightButtonDown()) onRightClick(pointer)
    })
  }

  setFlipX(flip) {
    if (this.flipped === flip) return
    this.flipped = flip
    this.container.scaleX = (flip ? -1 : 1) * this.baseScale
  }

  /** 매 프레임 호출. moving=true면 걷기, 아니면 idle 애니메이션 */
  update(deltaMs, moving) {
    this.t += deltaMs

    // 말하는 중이면 아우라를 부드럽게 맥동 (라디얼 글로우라 좌우반전 영향 없음)
    if (this.speaking) {
      this.glow.setAlpha(0.75 + Math.sin(this.t / 140) * 0.25)
    }

    const target = moving ? 1 : 0
    this.moveAmount += (target - this.moveAmount) * Math.min(1, deltaMs / 120)
    const m = this.moveAmount
    const tSec = this.t / 1000
    const DEG = Math.PI / 180

    const walk = tSec * 7           // 걷기 스윙 주기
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
    // Every call replaces the whole outfit. Invalidate prior loader callbacks,
    // including when the next outfit is empty or a slot returns to its base part.
    this.resetParts()
    const revision = this._partsRevision
    if (!parts || parts.length === 0) return
    // Older socket/preset responses may still contain retired built-in male parts.
    // Ignore only that reserved default namespace; uploaded custom parts remain intact.
    const retiredBase = /^\/character\/male\/(?:head|body|left_arm|right_arm|left_leg|right_leg)(?:-v\d+)?\.png(?:[?#].*)?$/
    const valid = parts.filter(p => p.url && TYPE_TO_SLOT[p.type] && !retiredBase.test(p.url))
    if (valid.length === 0) return

    const texKey = (url) => 'cp_' + url.replace(/[^a-z0-9]/gi, '_')
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    const apply = () => {
      if (this._destroyed || revision !== this._partsRevision) return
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
          this.slotKey[slot] = key
          // 피벗 없는 파츠로 교체하면 공통 기본 관절로 돌아간다.
          if (p.pivotX != null && p.pivotY != null) this.partPivots[slot] = { x: p.pivotX, y: p.pivotY }
          else delete this.partPivots[slot]
          this._applyPivot(slot, this._pivotFor(slot))
        }
      })
      this.updateLOD()   // 새 텍스처에 현재 줌 LOD 재적용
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

  baseTexture(slot) { return 'base_' + slot }

  // Compatibility with existing appearance events; all accounts use one base.
  setBaseGender() {}

  resetParts() {
    this._partsRevision = (this._partsRevision || 0) + 1
    if (this._destroyed) return
    const CW = RIG_SPEC.canvasWidth
    const CH = RIG_SPEC.canvasHeight
    this.partPivots = {}
    this.images.accessory.setVisible(false)
    delete this.slotKey.accessory
    this._applyPivot('accessory', this._pivotFor('accessory'))
    for (const slot of RIG_SPEC.zOrder) {
      const img = this.images[slot]
      img.setTexture(this.baseTexture(slot))
      img.setDisplaySize(CW, CH)
      this.slotKey[slot] = this.baseTexture(slot)
      // 커스텀 피벗 적용분 원복
      this._applyPivot(slot, this._pivotFor(slot))
    }
    this.updateLOD()
  }

  destroy() {
    this._destroyed = true
    this._partsRevision = (this._partsRevision || 0) + 1
    this.container.destroy()  // 자식 이미지도 함께 파괴됨
  }
}
