<template>
  <div class="lobby">
    <header class="header">
      <h1>Reeklo</h1>
      <div class="user-info">
        <span>{{ userStore.user?.nickname }}</span>
        <span class="coin">🪙 {{ userStore.user?.coin ?? 0 }}</span>
        <button @click="goMyPlaza">{{ t('extras.lobby.myPlaza') }}</button>
        <button @click="$router.push('/character')">{{ t('extras.lobby.character') }}</button>
        <button @click="$router.push('/marketplace')">{{ t('extras.lobby.market') }}</button>
        <button @click="$router.push('/guilds')">{{ t('extras.lobby.guilds') }}</button>
        <button @click="$router.push('/settings')">{{ t('extras.lobby.settings') }}</button>
        <button @click="logout">{{ t('extras.lobby.logOut') }}</button>
      </div>
    </header>

    <!-- 신규 유저 온보딩 (주력 게임 선택) -->
    <div v-if="showOnboard" class="onboard-overlay">
      <div class="onboard">
        <h2>{{ t('extras.lobby.welcomeName', { name: userStore.user?.nickname }) }}</h2>
        <p class="onboard-sub">{{ t('extras.lobby.tellUsYourMainGameToHelp') }}</p>
        <div class="game-chips">
          <button
            v-for="g in ONBOARD_GAMES"
            :key="g"
            :class="{ sel: onboardGame === g }"
            @click="onboardGame = g"
          >{{ g === '기타' ? t('extras.lobby.otherGame') : g }}</button>
        </div>
        <div class="onboard-actions">
          <button class="skip" @click="finishOnboard(false)">{{ t('extras.lobby.later') }}</button>
          <button class="go" @click="finishOnboard(true)">{{ t('extras.lobby.getStarted') }}</button>
        </div>
      </div>
    </div>

    <main class="content">
      <!-- 일일 출석 보상 -->
      <div class="checkin" :class="{ done: checkin && !checkin.canClaim }">
        <div class="checkin-info">
          <span class="checkin-title">{{ t('extras.lobby.dailyCheckIn') }}</span>
          <span class="checkin-sub" v-if="checkin"> {{ t('extras.lobby.streakDays', { days: checkin.streak }) }} · {{ checkin.canClaim ? t('extras.lobby.todayReward', { amount: checkin.nextReward }) : t('extras.lobby.checkedInToday') }}
          </span>
        </div>
        <button v-if="checkin?.canClaim" class="checkin-btn" :disabled="claiming" @click="claimCheckIn">
          {{ claiming ? '...' : t('extras.lobby.checkIn') }}
        </button>
        <span v-else-if="checkin" class="checkin-done">{{ t('extras.lobby.done') }}</span>
      </div>

      <h2>{{ t('extras.lobby.plazas') }}</h2>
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
          <div class="plaza-users">{{ t('extras.lobby.playerCount', { count: plaza.currentUsers, max: plaza.maxUsers }) }}</div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/services/api'
import { translateServerMessage } from '@/i18n'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'

const router = useRouter()
const userStore = useUserStore()
const roomStore = useRoomStore()

const entering = ref(false)
const enterError = ref('')

// 신규 유저 온보딩 (주력 게임 미설정 + 미완료 시 1회)
const ONBOARD_GAMES = ['LOL', 'VALORANT', 'OVERWATCH', 'PUBG', '기타']
const showOnboard = ref(false)
const onboardGame = ref('LOL')
function maybeOnboard() {
  if (!localStorage.getItem('onboarded') && !userStore.user?.mainGame) showOnboard.value = true
}
async function finishOnboard(setGame) {
  localStorage.setItem('onboarded', '1')
  showOnboard.value = false
  if (setGame) {
    try {
      await api.put('/api/users/me/profile', { mainGame: onboardGame.value })
      if (userStore.user) userStore.user.mainGame = onboardGame.value
      router.push('/character')
    } catch { /* 무시 */ }
  }
}

// 일일 출석
const checkin = ref(null)
const claiming = ref(false)
async function loadCheckIn() {
  try { checkin.value = (await api.get('/api/users/me/checkin')).data.data } catch { /* 무시 */ }
}
async function claimCheckIn() {
  claiming.value = true
  try {
    const res = await api.post('/api/users/me/checkin')
    const d = res.data.data
    if (userStore.user) userStore.user.coin = d.coin
    await loadCheckIn()
  } catch (e) {
    enterError.value = translateServerMessage(e.response?.data?.message, t('extras.lobby.checkInFailed'))
  } finally { claiming.value = false }
}

