<template>
  <div class="guild-view">
    <header class="header">
      <button @click="$router.back()">← 뒤로</button>
      <h2>⚔️ 길드</h2>
    </header>

    <p v-if="message" class="message">{{ message }}</p>

    <!-- 내 길드 -->
    <section v-if="myGuild" class="my-guild">
      <div class="guild-banner">
        <span class="tag">[{{ myGuild.tag }}]</span>
        <div class="banner-info">
          <h3>{{ myGuild.name }}</h3>
          <p class="desc">{{ myGuild.description || '소개가 없습니다.' }}</p>
          <p class="sub">🎮 {{ myGuild.gameType }} · 멤버 {{ myGuild.currentMembers }}/{{ myGuild.maxMembers }}</p>
        </div>
      </div>

      <h4 class="section-label">멤버</h4>
      <div class="member-list">
        <div v-for="m in myGuild.members" :key="m.userId" class="member-row">
          <span class="dot" :class="{ on: m.online }" />
          <span class="role-badge" :class="m.role.toLowerCase()">{{ roleLabel(m.role) }}</span>
          <span class="m-name">{{ m.nickname }}</span>
          <span class="m-actions" v-if="canManage && m.role !== 'MASTER' && m.userId !== myUserId">
            <button v-if="myGuild.myRole === 'MASTER' && m.role === 'MEMBER'" class="mini" @click="setRole(m, 'OFFICER')">임원 임명</button>
            <button v-if="myGuild.myRole === 'MASTER' && m.role === 'OFFICER'" class="mini" @click="setRole(m, 'MEMBER')">임원 해제</button>
            <button v-if="myGuild.myRole === 'MASTER'" class="mini" @click="setRole(m, 'MASTER')" title="마스터 위임">위임</button>
            <button class="mini danger" @click="kick(m)">추방</button>
          </span>
        </div>
      </div>

      <h4 class="section-label">길드 채팅</h4>
      <div class="guild-chat">
        <div ref="chatEl" class="chat-log">
          <div v-for="(m, i) in chat" :key="i" class="chat-msg" :class="{ mine: String(m.userId) === String(myUserId) }">
            <span class="chat-nick">{{ m.nickname }}</span>
            <span class="chat-text">{{ m.message }}</span>
          </div>
          <p v-if="!chat.length" class="empty">첫 메시지를 남겨보세요</p>
        </div>
        <div class="chat-input">
          <input v-model="chatText" placeholder="길드원에게 메시지..." maxlength="500" @keyup.enter="sendChat" />
          <button @click="sendChat">전송</button>
        </div>
      </div>

      <div class="guild-footer">
        <button class="leave" @click="leave">{{ myGuild.myRole === 'MASTER' && myGuild.currentMembers === 1 ? '길드 해체' : '길드 탈퇴' }}</button>
      </div>
    </section>

    <!-- 길드 없음 → 둘러보기 + 창설 -->
    <section v-else class="browse">
      <div class="browse-head">
        <h4 class="section-label">길드 둘러보기</h4>
        <button class="create-btn" @click="showCreate = true">+ 길드 창설</button>
      </div>
      <div class="filter">
        <button v-for="g in GAMES" :key="g" :class="{ active: gameFilter === g }" @click="selectGame(g)">{{ g }}</button>
      </div>
      <div v-if="loading" class="empty">불러오는 중...</div>
      <div v-else-if="!guilds.length" class="empty">길드가 없어요. 첫 길드를 창설해보세요!</div>
      <div v-else class="guild-grid">
        <div v-for="g in guilds" :key="g.id" class="guild-card">
          <div class="card-top"><span class="tag">[{{ g.tag }}]</span><span class="g-name">{{ g.name }}</span></div>
          <p class="desc">{{ g.description || '소개가 없습니다.' }}</p>
          <p class="sub">🎮 {{ g.gameType }} · {{ g.currentMembers }}/{{ g.maxMembers }}</p>
          <button class="join" :disabled="busy" @click="join(g)">가입</button>
        </div>
      </div>
    </section>

    <!-- 창설 모달 -->
    <div v-if="showCreate" class="modal-overlay" @click.self="showCreate = false">
      <div class="modal">
        <h3>길드 창설</h3>
        <input v-model="form.name" placeholder="길드 이름 (2~30자)" maxlength="30" />
        <input v-model="form.tag" placeholder="태그 (영문/숫자 2~6자)" maxlength="6" />
        <textarea v-model="form.description" placeholder="길드 소개 (선택)" rows="2" maxlength="200" />
        <select v-model="form.gameType">
          <option v-for="g in GAMES.slice(1)" :key="g" :value="g">{{ g }}</option>
        </select>
        <div class="modal-actions">
          <button @click="showCreate = false">취소</button>
          <button class="primary" :disabled="busy" @click="create">창설</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import api from '@/services/api'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'

const userStore = useUserStore()
const socketStore = useSocketStore()
const myUserId = computed(() => userStore.user?.id)

