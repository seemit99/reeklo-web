<template>
  <div class="plaza">
    <!-- Phaser 캔버스 -->
    <PhaserCanvas
      ref="phaserRef"
      :plaza-id="plazaId"
      :nickname="userStore.user?.nickname"
      @position-update="onPositionUpdate"
      @proximity-enter="onProximityEnter"
      @proximity-leave="onProximityLeave"
      @scene-ready="onSceneReady"
    />

    <!-- HUD -->
    <div class="hud">
      <button @click="goLobby">← 나가기</button>
      <span class="plaza-name">{{ roomStore.currentPlaza?.name }}</span>
      <span class="user-count">👤 {{ onlineCount }}명</span>
    </div>

    <!-- 좌측 패널: 마이크 + 유저 목록 -->
    <div class="left-panel">
      <button class="mic-btn" :class="{ muted: micMuted, speaking: isSpeaking }" @click="toggleMic" :title="micMuted ? '마이크 켜기' : '마이크 끄기'">
        {{ micMuted ? '🔇' : '🎙️' }} {{ micMuted ? '음소거' : '마이크 ON' }}
      </button>
      <div class="user-list-title">접속 중</div>
      <div class="user-list">
        <div class="user-item me">
          <span class="online-dot"></span>
          {{ userStore.user?.nickname }} (나)
        </div>
        <div v-for="[uid, nick] in onlineUsers" :key="uid" class="user-item">
          <span class="online-dot"></span>
          {{ nick || uid }}
        </div>
      </div>
    </div>

    <!-- 채팅 패널 -->
    <ChatPanel ref="chatRef" @send="onChatSend" />

    <!-- 방 목록 패널 -->
    <transition name="slide">
      <div v-if="showRooms" class="room-panel">
        <div class="room-panel-header">
          <h3>방 목록</h3>
          <button @click="showRooms = false">✕</button>
        </div>
        <div class="room-list">
          <div
            v-for="room in roomStore.rooms"
            :key="room.id"
            class="room-card"
            @click="enterRoom(room)"
          >
            <span class="room-title">{{ room.title }}</span>
            <span class="room-info">{{ room.currentUsers }}/{{ room.maxUsers }} {{ room.isPrivate ? '🔒' : '' }}</span>
          </div>
          <p v-if="!roomStore.rooms.length" class="empty">방이 없습니다.</p>
        </div>
        <button class="create-btn" @click="showCreateRoom = true">+ 방 만들기</button>
      </div>
    </transition>

    <!-- 방 생성 모달 -->
    <div v-if="showCreateRoom" class="modal-overlay" @click.self="showCreateRoom = false">
      <div class="modal">
        <h3>방 만들기</h3>
        <input v-model="newRoom.title" placeholder="방 제목" />
        <select v-model="newRoom.roomType">
          <option value="GENERAL">일반</option>
          <option value="PARTY">파티 모집</option>
          <option value="PERSONAL">개인 방</option>
        </select>
        <label>
          <input type="checkbox" v-model="newRoom.isPrivate" /> 비밀방
        </label>
        <input v-if="newRoom.isPrivate" v-model="newRoom.password" placeholder="비밀번호" />
        <div class="modal-actions">
          <button @click="showCreateRoom = false">취소</button>
          <button class="primary" @click="createRoom">생성</button>
        </div>
      </div>
    </div>

    <!-- HUD 방 버튼 -->
    <div class="room-toggle-btn" @click="toggleRooms">
      🚪 방 목록 {{ roomStore.rooms.length > 0 ? `(${roomStore.rooms.length})` : '' }}
    </div>

    <!-- 연결 상태 표시 -->
    <div class="connection-status" :class="{ connected: socketStore.connected }">
      {{ socketStore.connected ? '● 연결됨' : '○ 연결 중...' }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PhaserCanvas from '@/components/plaza/PhaserCanvas.vue'
import ChatPanel    from '@/components/plaza/ChatPanel.vue'
import { useUserStore }       from '@/stores/userStore'
import { useRoomStore }       from '@/stores/roomStore'
import { useSocketStore }     from '@/stores/socketStore'
import { useCharacterStore }  from '@/stores/characterStore'
import webrtcService from '@/services/webrtc'

const route  = useRoute()
const router = useRouter()
const userStore   = useUserStore()
const roomStore       = useRoomStore()
const socketStore     = useSocketStore()
const characterStore  = useCharacterStore()

const plazaId  = route.params.id
const phaserRef = ref(null)
const chatRef   = ref(null)

const onlineUsers = ref(new Map())  // userId → nickname
const userParts   = ref(new Map())  // userId → parts[]
const onlineCount = computed(() => onlineUsers.value.size + 1)  // +나
const micMuted    = ref(false)
const isSpeaking  = ref(false)

const showRooms      = ref(false)
const showCreateRoom = ref(false)
const newRoom = ref({ title: '', roomType: 'GENERAL', isPrivate: false, password: '' })

let positionSub = null
let chatSub     = null
let userJoinSub = null
let userLeftSub = null

onMounted(async () => {
  await roomStore.fetchPlaza(plazaId)
  // 캐릭터 preset + 파츠 사전 로드
  await Promise.all([
    characterStore.fetchParts(),
    characterStore.fetchPreset()
  ]).catch(() => {})
  socketStore.connect(userStore.token)

  // WebSocket 연결 완료 대기 후 구독
  const waitConnected = setInterval(async () => {
    if (socketStore.connected) {
      clearInterval(waitConnected)
      subscribeAll()
      // WebRTC 초기화
      webrtcService.onSpeaking = (v) => { isSpeaking.value = v }
      await webrtcService.init(socketStore, userStore.user?.id)
    }
  }, 200)
})

onUnmounted(() => {
  // 퇴장 알림 전송 (WebSocket이 인원수 관리)
  if (socketStore.connected) {
    socketStore.publish(`/app/plaza/${plazaId}/leave`, {
      userId:   String(userStore.user?.id),
      nickname: userStore.user?.nickname
    })
  }
  positionSub?.unsubscribe()
  chatSub?.unsubscribe()
  userJoinSub?.unsubscribe()
  userLeftSub?.unsubscribe()
  webrtcService.destroy()
  socketStore.disconnect()
})

function subscribeAll() {
  const id = plazaId

  // 다른 유저 위치 수신
  positionSub = socketStore.subscribe(
    `/topic/plaza/${id}/positions`,
    (msg) => {
      const { userId, position } = JSON.parse(msg.body)
      if (userId === String(userStore.user?.id)) return
      if (!onlineUsers.value.has(userId)) return  // joined/existing 이벤트 전에 오는 포지션 무시
      phaserRef.value?.updateOtherPlayer(
        userId, position.x, position.y, position.direction,
        onlineUsers.value.get(userId),
        userParts.value.get(userId)
      )
    }
  )

  // 채팅 수신
  chatSub = socketStore.subscribe(
    `/topic/plaza/${id}/chat`,
    (msg) => {
      const { userId, message, type } = JSON.parse(msg.body)
      if (userId === String(userStore.user?.id)) return  // 자신의 메시지는 로컬에서 이미 표시됨
      const nickname = onlineUsers.value.get(userId) || userId
      chatRef.value?.addMessage(nickname, message, false)
      phaserRef.value?.showChatBubble(userId, message)
    }
  )

  // 유저 입장/퇴장
  userJoinSub = socketStore.subscribe(
    `/topic/plaza/${id}/users`,
    (msg) => {
      const { type, userId, nickname, parts } = JSON.parse(msg.body)
      if (type === 'joined' || type === 'existing') {
        if (userId === String(userStore.user?.id)) return  // 자기 자신의 입장 이벤트 무시
        if (onlineUsers.value.has(userId)) return  // 이미 알고 있는 유저 스킵
        onlineUsers.value.set(userId, nickname)
        if (parts?.length > 0) {
          userParts.value.set(userId, parts)
        }
        // 스프라이트는 첫 위치 업데이트 수신 시 정확한 좌표로 생성 (spawn 순간이동 방지)
        // 신규 유저(joined)가 들어오면 내 현재 위치를 즉시 브로드캐스트
        if (type === 'joined') {
          phaserRef.value?.broadcastCurrentPosition()
        }
      } else if (type === 'left') {
        onlineUsers.value.delete(userId)
        userParts.value.delete(userId)
        phaserRef.value?.removeOtherPlayer(userId)
      }
    }
  )

  // 입장 알림 전송 (캐릭터 파츠 포함)
  socketStore.publish(`/app/plaza/${id}/join`, {
    userId:   String(userStore.user?.id),
    nickname: userStore.user?.nickname,
    parts:    getMyEquippedParts()
  })
}

function getMyEquippedParts() {
  const { preset, parts } = characterStore
  return ['head', 'body', 'arm', 'leg', 'accessory'].flatMap(slot => {
    const partId = preset[`${slot}PartId`]
    if (!partId) return []
    const found = parts.find(p => p.id === partId)
    if (!found?.imageUrl) return []
    return [{ type: found.partType, url: found.imageUrl }]
  })
}

function onSceneReady() {
  // 씬 준비 완료 후 내 닉네임 + 캐릭터 파츠 적용
  setTimeout(() => {
    phaserRef.value?.setPlayerNickname(userStore.user?.nickname)
    const myParts = getMyEquippedParts()
    if (myParts.length > 0) phaserRef.value?.applyMyCharacterParts(myParts)
  }, 300)
}

// 내 위치 변경 → 서버로 전송
function onPositionUpdate({ x, y, direction }) {
  socketStore.publish(`/app/plaza/${plazaId}/position`, { x, y, direction })
}

// 채팅 전송
function onChatSend(message) {
  const myNickname = userStore.user?.nickname
  socketStore.publish(`/app/plaza/${plazaId}/chat`, { message, type: 'global' })
  // 로컬에도 바로 표시
  chatRef.value?.addMessage(myNickname, message, true)
  phaserRef.value?.showChatBubble('__me__', message)
}

// 마이크 뮤트 토글
function toggleMic() {
  micMuted.value = webrtcService.toggleMute()
}

// Phase 3: WebRTC 근접 음성 연결
function onProximityEnter(userId) {
  webrtcService.connect(userId)
}
function onProximityLeave(userId) {
  webrtcService.disconnect(userId)
}

async function toggleRooms() {
  showRooms.value = !showRooms.value
  if (showRooms.value) await roomStore.fetchRooms(plazaId)
}

async function createRoom() {
  if (!newRoom.value.title.trim()) return
  const room = await roomStore.createRoom(plazaId, { ...newRoom.value })
  showCreateRoom.value = false
  newRoom.value = { title: '', roomType: 'GENERAL', isPrivate: false, password: '' }
  await roomStore.fetchRooms(plazaId)
  await enterRoom(room)
}

async function enterRoom(room) {
  await roomStore.joinRoom(room.id, null)
  router.push(`/room/${room.id}`)
}

async function goLobby() {
  await roomStore.leavePlaza(plazaId)
  router.push('/lobby')
}
</script>

<style scoped>
.plaza {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #1a1a2e;
}

.hud {
  position: absolute;
  top: 0; left: 0; right: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  z-index: 10;
}
.hud button {
  padding: 6px 14px;
  background: #7c3aed;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-size: 14px;
}

/* 좌측 패널 */
.left-panel {
  position: absolute;
  top: 52px;
  left: 12px;
  width: 150px;
  background: rgba(10, 10, 30, 0.72);
  border: 1px solid #7c3aed44;
  border-radius: 10px;
  padding: 8px;
  backdrop-filter: blur(6px);
  z-index: 10;
}
.mic-btn {
  width: 100%;
  padding: 5px 8px;
  background: #7c3aed55;
  border: 1px solid #7c3aed77;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-size: 12px;
  margin-bottom: 8px;
  transition: background 0.2s;
}
.mic-btn:hover { background: #7c3aed99; }
.mic-btn.muted {
  background: #ef444455;
  border-color: #ef444477;
}
.mic-btn.muted:hover { background: #ef444488; }
.mic-btn.speaking {
  border-color: #22c55e;
  box-shadow: 0 0 8px #22c55e88;
}
.user-list-title {
  font-size: 10px;
  color: #9d7aef;
  letter-spacing: 0.05em;
  margin-bottom: 4px;
  padding-left: 2px;
}
.user-list { display: flex; flex-direction: column; gap: 3px; }
.user-item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #ccc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.user-item.me { color: #a78bfa; }
.online-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22c55e;
}
.hud button:hover { background: #6d28d9; }
.plaza-name {
  color: #fff;
  font-weight: bold;
  font-size: 15px;
}
.user-count {
  margin-left: auto;
  color: #a78bfa;
  font-size: 14px;
}

.connection-status {
  position: absolute;
  top: 48px;
  right: 16px;
  font-size: 12px;
  color: #ef4444;
  z-index: 10;
}
.connection-status.connected { color: #22c55e; }

/* 방 목록 패널 */
.room-panel {
  position: absolute;
  right: 0; top: 0; bottom: 0;
  width: 280px;
  background: #16213e;
  border-left: 1px solid #333;
  display: flex;
  flex-direction: column;
  z-index: 20;
}
.room-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid #333;
}
.room-panel-header h3 { color: #fff; font-size: 1rem; }
.room-panel-header button {
  background: none; border: none; color: #888; cursor: pointer; font-size: 1.2rem;
}
.room-list { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.room-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #0f3460;
  padding: 10px 14px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 0.2s;
}
.room-card:hover { border-color: #7c3aed; }
.room-title { color: #fff; font-size: 0.9rem; }
.room-info { color: #888; font-size: 0.8rem; }
.empty { color: #555; text-align: center; margin-top: 20px; }
.create-btn {
  margin: 12px;
  padding: 10px;
  background: #7c3aed;
  border: none;
  border-radius: 8px;
  color: #fff;
  cursor: pointer;
  font-size: 0.9rem;
}

/* 방 토글 버튼 */
.room-toggle-btn {
  position: absolute;
  bottom: 80px;
  right: 16px;
  background: #16213e;
  border: 1px solid #7c3aed;
  border-radius: 8px;
  color: #a78bfa;
  padding: 8px 14px;
  cursor: pointer;
  font-size: 0.85rem;
  z-index: 10;
}

/* 모달 */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}
.modal {
  background: #16213e;
  border: 1px solid #333;
  border-radius: 12px;
  padding: 24px;
  width: 320px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.modal h3 { color: #fff; margin-bottom: 4px; }
.modal input, .modal select {
  background: #0f3460;
  border: 1px solid #333;
  border-radius: 6px;
  padding: 8px 12px;
  color: #fff;
  outline: none;
}
.modal label { color: #ccc; font-size: 0.9rem; display: flex; align-items: center; gap: 8px; }
.modal-actions { display: flex; gap: 8px; justify-content: flex-end; }
.modal-actions button {
  padding: 8px 16px; border: none; border-radius: 6px; cursor: pointer;
  background: #333; color: #fff;
}
.modal-actions button.primary { background: #7c3aed; }

/* 트랜지션 */
.slide-enter-active, .slide-leave-active { transition: transform 0.25s ease; }
.slide-enter-from, .slide-leave-to { transform: translateX(100%); }
</style>
