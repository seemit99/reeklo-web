<template>
  <!-- 플로팅 버튼 (어느 화면에서나 상시 표시) -->
  <button class="friends-fab" :class="{ 'is-open': open }" @click="open = !open" :title="t('world.friends')">
    👥
    <span v-if="friendStore.totalUnread > 0" class="badge">{{ friendStore.totalUnread }}</span>
  </button>

  <!-- 토스트 (친구 요청/접속/귓속말 알림) -->
  <div class="toasts">
    <div v-for="t in friendStore.toasts" :key="t.id" class="toast">{{ t.message }}</div>
  </div>

  <!-- 받은 초대 카드 (참가/거절) -->
  <div class="invite-stack">
    <div v-for="iv in friendStore.invites" :key="iv.id" class="invite-card">
      <i18n-t keypath="world.invitedToPlace" tag="div" class="invite-text" scope="global">
        <template #nickname><b>{{ iv.fromNickname }}</b></template>
        <template #place>{{ iv.kind === 'room' ? t('world.room') : t('world.plaza') }}<span v-if="iv.targetName"> "{{ iv.targetName }}"</span></template>
      </i18n-t>
      <div class="invite-actions">
        <button class="ok" @click="acceptInvite(iv)">{{ t('world.join2') }}</button>
        <button @click="friendStore.dismissInvite(iv.id)">{{ t('world.decline') }}</button>
      </div>
    </div>
  </div>

  <transition name="panel-slide">
    <div v-if="open" class="friends-panel">
      <!-- 귓속말 스레드 화면 -->
      <template v-if="whisperTarget">
        <div class="panel-header">
          <button class="icon-btn" @click="closeWhisper">←</button>
          <h3>{{ whisperTarget.nickname }}</h3>
          <button class="icon-btn" @click="open = false">✕</button>
        </div>
        <p v-if="whisperStream.error" class="chat-status error" role="alert">{{ whisperStream.error }} <button class="mini" :disabled="whisperStream.loading" @click="loadWhisper()">{{ t('world.retryHistory') }}</button></p>
        <div ref="threadEl" class="whisper-thread" role="log" :aria-label="t('world.whisperHistory')">
          <button v-if="whisperStream.hasMore" class="mini older-button" :disabled="whisperStream.loading" @click="loadWhisper(true)">{{ t('world.loadOlderMessages') }}</button>
          <p v-if="whisperStream.loading" class="chat-status" role="status">{{ t('world.loadingHistory') }}</p>
          <div v-for="m in thread" :key="m.id" class="whisper-msg" :class="{ mine: m.mine }">
            <span v-if="m.message" class="message-text">{{ m.message }}</span>
            <ChatImage v-for="attachment in m.attachments || []" :key="attachment.id" :attachment="attachment" />
            <time :datetime="m.timestamp">{{ formatTime(m.timestamp) }}</time>
          </div>
          <p v-if="!thread.length && !whisperStream.loading && !whisperStream.error" class="empty">{{ t('world.startAPrivateConversation') }}</p>
        </div>
        <p v-if="!socketStore.connected" class="chat-status" role="status">{{ t('world.disconnectedYouCanSendAgainAfterReconnecting') }}</p>
        <ChatComposer :key="String(whisperTarget.userId)" :send="sendWhisper" :disabled="!socketStore.connected || whisperStream.sending" :placeholder="t('world.sendAWhisper')" @sent="scrollThread" />
      </template>

      <!-- 목록 화면 -->
      <template v-else>
        <div class="panel-header">
          <h3>{{ t('world.friendsAndMessages') }}</h3>
          <button class="icon-btn" @click="open = false">✕</button>
        </div>

        <div class="tabs">
          <button :class="{ active: tab === 'conversations' }" @click="tab = 'conversations'; chatStore.loadConversations()">{{ t('world.messages') }}</button>
          <button :class="{ active: tab === 'friends' }" @click="tab = 'friends'">
            {{ t('world.friends2', { value1: friendStore.friends.length }) }}
          </button>
          <button :class="{ active: tab === 'requests' }" @click="tab = 'requests'">
            {{ t('world.requests') }} <span v-if="friendStore.incoming.length" class="tab-badge">{{ friendStore.incoming.length }}</span>
          </button>
          <button :class="{ active: tab === 'blocks' }" @click="tab = 'blocks'">{{ t('world.blocked') }}</button>
        </div>

        <!-- 친구 추가 -->
        <div v-if="tab === 'friends'" class="add-row">
          <input v-model="addUsername" :placeholder="t('world.addAFriendByUsername')" @keyup.enter="addFriend" />
          <button @click="addFriend">{{ t('world.add2') }}</button>
        </div>
        <p v-if="addMessage" class="add-message">{{ addMessage }}</p>

        <div class="list">
          <template v-if="tab === 'conversations'">
            <div class="conversation-toolbar"><span class="section-label">{{ t('world.recentWhispers') }}</span></div>
            <p v-if="chatStore.conversationsLoading" class="chat-status" role="status">{{ t('world.loadingMessages') }}</p>
            <p v-if="chatStore.conversationsError" class="chat-status error" role="alert">{{ chatStore.conversationsError }} <button class="mini" :disabled="chatStore.conversationsLoading" @click="chatStore.loadConversations()">{{ t('world.tryAgain') }}</button></p>
            <button v-for="conversation in chatStore.conversations" :key="conversation.peerId" class="row conversation" @click="openWhisper({ userId: conversation.peerId, nickname: conversation.nickname })">
              <span class="conversation-body"><span class="name">{{ conversation.nickname }}</span><span class="conversation-preview">{{ conversation.lastMessage || t('world.image') }}</span></span>
              <span v-if="unreadOf(conversation.peerId)" class="tab-badge">{{ unreadOf(conversation.peerId) }}</span>
              <time>{{ formatTime(conversation.timestamp) }}</time>
            </button>
            <p v-if="!chatStore.conversations.length && !chatStore.conversationsLoading && !chatStore.conversationsError" class="empty">{{ t('world.noSavedConversationsYet') }}<br />{{ t('world.selectAFriendOrSomeoneInThe') }}</p>
          </template>
          <!-- 친구 탭 -->
          <template v-if="tab === 'friends'">
            <div v-for="f in friendStore.friends" :key="f.userId" class="row">
              <span class="dot" :class="{ on: f.online }" />
              <span class="name">{{ f.nickname }}</span>
              <span class="sub">{{ f.online ? t('world.online') : t('world.offline') }}</span>
              <span class="actions">
                <button class="mini" :title="t('world.whisper2')" @click="openWhisper(f)">
                  💬<span v-if="unreadOf(f.userId)" class="mini-badge">{{ unreadOf(f.userId) }}</span>
                </button>
                <button v-if="f.online && myLocation" class="mini" :title="t('world.inviteToMyLocation')" @click="invite(f)">🔔</button>
                <button class="mini" :title="t('world.visitPlaza')" @click="visitPlaza(f.userId)">🏠</button>
                <button class="mini danger" :title="t('world.removeFriend')" @click="removeFriend(f)">✕</button>
              </span>
            </div>
            <p v-if="!friendStore.friends.length" class="empty">{{ t('world.noFriendsYet') }}</p>
          </template>

          <!-- 요청 탭 -->
          <template v-if="tab === 'requests'">
            <p class="section-label" v-if="friendStore.incoming.length">{{ t('world.receivedRequests') }}</p>
            <div v-for="r in friendStore.incoming" :key="'in' + r.requestId" class="row">
              <span class="name">{{ r.nickname }}</span>
              <span class="sub">@{{ r.username }}</span>
              <span class="actions">
                <button class="mini ok" @click="friendStore.accept(r.requestId)">{{ t('world.accept') }}</button>
                <button class="mini danger" @click="friendStore.reject(r.requestId)">{{ t('world.decline') }}</button>
              </span>
            </div>
            <p class="section-label" v-if="friendStore.outgoing.length">{{ t('world.sentRequests') }}</p>
            <div v-for="r in friendStore.outgoing" :key="'out' + r.requestId" class="row">
              <span class="name">{{ r.nickname }}</span>
              <span class="sub">{{ t('world.pending') }}</span>
              <span class="actions">
                <button class="mini" @click="friendStore.cancel(r.requestId)">{{ t('world.cancel') }}</button>
              </span>
            </div>
            <p v-if="!friendStore.incoming.length && !friendStore.outgoing.length" class="empty">
              {{ t('world.noPendingRequests') }}
            </p>
          </template>

          <!-- 차단 탭 -->
          <template v-if="tab === 'blocks'">
            <div v-for="b in friendStore.blocks" :key="b.userId" class="row">
              <span class="name">{{ b.nickname }}</span>
              <span class="sub">@{{ b.username }}</span>
              <span class="actions">
                <button class="mini" @click="friendStore.unblock(b.userId)">{{ t('world.unblock2') }}</button>
              </span>
            </div>
            <p v-if="!friendStore.blocks.length" class="empty">{{ t('world.noBlockedUsers') }}</p>
          </template>
        </div>
      </template>
    </div>
  </transition>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import api from '@/services/api'
