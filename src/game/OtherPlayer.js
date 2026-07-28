import CharacterRig from './CharacterRig'
import { TEXT_RESOLUTION } from './display'
import { showEmoteAbove } from './emote'
import { getDistanceAlpha } from './distanceFade'
import ChatBubble from './ChatBubble'

export default class OtherPlayer {
  constructor(scene, x, y, userId, nickname = '???', guildName = '') {
    this.scene = scene
    this.userId = userId
    this.direction = 'down'
    this.lastMoveAt = 0

    // 캐릭터 리그 — container가 위치 기준 (ProximityDetector가 .sprite.x/y를 읽음)
    this.rig = new CharacterRig(scene, x, y).setDepth(5)
    this.sprite = this.rig.container

    // 닉네임 (다른 유저는 주황 톤)
    this.nickname = nickname
    this.guildName = guildName || ''
    this.nameTag = scene.add.text(x, y - 38, this.nickname, {
      fontSize: '12px',
      color: '#ffcc88',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 },
      resolution: TEXT_RESOLUTION   // 카메라 줌으로 확대돼도 선명하게
    }).setOrigin(0.5).setDepth(20)

    this.guildTag = scene.add.text(x, y + 42, this.guildName ? `[${this.guildName}]` : '', {
      fontSize: '11px',
      color: '#facc15',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 },
      resolution: TEXT_RESOLUTION
    }).setOrigin(0.5).setDepth(20).setVisible(!!this.guildName)

    // 채팅 말풍선 (항상 최상단)
    this.chatBubble = new ChatBubble(scene, x, y - 72, 21)

    this.bubbleTimer = null
    this._syncAttachments()
  }

  setParts(parts) {
    this.hasCustomParts = parts?.length > 0
    this.rig.applyParts(parts)
  }

  moveTo(x, y, direction) {
    this.direction = direction
    this.lastMoveAt = this.scene.time.now

    this.scene.tweens.add({
      targets: this.sprite,
      x, y,
      duration: 80,
      ease: 'Linear',
      onUpdate: () => this._syncAttachments()
    })
  }

  /** 매 프레임 호출 (GameScene.update) — 걷기/idle 애니메이션 */
  update(delta) {
    const moving = this.scene.time.now - this.lastMoveAt < 150
    // 기본 원화가 왼쪽을 보고 있으므로 오른쪽 이동 시 반전
    this.rig.setFlipX(this.direction === 'right')
    this.rig.update(delta, moving)
    this._syncDistanceFade()
  }

  _syncAttachments() {
    const x = this.sprite.x
    const y = this.sprite.y
    this.nameTag.setPosition(x, y - 38)
    this.guildTag.setPosition(x, y + 42)
    this.chatBubble.setPosition(x, y - 72)
  }

  _syncDistanceFade() {
    const player = this.scene.player?.sprite
    if (!player) return

    const distance = Math.hypot(this.sprite.x - player.x, this.sprite.y - player.y)
    const alpha = getDistanceAlpha(distance)
    this.rig.container.setAlpha(alpha)
    this.nameTag.setAlpha(alpha)
    this.guildTag.setAlpha(alpha)
    this.chatBubble.setAlpha(alpha)
  }

  setIdentity(nickname, guildName = '') {
    this.nickname = nickname || this.nickname
    this.guildName = guildName || ''
    this.nameTag.setText(this.nickname)
    this.guildTag.setText(this.guildName ? `[${this.guildName}]` : '').setVisible(!!this.guildName)
  }

  showChat(message) {
    this.chatBubble.show(message)
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    this.bubbleTimer = setTimeout(() => {
      this.chatBubble.hide()
    }, 4000)
  }

  showEmote(emote) {
    showEmoteAbove(this.scene, this.sprite, emote)
  }

  destroy() {
    this.rig.destroy()
    this.nameTag.destroy()
    this.guildTag.destroy()
    this.chatBubble.destroy()
  }
}
