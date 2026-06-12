import CharacterRig from './CharacterRig'

export default class Player {
  constructor(scene, x, y, nickname = '나') {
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
    this.rig = new CharacterRig(scene, x, y).setDepth(5)

    // 닉네임 (파츠/리그보다 위)
    this.nameTag = scene.add.text(x, y - 38, nickname, {
      fontSize: '12px',
      color: '#ffffff',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 }
    }).setOrigin(0.5).setDepth(20)

    // 채팅 말풍선 (숨김 상태, 항상 최상단)
    this.bubbleText = scene.add.text(x, y - 62, '', {
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#7c3aedcc',
      padding: { x: 8, y: 4 },
      wordWrap: { width: 160 }
    }).setOrigin(0.5).setVisible(false).setDepth(21)

    this.bubbleTimer = null
  }

  // 커스텀 파츠 적용 (표준 규격 360x480 이미지 → 리그 슬롯 교체)
  setParts(parts) {
    this.rig.applyParts(parts)
  }

  update(cursors, wasd, delta = 16, frozen = false) {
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

    body.setVelocity(vx, vy)

    this.isMoving = vx !== 0 || vy !== 0
    if (this.isMoving) {
      this.hasMoved = true
    }

    const x = this.sprite.x
    const y = this.sprite.y
    this.rig.setPosition(x, y)
    // 기본 원화가 왼쪽을 보고 있으므로 오른쪽 이동 시 반전
    this.rig.setFlipX(this.direction === 'right')
    this.rig.update(delta, this.isMoving)
    this.nameTag.setPosition(x, y - 38)
    this.bubbleText.setPosition(x, y - 62)
  }

  showChat(message) {
    this.bubbleText.setText(message).setVisible(true)
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    this.bubbleTimer = setTimeout(() => {
      this.bubbleText.setVisible(false)
    }, 4000)
  }

  getPosition() {
    return { x: this.sprite.x, y: this.sprite.y, direction: this.direction }
  }

  destroy() {
    this.rig.destroy()
    this.sprite.destroy()
    this.nameTag.destroy()
    this.bubbleText.destroy()
  }
}
