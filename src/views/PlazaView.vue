<template>
  <div class="plaza">
    <!-- Phaser 캔버스 -->
    <PhaserCanvas
      ref="phaserRef"
      :plaza-id="plazaId"
      :nickname="userStore.user?.nickname"
      :guild-name="myGuildName"
      @position-update="onPositionUpdate"
      @proximity-enter="onProximityEnter"
      @proximity-leave="onProximityLeave"
      @scene-ready="onSceneReady"
      @zoom-change="onZoomChange"
      @player-context="onPlayerContext"
      @decor-select="onDecorSelect"
    />

    <!-- 캐릭터 우클릭 속성창 -->
    <div
      v-if="ctxMenu"
      class="ctx-menu"
      :style="{ left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' }"
      @click.stop
    >
      <div class="ctx-title">
        <span class="dot" :class="{ on: true }" />{{ ctxMenu.nickname }}
      </div>
      <button @click="ctxProfile">🪪 프로필 보기</button>
      <button v-if="!friendStore.friendIds.has(String(ctxMenu.userId))" @click="ctxAddFriend">
        ➕ 친구 추가
      </button>
      <button @click="ctxWhisper">💬 귓속말</button>
      <button @click="ctxVisitPlaza">🏠 개인 광장 방문</button>
      <button @click="ctxToggleMute">
        {{ isUserMuted(ctxMenu.userId) ? '🔊 음소거 해제' : '🔇 음소거' }}
      </button>
      <button
        v-if="!friendStore.blockedIds.has(String(ctxMenu.userId))"
        class="danger" @click="ctxBlock"
      >🚫 차단</button>
      <button v-else @click="ctxUnblock">차단 해제</button>
      <button class="danger" @click="ctxReport">🚨 신고하기</button>
    </div>

    <!-- 프로필 모달 -->
    <div v-if="profile" class="modal-overlay" @click.self="profile = null">
      <div class="profile-card">
        <button class="close" @click="profile = null">✕</button>
        <div class="profile-avatar">{{ profile.nickname?.[0] ?? '?' }}</div>
        <h3>{{ profile.nickname }}</h3>
        <p class="profile-username">@{{ profile.username }}
          <span class="dot" :class="{ on: profile.online }" />{{ profile.online ? '온라인' : '오프라인' }}
        </p>
        <p v-if="profile.mainGame" class="profile-game">🎮 {{ profile.mainGame }}</p>
        <p class="profile-bio">{{ profile.bio || '자기소개가 없습니다.' }}</p>
        <p class="profile-since">가입 {{ formatDate(profile.createdAt) }}</p>
        <div class="profile-actions" v-if="String(profile.id) !== String(userStore.user?.id)">
          <button v-if="!friendStore.friendIds.has(String(profile.id))" @click="profileAddFriend">친구 추가</button>
          <button @click="profileWhisper">귓속말</button>
        </div>
      </div>
    </div>

    <!-- 신고 모달 -->
    <div v-if="reportTarget" class="modal-overlay" @click.self="reportTarget = null">
      <div class="modal report-modal">
        <h3>🚨 {{ reportTarget.nickname }} 신고</h3>
        <select v-model="reportForm.reason">
          <option value="ABUSE">욕설/비방</option>
          <option value="SPAM">스팸/도배</option>
          <option value="INAPPROPRIATE">부적절한 콘텐츠</option>
          <option value="HARASSMENT">괴롭힘</option>
          <option value="ETC">기타</option>
        </select>
        <textarea v-model="reportForm.detail" placeholder="상세 내용 (선택)" rows="3" maxlength="500" />
        <div class="modal-actions">
          <button @click="reportTarget = null">취소</button>
          <button class="primary" @click="submitReport">신고하기</button>
        </div>
      </div>
    </div>

    <!-- 이모트 바 -->
    <button class="emote-toggle" :class="{ active: emotesOpen }" @click="emotesOpen = !emotesOpen">🙂</button>
    <div class="emote-bar" :class="{ 'mobile-open': emotesOpen }">
      <button
        v-for="e in EMOTES"
        :key="e.key"
        :title="e.label"
        @click="sendEmote(e.key); emotesOpen = false"
      >{{ e.emoji }}</button>
    </div>

    <!-- HUD -->
    <div class="hud">
      <button @click="goLobby">← 나가기</button>
      <span class="plaza-name">{{ roomStore.currentPlaza?.name }}</span>
      <span class="user-count">👤 {{ onlineCount }}명</span>
      <button v-if="canDecorate" class="decor-btn" :class="{ active: decorMode }" @click="toggleDecor">
        🛠️ {{ decorMode ? '꾸미기 종료' : '꾸미기' }}
      </button>
      <button class="settings-btn" title="화면 설정" @click="showSettings = !showSettings">⚙️</button>
    </div>

    <!-- 광장 꾸미기 툴바 -->
    <div v-if="decorMode" class="decor-toolbar">
      <div class="decor-palette">
        <button v-for="it in DECOR_ITEMS" :key="it.key" :title="it.label" @click="addDecor(it.key)">
          {{ it.emoji }}
        </button>
      </div>
      <div class="decor-controls">
        <template v-if="decorSelected">
          <span class="hint">선택됨 —</span>
          <button @click="phaserRef.scaleSelectedDecoration(0.15)">크게 ＋</button>
          <button @click="phaserRef.scaleSelectedDecoration(-0.15)">작게 －</button>
          <button @click="phaserRef.flipSelectedDecoration()">⇄ 반전</button>
          <button class="danger" @click="removeDecor">🗑 삭제</button>
        </template>
        <span v-else class="hint">가구를 골라 배치하고, 드래그로 옮기세요</span>
        <span class="spacer" />
        <button class="save" @click="saveDecor">💾 저장</button>
      </div>
    </div>

    <!-- 화면 설정 패널 (줌은 마우스 휠로도 조절 가능) -->
    <div v-if="showSettings" class="settings-panel">
      <div class="settings-header">
        <h4>화면 설정</h4>
        <button @click="showSettings = false">✕</button>
      </div>
      <label class="zoom-label">
        화면 크기 <span class="zoom-value">{{ Math.round(zoomLevel * 100) }}%</span>
      </label>
      <div class="zoom-row">
        <button class="zoom-step" @click="stepZoom(-0.1)">−</button>
        <input
          type="range"
          :min="ZOOM_MIN" :max="ZOOM_MAX" step="0.05"
          v-model.number="zoomLevel"
          @input="applyZoom"
        />
        <button class="zoom-step" @click="stepZoom(0.1)">+</button>
      </div>
      <button class="zoom-reset" @click="resetZoom">기본값 ({{ Math.round(ZOOM_DEFAULT * 100) }}%)</button>
      <p class="zoom-hint">광장에서 마우스 휠로도 조절돼요</p>
      <button class="zoom-reset" @click="goSettings">⚙️ 전체 설정 열기</button>
    </div>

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
import { useUserStore }       from '@/stores/userStore'
import { useRoomStore }       from '@/stores/roomStore'
import { useSocketStore }     from '@/stores/socketStore'
import { useCharacterStore }  from '@/stores/characterStore'
import webrtcService from '@/services/webrtc'
import { parseRigPivots, serializeRigPivots } from '@/game/CharacterRig'
import { ZOOM_MIN, ZOOM_MAX, ZOOM_DEFAULT, IS_MOBILE, ZOOM_MOBILE_MAX } from '@/game/display'
import { EMOTES } from '@/game/emote'
import { DECOR_ITEMS } from '@/game/decor'
import { useFriendStore } from '@/stores/friendStore'
import { useSettingsStore } from '@/stores/settingsStore'
import api from '@/services/api'
import { inject, watch, reactive } from 'vue'