// 길드 채팅 (휘발성)
const chat = ref([])
const chatText = ref('')
const chatEl = ref(null)
function onGuildChat(m) {
  chat.value.push(m)
  if (chat.value.length > 200) chat.value.shift()
  nextTick(() => { if (chatEl.value) chatEl.value.scrollTop = chatEl.value.scrollHeight })
}
function sendChat() {
  const message = chatText.value.trim()
  if (!message) return
  socketStore.client?.emit('guild:chat', { message })
  chatText.value = ''
}
onMounted(() => socketStore.client?.on('guild:chat', onGuildChat))
onUnmounted(() => socketStore.client?.off('guild:chat', onGuildChat))

const GAMES = ['ALL', 'LOL', 'VALORANT', 'OVERWATCH', 'PUBG']
function roleLabel(r) { return { MASTER: '마스터', OFFICER: '임원', MEMBER: '멤버' }[r] || r }

const myGuild = ref(null)
const guilds = ref([])
const gameFilter = ref('ALL')
const loading = ref(true)
const busy = ref(false)
const message = ref('')
const showCreate = ref(false)
const form = reactive({ name: '', tag: '', description: '', gameType: 'LOL' })

const canManage = computed(() => ['MASTER', 'OFFICER'].includes(myGuild.value?.myRole))

function flash(m) { message.value = m; setTimeout(() => { message.value = '' }, 3000) }

async function load() {
  loading.value = true
  try {
    const me = await api.get('/api/guilds/me')
    myGuild.value = me.data.data
    if (!myGuild.value) await loadList()
  } catch { /* 무시 */ } finally {
    loading.value = false
  }
}
async function loadList() {
  const res = await api.get('/api/guilds', { params: gameFilter.value === 'ALL' ? {} : { gameType: gameFilter.value } })
  guilds.value = res.data.data ?? []
}
function selectGame(g) { gameFilter.value = g; loadList() }

async function create() {
  busy.value = true
  try {
    const res = await api.post('/api/guilds', { ...form })
    myGuild.value = res.data.data
    showCreate.value = false
    flash(res.data.message)
  } catch (e) { flash(e.response?.data?.message ?? '창설 실패') } finally { busy.value = false }
}
async function join(g) {
  busy.value = true
  try {
    const res = await api.post(`/api/guilds/${g.id}/join`)
    myGuild.value = res.data.data
    flash(res.data.message)
  } catch (e) { flash(e.response?.data?.message ?? '가입 실패') } finally { busy.value = false }
}
async function leave() {
  if (!confirm(myGuild.value.myRole === 'MASTER' && myGuild.value.currentMembers === 1 ? '길드를 해체할까요?' : '길드를 탈퇴할까요?')) return
  try {
    const res = await api.post('/api/guilds/leave')
    myGuild.value = null
    flash(res.data.message)
    await loadList()
  } catch (e) { flash(e.response?.data?.message ?? '탈퇴 실패') }
}
async function kick(m) {
  if (!confirm(`${m.nickname}님을 추방할까요?`)) return
  try {
    await api.delete(`/api/guilds/members/${m.userId}`)
    myGuild.value = (await api.get('/api/guilds/me')).data.data
  } catch (e) { flash(e.response?.data?.message ?? '추방 실패') }
}
async function setRole(m, role) {
  const labels = { OFFICER: '임원 임명', MEMBER: '임원 해제', MASTER: '마스터 위임' }
  if (role === 'MASTER' && !confirm(`${m.nickname}님에게 마스터를 위임할까요? (본인은 임원이 됩니다)`)) return
  try {
    await api.put(`/api/guilds/members/${m.userId}/role`, { role })
    myGuild.value = (await api.get('/api/guilds/me')).data.data
    flash(labels[role] + ' 완료')
  } catch (e) { flash(e.response?.data?.message ?? '변경 실패') }
}

onMounted(load)
</script>

