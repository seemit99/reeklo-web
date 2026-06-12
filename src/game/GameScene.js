import Phaser from 'phaser'
import Player from './Player'
import OtherPlayer from './OtherPlayer'
import MapManager from './MapManager'
import ProximityDetector from './ProximityDetector'
import CharacterRig from './CharacterRig'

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
  }

  preload() {
    CharacterRig.preload(this)
  }

  // 씬 시작 전/후 언제 호출돼도 동작 (PhaserCanvas가 ready 시점에 주입)
  setNickname(nickname) {
    this.pendingNickname = nickname
    this.player?.nameTag.setText(nickname)
  }

  create(data) {
    const nickname = this.pendingNickname || data?.nickname || '나'

    this.mapManager = new MapManager(this)
    const { worldWidth, worldHeight } = this.mapManager.create()

    const spawn = this.mapManager.getSpawnPoint()
    this.player = new Player(this, spawn.x, spawn.y, nickname)
    if (this.pendingRigPivots) this.player.rig.setPivots(this.pendingRigPivots)
    if (this.pendingParts) this.player.setParts(this.pendingParts)
    if (this.pendingLayerOrder) this.player.rig.setLayerOrder(this.pendingLayerOrder)

    this.cameras.main.setBounds(0, 0, worldWidth, worldHeight)
    this.cameras.main.startFollow(this.player.sprite, true, 0.1, 0.1)
    this.cameras.main.setZoom(1.4)

    this.cursors = this.input.keyboard.createCursorKeys()
    this.wasd = this.input.keyboard.addKeys({
      up:    Phaser.Input.Keyboard.KeyCodes.W,
      down:  Phaser.Input.Keyboard.KeyCodes.S,
      left:  Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D
    })

    // 터치/마우스 홀드 이동 — 캔버스 우클릭 메뉴 방지
    this.input.mouse?.disableContextMenu()

    this.proximityDetector.onEnter = (userId) => this.onProximityEnter?.(userId)
    this.proximityDetector.onLeave = (userId) => this.onProximityLeave?.(userId)
  }

  update(time, delta) {
    if (!this.player) return

    // 채팅 등 입력창에 포커스가 있으면 이동을 동결하고 키 캡처를 풀어 글자가 정상 입력되게 함
    const ae = document.activeElement
    const typing = !!ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)
    if (typing !== this._typing) {
      this._typing = typing
      if (typing) {
        this.input.keyboard.resetKeys()
        this.input.keyboard.disableGlobalCapture()
      } else {
        this.input.keyboard.enableGlobalCapture()
      }
    }

    // 터치/마우스 홀드 이동: 누르고 있는 동안 포인터 방향으로 이동 (모바일 대응)
    let moveTarget = null
    const pointer = this.input.activePointer
    if (!typing && pointer.isDown) {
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

  // 내 캐릭터 파츠/레이어 순서/뼈대 적용 (Vue → Scene) — create 전에 호출되면 보관 후 적용
  applyCharacterParts(parts, layerOrder = null, rigPivots = null) {
    this.pendingParts = parts
    this.pendingLayerOrder = layerOrder
    this.pendingRigPivots = rigPivots
    if (rigPivots) this.player?.rig.setPivots(rigPivots)   // 파츠 적용 전에 (파츠 자체 피벗이 우선)
    this.player?.setParts(parts)
    if (layerOrder) this.player?.rig.setLayerOrder(layerOrder)
  }

  // 다른 유저 위치 업데이트 (Vue → Scene)
  // x/y가 null이면 아직 움직이지 않은 유저 → 스폰 지점에 생성
  updateOtherPlayer(userId, x, y, direction, nickname, parts, layerOrder = null, rigPivots = null) {
    if (!this.otherPlayers.has(userId)) {
      if (x == null || y == null) {
        const spawn = this.mapManager.getSpawnPoint()
        x = spawn.x
        y = spawn.y
      }
      const other = new OtherPlayer(this, x, y, userId, nickname || userId)
      this.otherPlayers.set(userId, other)
      if (rigPivots) other.rig.setPivots(rigPivots)
      if (parts?.length > 0) {
        other.setParts(parts)
      }
      if (layerOrder) other.rig.setLayerOrder(layerOrder)
    } else {
      const other = this.otherPlayers.get(userId)
      if (x != null && y != null) {
        other.moveTo(x, y, direction)
      }
      // 뒤늦게 닉네임/파츠를 알게 된 경우 반영 (userId 폴백 → 실제 닉네임)
      if (nickname && other.nameTag.text !== nickname) {
        other.setNickname(nickname)
      }
      if (parts?.length > 0 && !other.hasCustomParts) {
        other.setParts(parts)
      }
    }
  }

  // 다른 유저 파츠만 업데이트 (Vue → Scene)
  setOtherPlayerParts(userId, parts) {
    this.otherPlayers.get(userId)?.setParts(parts)
  }

  // 유저 퇴장 (Vue → Scene)
  removeOtherPlayer(userId) {
    if (this.otherPlayers.has(userId)) {
      this.otherPlayers.get(userId).destroy()
      this.otherPlayers.delete(userId)
    }
  }

  // 채팅 말풍선 표시 (Vue → Scene)
  showChatBubble(userId, message) {
    if (userId === '__me__') {
      this.player?.showChat(message)
    } else if (this.otherPlayers.has(userId)) {
      this.otherPlayers.get(userId).showChat(message)
    }
  }
}