import { useFriendStore } from '@/stores/friendStore'
import { useSocketStore } from '@/stores/socketStore'
import { useRoomStore } from '@/stores/roomStore'
import { useChatStore } from '@/stores/chatStore'
import { useUserStore } from '@/stores/userStore'
import ChatComposer from './ChatComposer.vue'
import ChatImage from './ChatImage.vue'

const route = useRoute()
const router = useRouter()
const friendStore = useFriendStore()
const socketStore = useSocketStore()
const roomStore = useRoomStore()
const chatStore = useChatStore()
const userStore = useUserStore()

// 내 현재 위치 (광장/방) — 초대 발신용. 로비/설정 등에선 null
const myLocation = computed(() => {
  if (route.name === 'Plaza') {
    return { kind: 'plaza', id: route.params.id, name: roomStore.currentPlaza?.name }
  }
  if (route.name === 'Room') {
    return { kind: 'room', id: route.params.id, name: roomStore.currentRoom?.title }
  }
  return null
})

function invite(f) {
  friendStore.sendInvite(socketStore.client, f.userId, myLocation.value)
}

function acceptInvite(iv) {
  friendStore.dismissInvite(iv.id)
  open.value = false
  const path = `/${iv.kind}/${iv.targetId}`
  if (route.fullPath !== path) router.push(path)
}

