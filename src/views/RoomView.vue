<template>
  <div class="room-view">
    <!-- 헤더 -->
    <div class="header">
      <button @click="goBack">← 광장으로</button>
      <span class="room-title">{{ roomStore.currentRoom?.title || '방' }}</span>
      <span class="room-type-badge">{{ roomStore.currentRoom?.roomType }}</span>
      <span class="user-count">👤 {{ roomStore.currentRoom?.currentUsers }} / {{ roomStore.currentRoom?.maxUsers }}</span>
    </div>

    <!-- 메인 -->
    <div class="content">
      <!-- 유저 목록 -->
      <div class="sidebar">
        <h3>참여 중인 유저</h3>
        <div class="user-list">
          <div
            v-for="[uid, nick] in onlineUsers"
            :key="uid"
            class="user-item"
            :class="{ voice: voiceUsers.has(uid) }"
          >
            <span class="dot">●</span>
            <span>{{ nick }}</span>
            <span v-if="voiceUsers.has(uid)" class="voice-icon">🎙️</span>
          </div>
        </div>

        <!-- 방 삭제 (방장만) -->
        <button
          v-if="isOwner"
          class="danger-btn"
          @click="handleDeleteRoom"
        >방 삭제</button>
      </div>

      <!-- 채팅 -->
      <div class="chat-area">
        <div class="messages" ref="messageEl">
          <div
            v-for="(msg, i) in messages"
            :key="i"
            class="message"
            :class="{ mine: msg.isMine }"
          >
            <span class="sender">{{ msg.nickname }}</span>
            <span class="text">{{ msg.text }}</span>
          </div>
        </div>
        <div class="chat-input">
          <input
            v-model="inputMsg"
            placeholder="메시지 입력..."
            @keyup.enter="sendMsg"
          />
          <button @click="sendMsg">전송</button>
        </div>
      </div>
    </div>

    <!-- 연결 상태 -->
    <div class="conn-status" :class="{ connected: socketStore.connected }">
      {{ socketStore.connected ? '● 연결됨' : '○ 연결 중...' }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore }   from '@/stores/userStore'
import { useRoomStore }   from '@/stores/roomStore'
import { useSocketStore } from '@/stores/socketStore'
import webrtcService from '@/services/webrtc'

const route  = useRoute()
const router = useRouter()
const userStore   = useUserStore()
const roomStore   = useRoomStore()
const socketStore = useSocketStore()

const roomId  = route.params.id
const messages   = ref([])
const inputMsg   = ref('')
const messageEl  = ref(null)
const onlineUsers = ref(new Map())   // userId → nickname
const voiceUsers  = ref(new Set())   // 현재 음성 연결 중인 유저

let chatSub     = null
let userJoinSub = null

const isOwner = computed(() =>
  roomStore.currentRoom?.ownerId === userStore.user?.id
)

onMounted(async () => {
  await roomStore.fetchRoom(roomId)

  // 소켓은 App.vue가 전역으로 관리 — 연결 보장만
  socketStore.ensureConnected()

  const waitConnected = setInterval(async () => {
    if (socketStore.connected) {
      clearInterval(waitConnected)
      subscribeRoom()
      await webrtcService.init(socketStore, userStore.user?.id)

      // 입장 알림
      socketStore.publish(`/app/room/${roomId}/join`, {})
    }
  }, 200)
})

onUnmounted(async () => {
  chatSub?.unsubscribe()
  userJoinSub?.unsubscribe()
  webrtcService.destroy()

  // 퇴장 알림
  if (socketStore.connected) {
    socketStore.publish(`/app/room/${roomId}/leave`, {})
  }

  await roomStore.leaveRoom(roomId)
})

function subscribeRoom() {
  // 채팅 수신
  chatSub = socketStore.subscribe(`/topic/room/${roomId}/chat`, (msg) => {
    const { userId, message, nickname } = JSON.parse(msg.body)
    // 내 메시지는 전송 시 로컬 에코로 이미 표시했으므로 무시 (중복 방지)
    if (userId === String(userStore.user?.id)) return
    addMessage(nickname || userId, message, false)
  })

  // 유저 입퇴장
  userJoinSub = socketStore.subscribe(`/topic/room/${roomId}`, (msg) => {
    const { type, userId } = JSON.parse(msg.body)
    if (type === 'user:joined') {
      onlineUsers.value.set(userId, userId)
    } else if (type === 'user:left') {
      onlineUsers.value.delete(userId)
      webrtcService.disconnect(userId)
      voiceUsers.value.delete(userId)
    }
  })

  // WebRTC 시그널 구독
  socketStore.subscribe('/user/queue/webrtc', async (msg) => {
    const signal = JSON.parse(msg.body)
    if (signal.type === 'offer') voiceUsers.value.add(signal.fromUserId)
    if (signal.type === 'ice') voiceUsers.value.add(signal.fromUserId)
  })
}

