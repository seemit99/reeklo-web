<template>
  <div class="app-shell" :class="{ 'has-titlebar': isElectron }">
    <TitleBar v-if="isElectron" />
    <div class="app-body">
      <!-- :key — /plaza/1 → /plaza/2 처럼 같은 라우트의 파라미터만 바뀔 때도 뷰를 새로 마운트 (Phaser 재생성) -->
      <RouterView :key="route.fullPath" />
      <!-- 로그인 중이면 어느 화면에서나 친구 패널 상시 표시 -->
      <FriendsPanel v-if="userStore.isLoggedIn && !isLoginPage" ref="friendsPanelRef" />
      <GlobalChatPanel v-if="userStore.isLoggedIn && !isLoginPage" />
    </div>
  </div>
</template>

<script setup>
import { computed, provide, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import TitleBar from '@/components/TitleBar.vue'
import FriendsPanel from '@/components/social/FriendsPanel.vue'
import GlobalChatPanel from '@/components/social/GlobalChatPanel.vue'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'
import { useFriendStore } from '@/stores/friendStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useChatStore } from '@/stores/chatStore'

// Electron 데스크톱 앱이면 커스텀 타이틀바 렌더 (브라우저에선 없음)
const isElectron = !!window.electronAPI?.isElectron

const route = useRoute()
const userStore = useUserStore()
const socketStore = useSocketStore()
const friendStore = useFriendStore()
const settingsStore = useSettingsStore()
const chatStore = useChatStore()

const isLoginPage = computed(() => route.name === 'Login')
const friendsPanelRef = ref(null)
// 우클릭 메뉴 등 하위 뷰에서 귓속말 창을 바로 열 수 있게 제공
provide('friendsPanel', friendsPanelRef)

// 전역 소켓 수명주기: 로그인하면 연결(친구 온라인/귓속말 상시 수신), 로그아웃하면 해제.
// 광장/방 뷰는 이 소켓을 공유한다 — 뷰 전환 시 끊지 않는다.
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) {
      socketStore.connect(userStore.token)
      friendStore.bindSocket(socketStore.client, {
        notifyFriendOnline: () => settingsStore.settings.notifyFriendOnline,
      })
      chatStore.bindSocket(socketStore.client, () => userStore.user?.id)
      friendStore.fetchAll()
      settingsStore.load()
    } else {
      socketStore.disconnect()
      friendStore.reset()
      settingsStore.reset()
      chatStore.reset()
    }
  },
  { immediate: true },
)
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
