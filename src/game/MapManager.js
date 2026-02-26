export default class MapManager {
  constructor(scene) {
    this.scene = scene
    this.tileSize = 48
    this.mapWidth = 40   // 타일 수
    this.mapHeight = 30
  }

  create() {
    const { tileSize, mapWidth, mapHeight } = this

    // 바닥 타일 그리기 (짝수/홀수 체크무늬)
    const graphics = this.scene.add.graphics()

    for (let row = 0; row < mapHeight; row++) {
      for (let col = 0; col < mapWidth; col++) {
        const x = col * tileSize
        const y = row * tileSize
        const isEven = (row + col) % 2 === 0
        graphics.fillStyle(isEven ? 0x2a2a4a : 0x252445, 1)
        graphics.fillRect(x, y, tileSize, tileSize)
      }
    }

    // 테두리 벽
    graphics.lineStyle(3, 0x7c3aed, 1)
    graphics.strokeRect(0, 0, mapWidth * tileSize, mapHeight * tileSize)

    // 구역 구분선 (광장 영역)
    graphics.lineStyle(1, 0x4a4a6a, 0.5)
    for (let col = 1; col < mapWidth; col++) {
      graphics.lineBetween(col * tileSize, 0, col * tileSize, mapHeight * tileSize)
    }
    for (let row = 1; row < mapHeight; row++) {
      graphics.lineBetween(0, row * tileSize, mapWidth * tileSize, row * tileSize)
    }

    // 중앙 광장 표시
    const centerX = (mapWidth * tileSize) / 2
    const centerY = (mapHeight * tileSize) / 2
    graphics.fillStyle(0x3a1a6e, 0.4)
    graphics.fillCircle(centerX, centerY, 150)

    // 중앙 텍스트
    this.scene.add.text(centerX, centerY, '광장', {
      fontSize: '20px',
      color: '#9d7aef',
      alpha: 0.6
    }).setOrigin(0.5)

    // 월드 경계 설정
    this.scene.physics.world.setBounds(0, 0, mapWidth * tileSize, mapHeight * tileSize)

    return {
      worldWidth: mapWidth * tileSize,
      worldHeight: mapHeight * tileSize
    }
  }

  getSpawnPoint() {
    return {
      x: (this.mapWidth * this.tileSize) / 2,
      y: (this.mapHeight * this.tileSize) / 2
    }
  }
}
