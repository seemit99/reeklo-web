<template>
  <div class="app-shell" :class="{ 'has-titlebar': isElectron }">
    <TitleBar v-if="isElectron" />
    <div class="app-body">
      <RouterView />
    </div>
  </div>
</template>

<script setup>
import { RouterView } from 'vue-router'
import TitleBar from '@/components/TitleBar.vue'

// Electron 데스크톱 앱이면 커스텀 타이틀바 렌더 (브라우저에선 없음)
const isElectron = !!window.electronAPI?.isElectron
</script>

<style>
/* Electron: 타이틀바 32px만큼 화면 높이 변수 축소 — 뷰들은 var(--app-vh)를 사용 */
.has-titlebar {
  --app-vh: calc(100dvh - 32px);
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
}
.has-titlebar .app-body {
  flex: 1;
  min-height: 0;
  position: relative;
}
</style>
