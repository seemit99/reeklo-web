import Phaser from 'phaser'
import Player from './Player'
import OtherPlayer from './OtherPlayer'
import MapManager from './MapManager'
import ProximityDetector from './ProximityDetector'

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

  preload() {}

  create(data) {
    const nickname = data?.nickname || '나'

    this.mapManager = new MapManager(this)
    const { worldWidth, worldHeight } = this.mapManager.create()

    const spawn = this.mapManager.getSpawnPoint()
    this.player = new Player(this, spawn.x, spawn.y, nickname)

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

    this.proximityDetector.onEnter = (userId) => this.onProximityEnter?.(userId)
    this.proximityDetector.onLeave = (userId) => this.onProximityLeave?.(userId)

    // 우클릭 이동 (클릭 + 홀드 모두)
    this.input.on('pointerdown', (pointer) => {
      if (pointer.rightButtonDown()) {
        this.player?.setMoveTarget(pointer.worldX, pointer.worldY)
      }
    })
    this.input.on('pointermove', (pointer) => {
      if (pointer.rightButtonDown()) {
        this.player?.setMoveTarget(pointer.worldX, pointer.worldY)
      }
    })
    // 브라우저 컨텍스트 메뉴 방지
    this.game.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  update(time, delta) {
    if (!this.player) return

    this.player.update(this.cursors, this.wasd)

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

  // 내 캐릭터 파츠 적용 (Vue → Scene)
  applyCharacterParts(parts) {
    this.player?.setParts(parts)
  }

  // 내 닉네임 업데이트 (Vue → Scene)
  setPlayerNickname(nickname) {
    if (nickname && this.player) {
      this.player.nameTag.setText(nickname)
    }
  }

  // 현재 위치 즉시 브로드캐스트 (신규 유저 입장 시 호출)
  broadcastCurrentPosition() {
    if (this.player && this.onPositionUpdate) {
      this.onPositionUpdate(this.player.getPosition())
    }
  }

  // 다른 유저 위치 업데이트 (Vue → Scene)
  updateOtherPlayer(userId, x, y, direction, nickname, parts) {
    if (!this.otherPlayers.has(userId)) {
      const other = new OtherPlayer(this, x, y, userId, nickname || userId)
      this.otherPlayers.set(userId, other)
      if (parts?.length > 0) {
        other.setParts(parts)
      }
    } else {
      const other = this.otherPlayers.get(userId)
      const dx = Math.abs(other.sprite.x - x)
      const dy = Math.abs(other.sprite.y - y)
      // 큰 점프(150px 이상)는 애니메이션 없이 즉시 이동
      if (dx > 150 || dy > 150) {
        other.teleportTo(x, y, direction)
      } else {
        other.moveTo(x, y, direction)
      }
      if (nickname) other.setNickname(nickname)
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
