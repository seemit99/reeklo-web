import { t, translateServerMessage } from '@/i18n'
import Phaser from 'phaser'
import Player from './Player'
import OtherPlayer from './OtherPlayer'
import MapManager from './MapManager'
import ProximityDetector from './ProximityDetector'
import CharacterRig, { DEFAULT_LAYER_ORDER } from './CharacterRig'
import { DPR, ZOOM_MIN, ZOOM_MAX, ZOOM_DEFAULT, TEXT_RESOLUTION } from './display'
import { DECOR_EMOJI } from './decor'

export default class GameScene extends Phaser.Scene {
  constructor() {
    super({ key: 'GameScene' })
    this.player = null
    this.otherPlayers = new Map()
    this.mapManager = null
    this.proximityDetector = new ProximityDetector(200)
    this.positionTimer = 0
    this.POSITION_INTERVAL = 50  // ms

    // 외부(Vue)에서 주입하는 콜백
    this.onPositionUpdate = null  // ({ x, y, direction }) => void
    this.onProximityEnter = null  // (userId) => void
    this.onProximityLeave = null  // (userId) => void
    this.onZoomChange     = null  // (userZoom) => void
    this.onPlayerContext  = null  // ({userId, nickname, x, y}) => void — 캐릭터 우클릭

    this.userZoom = ZOOM_DEFAULT  // 사용자 체감 배율 (카메라 실제 줌 = userZoom * DPR)
    this.showNicknames = true
    this.myUserId = null

    // 개인 광장 꾸미기
    this.decorations = new Map()   // id → Phaser.Text
    this.decorEditMode = false
    this.selectedDecorId = null
    this.onDecorSelect = null       // (id|null) => void
    this._decorSeq = 0
  }

  setMyUserId(id) { this.myUserId = String(id) }

  preload() {
    CharacterRig.preload(this)
    MapManager.preload(this)
  }

  // 씬 시작 전/후 언제 호출돼도 동작 (PhaserCanvas가 ready 시점에 주입)
  setNickname(nickname) {
    this.pendingNickname = nickname
    this.player?.setIdentity(nickname, this.pendingGuildName)
  }

  setGuildName(guildName) {
    this.pendingGuildName = guildName || ''
    this.player?.setIdentity(this.pendingNickname, this.pendingGuildName)
  }

  create(data) {
    const nickname = this.pendingNickname || data?.nickname || t('world.me')

    this.mapManager = new MapManager(this)
    const { worldWidth, worldHeight } = this.mapManager.create()
    this.worldWidth = worldWidth
    this.worldHeight = worldHeight

    const spawn = this.mapManager.getSpawnPoint()
    this.player = new Player(this, spawn.x, spawn.y, nickname, this.pendingGuildName)
    if (this.pendingRigPivots) this.player.rig.setPivots(this.pendingRigPivots)
    if (this.pendingParts) {
      this.player.rig.setBaseGender(this.pendingAvatarGender)
      this.player.setParts(this.pendingParts)
    }
    if (this.pendingLayerOrder) this.player.rig.setLayerOrder(this.pendingLayerOrder)

    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight)
    // roundPixels=false: 줌이 높을 때 1월드픽셀 반올림이 화면에서 수 픽셀씩 튀는 것 방지 (서브픽셀 스크롤)
    this.cameras.main.startFollow(this.player.sprite, false, 0.1, 0.1)
    this.setUserZoom(this.userZoom)

    // 마우스 휠로 줌 조절
    this.input.on('wheel', (pointer, gameObjects, deltaX, deltaY) => {
      this.setUserZoom(this.userZoom * (deltaY > 0 ? 0.9 : 1.1))
    })

    this.cursors = this.input.keyboard.createCursorKeys()
    this.wasd = this.input.keyboard.addKeys({
      up:    Phaser.Input.Keyboard.KeyCodes.W,
      down:  Phaser.Input.Keyboard.KeyCodes.S,
      left:  Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D
    })

