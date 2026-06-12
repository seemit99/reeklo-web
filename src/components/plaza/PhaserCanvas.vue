<template>
  <div ref="container" class="phaser-container" />
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import Phaser from 'phaser'
import GameScene from '@/game/GameScene'

const props = defineProps({
  nickname: { type: String, default: '나' },
  plazaId:  { type: [String, Number], required: true }
})

const emit = defineEmits(['positionUpdate', 'proximityEnter', 'proximityLeave', 'sceneReady'])

const container = ref(null)
let game = null
let scene = null

onMounted(() => {
  const gameScene = new GameScene()

  game = new Phaser.Game({
    type: Phaser.AUTO,
    // 컨테이너 기준 — Electron 타이틀바/모바일 키보드 등으로 뷰 높이가 줄어도 정확히 맞춤
    width: container.value.clientWidth,
    height: container.value.clientHeight,
    parent: container.value,
    backgroundColor: '#1a1a2e',
    physics: {
      default: 'arcade',
      arcade: { debug: false }
    },
    scene: gameScene
  })

  game.events.once('ready', () => {
    scene = game.scene.getScene('GameScene')
    scene.setNickname(props.nickname)

    scene.onPositionUpdate  = (pos) => emit('positionUpdate', pos)
    scene.onProximityEnter  = (uid) => emit('proximityEnter', uid)
    scene.onProximityLeave  = (uid) => emit('proximityLeave', uid)

    emit('sceneReady', scene)
  })

  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  game?.destroy(true)
})

function onResize() {
  if (game && container.value) {
    game.scale.resize(container.value.clientWidth, container.value.clientHeight)
  }
}

defineExpose({
  applyMyCharacterParts: (parts, layerOrder = null, rigPivots = null) =>
    scene?.applyCharacterParts(parts, layerOrder, rigPivots),
  updateOtherPlayer: (userId, x, y, direction, nickname, parts, layerOrder = null, rigPivots = null) =>
    scene?.updateOtherPlayer(userId, x, y, direction, nickname, parts, layerOrder, rigPivots),
  setOtherPlayerParts: (userId, parts) =>
    scene?.setOtherPlayerParts(userId, parts),
  removeOtherPlayer: (userId) =>
    scene?.removeOtherPlayer(userId),
  showChatBubble: (userId, message) =>
    scene?.showChatBubble(userId, message)
})
</script>

<style scoped>
.phaser-container {
  position: absolute;
  inset: 0;
}
.phaser-container :deep(canvas) {
  display: block;
}
</style>
