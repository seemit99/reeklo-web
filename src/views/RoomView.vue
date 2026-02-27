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

let chatSub      = null
let userJoinSub  = null
let membersSub   = null

const isOwner = computed(() =>
  roomStore.currentRoom?.ownerId === userStore.user?.id
)

onMounted(async () => {
  await roomStore.fetchRoom(roomId)

  if (!socketStore.connected) {
    socketStore.connect(userStore.token)
  }

  const waitConnected = setInterval(async () => {
    if (socketStore.connected) {
      clearInterval(waitConnected)
      subscribeRoom()
      await webrtcService.init(socketStore, userStore.user?.id)

      // 입장 알림 (닉네임 포함)
      socketStore.publish(`/app/room/${roomId}/join`, {
        nickname: userStore.user?.nickname
      })
    }
  }, 200)
})

onUnmounted(async () => {
  chatSub?.unsubscribe()
  userJoinSub?.unsubscribe()
  membersSub?.unsubscribe()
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
    const isMine = userId === String(userStore.user?.id)
    addMessage(nickname || userId, message, isMine)
  })

  // 유저 입퇴장
  userJoinSub = socketStore.subscribe(`/topic/room/${roomId}`, (msg) => {
    const { type, userId, nickname } = JSON.parse(msg.body)
    if (type === 'user:joined') {
      onlineUsers.value.set(userId, nickname || userId)
    } else if (type === 'user:left') {
      onlineUsers.value.delete(userId)
      webrtcService.disconnect(userId)
      voiceUsers.value.delete(userId)
    }
  })

  // 입장 시 기존 유저 목록 수신 (나보다 먼저 들어온 사람들)
  membersSub = socketStore.subscribe(`/user/queue/room/${roomId}/members`, (msg) => {
    const { members } = JSON.parse(msg.body)
    members.forEach(({ userId, nickname }) => {
      onlineUsers.value.set(userId, nickname || userId)
    })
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
  background: #1a1a2e;
  color: #fff;
  display: flex;
  flex-direction: column;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: #16213e;
  border-bottom: 1px solid #333;
}
.header button {
  padding: 6px 12px;
  background: #7c3aed;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
}
.room-title { font-size: 1rem; font-weight: bold; }
.room-type-badge {
  background: #7c3aed33;
  border: 1px solid #7c3aed;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 0.75rem;
  color: #a78bfa;
}
.user-count { margin-left: auto; color: #888; font-size: 0.9rem; }

.content {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.sidebar {
  width: 200px;
  background: #16213e;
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
.user-item.voice .dot { color: #7c3aed; }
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
.sender { color: #a78bfa; font-size: 0.8rem; white-space: nowrap; }
.text {
  background: #16213e;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 0.9rem;
  max-width: 60%;
  word-break: break-word;
}
.message.mine .text { background: #4c1d95; }

.chat-input {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid #333;
}
.chat-input input {
  flex: 1;
  background: #16213e;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 8px 12px;
  color: #fff;
  outline: none;
}
.chat-input input:focus { border-color: #7c3aed; }
.chat-input button {
  padding: 8px 16px;
  background: #7c3aed;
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
</style>
