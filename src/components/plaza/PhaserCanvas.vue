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
    width: window.innerWidth,
    height: window.innerHeight,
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
    scene.scene.start('GameScene', { nickname: props.nickname })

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
  game?.scale.resize(window.innerWidth, window.innerHeight)
}

defineExpose({
  applyMyCharacterParts: (parts) =>
    scene?.applyCharacterParts(parts),
  setPlayerNickname: (nickname) =>
    scene?.setPlayerNickname(nickname),
  broadcastCurrentPosition: () =>
    scene?.broadcastCurrentPosition(),
  updateOtherPlayer: (userId, x, y, direction, nickname, parts) =>
    scene?.updateOtherPlayer(userId, x, y, direction, nickname, parts),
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