const route  = useRoute()
const router = useRouter()
const userStore   = useUserStore()
const roomStore       = useRoomStore()
const socketStore     = useSocketStore()
const characterStore  = useCharacterStore()

const plazaId  = route.params.id
const phaserRef = ref(null)
const myGuildName = ref('')
const emotesOpen = ref(false)

const onlineUsers = ref(new Map())  // userId → nickname
const userParts   = ref(new Map())  // userId → parts[]
const userLayers  = ref(new Map())  // userId → layerOrder[]
const userRigs    = ref(new Map())  // userId → rigPivots {HEAD:{x,y},...}
const onlineCount = computed(() => onlineUsers.value.size + 1)  // +나

const showRooms      = ref(false)
const showCreateRoom = ref(false)
const showSettings   = ref(false)

// ── 친구/설정/우클릭 메뉴 ──────────────────────────────
const friendStore   = useFriendStore()
const settingsStore = useSettingsStore()
const friendsPanel  = inject('friendsPanel', ref(null))
const ctxMenu = ref(null)   // {userId, nickname, x, y}

function onPlayerContext(d) {
  // 화면 밖으로 안 나가게 살짝 보정
  ctxMenu.value = {
    ...d,
    x: Math.min(d.x, window.innerWidth - 180),
    y: Math.min(d.y, window.innerHeight - 200),
  }
}
function closeCtx() { ctxMenu.value = null }

