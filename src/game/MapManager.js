export default class MapManager {
  static BACKGROUND_KEY = 'plaza-background-perspective-v2'

  static preload(scene) {
    scene.load.image(MapManager.BACKGROUND_KEY, '/maps/plaza-background-perspective-v2.jpg')
  }

  constructor(scene) {
    this.scene = scene
    this.tileSize = 48
    this.mapWidth = 40
    this.mapHeight = 30
  }

  create() {
    const worldWidth = this.mapWidth * this.tileSize
    const worldHeight = this.mapHeight * this.tileSize

    // 플레이어와 가구 아래에 광장 전용 배경을 깐다.
    this.scene.add.image(0, 0, MapManager.BACKGROUND_KEY)
      .setOrigin(0)
      .setDisplaySize(worldWidth, worldHeight)
      .setDepth(-100)

    // 카메라 끝에서 맵 밖이 비쳐 보이지 않도록 경계를 표시한다.
    const boundary = this.scene.add.graphics().setDepth(-99)
    boundary.lineStyle(3, 0x7c3aed, 0.8)
    boundary.strokeRect(0, 0, worldWidth, worldHeight)

    this.scene.physics.world.setBounds(0, 0, worldWidth, worldHeight)

    return { worldWidth, worldHeight }
  }

  getSpawnPoint() {
    return {
      x: (this.mapWidth * this.tileSize) / 2,
      y: (this.mapHeight * this.tileSize) / 2
    }
  }
}