<style scoped>
.guild-view { min-height: var(--app-vh, 100dvh); background: #0b1118; color: #fff; padding: 20px; }
.header { display: flex; align-items: center; gap: 14px; max-width: 720px; margin: 0 auto 16px; }
.header button { background: #111a24; border: 1px solid #444; border-radius: 8px; color: #ccc; padding: 7px 14px; cursor: pointer; }
.header h2 { font-size: 1.2rem; }
.message { max-width: 720px; margin: 0 auto 12px; color: #7dd3fc; text-align: center; font-size: 0.88rem; }
.my-guild, .browse { max-width: 720px; margin: 0 auto; }
.section-label { color: #888; font-size: 0.82rem; margin: 16px 0 8px; }

.guild-banner { display: flex; gap: 14px; align-items: center; background: linear-gradient(135deg, #17212c, #111a24); border: 1px solid #38bdf8; border-radius: 14px; padding: 18px; }
.tag { color: #7dd3fc; font-weight: bold; font-size: 1.1rem; }
.banner-info h3 { font-size: 1.2rem; }
.banner-info .desc { color: #bbb; font-size: 0.85rem; margin: 4px 0; }
.banner-info .sub { color: #888; font-size: 0.8rem; }

.member-list { display: flex; flex-direction: column; gap: 6px; }
.member-row { display: flex; align-items: center; gap: 8px; background: #111a24; border-radius: 8px; padding: 9px 12px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #555; flex-shrink: 0; }
.dot.on { background: #22c55e; }
.role-badge { font-size: 0.7rem; padding: 2px 7px; border-radius: 6px; background: #333; color: #aaa; }
.role-badge.master { background: #38bdf8; color: #fff; }
.role-badge.officer { background: #172634; color: #7dd3fc; }
.m-name { flex: 1; font-size: 0.9rem; }
.m-actions { display: flex; gap: 4px; }
.mini { background: #172634; border: 1px solid #444; border-radius: 6px; color: #ccc; padding: 4px 8px; cursor: pointer; font-size: 0.72rem; }
.mini:hover { border-color: #38bdf8; }
.mini.danger { color: #f87171; }
.guild-chat { background: #111a24; border: 1px solid #24313d; border-radius: 10px; display: flex; flex-direction: column; height: 260px; }
.chat-log { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
.chat-msg { display: flex; gap: 6px; font-size: 0.85rem; align-items: baseline; }
.chat-msg.mine .chat-nick { color: #7dd3fc; }
.chat-nick { color: #ffcc88; font-weight: 600; flex-shrink: 0; }
.chat-text { color: #ddd; word-break: break-word; }
.chat-input { display: flex; gap: 6px; padding: 10px; border-top: 1px solid #24313d; }
.chat-input input { flex: 1; background: #172634; border: 1px solid #444; border-radius: 8px; color: #fff; padding: 8px 12px; outline: none; }
.chat-input button { background: #38bdf8; border: none; border-radius: 8px; color: #fff; padding: 0 16px; cursor: pointer; }

.guild-footer { margin-top: 16px; text-align: center; }
.leave { background: #3a1a1a; border: 1px solid #ef4444; border-radius: 8px; color: #f87171; padding: 9px 20px; cursor: pointer; }

.browse-head { display: flex; justify-content: space-between; align-items: center; }
.create-btn { background: #38bdf8; border: none; border-radius: 8px; color: #fff; padding: 8px 14px; cursor: pointer; font-size: 0.85rem; }
.filter { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0; }
.filter button { background: #111a24; border: 1px solid #333; border-radius: 16px; color: #999; padding: 5px 12px; cursor: pointer; font-size: 0.8rem; }
.filter button.active { background: #38bdf8; border-color: #38bdf8; color: #fff; }
.guild-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.guild-card { background: #111a24; border: 1px solid #24313d; border-radius: 12px; padding: 14px; }
.card-top { display: flex; gap: 8px; align-items: baseline; margin-bottom: 6px; }
.g-name { font-weight: 600; }
.guild-card .desc { color: #aaa; font-size: 0.82rem; min-height: 32px; }
.guild-card .sub { color: #888; font-size: 0.78rem; margin: 6px 0 10px; }
.join { width: 100%; background: #38bdf8; border: none; border-radius: 8px; color: #fff; padding: 8px; cursor: pointer; }
.join:hover:not(:disabled) { background: #0284c7; }
.empty { text-align: center; color: #555; margin-top: 40px; }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; z-index: 100; }
.modal { background: #111a24; border: 1px solid #333; border-radius: 12px; padding: 24px; width: 340px; display: flex; flex-direction: column; gap: 10px; }
.modal h3 { margin-bottom: 4px; }
.modal input, .modal textarea, .modal select { background: #172634; border: 1px solid #444; border-radius: 6px; padding: 9px 12px; color: #fff; outline: none; font-family: inherit; }
.modal-actions { display: flex; gap: 8px; justify-content: flex-end; }
.modal-actions button { padding: 8px 16px; border: none; border-radius: 6px; cursor: pointer; background: #333; color: #fff; }
.modal-actions button.primary { background: #38bdf8; }

.guild-view {
  background:
    radial-gradient(circle at 12% 6%, rgba(56,189,248,.13), transparent 30%),
    radial-gradient(circle at 88% 92%, rgba(148,163,184,.09), transparent 34%),
    #0b1118;
}
.header button, .guild-banner, .member-row, .guild-chat, .guild-card, .modal, .filter button {
  background: rgba(17,26,36,.66);
  border-color: rgba(255,255,255,.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 14px 38px rgba(0,0,0,.18);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
}
.chat-input input, .modal input, .modal textarea, .modal select, .mini {
  background: rgba(255,255,255,.07);
  border-color: rgba(255,255,255,.14);
}
.modal-overlay { background: rgba(3,10,18,.45); backdrop-filter: blur(5px); }
</style>