onMounted(async () => {
  if (!userStore.user) {
    try { await userStore.fetchMe() } catch (e) { console.warn('프로필 로드 실패:', e) }
  }
  await roomStore.fetchPlazas()
  loadCheckIn()
  maybeOnboard()
})

// 내 개인 광장 (없으면 서버가 자동 생성)
async function goMyPlaza() {
  try {
    const res = await (await import('@/services/api')).default.get('/api/plazas/me')
    router.push(`/plaza/${res.data.data.id}`)
  } catch (e) {
    enterError.value = t('extras.lobby.couldnTEnterYourPersonalPlaza')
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
    enterError.value = t('extras.lobby.anErrorOccurredWhileEntering')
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
.lobby { height: 100vh; height: var(--app-vh, 100dvh); background: #0b1118; color: #fff; display: flex; flex-direction: column; }
.header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 24px; background: #111a24; border-bottom: 1px solid #333;
}
h1 { color: #38bdf8; }
.user-info { display: flex; align-items: center; gap: 12px; }
.user-info button {
  padding: 6px 14px; background: #38bdf8; border: none;
  border-radius: 6px; color: #fff; cursor: pointer;
}
.content { padding: 24px; flex: 1; overflow-y: auto; }
.coin { background: #172634; border: 1px solid #38bdf8; border-radius: 8px; padding: 5px 12px; color: #ffd76a; font-weight: bold; font-size: 0.9rem; }

/* 일일 출석 */
.checkin {
  display: flex; align-items: center; gap: 14px;
  background: linear-gradient(135deg, #17212c, #111a24);
  border: 1px solid #38bdf8; border-radius: 12px;
  padding: 14px 18px; margin-bottom: 22px;
}
.checkin.done { border-color: #24313d; opacity: 0.8; }
.checkin-info { display: flex; flex-direction: column; gap: 2px; flex: 1; }
.checkin-title { font-weight: bold; }
.checkin-sub { color: #aaa; font-size: 0.82rem; }
.checkin-btn { background: #38bdf8; border: none; border-radius: 8px; color: #fff; padding: 9px 18px; cursor: pointer; font-weight: 600; }
.checkin-btn:hover:not(:disabled) { background: #0284c7; }
.checkin-done { color: #22c55e; font-weight: bold; }

h2 { margin-bottom: 20px; }
.plaza-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; }

/* 온보딩 */
.onboard-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; align-items: center; justify-content: center; z-index: 300; }
.onboard { background: #111a24; border: 1px solid #38bdf8; border-radius: 16px; padding: 28px; width: min(420px, 92vw); text-align: center; }
.onboard h2 { margin-bottom: 8px; font-size: 1.3rem; }
.onboard-sub { color: #aaa; font-size: 0.88rem; margin-bottom: 18px; }
.game-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 20px; }
.game-chips button { background: #172634; border: 1px solid #444; border-radius: 20px; color: #ccc; padding: 8px 16px; cursor: pointer; }
.game-chips button.sel { background: #38bdf8; border-color: #38bdf8; color: #fff; }
.onboard-actions { display: flex; gap: 10px; justify-content: center; }
.onboard-actions button { padding: 10px 22px; border: none; border-radius: 8px; cursor: pointer; font-weight: 600; }
.onboard-actions .skip { background: #333; color: #ccc; }
.onboard-actions .go { background: #38bdf8; color: #fff; }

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
  background: #111a24; padding: 20px; border-radius: 10px;
  cursor: pointer; border: 1px solid #333; transition: all 0.2s;
}
.plaza-card:hover { border-color: #38bdf8; transform: translateY(-2px); }
.plaza-card.loading { opacity: 0.6; cursor: wait; pointer-events: none; }
.plaza-name { font-size: 1.1rem; font-weight: bold; margin-bottom: 6px; }
.plaza-game { color: #38bdf8; font-size: 0.85rem; margin-bottom: 8px; }
.plaza-users { color: #888; font-size: 0.85rem; }

/* App-wide neutral glass theme */
.lobby {
  background:
    radial-gradient(circle at 12% 8%, rgba(56,189,248,.14), transparent 30%),
    radial-gradient(circle at 88% 92%, rgba(148,163,184,.1), transparent 34%),
    #0b1118;
}
.header, .checkin, .onboard, .plaza-card {
  background: rgba(17,26,36,.68);
  border-color: rgba(255,255,255,.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 16px 42px rgba(0,0,0,.2);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
}
.header { border-bottom: 1px solid rgba(255,255,255,.14); }
.coin, .game-chips button { background: rgba(255,255,255,.07); border-color: rgba(255,255,255,.16); }
</style>