    // 터치/마우스 홀드 이동 — 캔버스 우클릭 메뉴 방지
    this.input.mouse?.disableContextMenu()

    // 홀드 이동은 "캔버스에서 시작한" 포인터만 인정 — HUD/이모트바/설정/속성창 등
    // DOM UI를 클릭할 때 캐릭터가 그쪽으로 이동하던 문제 방지
    this._holdMove = false
    this.input.on('pointerdown', (p, objsUnder) => {
      const t = p.event?.target
      this._holdMove = !t || t === this.game.canvas
      // 꾸미기 모드: 기존 가구는 클릭만 해도 선택하고, 빈 곳을 누르면 선택 해제한다.
      if (this.decorEditMode) {
        const decor = objsUnder?.find((obj) => obj.decorData)
        this._selectDecor(decor?.decorData.id ?? null)
      }
    })
    this.input.on('pointerup', () => { this._holdMove = false; this._moveSuppressed = false })
    this.input.on('gameout', () => { this._holdMove = false })
    this._moveSuppressed = false

    this.proximityDetector.onEnter = (userId) => this.onProximityEnter?.(userId)
    this.proximityDetector.onLeave = (userId) => this.onProximityLeave?.(userId)

    // 선택한 가구를 키보드 Delete/Backspace로도 제거한다.
    this.input.keyboard.on('keydown-DELETE', (event) => this.handleDecorationDeleteKey(event))
    this.input.keyboard.on('keydown-BACKSPACE', (event) => this.handleDecorationDeleteKey(event))
  }

  update(time, delta) {
    if (!this.player) return

    // 채팅 등 입력창에 포커스가 있으면 이동을 동결하고 키 캡처를 풀어 글자가 정상 입력되게 함
    const ae = document.activeElement
    // 꾸미기 모드에서는 캐릭터 이동을 막아 가구 배치에 집중
    const typing = this.decorEditMode
      || (!!ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable))
    if (typing !== this._typing) {
      this._typing = typing
      if (typing) {
        this.input.keyboard.resetKeys()
        this.input.keyboard.disableGlobalCapture()
      } else {
        this.input.keyboard.enableGlobalCapture()
      }
    }

    // 이동: 데스크톱은 우클릭 홀드, 모바일은 터치 홀드 — 좌클릭은 이동시키지 않음(그냥 클릭)
    let moveTarget = null
    const pointer = this.input.activePointer
    const moveByPointer = pointer.isDown && this._holdMove && !this._moveSuppressed
      && (pointer.wasTouch || pointer.rightButtonDown())
    if (!typing && moveByPointer) {
      pointer.updateWorldPoint(this.cameras.main)
      moveTarget = { x: pointer.worldX, y: pointer.worldY }
    }

    this.player.update(this.cursors, this.wasd, delta, typing, moveTarget)

    for (const other of this.otherPlayers.values()) {
      other.update(delta)
    }

    this.positionTimer += delta
    if (this.positionTimer >= this.POSITION_INTERVAL) {
      this.positionTimer = 0
      if (this.player.hasMoved && this.onPositionUpdate) {
        this.onPositionUpdate(this.player.getPosition())
        this.player.hasMoved = false
      }
    }

    this.proximityDetector.update(this.player, this.otherPlayers)
  }

  /**
   * 화면 줌 설정 (휠/설정 슬라이더 공용). create 전 호출이면 값만 보관 후 create에서 적용.
   * 월드(맵)가 화면보다 작아 보이지 않는 선까지만 축소를 허용한다.
   */
  setUserZoom(zoom) {
    if (!isFinite(zoom)) return this.userZoom
    if (!this.worldWidth || !this.cameras?.main) {
      this.userZoom = Phaser.Math.Clamp(zoom, ZOOM_MIN, ZOOM_MAX)
      return this.userZoom
    }
    // 캔버스는 물리 픽셀(DPR 배) 크기 — CSS 픽셀 기준 뷰포트가 월드를 넘지 않게 최소 줌 계산
    const minZoom = Math.max(
      ZOOM_MIN,
      (this.scale.width / DPR) / this.worldWidth,
      (this.scale.height / DPR) / this.worldHeight
    )
    this.userZoom = Phaser.Math.Clamp(zoom, minZoom, ZOOM_MAX)
    const camZoom = this.userZoom * DPR
    this.cameras.main.setZoom(camZoom)
    // 줌에 맞는 캐릭터 LOD 텍스처 적용 (축소 시 계단/뭉개짐 방지)
    this.player?.rig.updateLOD(camZoom)
    for (const other of this.otherPlayers.values()) other.rig.updateLOD(camZoom)
    this.onZoomChange?.(this.userZoom)
    return this.userZoom
  }

  // 내 캐릭터 파츠/레이어 순서/뼈대 적용 (Vue → Scene) — create 전에 호출되면 보관 후 적용
  applyCharacterParts(parts, layerOrder = null, rigPivots = null, avatarGender = 'female') {
    this.pendingAvatarGender = avatarGender
    this.pendingParts = parts
    this.player?.rig.setBaseGender(avatarGender)
    this.pendingLayerOrder = layerOrder
    this.pendingRigPivots = rigPivots
    if (rigPivots) this.player?.rig.setPivots(rigPivots)   // 파츠 적용 전에 (파츠 자체 피벗이 우선)
    this.player?.setParts(parts)
    if (layerOrder) this.player?.rig.setLayerOrder(layerOrder)
  }

  // 다른 유저 위치 업데이트 (Vue → Scene)
  // x/y가 null이면 아직 움직이지 않은 유저 → 스폰 지점에 생성
  updateOtherPlayer(userId, x, y, direction, nickname, parts, layerOrder = null, rigPivots = null, guildName = null, avatarGender = 'female') {
    userId = String(userId)
    if (!this.otherPlayers.has(userId)) {
      if (x == null || y == null) {
        const spawn = this.mapManager.getSpawnPoint()
        // 입장 직후 아직 위치 패킷이 없는 유저들이 내 캐릭터와 정확히 겹치지 않도록
        // userId 기반의 안정적인 오프셋을 적용한다. 실제 이동 패킷이 오면 즉시 정확한 좌표로 보정된다.
        const seed = [...String(userId)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
        const angle = (seed % 12) * (Math.PI * 2 / 12)
        const radius = 58 + (seed % 3) * 14
        x = spawn.x + Math.cos(angle) * radius
        y = spawn.y + Math.sin(angle) * radius
      }
      const other = new OtherPlayer(this, x, y, userId, nickname || userId, guildName || '')
      this.otherPlayers.set(userId, other)
      other.rig.updateLOD(this.userZoom * DPR)
      other.nameTag.setVisible(this.showNicknames)
      other.guildTag.setVisible(this.showNicknames && !!other.guildName)
      // 우클릭 → 컨텍스트 메뉴 (화면 좌표 전달)
      other.rig.makeInteractive((pointer) => {
        this._moveSuppressed = true   // 우클릭으로 속성창 열 땐 그쪽으로 걷지 않게
        this.onPlayerContext?.({
          userId,
          nickname: other.nickname,
          x: pointer.event?.clientX ?? 0,
          y: pointer.event?.clientY ?? 0,
        })
      })
      this.setOtherPlayerAppearance(userId, parts, layerOrder, rigPivots, avatarGender)
    } else {
      const other = this.otherPlayers.get(userId)
      if (x != null && y != null) {
        other.moveTo(x, y, direction)
      }
      // 뒤늦게 닉네임/파츠를 알게 된 경우 반영 (userId 폴백 → 실제 닉네임)
      if (nickname && (other.nickname !== nickname || (guildName != null && other.guildName !== guildName))) {
        other.setIdentity(nickname, guildName == null ? other.guildName : guildName)
        other.guildTag.setVisible(this.showNicknames && !!other.guildName)
      }
    }
  }

  // 다른 유저 파츠만 업데이트 (Vue → Scene)
  setOtherPlayerParts(userId, parts) {
    this.otherPlayers.get(String(userId))?.setParts(parts)
  }

  // Canonical appearance events are independent of position packets. Empty values
  // explicitly restore base parts/pivots/layers; movement must never replay an old outfit.
  setOtherPlayerAppearance(userId, parts, layerOrder = null, rigPivots = null, avatarGender = 'female') {
    const other = this.otherPlayers.get(String(userId))
    if (!other) return
    const normalizedParts = Array.isArray(parts) ? parts : []
    const normalizedLayers = layerOrder?.length ? layerOrder : DEFAULT_LAYER_ORDER
    const normalizedPivots = rigPivots || {}
    const signature = JSON.stringify([normalizedParts, normalizedLayers, normalizedPivots, avatarGender])
    if (other.appearanceSignature === signature) return
    other.appearanceSignature = signature
    other.rig.setBaseGender(avatarGender)
    other.rig.setPivots(normalizedPivots)
    other.setParts(normalizedParts)
    other.rig.setLayerOrder(normalizedLayers)
  }

  // 유저 퇴장 (Vue → Scene)
  removeOtherPlayer(userId) {
    if (this.otherPlayers.has(userId)) {
      this.otherPlayers.get(userId).destroy()
      this.otherPlayers.delete(userId)
    }
  }

  // 말하는 사람 초록 발광 (Vue ← WebRTC). userId가 내 id 또는 '__me__'면 내 캐릭터
  setPlayerSpeaking(userId, speaking) {
    const uid = String(userId)
    if (uid === '__me__' || uid === String(this.myUserId)) {
      this.player?.rig.setSpeaking(speaking)
    } else {
      this.otherPlayers.get(uid)?.rig.setSpeaking(speaking)
    }
  }

  // 이모트 표시 (Vue → Scene)
  showEmote(userId, emote) {
    const uid = String(userId)
    const target = (uid === '__me__' || uid === String(this.myUserId)) ? this.player : this.otherPlayers.get(uid)
    target?.showEmote(emote)
  }

  // ── 개인 광장 꾸미기 ──────────────────────────────────

  _makeDecorText(d) {
    const emoji = DECOR_EMOJI[d.type] || '❔'
    const t = this.add.text(d.x, d.y, emoji, {
      fontSize: '72px',
      fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
      // Measure the actual glyph; Latin font metrics can crop color emoji.
      testString: emoji,
      padding: { x: 8, y: 8 },
      resolution: TEXT_RESOLUTION,
    })
      .setOrigin(0.5)
      .setDepth(2)            // 캐릭터(depth 5)보다 뒤
    t.setScale((d.flip ? -1 : 1) * (d.scale || 1), d.scale || 1)
    t.decorData = { id: d.id, type: d.type, scale: d.scale || 1, flip: !!d.flip }
    return t
  }

  loadDecorations(list) {
    for (const t of this.decorations.values()) t.destroy()
    this.decorations.clear()
    this.selectedDecorId = null
    const entries = Array.isArray(list) ? list : []
    const reserved = new Set(entries.map(d => String(d.id ?? '')).filter(Boolean))
    for (const d of entries) {
      const candidate = String(d.id ?? '')
      const id = candidate && !this.decorations.has(candidate) ? candidate : this._nextDecorationId(reserved)
      const t = this._makeDecorText({ ...d, id })
      this.decorations.set(id, t)
    }
    if (this.decorEditMode) this._refreshDecorInteractivity()
    this.onDecorSelect?.(null)
  }

  _nextDecorationId(reserved = new Set()) {
    let id
    do { id = `d${++this._decorSeq}` } while (this.decorations.has(id) || reserved.has(id))
    return id
  }

  setDecorEditMode(on) {
    this.decorEditMode = on
    if (!on) this._selectDecor(null)
    this._refreshDecorInteractivity()
  }

  _refreshDecorInteractivity() {
    for (const t of this.decorations.values()) {
      if (this.decorEditMode) {
        t.setInteractive({ draggable: true, useHandCursor: true })
      } else if (t.input) {
        this.input.setDraggable(t, false)
        t.disableInteractive()
      }
    }
    // 드래그/선택 핸들러는 1회만 등록
    if (this.decorEditMode && !this._decorDragBound) {
      this._decorDragBound = true
      this.input.on('drag', (pointer, obj, dragX, dragY) => {
        if (!obj.decorData) return
        obj.x = Phaser.Math.Clamp(dragX, 0, this.worldWidth)
        obj.y = Phaser.Math.Clamp(dragY, 0, this.worldHeight)
      })
      this.input.on('dragstart', (pointer, obj) => {
        if (obj.decorData) this._selectDecor(obj.decorData.id)
      })
    }
  }

  _selectDecor(id) {
    if (!this.decorations.has(id)) id = null
    // 이전 선택 강조 해제
    if (this.selectedDecorId) {
      const prev = this.decorations.get(this.selectedDecorId)
      prev?.setAlpha(1)
    }
    this.selectedDecorId = id
    const cur = id && this.decorations.get(id)
    if (cur) cur.setAlpha(0.6)
    this.onDecorSelect?.(id)
  }

  selectDecoration(id) {
    if (this.decorEditMode) this._selectDecor(String(id))
  }

  handleDecorationDeleteKey(event) {
    const active = typeof document === 'undefined' ? null : document.activeElement
    if (!this.decorEditMode || !this.selectedDecorId || active?.isContentEditable
      || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName)) return
    event?.preventDefault?.()
    this.removeSelectedDecoration()
  }

  addDecoration(type) {
    const cam = this.cameras.main
    const id = this._nextDecorationId()
    const t = this._makeDecorText({
      id, type,
      x: cam.midPoint.x, y: cam.midPoint.y, scale: 1, flip: false,
    })
    this.decorations.set(id, t)
    if (this.decorEditMode) {
      t.setInteractive({ draggable: true, useHandCursor: true })
      this._selectDecor(id)
    }
    return id
  }

  removeSelectedDecoration() {
    if (!this.decorEditMode) return
    const id = this.selectedDecorId
    if (!id) return
    this.decorations.get(id)?.destroy()
    this.decorations.delete(id)
    this._selectDecor(null)
  }

  scaleSelectedDecoration(delta) {
    const t = this.selectedDecorId && this.decorations.get(this.selectedDecorId)
    if (!t) return
    const s = Phaser.Math.Clamp((t.decorData.scale || 1) + delta, 0.4, 3)
    t.decorData.scale = s
    t.setScale((t.decorData.flip ? -1 : 1) * s, s)
  }

  flipSelectedDecoration() {
    const t = this.selectedDecorId && this.decorations.get(this.selectedDecorId)
    if (!t) return
    t.decorData.flip = !t.decorData.flip
    t.setScale((t.decorData.flip ? -1 : 1) * t.decorData.scale, t.decorData.scale)
  }

  getDecorations() {
    return [...this.decorations.values()].map((t) => ({
      id: t.decorData.id,
      type: t.decorData.type,
      x: Math.round(t.x),
      y: Math.round(t.y),
      scale: t.decorData.scale,
      flip: t.decorData.flip,
    }))
  }

  // 닉네임 표시 토글 (설정)
  setNicknamesVisible(visible) {
    this.showNicknames = visible
    this.player?.nameTag.setVisible(visible)
    if (this.player?.guildTag) this.player.guildTag.setVisible(visible && !!this.player.guildName)
    for (const other of this.otherPlayers.values()) {
      other.nameTag.setVisible(visible)
      other.guildTag?.setVisible(visible && !!other.guildName)
    }
  }

  // 채팅 말풍선 표시 (Vue → Scene)
  showChatBubble(userId, message, attachments = []) {
    if (userId === '__me__') {
      this.player?.showChat(message, attachments)
    } else if (this.otherPlayers.has(userId)) {
      this.otherPlayers.get(userId).showChat(message, attachments)
    }
  }
}
