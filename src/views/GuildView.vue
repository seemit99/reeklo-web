<template>
  <div class="guild-view">
    <header class="header">
      <h2>{{ t('world.guilds') }}</h2>
    </header>

    <p v-if="message" class="message">{{ message }}</p>
    <p v-if="gatherError" class="message" role="alert">{{ gatherError }}</p>
    <p v-if="chatStore.guildError" class="message" role="alert">{{ chatStore.guildError }} <button @click="load">{{ t('world.checkAgain') }}</button></p>

    <!-- 내 길드 -->
    <section v-if="myGuild" class="my-guild">
      <div class="guild-banner">
        <span class="tag">[{{ myGuild.tag }}]</span>
        <div class="banner-info">
          <h3>{{ myGuild.name }}</h3>
          <p class="desc">{{ myGuild.description || t('world.noDescriptionYet') }}</p>
          <p class="sub">{{ t('world.members', { value1: myGuild.gameType, value2: myGuild.currentMembers, value3: myGuild.maxMembers }) }}</p>
          <button class="gather-btn" :disabled="gathering || !myGuild.leaderId" @click="gatherAtLeaderPlaza">
            {{ gathering ? t('world.checkingThePlaza') : t('world.meetAtTheLeaderSPlaza') }}
          </button>
        </div>
      </div>

      <h4 class="section-label">{{ t('world.member') }}</h4>
      <div class="member-list">
        <div v-for="m in myGuild.members" :key="m.userId" class="member-row">
          <span class="dot" :class="{ on: m.online }" />
          <span class="role-badge" :class="m.role.toLowerCase()">{{ roleLabel(m.role) }}</span>
          <span class="m-name">{{ m.nickname }}</span>
          <span class="m-actions" v-if="canManage && m.role !== 'MASTER' && m.userId !== myUserId">
            <button v-if="myGuild.myRole === 'MASTER' && m.role === 'MEMBER'" class="mini" @click="setRole(m, 'OFFICER')">{{ t('world.promoteToOfficer') }}</button>
            <button v-if="myGuild.myRole === 'MASTER' && m.role === 'OFFICER'" class="mini" @click="setRole(m, 'MEMBER')">{{ t('world.removeOfficerRole') }}</button>
            <button v-if="myGuild.myRole === 'MASTER'" class="mini" @click="setRole(m, 'MASTER')" :title="t('world.transferLeadership')">{{ t('world.transfer') }}</button>
            <button class="mini danger" @click="kick(m)">{{ t('world.remove') }}</button>
          </span>
        </div>
      </div>

      <h4 class="section-label">{{ t('world.guildChat') }}</h4>
      <div class="guild-chat">
        <div class="chat-status">
          <span>{{ socketStore.connected ? t('world.connected') : t('world.reconnectingYourDraftIsSafe') }}</span>
        </div>
        <div ref="chatEl" class="chat-log">
          <button v-if="chatStore.guildHasMore" :disabled="chatStore.guildLoading" class="history-button" @click="loadOlder">{{ t('world.viewOlderMessages') }}</button>
          <p v-if="chatStore.guildLoading" class="history-status" role="status">{{ t('world.loadingHistory') }}</p>
          <div v-for="m in chat" :key="m.id" class="chat-msg" :class="{ mine: String(m.userId) === String(myUserId) }">
            <span class="chat-nick">{{ m.nickname }}</span>
            <div class="chat-content"><span class="chat-text">{{ m.message }}</span><ChatImage v-for="attachment in m.attachments ?? []" :key="attachment.id" :attachment="attachment" /></div>
            <time :datetime="m.timestamp" :title="new Date(m.timestamp).toLocaleString(localeTag())">{{ formatTime(m.timestamp) }}</time>
          </div>
          <p v-if="!chat.length && !chatStore.guildLoading" class="empty">{{ t('world.startTheConversation') }}</p>
        </div>
        <ChatComposer :key="myGuild.id" :send="sendChat" :disabled="!socketStore.connected" :placeholder="t('world.messageYourGuild')" />
      </div>

      <div class="guild-footer">
        <button class="leave" @click="leave">{{ myGuild.myRole === 'MASTER' && myGuild.currentMembers === 1 ? t('world.disbandGuild') : t('world.leaveGuild') }}</button>
      </div>
    </section>

    <!-- 길드 없음 → 둘러보기 + 창설 -->
    <section v-else class="browse">
      <div class="browse-head">
        <h4 class="section-label">{{ t('world.browseGuilds') }}</h4>
        <button class="create-btn" @click="showCreate = true">{{ t('world.createGuild') }}</button>
      </div>
      <div class="filter">
        <button v-for="g in GAMES" :key="g" :class="{ active: gameFilter === g }" @click="selectGame(g)">{{ g }}</button>
      </div>
      <div v-if="loading" class="empty">{{ t('world.loading') }}</div>
      <div v-else-if="!guilds.length" class="empty">{{ t('world.noGuildsYetCreateTheFirstOne') }}</div>
      <div v-else class="guild-grid">
        <div v-for="g in guilds" :key="g.id" class="guild-card">
          <div class="card-top"><span class="tag">[{{ g.tag }}]</span><span class="g-name">{{ g.name }}</span></div>
          <p class="desc">{{ g.description || t('world.noDescriptionYet') }}</p>
          <p class="sub">🎮 {{ g.gameType }} · {{ g.currentMembers }}/{{ g.maxMembers }}</p>
          <button class="join" :disabled="busy" @click="join(g)">{{ t('world.join') }}</button>
        </div>
      </div>
    </section>

    <!-- 창설 모달 -->
    <div v-if="showCreate" class="modal-overlay" @click.self="showCreate = false">
      <div class="modal">
        <h3>{{ t('world.createGuild2') }}</h3>
        <input v-model="form.name" :placeholder="t('world.guildNameCharacters')" maxlength="30" />
        <input v-model="form.tag" :placeholder="t('world.tagLettersOrNumbers')" maxlength="6" />
        <textarea v-model="form.description" :placeholder="t('world.guildDescriptionOptional')" rows="2" maxlength="200" />
        <select v-model="form.gameType">
          <option v-for="g in GAMES.slice(1)" :key="g" :value="g">{{ g }}</option>
        </select>
        <div class="modal-actions">
          <button @click="showCreate = false">{{ t('world.cancel') }}</button>
          <button class="primary" :disabled="busy" @click="create">{{ t('world.create') }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/services/api'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'
import { useChatStore } from '@/stores/chatStore'
import ChatComposer from '@/components/social/ChatComposer.vue'
import ChatImage from '@/components/social/ChatImage.vue'

const userStore = useUserStore()
const socketStore = useSocketStore()
const chatStore = useChatStore()
const router = useRouter()
const myUserId = computed(() => userStore.user?.id)

const chat = computed(() => chatStore.guildMessages)
const chatEl = ref(null)
watch(() => chat.value.at(-1)?.id, () => {
  nextTick(() => { if (chatEl.value) chatEl.value.scrollTop = chatEl.value.scrollHeight })
})
function formatTime(value) { return new Date(value).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' }) }
async function loadOlder() {
  const previousHeight = chatEl.value?.scrollHeight ?? 0
  const previousTop = chatEl.value?.scrollTop ?? 0
  await chatStore.loadGuildHistory(true)
  await nextTick()
  if (chatEl.value) chatEl.value.scrollTop = previousTop + chatEl.value.scrollHeight - previousHeight
}
function sendChat(text, attachments) { return chatStore.send(socketStore.client, 'guild', text, attachments) }

const GAMES = ['ALL', 'LOL', 'VALORANT', 'OVERWATCH', 'PUBG']
function roleLabel(r) { return { MASTER: t('world.leader'), OFFICER: t('world.officer'), MEMBER: t('world.member') }[r] || r }

const myGuild = computed(() => chatStore.guild)
const guilds = ref([])
const gameFilter = ref('ALL')
const loading = ref(true)
const busy = ref(false)
const gathering = ref(false)
const gatherError = ref('')
const message = ref('')
const showCreate = ref(false)
const form = reactive({ name: '', tag: '', description: '', gameType: 'LOL' })

const canManage = computed(() => ['MASTER', 'OFFICER'].includes(myGuild.value?.myRole))

function flash(m) { message.value = m; setTimeout(() => { message.value = '' }, 3000) }

async function gatherAtLeaderPlaza() {
  const leaderId = myGuild.value?.leaderId
  const guildId = myGuild.value?.id
  if (!leaderId || gathering.value) return
  gathering.value = true
  gatherError.value = ''
  try {
    const response = await api.get(`/api/plazas/user/${leaderId}`)
    if (String(myGuild.value?.id) !== String(guildId) || String(myGuild.value?.leaderId) !== String(leaderId)) {
      gatherError.value = t('world.guildDetailsHaveChangedPleaseCheckAgain')
      return
    }
    const id = response.data.data?.id
    if (id == null) throw new Error(t('world.couldNotVerifyThePlazaDetails'))
    await router.push({ name: 'Plaza', params: { id }, query: {} })
  } catch (error) {
    gatherError.value = translateServerMessage(error.response?.data?.message, t('world.couldNotVisitTheLeaderSPlaza'))
  } finally {
    gathering.value = false
  }
}

async function load() {
  loading.value = true
  try {
    await chatStore.syncGuild()
    if (!myGuild.value) await loadList()
  } catch { flash(t('world.couldNotLoadTheGuildListPlease')) } finally {
    loading.value = false
  }
}
async function loadList() {
  const res = await api.get('/api/guilds', { params: gameFilter.value === 'ALL' ? {} : { gameType: gameFilter.value } })
  guilds.value = res.data.data ?? []
}
async function selectGame(g) { gameFilter.value = g; try { await loadList() } catch { flash(t('world.couldNotLoadTheGuildList')) } }

async function create() {
  busy.value = true
  try {
    const res = await api.post('/api/guilds', { ...form })
    chatStore.setGuild(res.data.data)
    await chatStore.syncGuild()
    showCreate.value = false
    flash(translateServerMessage(res.data.message, t('world.guildCreated')))
  } catch (e) { flash(translateServerMessage(e.response?.data?.message, t('world.couldNotCreateTheGuild'))) } finally { busy.value = false }
}
async function join(g) {
  busy.value = true
  try {
    const res = await api.post(`/api/guilds/${g.id}/join`)
    chatStore.setGuild(res.data.data)
    await chatStore.syncGuild()
    flash(translateServerMessage(res.data.message, t('world.guildJoined')))
  } catch (e) { flash(translateServerMessage(e.response?.data?.message, t('world.couldNotJoinTheGuild'))) } finally { busy.value = false }
}
async function leave() {
  if (!confirm(myGuild.value.myRole === 'MASTER' && myGuild.value.currentMembers === 1 ? t('world.disbandThisGuild') : t('world.leaveThisGuild'))) return
  try {
    const res = await api.post('/api/guilds/leave')
    chatStore.setGuild(null)
    await chatStore.syncGuild()
    flash(translateServerMessage(res.data.message, t('world.guildLeft')))
    await loadList()
  } catch (e) { flash(translateServerMessage(e.response?.data?.message, t('world.couldNotLeaveTheGuild'))) }
}
async function kick(m) {
  if (!confirm(t('world.removeFromThisGuild', { value1: m.nickname }))) return
  try {
    await api.delete(`/api/guilds/members/${m.userId}`)
    await chatStore.syncGuild()
  } catch (e) { flash(translateServerMessage(e.response?.data?.message, t('world.couldNotRemoveThisMember'))) }
}
async function setRole(m, role) {
  const labels = { OFFICER: t('world.promoteToOfficer'), MEMBER: t('world.removeOfficerRole'), MASTER: t('world.transferLeadership') }
  if (role === 'MASTER' && !confirm(t('world.transferLeadershipToYouWillBecomeAn', { value1: m.nickname }))) return
  try {
    await api.put(`/api/guilds/members/${m.userId}/role`, { role })
    await chatStore.syncGuild()
    flash(t('world.completed', { value1: labels[role] }))
  } catch (e) { flash(translateServerMessage(e.response?.data?.message, t('world.couldNotSaveTheChange'))) }
}

onMounted(load)
watch(() => myGuild.value?.id, (id, previous) => {
  if (!id && previous) loadList().catch(() => flash(t('world.couldNotLoadTheGuildList')))
})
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
.gather-btn { margin-top:10px; padding:8px 12px; border:1px solid #38bdf8; border-radius:8px; background:#17354a; color:#bae6fd; cursor:pointer; }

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
.guild-chat { background: #111a24; border: 1px solid #24313d; border-radius: 10px; display: flex; flex-direction: column; height: 420px; max-height: 72vh; }
.chat-content { min-width: 0; flex: 1; }
.chat-log { min-height: 80px; }
.chat-log { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
.chat-msg { display: flex; gap: 6px; font-size: 0.85rem; align-items: baseline; }
.chat-msg.mine .chat-nick { color: #7dd3fc; }
.chat-nick { color: #ffcc88; font-weight: 600; flex-shrink: 0; }
.chat-text { color: #ddd; word-break: break-word; }
.chat-status { display:flex; justify-content:space-between; gap:8px; padding:8px 10px; color:#aebecb; font-size:.75rem; }
.chat-status button,.history-button { background:#172634; color:#c6e8ff; border:1px solid #486174; border-radius:6px; padding:4px 8px; cursor:pointer; }
.history-status { margin:4px 0; color:#aebecb; font-size:.75rem; }
.chat-msg time { margin-left:auto; color:#93a4b4; font-size:.65rem; white-space:nowrap; }
button:disabled { opacity:.5; cursor:default; }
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
