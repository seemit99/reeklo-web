<template>
  <Transition name="plaza-loading">
    <div v-if="roomStore.plazaLoading" class="loading-screen" role="status" aria-live="polite">
      <div class="map-background" />
      <div class="ambient ambient-one" />
      <div class="ambient ambient-two" />

      <main class="loading-card">
        <span class="brand">REEKLO</span>
        <div class="character-wrap">
          <span class="portal-ring ring-one" />
          <span class="portal-ring ring-two" />
          <div class="character-parts" aria-hidden="true">
            <img src="/character/base/left_leg.png" alt="" />
            <img src="/character/base/right_leg.png" alt="" />
            <img src="/character/base/body.png" alt="" />
            <img src="/character/base/left_arm.png" alt="" />
            <img src="/character/base/right_arm.png" alt="" />
            <img src="/character/base/head.png" alt="" />
          </div>
          <span class="character-shadow" />
        </div>

        <p class="eyebrow">PLAZA TRAVEL</p>
        <h1>{{ roomStore.plazaLoadingName || t('core.ui.travelling') }}</h1>
        <p class="status">{{ roomStore.plazaLoadingMessage }}</p>

        <div class="progress-track">
          <span :style="{ width: `${roomStore.plazaLoadingProgress}%` }" />
        </div>
        <div class="steps" aria-hidden="true">
          <span :class="{ active: roomStore.plazaLoadingProgress >= 20 }">{{ t('core.ui.checkPlaza') }}</span>
          <span :class="{ active: roomStore.plazaLoadingProgress >= 55 }">{{ t('core.ui.prepareAvatar') }}</span>
          <span :class="{ active: roomStore.plazaLoadingProgress >= 85 }">{{ t('core.ui.connect') }}</span>
        </div>

        <p class="tip">{{ t('core.ui.travelTip') }}</p>
      </main>
    </div>
  </Transition>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n({ useScope: 'global' })
import { useRoomStore } from '@/stores/roomStore'

const roomStore = useRoomStore()
</script>

<style scoped>
.loading-screen {
  position: fixed;
  inset: 52px 0 0;
  z-index: 360;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #18212b;
  background: #eee5d4;
}
.map-background {
  position: absolute;
  inset: -30px;
  background:
    linear-gradient(rgba(255, 249, 235, .68), rgba(236, 226, 207, .78)),
    url('/maps/plaza-background-v1.jpg') center / cover;
  filter: blur(3px);
  transform: scale(1.04);
}
.map-background::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at center, transparent 20%, rgba(68, 54, 39, .18) 100%);
}
.ambient {
  position: absolute;
  width: 340px;
  aspect-ratio: 1;
  border: 1px solid rgba(14, 165, 233, .2);
  border-radius: 50%;
  animation: ambient-pulse 3s ease-in-out infinite;
}
.ambient-one { left: -170px; top: 12%; }
.ambient-two { right: -210px; bottom: -120px; animation-delay: -1.4s; }
.loading-card {
  position: relative;
  width: min(470px, calc(100vw - 32px));
  padding: 30px 34px 26px;
  text-align: center;
  border: 1px solid rgba(255, 255, 255, .76);
  border-radius: 24px;
  background: rgba(255, 252, 245, .8);
  box-shadow: 0 26px 80px rgba(80, 62, 39, .2), inset 0 1px 0 #fff;
  backdrop-filter: blur(18px);
}
.brand {
  position: absolute;
  top: 22px;
  left: 24px;
  color: #0284c7;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: .12em;
}
.character-wrap {
  position: relative;
  width: 150px;
  height: 190px;
  margin: 4px auto 8px;
}
.character-parts {
  position: relative;
  z-index: 2;
  width: 138px;
  height: 184px;
  animation: character-float 1.8s ease-in-out infinite;
}
.character-parts img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.character-shadow {
  position: absolute;
  z-index: 1;
  left: 38px;
  bottom: 3px;
  width: 78px;
  height: 16px;
  border-radius: 50%;
  background: rgba(38, 31, 24, .2);
  filter: blur(5px);
  animation: shadow-pulse 1.8s ease-in-out infinite;
}
.portal-ring {
  position: absolute;
  z-index: 1;
  left: 50%;
  bottom: 2px;
  width: 124px;
  height: 45px;
  border: 2px solid rgba(14, 165, 233, .36);
  border-radius: 50%;
  transform: translateX(-50%);
  animation: portal 1.8s ease-out infinite;
}
.ring-two { animation-delay: -.9s; }
.eyebrow {
  margin: 0 0 5px;
  color: #0284c7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .24em;
}
h1 { margin: 0; font-size: clamp(22px, 4vw, 30px); }
.status { min-height: 20px; margin: 8px 0 18px; color: #5d6874; font-size: 13px; }
.progress-track {
  height: 7px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(71, 85, 105, .14);
}
.progress-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #38bdf8, #0284c7);
  box-shadow: 0 0 14px rgba(14, 165, 233, .42);
  transition: width .4s ease;
}
.steps {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  color: #9aa2aa;
  font-size: 10px;
}
.steps .active { color: #0369a1; }
.tip {
  margin: 20px 0 0;
  padding-top: 15px;
  border-top: 1px solid rgba(71, 85, 105, .12);
  color: #78818a;
  font-size: 10px;
}
.plaza-loading-enter-active, .plaza-loading-leave-active { transition: opacity .28s ease; }
.plaza-loading-enter-from, .plaza-loading-leave-to { opacity: 0; }
@keyframes character-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}
@keyframes shadow-pulse {
  0%, 100% { opacity: .8; transform: scale(1); }
  50% { opacity: .45; transform: scale(.82); }
}
@keyframes portal {
  from { opacity: .7; transform: translateX(-50%) scale(.45); }
  to { opacity: 0; transform: translateX(-50%) scale(1.3); }
}
@keyframes ambient-pulse {
  0%, 100% { transform: scale(.9); opacity: .35; }
  50% { transform: scale(1.08); opacity: .7; }
}
@media (max-width: 720px) {
  .loading-card { padding: 24px 22px 22px; border-radius: 20px; }
  .character-wrap { height: 170px; }
  .character-parts { height: 164px; }
}
@media (prefers-reduced-motion: reduce) {
  .character-parts, .character-shadow, .portal-ring, .ambient { animation: none; }
}
</style>
