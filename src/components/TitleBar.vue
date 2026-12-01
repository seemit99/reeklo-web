<template>
  <div class="titlebar">
    <span class="tb-icon">👾</span>
    <span class="tb-title">Reeklo</span>
    <div class="tb-controls">
      <button class="tb-btn" :title="t('core.ui.minimize')" @click="controls.minimize?.()">&#x2500;</button>
      <button class="tb-btn" :title="t('core.ui.maximize')" @click="controls.maximizeToggle?.()">&#x25A1;</button>
      <button class="tb-btn close" :title="t('core.ui.close')" @click="controls.close?.()">&#x2715;</button>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n({ useScope: 'global' })
const controls = window.electronAPI?.windowControls ?? {}
</script>

<style scoped>
.titlebar {
  height: 32px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 12px;
  background: rgba(11, 17, 24, .86);
  border-bottom: 1px solid rgba(255,255,255,.14);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-app-region: drag; /* 빈 영역 드래그로 창 이동 */
  user-select: none;
  position: relative;
  z-index: 2000;
}
.tb-icon { font-size: 13px; }
.tb-title {
  font-size: 12px;
  color: #94a3b8;
  letter-spacing: 0.1em;
}
.tb-controls {
  margin-left: auto;
  display: flex;
  height: 100%;
  -webkit-app-region: no-drag;
}
.tb-btn {
  width: 44px;
  height: 100%;
  border: none;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.tb-btn:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
.tb-btn.close:hover { background: #e81123; color: #fff; }
</style>
