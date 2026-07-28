<template>
  <div class="app-shell" :class="{ 'has-titlebar': isElectron }">
    <TitleBar v-if="isElectron" />
    <div class="app-body">
      <AppHeader v-if="showAppHeader" />
      <!-- :key — /plaza/1 → /plaza/2 처럼 같은 라우트의 파라미터만 바뀔 때도 뷰를 새로 마운트 (Phaser 재생성) -->
      <div class="route-host" :class="{ 'with-header': showAppHeader }">
        <RouterView :key="routeViewKey" />
      </div>
      <PlazaLoading />
      <div v-if="panelComponent" class="workspace-overlay" @click.self="closePanel">
        <section class="workspace-panel" :class="panelClass">
          <button class="workspace-close" title="닫기" @click="closePanel">✕</button>
          <component :is="panelComponent" :key="String(route.query.panel)" />
        </section>
      </div>
      <!-- 로그인 중이면 어느 화면에서나 친구 패널 상시 표시 -->
      <FriendsPanel v-if="userStore.isLoggedIn && !isLoginPage" ref="friendsPanelRef" />
      <GlobalChatPanel v-if="userStore.isLoggedIn && !isLoginPage" />
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, provide, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import TitleBar from '@/components/TitleBar.vue'
import AppHeader from '@/components/AppHeader.vue'
import FriendsPanel from '@/components/social/FriendsPanel.vue'
import GlobalChatPanel from '@/components/social/GlobalChatPanel.vue'
import PlazaLoading from '@/components/PlazaLoading.vue'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'
import { useFriendStore } from '@/stores/friendStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useChatStore } from '@/stores/chatStore'
import { useRoomStore } from '@/stores/roomStore'

// Electron 데스크톱 앱이면 커스텀 타이틀바 렌더 (브라우저에선 없음)
const isElectron = !!window.electronAPI?.isElectron

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const socketStore = useSocketStore()
const friendStore = useFriendStore()
const settingsStore = useSettingsStore()
const chatStore = useChatStore()
const roomStore = useRoomStore()

const isLoginPage = computed(() => route.name === 'Login')
const showAppHeader = computed(() => userStore.isLoggedIn && !isLoginPage.value)
const routeViewKey = computed(() => `${String(route.name)}:${String(route.params.id ?? '')}`)
const panelViews = {
  character: defineAsyncComponent(() => import('@/views/CharacterView.vue')),
  marketplace: defineAsyncComponent(() => import('@/views/MarketplaceView.vue')),
  guilds: defineAsyncComponent(() => import('@/views/GuildView.vue')),
  settings: defineAsyncComponent(() => import('@/views/SettingsView.vue')),
}
const panelComponent = computed(() =>
  route.name === 'Plaza' ? panelViews[String(route.query.panel)] ?? null : null)
const panelClass = computed(() => `panel-${String(route.query.panel ?? '')}`)

watch(
  () => [route.name, route.params.id],
  ([name, id], previous) => {
    if (name !== 'Plaza' || (previous?.[0] === 'Plaza' && String(previous?.[1]) === String(id))) return
    const known = roomStore.plazas.find(plaza => String(plaza.id) === String(id))
    roomStore.beginPlazaLoading(known?.name ?? '')
  },
  { immediate: true },
)

function closePanel() {
  if (route.name !== 'Plaza') {
    router.back()
    return
  }
  const query = { ...route.query }
  delete query.panel
  router.replace({ name: 'Plaza', params: { id: route.params.id }, query })
}
provide('closeWorkspacePanel', closePanel)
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
.route-host { height: var(--app-vh, 100dvh); }
.route-host.with-header {
  height: var(--app-vh, 100dvh);
  padding-top: 52px;
  box-sizing: border-box;
}
.route-host.with-header > * {
  max-height: 100%;
}
.workspace-overlay {
  position: fixed;
  inset: 52px 0 0;
  padding: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(3, 10, 18, .58);
  backdrop-filter: blur(6px);
  z-index: 240;
}
.workspace-panel {
  position: relative;
  width: min(1180px, 96vw);
  height: min(820px, calc(100vh - 88px));
  overflow: hidden;
  border: 1px solid rgba(255,255,255,.2);
  border-radius: 16px;
  background: #0b1118;
  box-shadow: 0 24px 80px rgba(0,0,0,.55);
}
.workspace-panel > :not(.workspace-close) {
  width: 100%;
  height: 100%;
  max-height: 100%;
}
.workspace-panel .header {
  padding-right: 64px !important;
}
.workspace-panel.panel-guilds { width: min(880px, 94vw); }
.workspace-panel.panel-settings { width: min(680px, 92vw); height: min(700px, calc(100vh - 88px)); }
.workspace-close {
  position: absolute;
  top: 10px;
  right: 12px;
  width: 34px;
  height: 34px;
  border: 1px solid rgba(255,255,255,.2);
  border-radius: 9px;
  color: #fff;
  background: rgba(15,23,32,.88);
  cursor: pointer;
  z-index: 20;
}
@media (max-width: 720px) {
  .workspace-overlay { padding: 0; }
  .workspace-panel { width: 100vw; height: calc(100vh - 52px); border: 0; border-radius: 0; }
}
</style>
