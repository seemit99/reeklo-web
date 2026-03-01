export default class Player {
  constructor(scene, x, y, nickname = '나') {
    this.scene = scene
    this.speed = 180
    this.direction = 'down'
    this.hasMoved = false
    this.positionThrottle = 0
    this.partImages = []

    // 캐릭터 몸체 (원) — physics body
    this.sprite = scene.add.circle(x, y, 18, 0x7c3aed)
    scene.physics.add.existing(this.sprite)
    this.sprite.body.setCollideWorldBounds(true)

    // 눈 (방향 표시)
    this.eye = scene.add.circle(x + 6, y - 4, 5, 0xffffff)

    // 닉네임
    this.nameTag = scene.add.text(x, y - 30, nickname, {
      fontSize: '12px',
      color: '#ffffff',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 }
    }).setOrigin(0.5)

    // 채팅 말풍선 (숨김 상태)
    this.bubbleText = scene.add.text(x, y - 55, '', {
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#7c3aedcc',
      padding: { x: 8, y: 4 },
      wordWrap: { width: 160 }
    }).setOrigin(0.5).setVisible(false)

    this.bubbleTimer = null
  }

  // parts = [{ type: 'HEAD'|'BODY'|..., url: '/uploads/...' }]
  setParts(parts) {
    this._destroyPartImages()
    if (!parts || parts.length === 0) return

    const valid = parts.filter(p => p.url)
    if (valid.length === 0) return

    // 렌더 순서 (하단→상단): 오른팔(뒤) → 몸통 → 오른다리(뒤) → 왼다리(앞) → 왼팔(앞) → 머리 → 악세서리
    const ORDER = ['ARM_R', 'BODY', 'LEG_R', 'LEG_L', 'ARM_L', 'HEAD', 'ACCESSORY']
    valid.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))

    const needLoad = valid.filter(p => !this.scene.textures.exists(this._texKey(p.url)))

    const create = () => {
      this._destroyPartImages()
      const x = this.sprite.x
      const y = this.sprite.y
      valid.forEach((p, i) => {
        const key = this._texKey(p.url)
        if (!this.scene.textures.exists(key)) return
        const img = this.scene.add.image(x, y, key)
          .setDisplaySize(48, 48)
          .setDepth(5 + i)
        this.partImages.push(img)
      })
    }

    if (needLoad.length > 0) {
      needLoad.forEach(p => this.scene.load.image(this._texKey(p.url), p.url))
      this.scene.load.once('complete', create)
      this.scene.load.start()
    } else {
      create()
    }
  }

  _texKey(url) {
    return 'cp_' + url.replace(/[^a-z0-9]/gi, '_')
  }

  _destroyPartImages() {
    this.partImages.forEach(img => img.destroy())
    this.partImages = []
  }

  update(cursors, wasd) {
    const body = this.sprite.body
    let vx = 0
    let vy = 0

    if (cursors.left.isDown || wasd.left.isDown) {
      vx = -this.speed
      this.direction = 'left'
    } else if (cursors.right.isDown || wasd.right.isDown) {
      vx = this.speed
      this.direction = 'right'
    }

    if (cursors.up.isDown || wasd.up.isDown) {
      vy = -this.speed
      this.direction = 'up'
    } else if (cursors.down.isDown || wasd.down.isDown) {
      vy = this.speed
      this.direction = 'down'
    }

    if (vx !== 0 && vy !== 0) {
      vx *= 0.707
      vy *= 0.707
    }

    body.setVelocity(vx, vy)

    if (vx !== 0 || vy !== 0) {
      this.hasMoved = true
    }

    this._updateEye()

    const x = this.sprite.x
    const y = this.sprite.y
    this.nameTag.setPosition(x, y - 30)
    this.bubbleText.setPosition(x, y - 58)
    this.partImages.forEach(img => img.setPosition(x, y))
  }

  _updateEye() {
    const x = this.sprite.x
    const y = this.sprite.y
    const offsets = {
      left:  { dx: -6, dy: 0 },
      right: { dx: 6,  dy: 0 },
      up:    { dx: 0,  dy: -6 },
      down:  { dx: 0,  dy: 4 }
    }
    const { dx, dy } = offsets[this.direction] || { dx: 0, dy: 4 }
    this.eye.setPosition(x + dx, y + dy)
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
    this._destroyPartImages()
    this.sprite.destroy()
    this.eye.destroy()
    this.nameTag.destroy()
    this.bubbleText.destroy()
  }
}