async function ctxAddFriend() {
  try {
    const res = await friendStore.sendRequest({ targetUserId: Number(ctxMenu.value.userId) })
    friendStore.toast(res.message)
  } catch (e) {
    friendStore.toast(e.response?.data?.message ?? '요청 실패')
  }
  closeCtx()
}
function ctxWhisper() {
  friendsPanel.value?.openWhisperWith(ctxMenu.value.userId, ctxMenu.value.nickname)
  closeCtx()
}
async function ctxVisitPlaza() {
  const targetId = ctxMenu.value.userId
  closeCtx()
  try {
    const res = await (await import('@/services/api')).default.get(`/api/plazas/user/${targetId}`)
    router.push(`/plaza/${res.data.data.id}`)
  } catch {
    friendStore.toast('광장 방문에 실패했습니다.')
  }
}
async function ctxBlock() {
  try {
    await friendStore.block(ctxMenu.value.userId)
    friendStore.toast('차단했습니다. 채팅이 더 이상 보이지 않습니다.')
  } catch (e) {
    friendStore.toast(e.response?.data?.message ?? '차단 실패')
  }
  closeCtx()
}
async function ctxUnblock() {
  await friendStore.unblock(ctxMenu.value.userId)
  closeCtx()
}

// 로컬 음소거 (그 사람 음성만 안 들림)
function isUserMuted(uid) {
  return webrtcService.isUserMuted(uid)
}
function ctxToggleMute() {
  const uid = ctxMenu.value.userId
  const next = !webrtcService.isUserMuted(uid)
  webrtcService.setUserMuted(uid, next)
  friendStore.toast(next ? '음소거했습니다.' : '음소거를 해제했습니다.')
  closeCtx()
}

// 프로필 보기
const profile = ref(null)
async function ctxProfile() {
  const uid = ctxMenu.value.userId
  closeCtx()
  try {
    const res = await api.get(`/api/users/${uid}/profile`)
    profile.value = res.data.data
  } catch {
    friendStore.toast('프로필을 불러오지 못했습니다.')
  }
}
async function profileAddFriend() {
  try {
    const res = await friendStore.sendRequest({ targetUserId: Number(profile.value.id) })
    friendStore.toast(res.message)
  } catch (e) {
    friendStore.toast(e.response?.data?.message ?? '요청 실패')
  }
}
function profileWhisper() {
  friendsPanel.value?.openWhisperWith(profile.value.id, profile.value.nickname)
  profile.value = null
}
function formatDate(d) {
  return d ? new Date(d).toLocaleDateString('ko-KR') : ''
}

// 신고
const reportTarget = ref(null)
const reportForm = reactive({ reason: 'ABUSE', detail: '' })
function ctxReport() {
  reportTarget.value = { userId: ctxMenu.value.userId, nickname: ctxMenu.value.nickname }
  reportForm.reason = 'ABUSE'
  reportForm.detail = ''
  closeCtx()
}
async function submitReport() {
  try {
    await api.post('/api/friends/reports', {
      targetUserId: Number(reportTarget.value.userId),
      reason: reportForm.reason,
      detail: reportForm.detail || undefined,
      context: 'plaza',
    })
    friendStore.toast('신고가 접수되었습니다.')
  } catch (e) {
    friendStore.toast(e.response?.data?.message ?? '신고 실패')
  }
  reportTarget.value = null
}

// 이모트 전송 (로컬 즉시 표시 + 브로드캐스트)
function sendEmote(key) {
  phaserRef.value?.showEmote('__me__', key)
  socketStore.publish(`/app/plaza/${plazaId}/emote`, { emote: key })
}

function goSettings() {
  router.push('/settings')
}

// ── 개인 광장 꾸미기 ──────────────────────────────────
const decorMode = ref(false)
const decorSelected = ref(false)

// 내가 소유한 개인 광장일 때만 꾸미기 가능
const canDecorate = computed(() =>
  roomStore.currentPlaza?.plazaType === 'PERSONAL' &&
  String(roomStore.currentPlaza?.ownerId) === String(userStore.user?.id))

function toggleDecor() {
  decorMode.value = !decorMode.value
  phaserRef.value?.setDecorEditMode(decorMode.value)
  if (!decorMode.value) {
    // 종료 시 저장본으로 복원 (미저장 변경 폐기)
    phaserRef.value?.loadDecorations(roomStore.currentPlaza?.decorations || [])
    decorSelected.value = false
  }
}
function addDecor(key) {
  phaserRef.value?.addDecoration(key)
}
function onDecorSelect(id) {
  decorSelected.value = !!id
}
function removeDecor() {
  phaserRef.value?.removeSelectedDecoration()
  decorSelected.value = false
}
async function saveDecor() {
  try {
    const decorations = phaserRef.value?.getDecorations() ?? []
    const res = await api.put(`/api/plazas/${plazaId}/decorations`, { decorations })
    if (roomStore.currentPlaza) roomStore.currentPlaza.decorations = res.data.data
    friendStore.toast('광장을 저장했어요')
  } catch (e) {
    friendStore.toast(e.response?.data?.message ?? '저장 실패')
  }
}

