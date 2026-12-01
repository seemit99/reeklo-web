import { TEXT_RESOLUTION } from './display'
import { normalizeBubbleAttachments } from '../services/plazaChatBubbles'
import { loadChatBubbleThumbnail } from './chatBubbleImages'

let nextBubbleId = 0

export default class ChatBubble {
  constructor(scene, x, y, depth) {
    this.scene = scene
    this.textures = scene.textures
    this.id = ++nextBubbleId
    this.generation = 0
    this.destroyed = false
    this.images = []
    this.hideTimer = null
    this.loadTimer = null
    this.controller = null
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
    this.onContainerDestroy = () => this.destroy(false)
    this.onSceneShutdown = () => this.destroy()
    this.container.once('destroy', this.onContainerDestroy)
    scene.events.once('shutdown', this.onSceneShutdown)
    scene.events.once('destroy', this.onSceneShutdown)
  }

  show(message, attachments = []) {
    if (this.destroyed) return Promise.resolve()
    this.reset()
    const generation = this.generation
    this.message = typeof message === 'string' ? message.trim().slice(0, 500) : ''
    const selected = normalizeBubbleAttachments(attachments)
    this.attachmentCount = selected.length
    this.pending = selected.length
    this.failed = 0
    if (!this.message && !selected.length) { this.container.setVisible(false); return Promise.resolve() }
    this.container.setVisible(true)
    this.layout()
    if (!selected.length) { this.scheduleHide(4000, generation); return Promise.resolve() }

    const controller = new AbortController()
    this.controller = controller
    const expiresAt = Date.now() + 14000
    this.scheduleHide(14000, generation) // Includes the bounded load time.
    this.loadTimer = setTimeout(() => controller.abort(), 8000)
    const loading = selected.map(async (attachment, index) => {
      let thumbnail, key, image, ownsTexture = false
      try {
        thumbnail = await loadChatBubbleThumbnail(attachment.id, controller.signal)
        if (!this.isCurrent(generation)) { thumbnail.dispose(); return }
        if (controller.signal.aborted) throw new Error('Thumbnail loading timed out')
        key = `chat-bubble-${this.id}-${generation}-${index}`
        const texture = this.textures.addCanvas(key, thumbnail.canvas)
        if (!texture) throw new Error('Thumbnail texture could not be created')
        ownsTexture = true
        image = this.scene.add.image(0, 0, key).setOrigin(0.5)
        this.container.add(image)
        this.images[index] = { key, image, thumbnail }
      } catch {
        image?.destroy()
        if (ownsTexture && this.textures.exists(key)) this.textures.remove(key)
        thumbnail?.dispose()
        if (this.isCurrent(generation)) this.failed++
      } finally {
        if (this.isCurrent(generation)) { this.pending--; this.layout() }
      }
    })
    return Promise.all(loading).then(() => {
      if (!this.isCurrent(generation)) return
      clearTimeout(this.loadTimer)
      this.loadTimer = null
      this.controller = null
      this.scheduleHide(Math.min(this.images.some(Boolean) ? 6000 : 4000, Math.max(0, expiresAt - Date.now())), generation)
    })
  }

  isCurrent(generation) { return !this.destroyed && this.generation === generation }

  layout() {
    let caption = this.message
    if (this.failed) caption += `${caption ? '\n' : ''}이미지 ${this.failed}개를 불러오지 못했어요.`
    else if (!caption && this.pending && !this.images.some(Boolean)) caption = '이미지 불러오는 중…'
    this.text.setText(caption).setVisible(!!caption)
    const textWidth = caption ? this.text.width : 0, textHeight = caption ? this.text.height : 0
    const hasImages = this.images.some(Boolean)
    const cellWidth = this.attachmentCount === 1 ? 150 : this.attachmentCount === 2 ? 82 : 54
    const cellHeight = this.attachmentCount === 1 ? 100 : this.attachmentCount === 2 ? 72 : 60
    const rowWidth = hasImages ? cellWidth * this.attachmentCount + 6 * (this.attachmentCount - 1) : 0
    const gap = hasImages && caption ? 8 : 0
    const width = Math.max(44, textWidth + 18, rowWidth + 18)
    const height = Math.max(28, textHeight + gap + (hasImages ? cellHeight : 0) + 12)
    const left = -width / 2
    const bottom = 14 // Grow upward while keeping the tail above the avatar's head.
    const top = bottom - height
    this.text.setPosition(0, top + 6 + textHeight / 2)
    this.images.forEach((entry, index) => {
      if (!entry) return
      const scale = Math.min(cellWidth / entry.thumbnail.width, cellHeight / entry.thumbnail.height)
      entry.image.setDisplaySize(entry.thumbnail.width * scale, entry.thumbnail.height * scale)
        .setPosition(-rowWidth / 2 + cellWidth / 2 + index * (cellWidth + 6), top + 6 + textHeight + gap + cellHeight / 2)
    })

    this.background.clear()
    this.background.fillStyle(0xffffff, 0.98)
    this.background.fillRoundedRect(left, top, width, height, 8)
    this.background.fillStyle(0xffffff, 1)
    this.background.fillTriangle(-7, bottom - 1, 7, bottom - 1, 0, bottom + 10)
  }

  scheduleHide(delay, generation) {
    clearTimeout(this.hideTimer)
    this.hideTimer = setTimeout(() => { if (this.isCurrent(generation)) this.hide() }, delay)
  }

  reset() {
    this.generation++
    clearTimeout(this.hideTimer)
    clearTimeout(this.loadTimer)
    this.hideTimer = null
    this.loadTimer = null
    this.controller?.abort()
    this.controller = null
    for (const entry of this.images) {
      if (!entry) continue
      entry.image.destroy()
      if (this.textures.exists(entry.key)) this.textures.remove(entry.key)
      entry.thumbnail.dispose()
    }
    this.images = []
  }

  hide() {
    if (this.destroyed) return
    this.reset()
    this.container.setVisible(false)
  }

  setPosition(x, y) {
    if (this.destroyed) return
    this.container.setPosition(x, y)
  }

  setAlpha(alpha) {
    if (this.destroyed) return
    this.container.setAlpha(alpha)
  }

  destroy(destroyContainer = true) {
    if (this.destroyed) return
    this.destroyed = true
    this.reset()
    this.scene.events.off('shutdown', this.onSceneShutdown)
    this.scene.events.off('destroy', this.onSceneShutdown)
    this.container.off('destroy', this.onContainerDestroy)
    if (destroyContainer) this.container.destroy()
  }
}
