<template>
  <div class="room-view">
    <div class="header">
      <button @click="goBack">{{ t('world.backToPlaza') }}</button>
      <span class="room-title">{{ room?.title || t('world.room') }}</span>
      <span class="room-type-badge">{{ room?.roomType }}</span>
      <span class="user-count">👤 {{ onlineUsers.size }} / {{ room?.maxUsers ?? '—' }}</span>
    </div>
    <div v-if="!joined" class="entry-status" role="status">
      <p>{{ entryError || (joining ? t('world.confirmingRoomEntry') : !room ? t('world.loadingRoomDetails') : needsPassword ? t('world.enterThePasswordForThisPrivateRoom') : t('world.waitingForTheServer')) }}</p>
      <form v-if="needsPassword" class="password-form" @submit.prevent="joinCurrentRoom(true)">
        <input v-model="password" type="password" autocomplete="off" :placeholder="t('world.roomPassword')" :aria-label="t('world.roomPassword')" :disabled="joining" />
        <button :disabled="joining || !password">{{ t('world.enter') }}</button>
      </form>
      <button v-else-if="entryError" :disabled="joining" @click="retryEntry">{{ t('world.tryAgain') }}</button>
    </div>
    <div v-if="joined" class="content">
      <aside class="sidebar">
        <h3>{{ t('world.peopleInThisRoom') }}</h3>
        <div class="user-list">
          <div v-for="[uid, nick] in onlineUsers" :key="uid" class="user-item" :class="{ voice: voiceUsers.has(uid) }">
            <span class="dot">●</span><span>{{ nick }}</span><span v-if="voiceUsers.has(uid)">🎙️</span>
          </div>
        </div>
        <button v-if="isOwner" class="danger-btn" :disabled="deleting" @click="handleDeleteRoom">{{ deleting ? t('world.deleting') : t('world.deleteRoom') }}</button>
      </aside>
      <section class="chat-area" :aria-label="t('world.roomChat')">
        <p v-if="entryError" class="chat-notice" role="alert">{{ entryError }}</p>
        <p v-if="stream.error" class="chat-notice" role="alert">{{ stream.error }} <button @click="loadHistory()" :disabled="stream.loading">{{ t('world.reloadHistory') }}</button></p>
        <div ref="messageEl" class="messages" role="log" :aria-label="t('world.roomMessages')">
          <p v-if="stream.loading" class="empty" role="status">{{ t('world.loadingChatHistory') }}</p>
          <p v-else-if="!stream.messages.length && !stream.error" class="empty">{{ t('world.sendTheFirstMessage') }}</p>
          <article v-for="msg in stream.messages" :key="msg.id" class="message" :class="{ mine: isMine(msg) }">
            <span class="sender">{{ isMine(msg) ? t('world.me') : msg.nickname }}</span>
            <div class="bubble">
              <span v-if="msg.message" class="text">{{ msg.message }}</span>
              <ChatImage v-for="attachment in msg.attachments || []" :key="attachment.id" :attachment="attachment" />
              <time :datetime="msg.timestamp">{{ formatTime(msg.timestamp) }}</time>
            </div>
          </article>
        </div>
        <ChatComposer :key="roomId" :send="sendMessage" :disabled="!joined || !socketStore.connected || stream.sending" :placeholder="t('world.messageThisRoom')" @sent="scrollBottom" />
      </section>
    </div>
    <div class="conn-status" :class="{ connected: joined }">{{ joined ? t('world.connectedToRoom') : socketStore.connected ? t('world.waitingToEnterRoom') : t('world.disconnectedReconnecting') }}</div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'
import { useSocketStore } from '@/stores/socketStore'
import { useChatStore } from '@/stores/chatStore'
import { useSettingsStore } from '@/stores/settingsStore'
import ChatComposer from '@/components/social/ChatComposer.vue'
import ChatImage from '@/components/social/ChatImage.vue'
import webrtcService from '@/services/webrtc'