// 설정 변경 → 게임 화면 즉시 반영 (닉네임 표시)
watch(() => settingsStore.settings.showNicknames, (v) => {
  phaserRef.value?.setNicknamesVisible(v)
})

// 화면 줌 — 저장된 값 복원 (슬라이더/휠 어느 쪽으로 바꿔도 동기화·저장됨)
let savedZoom = parseFloat(localStorage.getItem('plazaZoom'))
// 모바일: 저장값이 있어도 모바일 상한으로 캡 (과거 데스크톱 배율이 남아 너무 가깝던 문제)
if (IS_MOBILE && isFinite(savedZoom)) savedZoom = Math.min(savedZoom, ZOOM_MOBILE_MAX)
const zoomLevel = ref(isFinite(savedZoom) ? savedZoom : ZOOM_DEFAULT)

function applyZoom() {
  phaserRef.value?.setZoom(zoomLevel.value)
}
function stepZoom(delta) {
  zoomLevel.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoomLevel.value + delta))
  applyZoom()
}
function resetZoom() {
  zoomLevel.value = ZOOM_DEFAULT
  applyZoom()
}
// Scene에서 확정된 줌(휠 조작 포함) 수신 → 슬라이더 동기화 + 저장
function onZoomChange(z) {
  zoomLevel.value = Math.round(z * 100) / 100
  localStorage.setItem('plazaZoom', String(zoomLevel.value))
}
const newRoom = ref({ title: '', roomType: 'GENERAL', isPrivate: false, password: '' })

let positionSub = null
let chatSub     = null
let userJoinSub = null
let userLeftSub = null
let rosterSub   = null
let emoteSub    = null
let offReconnect = null

function onSocialChatBubble(data) {
  if (String(data?.plazaId ?? '') !== String(plazaId)) return
  const userId = String(data.userId)
  if (friendStore.blockedIds.has(userId)) return
  const target = userId === String(userStore.user?.id) ? '__me__' : userId
  if (!settingsStore.settings.hideChatBubbles) phaserRef.value?.showChatBubble(target, data.message)
}

// 재연결 시: 죽은 구독 정리 → 다른 플레이어 제거 → 재구독 + 재입장
async function recoverConnection() {
  ;[positionSub, chatSub, userJoinSub, userLeftSub, rosterSub, emoteSub].forEach((s) => {
    try { s?.unsubscribe() } catch { /* 이미 죽은 구독 */ }
  })
  for (const id of onlineUsers.value.keys()) phaserRef.value?.removeOtherPlayer(id)
  onlineUsers.value.clear()
  userParts.value.clear()
  userLayers.value.clear()
  userRigs.value.clear()
  subscribeAll()
  webrtcService.destroy()
  await webrtcService.init(socketStore, userStore.user?.id)
}

// 모바일 백그라운드/화면 잠금 복귀 시 즉시 재연결
function onVisibilityChange() {
  if (document.visibilityState === 'visible') socketStore.ensureConnected()
}

onMounted(async () => {
  // 내 정보가 없으면 먼저 로드 (새로고침/직접 진입 시 join에 userId/nickname이 빠지는 문제 방지)
  if (!userStore.user) {
    await userStore.fetchMe().catch(() => {})
  }
  await roomStore.fetchPlaza(plazaId)
  myGuildName.value = (await api.get('/api/guilds/me').catch(() => null))?.data?.data?.name ?? ''
  // 캐릭터 preset + 파츠 사전 로드
  await Promise.all([
    characterStore.fetchParts(),
    characterStore.fetchPreset()
  ]).catch(() => {})
  // 소켓은 App.vue가 전역으로 관리 — 여기선 연결 보장만 (새로 connect하면 친구/귓속말 리스너가 끊김)
  socketStore.ensureConnected()
  socketStore.client?.on('social:chat', onSocialChatBubble)
  offReconnect = socketStore.onReconnect(recoverConnection)
  document.addEventListener('visibilitychange', onVisibilityChange)
  document.addEventListener('click', closeCtx)

  // WebSocket 연결 완료 대기 후 구독
  const waitConnected = setInterval(async () => {
    if (socketStore.connected) {
      clearInterval(waitConnected)
      subscribeAll()
      // WebRTC 초기화
      await webrtcService.init(socketStore, userStore.user?.id)
    }
  }, 200)
})

onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('click', closeCtx)
  socketStore.client?.off('social:chat', onSocialChatBubble)
  offReconnect?.()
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
  rosterSub?.unsubscribe()
  emoteSub?.unsubscribe()
  webrtcService.onSpeakingChange = null
  webrtcService.destroy()
  // 소켓은 끊지 않음 — 전역(친구/귓속말)이 계속 사용
})

function subscribeAll() {
  const id = plazaId

  // 입장 시 서버가 보내주는 기존 접속자 명단 수신 (join 발행 전에 구독해야 함)
  rosterSub = socketStore.subscribe(
    `/user/queue/plaza/${id}/roster`,
    (msg) => {
      const members = JSON.parse(msg.body)
      members.forEach(m => {
        onlineUsers.value.set(m.userId, m.nickname)
        if (m.parts?.length > 0) userParts.value.set(m.userId, m.parts)
        if (m.layerOrder?.length > 0) userLayers.value.set(m.userId, m.layerOrder)
        const rig = parseRigPivots(m.rigPivots)
        if (Object.keys(rig).length > 0) userRigs.value.set(m.userId, rig)
        // position이 null이면 스폰 지점에 생성됨
        phaserRef.value?.updateOtherPlayer(
          m.userId, m.position?.x ?? null, m.position?.y ?? null,
          m.position?.direction || 'down', m.nickname, m.parts, m.layerOrder,
          userRigs.value.get(m.userId), m.guildName
        )
      })
    }
  )

  // 다른 유저 위치 수신
  positionSub = socketStore.subscribe(
    `/topic/plaza/${id}/positions`,
    (msg) => {
      const { userId, position } = JSON.parse(msg.body)
      if (userId === String(userStore.user?.id)) return
      phaserRef.value?.updateOtherPlayer(
        userId, position.x, position.y, position.direction,
        onlineUsers.value.get(userId),
        userParts.value.get(userId),
        userLayers.value.get(userId),
        userRigs.value.get(userId)
      )
    }
  )

  // 채팅 수신
  chatSub = socketStore.subscribe(
    `/topic/plaza/${id}/chat`,
    (msg) => {
      const { userId, message, type } = JSON.parse(msg.body)
      // 내 메시지는 전송 시 로컬 에코로 이미 표시했으므로 무시 (중복 방지)
      if (userId === String(userStore.user?.id)) return
      // 차단한 유저의 채팅 무시
      if (friendStore.blockedIds.has(String(userId))) return
      const nickname = onlineUsers.value.get(userId) || userId
      if (!settingsStore.settings.hideChatBubbles) phaserRef.value?.showChatBubble(userId, message)
    }
  )

  // 유저 입장/퇴장
  userJoinSub = socketStore.subscribe(
    `/topic/plaza/${id}/users`,
    (msg) => {
      const { type, userId, nickname, guildName, parts, layerOrder, rigPivots } = JSON.parse(msg.body)
      if (userId === String(userStore.user?.id)) return  // 내 입장/퇴장 브로드캐스트는 무시
      if (type === 'joined') {
        onlineUsers.value.set(userId, nickname)
        if (parts?.length > 0) {
          userParts.value.set(userId, parts)
        }
        if (layerOrder?.length > 0) {
          userLayers.value.set(userId, layerOrder)
        }
        const rig = parseRigPivots(rigPivots)
        if (Object.keys(rig).length > 0) userRigs.value.set(userId, rig)
        // 움직이기 전에도 보이도록 스폰 지점에 바로 생성
        phaserRef.value?.updateOtherPlayer(userId, null, null, 'down', nickname, parts, layerOrder, userRigs.value.get(userId), guildName)
      } else if (type === 'left') {
        onlineUsers.value.delete(userId)
        userParts.value.delete(userId)
        userLayers.value.delete(userId)
        userRigs.value.delete(userId)
        phaserRef.value?.removeOtherPlayer(userId)
      }
    }
  )

  // 이모트 수신 → 해당 캐릭터 위에 표시 (내 것은 로컬 에코로 이미 표시했으므로 제외)
  emoteSub = socketStore.subscribe(
    `/topic/plaza/${id}/emote`,
    (msg) => {
      const { userId, emote } = JSON.parse(msg.body)
      if (userId === String(userStore.user?.id)) return
      phaserRef.value?.showEmote(userId, emote)
    }
  )

  // 입장 알림 전송 (캐릭터 파츠 + 레이어 순서 + 뼈대 조정값 포함)
  socketStore.publish(`/app/plaza/${id}/join`, {
    userId:     String(userStore.user?.id),
    nickname:   userStore.user?.nickname,
    parts:      getMyEquippedParts(),
    layerOrder: [...characterStore.layerOrder],
    rigPivots:  serializeRigPivots(characterStore.rigPivots)
  })
}