function addMessage(nickname, text, isMine) {
  messages.value.push({ nickname, text, isMine })
  nextTick(() => {
    if (messageEl.value) {
      messageEl.value.scrollTop = messageEl.value.scrollHeight
    }
  })
}

function sendMsg() {
  if (!inputMsg.value.trim()) return
  socketStore.publish(`/app/room/${roomId}/chat`, {
    message: inputMsg.value,
    userId: String(userStore.user?.id),
    nickname: userStore.user?.nickname
  })
  addMessage(userStore.user?.nickname, inputMsg.value, true)
  inputMsg.value = ''
}

async function handleDeleteRoom() {
  if (!confirm('방을 삭제하시겠습니까?')) return
  await roomStore.deleteRoom(roomId)
  router.back()
}

async function goBack() {
  await roomStore.leaveRoom(roomId)
  router.back()
}
</script>

<style scoped>
.room-view {
  height: 100vh;
  height: var(--app-vh, 100dvh);
  background: #0b1118;
  color: #fff;
  display: flex;
  flex-direction: column;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: #111a24;
  border-bottom: 1px solid #333;
}
.header button {
  padding: 6px 12px;
  background: #38bdf8;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
}
.room-title { font-size: 1rem; font-weight: bold; }
.room-type-badge {
  background: #38bdf833;
  border: 1px solid #38bdf8;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 0.75rem;
  color: #7dd3fc;
}
.user-count { margin-left: auto; color: #888; font-size: 0.9rem; }

.content {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.sidebar {
  width: 200px;
  background: #111a24;
  border-right: 1px solid #333;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sidebar h3 { font-size: 0.85rem; color: #888; margin-bottom: 8px; }
.user-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.9rem;
  padding: 4px 0;
}
.dot { color: #22c55e; font-size: 0.6rem; }
.user-item.voice .dot { color: #38bdf8; }
.voice-icon { margin-left: auto; }

.danger-btn {
  margin-top: auto;
  padding: 6px;
  background: #7f1d1d;
  border: 1px solid #991b1b;
  border-radius: 6px;
  color: #fca5a5;
  cursor: pointer;
  font-size: 0.85rem;
}

.chat-area {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.message {
  display: flex;
  gap: 8px;
  align-items: baseline;
}
.message.mine { flex-direction: row-reverse; }
.sender { color: #7dd3fc; font-size: 0.8rem; white-space: nowrap; }
.text {
  background: #111a24;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 0.9rem;
  max-width: 60%;
  word-break: break-word;
}
.message.mine .text { background: rgba(14,165,233,.72); }

.chat-input {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid #333;
}
.chat-input input {
  flex: 1;
  background: #111a24;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 8px 12px;
  color: #fff;
  outline: none;
}
.chat-input input:focus { border-color: #38bdf8; }
.chat-input button {
  padding: 8px 16px;
  background: #38bdf8;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
}

.conn-status {
  position: fixed;
  bottom: 16px;
  right: 16px;
  font-size: 12px;
  color: #ef4444;
}
.conn-status.connected { color: #22c55e; }

/* 모바일: 사이드바를 상단 가로 스트립으로 전환 */
@media (max-width: 600px) {
  .content { flex-direction: column; }
  .sidebar {
    width: auto;
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border-right: none;
    border-bottom: 1px solid #333;
    overflow-x: auto;
  }
  .sidebar h3 { margin-bottom: 0; white-space: nowrap; }
  .user-list { display: flex; gap: 10px; }
  .user-item { white-space: nowrap; }
  .danger-btn { margin-top: 0; margin-left: auto; white-space: nowrap; }
  .chat-input input,
  .chat-input button { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 */
  .message .text { max-width: 80%; }
}

.room-view {
  background:
    radial-gradient(circle at 10% 10%, rgba(56,189,248,.12), transparent 32%),
    #0b1118;
}
.header, .sidebar, .text, .chat-input input {
  background: rgba(17,26,36,.66);
  border-color: rgba(255,255,255,.15);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
}
.header { box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 12px 30px rgba(0,0,0,.18); }
.chat-input { background: rgba(11,17,24,.42); border-color: rgba(255,255,255,.14); }
</style>