const route = useRoute(), router = useRouter()
const userStore = useUserStore(), roomStore = useRoomStore(), socketStore = useSocketStore()
const chatStore = useChatStore(), settingsStore = useSettingsStore()
const roomId = String(route.params.id)
const chatSessionToken = chatStore.beginSpaceSession('room', roomId)
const room = ref(null), messageEl = ref(null), onlineUsers = ref(new Map()), voiceUsers = ref(new Set())
const joined = ref(false), joining = ref(false), needsPassword = ref(false), password = ref(''), entryError = ref(''), deleting = ref(false)
const stream = computed(() => chatStore.getStream('room', roomId))
const isOwner = computed(() => room.value && String(room.value.ownerId) === String(userStore.user?.id))
// Keep this room's asynchronous microphone initialization separate from a later plaza/room view.
const roomVoice = new webrtcService.constructor()
let disposed = false, attempt = 0, boundSocket = null, listeners = [], voiceStarted = false, voiceReady = false

function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' })
}
function isMine(message) { return userStore.user?.id != null && String(message.userId) === String(userStore.user.id) }
function scrollBottom() { nextTick(() => { if (messageEl.value) messageEl.value.scrollTop = messageEl.value.scrollHeight }) }
watch(() => stream.value.messages.at(-1)?.id, scrollBottom)
watch(() => settingsStore.settings, settings => {
  roomVoice.setVoiceEnabled(settings.voiceEnabled)
  roomVoice.setMicMuted(settings.micMuted)
  roomVoice.setVolume(settings.voiceVolume / 100)
  if (voiceReady && joined.value && settings.voiceEnabled) connectVoicePeers()
}, { immediate: true, deep: true })

function connectVoicePeers() {
  if (!voiceReady || !joined.value) return
  for (const uid of onlineUsers.value.keys()) {
    if (uid !== String(userStore.user?.id)) roomVoice.connect(uid).catch(() => {})
  }
}
async function startVoice() {
  if (voiceStarted) { connectVoicePeers(); return }
  voiceStarted = true
  roomVoice.onSpeakingChange = (uid, speaking) => {
    if (disposed) return
    if (speaking) voiceUsers.value.add(String(uid))
    else voiceUsers.value.delete(String(uid))
  }
  try {
    await roomVoice.init(socketStore, userStore.user?.id)
    if (disposed) { roomVoice.destroy(); return }
    voiceReady = true
    connectVoicePeers()
  } catch { /* Text chat remains available if microphone initialization fails. */ }
}
function clearPresence() {
  for (const uid of onlineUsers.value.keys()) roomVoice.disconnect(uid)
  onlineUsers.value = new Map()
  voiceUsers.value = new Set()
}
function bindRoomSocket(socket) {
  if (boundSocket === socket) return
  for (const [event, handler] of listeners) boundSocket?.off(event, handler)
  listeners = []
  boundSocket = socket
  if (!socket) return
  const on = (event, handler) => { socket.on(event, handler); listeners.push([event, handler]) }
  on('room:roster', data => {
    if (disposed || String(data?.roomId) !== roomId) return
    const next = new Map((data.users ?? []).map(user => [String(user.userId), user.nickname || t('world.user')]))
    for (const uid of onlineUsers.value.keys()) if (!next.has(uid)) roomVoice.disconnect(uid)
    onlineUsers.value = next
    connectVoicePeers()
  })
  on('room:event', data => {
    if (disposed || String(data?.roomId) !== roomId) return
    const uid = String(data.userId)
    if (data.type === 'user:joined') onlineUsers.value.set(uid, data.nickname || t('world.user'))
    else if (data.type === 'user:left') { onlineUsers.value.delete(uid); voiceUsers.value.delete(uid); roomVoice.disconnect(uid) }
    connectVoicePeers()
  })
  on('room:join-error', data => {
    if (disposed || (data?.roomId != null && String(data.roomId) !== roomId)) return
    entryError.value = translateServerMessage(data?.message ?? data?.reason, t('world.couldNotEnterTheRoomPleaseTry'))
  })
}
watch(() => [socketStore.client, socketStore.connected], ([socket, connected]) => {
  attempt++
  joining.value = false
  joined.value = false
  clearPresence()
  bindRoomSocket(socket)
  if (connected && room.value && !needsPassword.value) joinCurrentRoom()
}, { immediate: true })