function getMyEquippedParts() {
  const { preset, parts } = characterStore
  // 7슬롯 프리셋 키와 일치해야 함 (armL/armR/legL/legR)
  return ['head', 'body', 'armL', 'armR', 'legL', 'legR', 'accessory'].flatMap(slot => {
    const partId = preset[`${slot}PartId`]
    if (!partId) return []
    const found = parts.find(p => p.id === partId)
    if (!found?.imageUrl) return []
    return [{
      type: found.partType,
      url: found.imageUrl,
      pivotX: found.pivotX ?? null,
      pivotY: found.pivotY ?? null
    }]
  })
}

function onSceneReady() {
  // 저장해둔 화면 줌 복원 (create 전이면 Scene이 값을 보관했다가 적용)
  applyZoom()
  // 말하는 사람 초록 발광을 위해 내 userId 등록 + WebRTC 감지 콜백 연결
  phaserRef.value?.setMyUserId(userStore.user?.id)
  webrtcService.onSpeakingChange = (uid, speaking) => {
    phaserRef.value?.setPlayerSpeaking(uid, speaking)
  }
  // 씬 준비 완료 후 내 캐릭터 파츠 + 레이어 순서 + 뼈대 조정값 적용
  const myParts = getMyEquippedParts()
  const myLayers = [...characterStore.layerOrder]
  const myRig = { ...characterStore.rigPivots }
  // GameScene이 완전히 초기화될 때까지 잠깐 대기
  setTimeout(() => {
    phaserRef.value?.applyMyCharacterParts(myParts, myLayers, myRig)
    phaserRef.value?.setNicknamesVisible(settingsStore.settings.showNicknames)
    // 광장 꾸미기 배치 렌더 (방문자도 보임)
    phaserRef.value?.loadDecorations(roomStore.currentPlaza?.decorations || [])
  }, 300)
}

// 내 위치 변경 → 서버로 전송
function onPositionUpdate({ x, y, direction }) {
  socketStore.publish(`/app/plaza/${plazaId}/position`, { x, y, direction })
}

// 채팅 전송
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
  // 인원수 카운터 정리는 실패해도 나가기를 막으면 안 됨 (퇴장 알림은 onUnmounted의 WS leave가 담당)
  try {
    await roomStore.leavePlaza(plazaId)
  } catch (e) {
    console.warn('[Plaza] leavePlaza 실패 (무시하고 이동):', e)
  }
  router.push('/lobby')
}
</script>

