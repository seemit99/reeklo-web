export default class OtherPlayer {
  constructor(scene, x, y, userId, nickname = '???') {
    this.scene = scene
    this.userId = userId
    this.targetX = x
    this.targetY = y
    this.partImages = []

    // 다른 유저는 주황색
    this.sprite = scene.add.circle(x, y, 18, 0xe67e22)

    // 눈
    this.eye = scene.add.circle(x, y + 4, 5, 0xffffff)

    // 닉네임
    this.nameTag = scene.add.text(x, y - 30, nickname, {
      fontSize: '12px',
      color: '#ffcc88',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 }
    }).setOrigin(0.5)

    // 채팅 말풍선
    this.bubbleText = scene.add.text(x, y - 58, '', {
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#e67e22cc',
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

    const ORDER = ['LEG', 'ARM', 'BODY', 'HEAD', 'ACCESSORY']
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

  // 애니메이션 없이 즉시 이동 (큰 점프 / 초기 위치 설정)
  teleportTo(x, y, direction) {
    this.targetX = x
    this.targetY = y
    this.direction = direction || this.direction
    this.sprite.x = x
    this.sprite.y = y
    this._syncAttachments()
    this._updateEye(this.direction)
  }

  moveTo(x, y, direction) {
    this.targetX = x
    this.targetY = y
    this.direction = direction

    this.scene.tweens.add({
      targets: this.sprite,
      x, y,
      duration: 80,
      ease: 'Linear',
      onUpdate: () => this._syncAttachments()
    })

    this._updateEye(direction)
  }

  _syncAttachments() {
    const x = this.sprite.x
    const y = this.sprite.y
    this.nameTag.setPosition(x, y - 30)
    this.bubbleText.setPosition(x, y - 58)
    this.partImages.forEach(img => img.setPosition(x, y))
  }

  _updateEye(direction) {
    const offsets = {
      left:  { dx: -6, dy: 0 },
      right: { dx: 6,  dy: 0 },
      up:    { dx: 0,  dy: -6 },
      down:  { dx: 0,  dy: 4 }
    }
    const { dx, dy } = offsets[direction] || { dx: 0, dy: 4 }
    this.scene.tweens.add({
      targets: this.eye,
      x: this.sprite.x + dx,
      y: this.sprite.y + dy,
      duration: 80
    })
  }

  setNickname(nickname) {
    this.nameTag.setText(nickname)
  }

  showChat(message) {
    this.bubbleText.setText(message).setVisible(true)
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer)
    this.bubbleTimer = setTimeout(() => {
      this.bubbleText.setVisible(false)
    }, 4000)
  }

  destroy() {
    this._destroyPartImages()
    this.sprite.destroy()
    this.eye.destroy()
    this.nameTag.destroy()
    this.bubbleText.destroy()
  }
}
