<template>
  <div ref="container" class="phaser-container" />
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { ref, onMounted, onUnmounted, watch } from 'vue'
import Phaser from 'phaser'
import GameScene from '@/game/GameScene'
import { DPR } from '@/game/display'

const props = defineProps({
  nickname: { type: String, default: '' },
  guildName: { type: String, default: '' },
  plazaId:  { type: [String, Number], required: true }
})

const emit = defineEmits(['positionUpdate', 'proximityEnter', 'proximityLeave', 'sceneReady', 'zoomChange', 'playerContext', 'decorSelect'])

const container = ref(null)
let game = null
let scene = null

onMounted(() => {
  const gameScene = new GameScene()

  game = new Phaser.Game({
    type: Phaser.AUTO,
    // 컨테이너 기준 — Electron 타이틀바/모바일 키보드 등으로 뷰 높이가 줄어도 정확히 맞춤
    // Retina 대응: 물리 픽셀 크기로 렌더하고 CSS(zoom)로 원래 크기로 표시 (카메라 줌이 DPR을 보상)
    width: container.value.clientWidth * DPR,
    height: container.value.clientHeight * DPR,
    zoom: 1 / DPR,
    parent: container.value,
    backgroundColor: '#0b1118',
    render: { antialias: true },
    physics: {
      default: 'arcade',
      // fixedStep:false — 고정 60Hz 스텝은 120Hz(ProMotion) 화면에서 두 프레임당 한 번만 움직여
      // 드드득거림. 렌더 프레임에 맞춰 가변 스텝으로 (단순 속도 이동이라 안전)
      arcade: { debug: false, fixedStep: false }
    },
    scene: gameScene
  })

  game.events.once('ready', () => {
    scene = game.scene.getScene('GameScene')
    scene.setNickname(props.nickname || t('world.me'))
    scene.setGuildName(props.guildName)

    scene.onPositionUpdate  = (pos) => emit('positionUpdate', pos)
    scene.onProximityEnter  = (uid) => emit('proximityEnter', uid)
    scene.onProximityLeave  = (uid) => emit('proximityLeave', uid)
    scene.onZoomChange      = (z)   => emit('zoomChange', z)
    scene.onPlayerContext   = (d)   => emit('playerContext', d)
    scene.onDecorSelect     = (id)  => emit('decorSelect', id)

    emit('sceneReady', scene)
  })

  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  game?.destroy(true)
})

watch(() => props.guildName, (value) => scene?.setGuildName(value), { immediate: true })

function onResize() {
  if (game && container.value) {
    game.scale.resize(container.value.clientWidth * DPR, container.value.clientHeight * DPR)
  }
}

defineExpose({
  applyMyCharacterParts: (parts, layerOrder = null, rigPivots = null, avatarGender = 'female') =>
    scene?.applyCharacterParts(parts, layerOrder, rigPivots, avatarGender),
  updateOtherPlayer: (userId, x, y, direction, nickname, parts, layerOrder = null, rigPivots = null, guildName = null, avatarGender = 'female') =>
    scene?.updateOtherPlayer(userId, x, y, direction, nickname, parts, layerOrder, rigPivots, guildName, avatarGender),
  setOtherPlayerParts: (userId, parts) =>
    scene?.setOtherPlayerParts(userId, parts),
  setOtherPlayerAppearance: (userId, parts, layerOrder = null, rigPivots = null, avatarGender = 'female') =>
    scene?.setOtherPlayerAppearance(userId, parts, layerOrder, rigPivots, avatarGender),
  removeOtherPlayer: (userId) =>
    scene?.removeOtherPlayer(userId),
  showChatBubble: (userId, message, attachments = []) =>
    scene?.showChatBubble(userId, message, attachments),
  setZoom: (z) =>
    scene?.setUserZoom(z),
  setNicknamesVisible: (v) =>
    scene?.setNicknamesVisible(v),
  setMyUserId: (id) =>
    scene?.setMyUserId(id),
  setPlayerSpeaking: (userId, speaking) =>
    scene?.setPlayerSpeaking(userId, speaking),
  showEmote: (userId, emote) =>
    scene?.showEmote(userId, emote),
  // 광장 꾸미기
  loadDecorations: (list) => scene?.loadDecorations(list),
  setDecorEditMode: (on) => scene?.setDecorEditMode(on),
  addDecoration: (type) => scene?.addDecoration(type),
  selectDecoration: (id) => scene?.selectDecoration(id),
  removeSelectedDecoration: () => scene?.removeSelectedDecoration(),
  scaleSelectedDecoration: (d) => scene?.scaleSelectedDecoration(d),
  flipSelectedDecoration: () => scene?.flipSelectedDecoration(),
  getDecorations: () => scene?.getDecorations() ?? []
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
