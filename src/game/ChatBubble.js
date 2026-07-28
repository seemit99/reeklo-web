import { TEXT_RESOLUTION } from './display'

export default class ChatBubble {
  constructor(scene, x, y, depth) {
    this.background = scene.add.graphics()
    this.text = scene.add.text(0, 0, '', {
      fontFamily: 'Galmuri11, Galmuri9, sans-serif',
      fontSize: '13px',
      color: '#111827',
      align: 'center',
      wordWrap: { width: 160 },
      resolution: TEXT_RESOLUTION,
    }).setOrigin(0.5)

    this.container = scene.add.container(x, y, [this.background, this.text])
      .setDepth(depth)
      .setVisible(false)
  }

  show(message) {
    this.text.setText(message)
    const width = Math.max(44, this.text.width + 18)
    const height = Math.max(28, this.text.height + 12)
    const left = -width / 2
    const top = -height / 2
    const bottom = height / 2

    this.background.clear()
    this.background.fillStyle(0xffffff, 0.98)
    this.background.fillRoundedRect(left, top, width, height, 8)
    this.background.fillStyle(0xffffff, 1)
    this.background.fillTriangle(-7, bottom - 1, 7, bottom - 1, 0, bottom + 10)
    this.container.setVisible(true)
  }

  hide() {
    this.container.setVisible(false)
  }

  setPosition(x, y) {
    this.container.setPosition(x, y)
  }

  setAlpha(alpha) {
    this.container.setAlpha(alpha)
  }

  destroy() {
    this.container.destroy(true)
  }
}
