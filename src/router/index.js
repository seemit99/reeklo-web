import { createRouter, createWebHashHistory } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'
import { registrationRoute } from '@/services/authSession'
import { syncLocaleDocument } from '@/i18n'

const routes = [
  {
    path: '/',
    redirect: '/lobby'
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue')
  },
  {
    path: '/lobby',
    name: 'Lobby',
    component: () => import('@/views/LobbyView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/plaza/:id',
    name: 'Plaza',
    component: () => import('@/views/PlazaView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/room/:id',
    name: 'Room',
    component: () => import('@/views/RoomView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/character',
    name: 'Character',
    component: () => import('@/views/CharacterView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/marketplace',
    name: 'Marketplace',
    component: () => import('@/views/MarketplaceView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/guilds',
    name: 'Guilds',
    component: () => import('@/views/GuildView.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/admin',
    name: 'Admin',
    component: () => import('@/views/AdminView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true }
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.beforeEach(async (to) => {
  const userStore = useUserStore()
  if (to.meta.requiresAuth && !userStore.isLoggedIn) {
    // 만료/잘못된 토큰이 남아있으면 정리하고 로그인으로
    userStore.logout()
    return { name: 'Login' }
  }
  if (userStore.isLoggedIn && !userStore.user) {
    await userStore.fetchMe().catch(() => {})
    if (!userStore.user) return to.name === 'Login' ? true : { name: 'Login' }
  }
  if (userStore.isGuest) {
    const memberRoutes = { Room: '방', Character: '캐릭터 꾸미기', Settings: '설정', Marketplace: '마켓', Guilds: '길드', Admin: '관리자' }
    const panels = { character: '캐릭터 꾸미기', settings: '설정', marketplace: '마켓', guilds: '길드' }
    const feature = memberRoutes[to.name] || (to.name === 'Plaza' && panels[String(to.query.panel)])
    if (feature) return registrationRoute(userStore.avatarGender, feature)
  }
  if (to.meta.requiresAdmin) {
    if (!userStore.user) await userStore.fetchMe().catch(() => {})
    if (userStore.user?.role !== 'ADMIN') return { name: 'Lobby' }
  }
  if (to.name === 'Lobby' && userStore.isLoggedIn) {
    const plaza = await useRoomStore().assignPlaza()
    return { name: 'Plaza', params: { id: plaza.id } }
  }
})

router.afterEach(syncLocaleDocument)

export default router