async function fetchRoom() {
  try {
    const [data] = await Promise.all([
      roomStore.fetchRoom(roomId),
      userStore.user?.id != null ? Promise.resolve() : userStore.fetchMe(),
    ])
    if (disposed) return
    room.value = data
    needsPassword.value = !!data.isPrivate && !isOwner.value && !sessionStorage.getItem(`roomAccess:${roomId}`)
    if (socketStore.connected && !needsPassword.value) await joinCurrentRoom()
  } catch (error) {
    if (!disposed) entryError.value = translateServerMessage(error.response?.data?.message, t('world.couldNotLoadTheRoomDetails'))
  }
}
async function joinCurrentRoom(withPassword = false) {
  if (disposed || joining.value || joined.value || !room.value || !socketStore.connected) return
  if (needsPassword.value && !withPassword) return
  const request = ++attempt, socket = socketStore.client
  joining.value = true; entryError.value = ''
  try {
    let accessToken = sessionStorage.getItem(`roomAccess:${roomId}`)
    if (!accessToken || withPassword) accessToken = await roomStore.joinRoom(roomId, withPassword ? password.value : null)
    if (disposed || request !== attempt || socket !== socketStore.client) return
    const response = await new Promise((resolve, reject) => {
      socket.timeout(8000).emit('room:join', { roomId, accessToken }, (error, result) => error ? reject(new Error(t('world.entryConfirmationIsTakingLongerThanExpected'))) : resolve(result))
    })
    if (disposed || request !== attempt || socket !== socketStore.client) return
    if (!response?.success || String(response.data?.roomId) !== roomId) {
      sessionStorage.removeItem(`roomAccess:${roomId}`)
      needsPassword.value = !!room.value.isPrivate && !isOwner.value
      throw new Error(translateServerMessage(response?.message, t('world.couldNotEnterTheRoomPleaseTry')))
    }
    if (!chatStore.confirmSpaceSession('room', roomId, chatSessionToken, response.data.chatJoinedAt)) {
      throw new Error(stream.value.error || t('world.couldNotConfirmWhenYouJoinedPlease'))
    }
    joined.value = true; needsPassword.value = false; password.value = ''
    onlineUsers.value.set(String(userStore.user?.id), userStore.user?.nickname ?? t('world.me'))
    startVoice()
    await loadHistory()
  } catch (error) {
    if (!disposed && request === attempt) entryError.value = translateServerMessage(error.response?.data?.message ?? error.message, t('world.couldNotEnterTheRoom'))
  } finally { if (!disposed && request === attempt) joining.value = false }
}
async function retryEntry() {
  entryError.value = ''
  socketStore.ensureConnected()
  if (!room.value) await fetchRoom()
  else await joinCurrentRoom()
}
async function loadHistory() {
  if (!joined.value || disposed) return
  await chatStore.loadHistory('room', roomId)
  await nextTick()
  if (!disposed && messageEl.value) messageEl.value.scrollTop = messageEl.value.scrollHeight
}
function sendMessage(text, ids) {
  if (!joined.value) return false
  return chatStore.send(socketStore.client, 'room', text, ids, roomId)
}
function goBack() { router.push(room.value?.plazaId ? `/plaza/${room.value.plazaId}` : '/lobby') }
async function handleDeleteRoom() {
  if (deleting.value || !confirm(t('world.deleteThisRoom'))) return
  deleting.value = true
  try { await roomStore.deleteRoom(roomId); if (!disposed) goBack() }
  catch (error) { if (!disposed) entryError.value = translateServerMessage(error.response?.data?.message, t('world.couldNotDeleteTheRoom')) }
  finally { deleting.value = false }
}
onMounted(() => { socketStore.ensureConnected(); fetchRoom() })
onUnmounted(() => {
  disposed = true; attempt++
  chatStore.endSpaceSession('room', roomId, chatSessionToken)
  for (const [event, handler] of listeners) boundSocket?.off(event, handler)
  listeners = []
  if (socketStore.connected) socketStore.client?.emit('room:leave', { roomId })
  roomVoice.destroy()
  if (String(roomStore.currentRoom?.id) === roomId) roomStore.currentRoom = null
})
</script>

