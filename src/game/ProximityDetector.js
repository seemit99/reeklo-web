// Phase 3에서 WebRTC 음성 연결에 사용
export default class ProximityDetector {
  constructor(threshold = 200) {
    this.threshold = threshold  // 근접 판정 거리 (px)
    this.nearbyUsers = new Set()
    this.onEnter = null  // (userId) => void
    this.onLeave = null  // (userId) => void
  }

  update(player, otherPlayers) {
    const px = player.sprite.x
    const py = player.sprite.y

    for (const [userId, other] of otherPlayers) {
      const dx = px - other.sprite.x
      const dy = py - other.sprite.y
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist < this.threshold && !this.nearbyUsers.has(userId)) {
        this.nearbyUsers.add(userId)
        this.onEnter?.(userId)
      } else if (dist >= this.threshold && this.nearbyUsers.has(userId)) {
        this.nearbyUsers.delete(userId)
        this.onLeave?.(userId)
      }
    }

    // 맵에서 사라진 유저 정리
    for (const userId of this.nearbyUsers) {
      if (!otherPlayers.has(userId)) {
        this.nearbyUsers.delete(userId)
        this.onLeave?.(userId)
      }
    }
  }
}