<style scoped>
.plaza {
  position: relative;
  width: 100vw;
  height: 100vh;
  height: var(--app-vh, 100dvh); /* 모바일: 실제 보이는 높이, Electron: 타이틀바 제외 */
  overflow: hidden;
  background: #0b1118;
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
  background: #38bdf8;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-size: 14px;
}
.hud button:hover { background: #0284c7; }
.plaza-name {
  color: #fff;
  font-weight: bold;
  font-size: 15px;
}
.user-count {
  margin-left: auto;
  color: #7dd3fc;
  font-size: 14px;
}

/* 캐릭터 우클릭 메뉴 */
.ctx-menu {
  position: fixed;
  z-index: 150;
  background: #111a24;
  border: 1px solid #444;
  border-radius: 10px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  min-width: 160px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.ctx-title {
  color: #7dd3fc;
  font-weight: bold;
  font-size: 0.85rem;
  padding: 6px 10px;
  border-bottom: 1px solid #333;
  margin-bottom: 4px;
}
.ctx-menu button {
  background: none;
  border: none;
  color: #ddd;
  text-align: left;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
}
.ctx-menu button:hover { background: #172634; }
.ctx-menu button.danger { color: #f87171; }
.ctx-title .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #555; margin-right: 6px; }
.ctx-title .dot.on { background: #22c55e; }

/* 이모트 바 */
.emote-bar {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  background: rgba(22, 33, 62, 0.85);
  backdrop-filter: blur(6px);
  border: 1px solid #333;
  border-radius: 12px;
  padding: 6px 8px;
  z-index: 12;
}
.emote-bar button {
  background: none;
  border: none;
  font-size: 22px;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 8px;
  transition: transform 0.1s, background 0.1s;
}
.emote-bar button:hover { background: #172634; transform: scale(1.2); }
.emote-toggle { display: none; }

/* 프로필 카드 */
.profile-card {
  position: relative;
  background: #111a24;
  border: 1px solid #333;
  border-radius: 16px;
  padding: 28px 24px 22px;
  width: 300px;
  text-align: center;
  color: #fff;
}
.profile-card .close {
  position: absolute; top: 12px; right: 14px;
  background: none; border: none; color: #888; cursor: pointer; font-size: 1.1rem;
}
.profile-avatar {
  width: 72px; height: 72px;
  margin: 0 auto 12px;
  border-radius: 50%;
  background: linear-gradient(135deg, #38bdf8, #7dd3fc);
  display: flex; align-items: center; justify-content: center;
  font-size: 32px; font-weight: bold;
}
.profile-card h3 { font-size: 1.2rem; margin-bottom: 4px; }
.profile-username { color: #888; font-size: 0.82rem; margin-bottom: 10px; }
.profile-username .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #555; margin: 0 4px 0 8px; }
.profile-username .dot.on { background: #22c55e; }
.profile-game { color: #7dd3fc; font-size: 0.88rem; margin-bottom: 8px; }
.profile-bio {
  color: #ccc; font-size: 0.88rem; margin: 10px 0;
  background: #172634; border-radius: 8px; padding: 12px; min-height: 40px;
}
.profile-since { color: #666; font-size: 0.75rem; margin-bottom: 14px; }
.profile-actions { display: flex; gap: 8px; }
.profile-actions button {
  flex: 1;
  background: #38bdf8; border: none; border-radius: 8px;
  color: #fff; padding: 9px; cursor: pointer; font-size: 0.85rem;
}
.profile-actions button:hover { background: #0284c7; }

/* 신고 모달 */
.report-modal { width: 340px; }
.report-modal select, .report-modal textarea {
  background: #172634; border: 1px solid #333; border-radius: 6px;
  color: #fff; padding: 9px 12px; outline: none; width: 100%; font-family: inherit;
}

.decor-btn {
  background: #38bdf8; border: none; border-radius: 6px;
  color: #fff; padding: 6px 12px; cursor: pointer; font-size: 13px;
}
.decor-btn.active { background: #ef4444; }

/* 꾸미기 툴바 */
.decor-toolbar {
  position: absolute;
  left: 50%; bottom: 16px; transform: translateX(-50%);
  width: min(640px, 94vw);
  background: rgba(22, 33, 62, 0.95);
  backdrop-filter: blur(6px);
  border: 1px solid #38bdf8;
  border-radius: 12px;
  padding: 10px;
  z-index: 30;
  display: flex; flex-direction: column; gap: 8px;
}
.decor-palette {
  display: flex; flex-wrap: wrap; gap: 4px;
  max-height: 96px; overflow-y: auto;
}
.decor-palette button {
  background: #172634; border: 1px solid #333; border-radius: 8px;
  font-size: 24px; padding: 4px 8px; cursor: pointer;
}
.decor-palette button:hover { border-color: #38bdf8; transform: scale(1.1); }
.decor-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.decor-controls .hint { color: #999; font-size: 0.78rem; }
.decor-controls .spacer { flex: 1; }
.decor-controls button {
  background: #172634; border: 1px solid #444; border-radius: 6px;
  color: #ccc; padding: 6px 10px; cursor: pointer; font-size: 0.8rem;
}
.decor-controls button.danger { color: #f87171; border-color: #7a3030; }
.decor-controls button.save { background: #38bdf8; border-color: #38bdf8; color: #fff; }

.settings-btn {
  background: none !important;
  border: none;
  font-size: 18px;
  padding: 4px 6px !important;
  cursor: pointer;
}

/* 화면 설정 패널 */
.settings-panel {
  position: absolute;
  top: 48px;
  right: 16px;
  width: 230px;
  background: #111a24;
  border: 1px solid #333;
  border-radius: 10px;
  padding: 14px;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.settings-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.settings-header h4 { color: #fff; font-size: 0.95rem; }
.settings-header button {
  background: none; border: none; color: #888; cursor: pointer; font-size: 1rem;
}
.zoom-label {
  color: #ccc;
  font-size: 0.85rem;
  display: flex;
  justify-content: space-between;
}
.zoom-value { color: #7dd3fc; font-weight: bold; }
.zoom-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.zoom-row input[type='range'] {
  flex: 1;
  accent-color: #38bdf8;
}
.zoom-step {
  width: 26px; height: 26px;
  background: #172634;
  border: 1px solid #333;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}
.zoom-step:hover { border-color: #38bdf8; }
.zoom-reset {
  padding: 6px;
  background: #172634;
  border: 1px solid #333;
  border-radius: 6px;
  color: #7dd3fc;
  cursor: pointer;
  font-size: 0.8rem;
}
.zoom-reset:hover { border-color: #38bdf8; }
.zoom-hint { color: #666; font-size: 0.75rem; text-align: center; }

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
  background: #111a24;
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
  background: #172634;
  padding: 10px 14px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 0.2s;
}
.room-card:hover { border-color: #38bdf8; }
.room-title { color: #fff; font-size: 0.9rem; }
.room-info { color: #888; font-size: 0.8rem; }
.empty { color: #555; text-align: center; margin-top: 20px; }
.create-btn {
  margin: 12px;
  padding: 10px;
  background: #38bdf8;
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
  background: #111a24;
  border: 1px solid #38bdf8;
  border-radius: 8px;
  color: #7dd3fc;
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
  background: #111a24;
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
  background: #172634;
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
.modal-actions button.primary { background: #38bdf8; }

/* 트랜지션 */
.slide-enter-active, .slide-leave-active { transition: transform 0.25s ease; }
.slide-enter-from, .slide-leave-to { transform: translateX(100%); }

/* ── 모바일 ── */
@media (max-width: 600px) {
  .hud { gap: 8px; padding: 8px 10px; }
  .hud button { padding: 6px 10px; font-size: 13px; }
  .plaza-name {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .user-count { font-size: 12px; white-space: nowrap; }
  .room-panel { width: min(280px, 85vw); }
  .room-toggle-btn {
    bottom: auto;
    top: 48px;
    right: 10px;
    padding: 6px 10px;
    font-size: 0.78rem;
  }
  .connection-status { top: 84px; right: 10px; }
  .settings-panel { top: 104px; right: 10px; width: min(230px, 85vw); }
  .modal { width: calc(100vw - 32px); }
  .modal input, .modal select { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 */
}

@media (max-width: 600px) {
  .emote-toggle {
    display: block;
    position: absolute;
    left: 50%;
    bottom: calc(10px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    width: 50px;
    height: 50px;
    border: 1px solid #38bdf888;
    border-radius: 50%;
    background: #17212c;
    color: #fff;
    font-size: 23px;
    z-index: 230;
  }
  .emote-toggle.active { background: #38bdf8; }
  .emote-bar {
    display: none;
    position: absolute;
    left: 50%;
    bottom: calc(72px + env(safe-area-inset-bottom));
    width: min(280px, calc(100vw - 24px));
    transform: translateX(-50%);
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    padding: 10px;
    z-index: 235;
  }
  .emote-bar.mobile-open { display: grid; }
  .emote-bar button { min-height: 48px; font-size: 24px; background: #172634; }
}

/* Bright map 위에서 사용하는 neutral glass UI */
.plaza {
  --glass-bg: rgba(15, 23, 32, .62);
  --glass-bg-strong: rgba(15, 23, 32, .78);
  --glass-item: rgba(255,255,255,.08);
  --glass-border: rgba(255,255,255,.2);
  --glass-accent: #38bdf8;
  --glass-accent-soft: #7dd3fc;
  background: #dce8eb;
}
.hud, .ctx-menu, .emote-bar, .profile-card, .decor-toolbar,
.settings-panel, .room-panel, .room-toggle-btn, .modal {
  background: var(--glass-bg);
  border-color: var(--glass-border);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 18px 48px rgba(3,10,18,.28);
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
}
.hud { border-bottom: 1px solid var(--glass-border); }
.ctx-title, .room-panel-header { border-color: rgba(255,255,255,.14); }
.ctx-title, .user-count, .profile-game, .zoom-value, .room-toggle-btn { color: var(--glass-accent-soft); }
.hud button, .decor-btn, .profile-actions button, .decor-controls button.save,
.create-btn, .modal-actions button.primary, .emote-toggle.active {
  background: rgba(14,165,233,.88);
  border-color: var(--glass-accent);
}
.hud button:hover, .profile-actions button:hover { background: #0284c7; }
.ctx-menu button:hover, .emote-bar button:hover, .profile-bio,
.report-modal select, .report-modal textarea, .decor-palette button,
.decor-controls button, .zoom-step, .zoom-reset, .room-card,
.modal input, .modal select, .emote-bar button, .emote-toggle {
  background: var(--glass-item);
  border-color: rgba(255,255,255,.14);
}
.decor-palette button:hover, .zoom-step:hover, .zoom-reset:hover, .room-card:hover {
  border-color: var(--glass-accent-soft);
}
.zoom-row input[type='range'] { accent-color: var(--glass-accent); }
.profile-avatar { background: linear-gradient(135deg, #0ea5e9, #67e8f9); }
.modal-overlay { background: rgba(3,10,18,.42); backdrop-filter: blur(5px); }
.emote-toggle { border-color: var(--glass-border); }
</style>