<style scoped>
.room-view { height:100%; min-height:0; background:radial-gradient(circle at 10% 10%,rgba(56,189,248,.12),transparent 32%),#0b1118; color:#fff; display:flex; flex-direction:column; }
.header { display:flex; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 16px; background:rgba(17,26,36,.8); border-bottom:1px solid #334155; }
button { cursor:pointer; color:#e2e8f0; background:#172634; border:1px solid #475569; border-radius:6px; padding:6px 10px; }
button:disabled { opacity:.55; cursor:default; }
.header button { background:#0369a1; }
.room-title { font-size:1rem; font-weight:bold; }
.room-type-badge { color:#7dd3fc; font-size:.75rem; }
.user-count { margin-left:auto; color:#a5b4c5; font-size:.85rem; }
.content { flex:1; display:flex; min-height:0; overflow:hidden; }
.sidebar { width:190px; flex-shrink:0; background:rgba(17,26,36,.7); border-right:1px solid #334155; padding:16px; display:flex; flex-direction:column; gap:8px; overflow:auto; }
.sidebar h3 { font-size:.85rem; color:#a5b4c5; }
.user-item { display:flex; align-items:center; gap:6px; font-size:.9rem; padding:4px 0; overflow-wrap:anywhere; }
.dot { color:#22c55e; font-size:.6rem; }.user-item.voice .dot { color:#38bdf8; }
.danger-btn { margin-top:auto; color:#fca5a5; background:#7f1d1d; }
.chat-area { flex:1; display:flex; flex-direction:column; min-width:0; min-height:0; }
.messages { flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:10px; min-height:0; }
.message { display:flex; align-items:flex-start; gap:8px; }.message.mine { flex-direction:row-reverse; }
.sender { color:#7dd3fc; font-size:.8rem; max-width:90px; overflow-wrap:anywhere; }
.bubble { display:flex; flex-direction:column; gap:6px; background:rgba(17,26,36,.8); padding:8px 12px; border-radius:10px; max-width:75%; min-width:0; }
.message.mine .bubble { background:rgba(3,105,161,.75); }.text { font-size:.9rem; overflow-wrap:anywhere; white-space:pre-wrap; }
time { font-size:.65rem; color:#b0c5d6; align-self:flex-end; }.older-button { align-self:center; }
.entry-status { padding:24px; display:flex; flex-direction:column; align-items:center; gap:12px; text-align:center; }
.password-form { display:flex; gap:8px; }.password-form input { background:#172634; border:1px solid #475569; color:white; border-radius:6px; padding:8px; min-width:0; }
.chat-notice { padding:8px 12px; color:#fcd34d; font-size:.85rem; }.empty { color:#94a3b8; font-size:.85rem; text-align:center; }
.conn-status { padding:4px 12px; font-size:11px; color:#fca5a5; flex-shrink:0; }.conn-status.connected { color:#86efac; }
@media(max-width:600px) {
  .content { flex-direction:column; }.header { padding:8px; gap:8px; }
  .sidebar { width:auto; max-height:90px; flex-direction:row; align-items:center; padding:8px 12px; border-right:none; border-bottom:1px solid #334155; overflow-x:auto; }
  .sidebar h3,.user-item { white-space:nowrap; }.user-list { display:flex; gap:10px; }.danger-btn { margin-top:0; margin-left:auto; white-space:nowrap; }
  .messages { padding:10px; }.bubble { max-width:80%; }.password-form input { font-size:16px; }
}
</style>
