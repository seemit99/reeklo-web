import Phaser from 'phaser'
import CharacterRig from './CharacterRig'
import { TEXT_RESOLUTION } from './display'
import { showEmoteAbove } from './emote'
import { getPerspectiveScale } from './perspective'

export default class Player {
  constructor(scene, x, y, nickname = '나', guildName = '') {
    this.scene = scene
    this.speed = 180
    this.direction = 'left'   // 기본 원화가 왼쪽을 봄 — 'left'/'right'만 사용 (좌우 반전용)
    this.hasMoved = false
    this.isMoving = false

    // physics body (보이지 않는 원 — 충돌/이동용)
    this.sprite = scene.add.circle(x, y, 18, 0x7c3aed).setVisible(false)
    scene.physics.add.existing(this.sprite)
    this.sprite.body.setCollideWorldBounds(true)

    // 캐릭터 리그 (맵 depth 0 위)
    // 내 캐릭터는 다른 사용자와 겹쳐도 항상 화면 앞쪽에 보이도록 한다.
    this.rig = new CharacterRig(scene, x, y).setDepth(15)

    // 닉네임 (파츠/리그보다 위)
    this.nickname = nickname
    this.guildName = guildName || ''
    this.nameTag = scene.add.text(x, y - 38, this.nickname, {
      fontSize: '12px',
      color: '#ffffff',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 },
      resolution: TEXT_RESOLUTION   // 카메라 줌으로 확대돼도 선명하게
    }).setOrigin(0.5).setDepth(30)

    this.guildTag = scene.add.text(x, y + 42, this.guildName ? `[${this.guildName}]` : '', {
      fontSize: '11px',
      color: '#c4b5fd',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 },
      resolution: TEXT_RESOLUTION
    }).setOrigin(0.5).setDepth(30).setVisible(!!this.guildName)

    // 채팅 말풍선 (숨김 상태, 항상 최상단)
    this.bubbleText = scene.add.text(x, y - 62, '', {
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#7c3aedcc',
      padding: { x: 8, y: 4 },
      wordWrap: { width: 160 },
      resolution: TEXT_RESOLUTION
    }).setOrigin(0.5).setVisible(false).setDepth(31)

    this.bubbleTimer = null

    // 리그/닉네임 위치 동기화는 물리 스텝이 끝난 뒤(postupdate)에 해야 함 —
    // update()에서 하면 한 프레임 전 위치에 그려져 카메라와 어긋나 떨려 보인다 (줌이 클수록 증폭)
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.syncVisuals, this)
  }

  setIdentity(nickname, guildName = '') {
    this.nickname = nickname || this.nickname
    this.guildName = guildName || ''
    this.nameTag.setText(this.nickname)
    this.guildTag.setText(this.guildName ? `[${this.guildName}]` : '').setVisible(!!this.guildName)
  }

  // 물리 확정 위치로 그림 요소들 이동
  syncVisuals() {
    const x = this.sprite.x
    const y = this.sprite.y
    const perspective = getPerspectiveScale(y, this.scene.physics.world.bounds.height)
    this.rig.setPosition(x, y)
    this.rig.setPerspectiveScale(perspective)
    this.nameTag.setPosition(x, y - 38 * perspective)
    this.guildTag.setPosition(x, y + 42 * perspective)
    this.bubbleText.setPosition(x, y - 62 * perspective)
  }

  // 커스텀 파츠 적용 (표준 규격 360x480 이미지 → 리그 슬롯 교체)
  setParts(parts) {
    this.rig.applyParts(parts)
  }

  update(cursors, wasd, delta = 16, frozen = false, moveTarget = null) {
    const body = this.sprite.body
    let vx = 0
    let vy = 0

    if (frozen) {
      // 채팅 입력 중 — 키 상태와 무관하게 정지
    } else if (cursors.left.isDown || wasd.left.isDown) {
      vx = -this.speed
      this.direction = 'left'
    } else if (cursors.right.isDown || wasd.right.isDown) {
      vx = this.speed
      this.direction = 'right'
    }

    // 상하 이동은 바라보는 방향(좌우 반전)을 바꾸지 않는다 — 마지막 좌우 방향 유지
    if (!frozen) {
      if (cursors.up.isDown || wasd.up.isDown) {
        vy = -this.speed
      } else if (cursors.down.isDown || wasd.down.isDown) {
        vy = this.speed
      }
    }

    if (vx !== 0 && vy !== 0) {
      vx *= 0.707
      vy *= 0.707
    }

    // 키 입력이 없을 때 터치/마우스 홀드 이동 — 포인터 방향으로 (벡터는 이미 정규화)
    if (!frozen && vx === 0 && vy === 0 && moveTarget) {
      const dx = moveTarget.x - this.sprite.x
      const dy = moveTarget.y - this.sprite.y
      const dist = Math.hypot(dx, dy)
      if (dist > 8) {  // 캐릭터 바로 위를 누르면 정지 (떨림 방지)
        vx = (dx / dist) * this.speed
        vy = (dy / dist) * this.speed
        // 좌우 반전은 수평 성분이 충분할 때만 변경
        if (vx < -10) this.direction = 'left'
        else if (vx > 10) this.direction = 'right'
      }
    }

    body.setVelocity(vx, vy)

    this.isMoving = vx !== 0 || vy !== 0
    if (this.isMoving) {
      this.hasMoved = true
    }

    // 기본 원화가 왼쪽을 보고 있으므로 오른쪽 이동 시 반전 (위치 동기화는 syncVisuals에서)
    this.rig.setFlipX(this.direction === 'right')
    this.rig.update(delta, this.isMoving)
  }

  showChat(message) {
    this.bubbleText.setText(message).setVisible(true)
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    this.bubbleTimer = setTimeout(() => {
      this.bubbleText.setVisible(false)
    }, 4000)
  }

  showEmote(emote) {
    showEmoteAbove(this.scene, this.sprite, emote)
  }

  getPosition() {
    return { x: this.sprite.x, y: this.sprite.y, direction: this.direction }
  }

  destroy() {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.syncVisuals, this)
    this.rig.destroy()
    this.sprite.destroy()
    this.nameTag.destroy()
    this.guildTag.destroy()
    this.bubbleText.destroy()
  }
}
