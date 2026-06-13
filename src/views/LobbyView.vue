<template>
  <div class="lobby">
    <header class="header">
      <h1>Reeklo</h1>
      <div class="user-info">
        <span>{{ userStore.user?.nickname }}</span>
        <button @click="goMyPlaza">🏠 내 광장</button>
        <button @click="$router.push('/character')">🎭 캐릭터</button>
        <button @click="$router.push('/marketplace')">🛍️ 마켓</button>
        <button @click="$router.push('/guilds')">⚔️ 길드</button>
        <button @click="$router.push('/settings')">⚙️ 설정</button>
        <button @click="logout">로그아웃</button>
      </div>
    </header>

    <main class="content">
      <h2>광장 목록</h2>
      <p v-if="enterError" style="color:#ef4444; margin-bottom:12px;">{{ enterError }}</p>
      <div class="plaza-grid">
        <div
          v-for="plaza in roomStore.plazas"
          :key="plaza.id"
          class="plaza-card"
          :class="{ loading: entering }"
          @click="enterPlaza(plaza.id)"
        >
          <div class="plaza-name">{{ plaza.name }}</div>
          <div class="plaza-game">{{ plaza.gameType }}</div>
          <div class="plaza-users">{{ plaza.currentUsers }} / {{ plaza.maxUsers }}명</div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'

const router = useRouter()
const userStore = useUserStore()
const roomStore = useRoomStore()

const entering = ref(false)
const enterError = ref('')

onMounted(async () => {
  if (!userStore.user) {
    try { await userStore.fetchMe() } catch (e) { console.warn('프로필 로드 실패:', e) }
  }
  await roomStore.fetchPlazas()
})

// 내 개인 광장 (없으면 서버가 자동 생성)
async function goMyPlaza() {
  try {
    const res = await (await import('@/services/api')).default.get('/api/plazas/me')
    router.push(`/plaza/${res.data.data.id}`)
  } catch (e) {
    enterError.value = '개인 광장 입장에 실패했습니다.'
  }
}

async function enterPlaza(id) {
  if (entering.value) return
  entering.value = true
  enterError.value = ''
  try {
    // 인원수는 WebSocket join/leave 이벤트로 관리 (REST 호출 불필요)
    router.push(`/plaza/${id}`)
  } catch (e) {
    enterError.value = '입장 중 오류가 발생했습니다.'
    console.error('광장 입장 실패:', e)
  } finally {
    entering.value = false
  }
}

function logout() {
  userStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.lobby { height: 100vh; height: var(--app-vh, 100dvh); background: #1a1a2e; color: #fff; display: flex; flex-direction: column; }
.header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 24px; background: #16213e; border-bottom: 1px solid #333;
}
h1 { color: #7c3aed; }
.user-info { display: flex; align-items: center; gap: 12px; }
.user-info button {
  padding: 6px 14px; background: #7c3aed; border: none;
  border-radius: 6px; color: #fff; cursor: pointer;
}
.content { padding: 24px; flex: 1; overflow-y: auto; }
h2 { margin-bottom: 20px; }
.plaza-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; }

/* ── 모바일 ── */
@media (max-width: 600px) {
  .header { padding: 12px 14px; }
  .header h1 { font-size: 1.2rem; }
  .user-info { gap: 8px; }
  .user-info button { padding: 6px 10px; font-size: 13px; }
  .content { padding: 16px 14px; }
  .plaza-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .plaza-card { padding: 14px; }
}
.plaza-card {
  background: #16213e; padding: 20px; border-radius: 10px;
  cursor: pointer; border: 1px solid #333; transition: all 0.2s;
}
.plaza-card:hover { border-color: #7c3aed; transform: translateY(-2px); }
.plaza-card.loading { opacity: 0.6; cursor: wait; pointer-events: none; }
.plaza-name { font-size: 1.1rem; font-weight: bold; margin-bottom: 6px; }
.plaza-game { color: #7c3aed; font-size: 0.85rem; margin-bottom: 8px; }
.plaza-users { color: #888; font-size: 0.85rem; }
</style>