const open = ref(false)
const tab = ref('conversations')
const addUsername = ref('')
const addMessage = ref('')
const whisperTarget = ref(null)   // {userId, nickname}
const threadEl = ref(null)
let disposed = false, loadingOlder = false, addMessageTimer = null

const whisperStream = computed(() => whisperTarget.value ? chatStore.getStream('whisper', String(whisperTarget.value.userId)) : null)
const thread = computed(() => (whisperStream.value?.messages ?? []).map(message => ({
  ...message, mine: userStore.user?.id != null && String(message.userId) === String(userStore.user.id),
})))

// 새 메시지 오면 스크롤 맨 아래로
watch(() => thread.value.at(-1)?.id, () => { if (!loadingOlder) scrollThread() })
watch(open, value => {
  if (!value) friendStore.closeWhisper()
  else {
    chatStore.loadConversations()
    if (whisperTarget.value) { friendStore.openWhisper(whisperTarget.value.userId); loadWhisper() }
  }
})
function scrollThread() { nextTick(() => { if (threadEl.value) threadEl.value.scrollTop = threadEl.value.scrollHeight }) }
function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' })
}

function unreadOf(userId) {
  return friendStore.unreadWhispers.get(String(userId)) ?? 0
}

async function addFriend() {
  if (!addUsername.value.trim()) return
  try {
    const res = await friendStore.sendRequest({ username: addUsername.value.trim() })
    addMessage.value = translateServerMessage(res.message, t('world.friendRequestSent'))
    addUsername.value = ''
  } catch (e) {
    addMessage.value = translateServerMessage(e.response?.data?.message, t('world.theRequestFailed'))
  }
  clearTimeout(addMessageTimer)
  addMessageTimer = setTimeout(() => { addMessage.value = '' }, 3000)
}

async function removeFriend(f) {
  if (!confirm(t('world.removeFromYourFriends', { value1: f.nickname }))) return
  await friendStore.removeFriend(f.userId)
}

function openWhisper(f) {
  whisperTarget.value = { userId: String(f.userId), nickname: f.nickname || t('world.user') }
  friendStore.openWhisper(f.userId)
  loadWhisper()
}
function closeWhisper() {
  whisperTarget.value = null
  friendStore.closeWhisper()
}
async function loadWhisper(older = false) {
  const peerId = whisperTarget.value?.userId
  if (!peerId) return
  const oldHeight = threadEl.value?.scrollHeight ?? 0, oldTop = threadEl.value?.scrollTop ?? 0
  loadingOlder = older
  await chatStore.loadHistory('whisper', peerId, older)
  await nextTick()
  if (!disposed && String(whisperTarget.value?.userId) === String(peerId) && threadEl.value) {
    threadEl.value.scrollTop = older ? oldTop + threadEl.value.scrollHeight - oldHeight : threadEl.value.scrollHeight
  }
  loadingOlder = false
}
function sendWhisper(text, ids) {
  if (!whisperTarget.value) return false
  return chatStore.send(socketStore.client, 'whisper', text, ids, whisperTarget.value.userId)
}
onUnmounted(() => { disposed = true; clearTimeout(addMessageTimer); friendStore.closeWhisper() })

async function visitPlaza(userId) {
  try {
    const res = await api.get(`/api/plazas/user/${userId}`)
    open.value = false
    // 같은 광장에 이미 있으면 라우터가 무시하므로 강제 이동
    const id = res.data.data.id
    if (String(router.currentRoute.value.params.id) === String(id)) return
    router.push(`/plaza/${id}`)
  } catch (e) {
    friendStore.toast(t('world.couldNotVisitThePlaza'))
  }
}

// 외부(우클릭 메뉴 등)에서 귓속말 창을 바로 열 수 있게 노출
defineExpose({
  openWhisperWith(userId, nickname) {
    open.value = true
    openWhisper({ userId, nickname })
  },
})
</script>

<style scoped>
.friends-fab {
  position: fixed;
  bottom: 24px;
  right: 24px;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #38bdf8;
  border: none;
  font-size: 22px;
  cursor: pointer;
  z-index: 200;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}
.friends-fab:hover { background: #0284c7; }
.badge {
  position: absolute;
  top: -4px; right: -4px;
  min-width: 20px; height: 20px;
  border-radius: 10px;
  background: #ef4444;
  color: #fff;
  font-size: 11px;
  font-weight: bold;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
}

.toasts {
  position: fixed;
  bottom: 90px;
  right: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  z-index: 210;
  pointer-events: none;
}
.toast {
  background: #111a24;
  border: 1px solid #38bdf8;
  color: #e5edf3;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 0.85rem;
  max-width: 280px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
}

.friends-panel {
  position: fixed;
  bottom: 90px;
  right: 24px;
  width: 320px;
  height: 440px;
  background: #111a24;
  border: 1px solid #333;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  z-index: 205;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}
.panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid #333;
}
.panel-header h3 { color: #fff; font-size: 1rem; flex: 1; }
.icon-btn { background: none; border: none; color: #888; cursor: pointer; font-size: 1rem; }

.tabs { display: flex; border-bottom: 1px solid #333; }
.tabs button {
  flex: 1;
  background: none;
  border: none;
  color: #888;
  padding: 10px;
  cursor: pointer;
  font-size: 0.85rem;
  border-bottom: 2px solid transparent;
}
.tabs button.active { color: #7dd3fc; border-bottom-color: #38bdf8; }
.tab-badge {
  background: #ef4444; color: #fff; border-radius: 8px;
  font-size: 10px; padding: 1px 5px; margin-left: 2px;
}

.add-row { display: flex; gap: 6px; padding: 10px 12px 0; }
.add-row input {
  flex: 1;
  background: #172634;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 7px 10px;
  color: #fff;
  outline: none;
  font-size: 0.85rem;
}
.add-row button {
  background: #38bdf8; border: none; border-radius: 6px;
  color: #fff; padding: 0 14px; cursor: pointer; font-size: 0.85rem;
}
.add-message { color: #7dd3fc; font-size: 0.78rem; padding: 6px 14px 0; }

.list { flex: 1; overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.section-label { color: #666; font-size: 0.75rem; margin: 4px 2px; }
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #172634;
  border-radius: 8px;
  padding: 8px 10px;
}
.dot { width: 8px; height: 8px; border-radius: 50%; background: #555; flex-shrink: 0; }
.dot.on { background: #22c55e; }
.name { color: #fff; font-size: 0.88rem; }
.sub { color: #777; font-size: 0.75rem; flex: 1; }
.actions { display: flex; gap: 4px; }
.mini {
  position: relative;
  background: #111a24;
  border: 1px solid #444;
  border-radius: 6px;
  color: #ccc;
  padding: 4px 7px;
  cursor: pointer;
  font-size: 0.78rem;
}
.mini:hover { border-color: #38bdf8; }
.mini.ok { background: #166534; border-color: #22c55e; color: #fff; }
.mini.danger:hover { border-color: #ef4444; color: #ef4444; }
.mini-badge {
  position: absolute;
  top: -6px; right: -6px;
  background: #ef4444; color: #fff;
  border-radius: 7px; font-size: 9px; padding: 0 4px;
}
.empty { color: #555; text-align: center; margin-top: 24px; font-size: 0.85rem; }

/* 귓속말 */
.whisper-thread {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.whisper-msg {
  align-self: flex-start;
  background: #172634;
  color: #fff;
  padding: 7px 12px;
  border-radius: 12px 12px 12px 4px;
  font-size: 0.85rem;
  max-width: 80%;
  word-break: break-word;
}
.whisper-msg.mine {
  align-self: flex-end;
  background: #38bdf8;
  border-radius: 12px 12px 4px 12px;
}
.whisper-msg { display:flex; flex-direction:column; gap:6px; min-width:0; }
.message-text { white-space:pre-wrap; overflow-wrap:anywhere; }
.whisper-msg time, .conversation time { font-size:.65rem; opacity:.75; align-self:flex-end; }
.chat-status { padding:7px 12px; color:#a5b4c5; font-size:.78rem; }
.chat-status.error { color:#fcd34d; }
.older-button { align-self:center; }
.conversation-toolbar { display:flex; justify-content:space-between; align-items:center; }
.conversation { width:100%; border:1px solid transparent; text-align:left; cursor:pointer; color:#e2e8f0; }
.conversation:hover { border-color:#38bdf8; }
.conversation-body { flex:1; min-width:0; display:flex; flex-direction:column; gap:5px; }
.conversation-preview { color:#a5b4c5; font-size:.75rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tabs button { padding:10px 5px; white-space:nowrap; }
.whisper-input { display: flex; gap: 6px; padding: 10px; border-top: 1px solid #333; }
.whisper-input input {
  flex: 1;
  background: #172634;
  border: 1px solid #333;
  border-radius: 8px;
  padding: 8px 12px;
  color: #fff;
  outline: none;
  font-size: 0.85rem;
}
.whisper-input button {
  background: #38bdf8; border: none; border-radius: 8px;
  color: #fff; padding: 0 14px; cursor: pointer;
}

/* 초대 카드 */
.invite-stack {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 220;
  width: min(340px, 92vw);
}
.invite-card {
  background: #111a24;
  border: 1px solid #38bdf8;
  border-radius: 12px;
  padding: 12px 14px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.invite-text { color: #e5edf3; font-size: 0.88rem; margin-bottom: 10px; }
.invite-actions { display: flex; gap: 8px; }
.invite-actions button {
  flex: 1;
  background: #172634; border: 1px solid #444; border-radius: 8px;
  color: #ccc; padding: 8px; cursor: pointer; font-size: 0.85rem;
}
.invite-actions button.ok { background: #38bdf8; border-color: #38bdf8; color: #fff; }
.invite-actions button:hover { filter: brightness(1.15); }

.panel-slide-enter-active, .panel-slide-leave-active { transition: all 0.2s ease; }
.panel-slide-enter-from, .panel-slide-leave-to { transform: translateY(12px); opacity: 0; }

@media (max-width: 600px) {
  .friends-panel { inset:max(56px, env(safe-area-inset-top)) 8px calc(72px + env(safe-area-inset-bottom)) 8px; width:auto; height:auto; border-radius:16px; z-index:280; }
  .friends-fab { bottom:calc(10px + env(safe-area-inset-bottom)); right:12px; width:50px; height:50px; z-index:290; }
  .friends-fab.is-open { background:#ef4444; }
  .toasts { left:12px; right:12px; bottom:calc(74px + env(safe-area-inset-bottom)); align-items:stretch; }
  .toast { max-width:none; }
}

/* Neutral glass theme */
.friends-fab {
  background: rgba(14, 165, 233, .88);
  border: 1px solid rgba(255,255,255,.34);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 12px 30px rgba(3,10,18,.28);
  backdrop-filter: blur(14px);
}
.friends-fab:hover { background: #0284c7; }
.friends-panel, .toast, .invite-card {
  background: rgba(15, 23, 32, .68);
  border-color: rgba(255,255,255,.2);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 18px 48px rgba(3,10,18,.3);
  backdrop-filter: blur(20px) saturate(135%);
  -webkit-backdrop-filter: blur(20px) saturate(135%);
}
.panel-header, .tabs, .whisper-input { border-color: rgba(255,255,255,.14); }
.tabs button.active, .add-message { color: #7dd3fc; }
.tabs button.active { border-bottom-color: #38bdf8; }
.add-row input, .row, .whisper-msg, .whisper-input input, .invite-actions button {
  background: rgba(255,255,255,.08);
  border-color: rgba(255,255,255,.14);
}
.add-row button, .whisper-input button, .invite-actions button.ok, .whisper-msg.mine {
  background: rgba(14,165,233,.88);
  border-color: #38bdf8;
}
.mini { background: rgba(255,255,255,.07); border-color: rgba(255,255,255,.16); }
.mini:hover { border-color: #7dd3fc; }
</style>
