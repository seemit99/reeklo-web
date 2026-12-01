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

    <div class="plaza-tools" :aria-label="t('world.plazaTools')">
      <button v-if="canDecorate" class="decor-btn" :disabled="!sceneReady || savingDecor" :class="{ active: decorMode }" @click="toggleDecor">
        {{ decorMode ? t('world.closeDecorationTools') : t('world.decoratePlaza') }}
      </button>
      <div class="zoom-tools" :aria-label="t('world.zoom')">
        <button :aria-label="t('world.zoomOut')" @click="stepZoom(-0.1)">−</button>
        <button :title="t('world.resetZoom')" @click="resetZoom">{{ Math.round(zoomLevel * 100) }}%</button>
        <button :aria-label="t('world.zoomIn')" @click="stepZoom(0.1)">+</button>
      </div>
    </div>

    <section v-if="decorMode" class="decor-toolbar" :aria-label="t('world.decoratePlaza')">
      <p class="decor-help">{{ t('world.clickOrTapFurnitureOrSelectIt') }}</p>
      <div class="decor-palette">
        <button v-for="item in DECOR_ITEMS" :key="item.key" :title="item.label" :aria-label="t('world.add', { value1: item.label })" :disabled="savingDecor" @click="addDecor(item.key)">{{ item.emoji }}</button>
      </div>
      <div class="decor-controls">
        <button :disabled="!decorSelected || savingDecor" @click="phaserRef?.scaleSelectedDecoration(-0.1)">{{ t('world.smaller') }}</button>
        <button :disabled="!decorSelected || savingDecor" @click="phaserRef?.scaleSelectedDecoration(0.1)">{{ t('world.larger') }}</button>
        <button :disabled="!decorSelected || savingDecor" @click="phaserRef?.flipSelectedDecoration()">{{ t('world.flipHorizontally') }}</button>
        <button class="danger" :disabled="!decorSelected || savingDecor" @click="removeDecor()">{{ t('world.deleteSelectedFurniture') }}</button>
        <span class="spacer" />
        <button :disabled="savingDecor" @click="restoreDecor">{{ t('world.restoreSavedLayout') }}</button>
        <button class="save" :disabled="savingDecor" @click="saveDecor">{{ savingDecor ? t('world.saving') : t('world.saveLayout') }}</button>
      </div>
      <div class="placed-decorations" :aria-label="t('world.placedFurniture')">
        <p class="decor-help">{{ t('world.furnitureItemsPlacedRestoreTheSavedLayout', { value1: placedDecorations.length }) }}</p>
        <p v-if="placedDecorations.length === 0" class="decor-help">{{ t('world.noFurniturePlacedYet') }}</p>
        <ul v-else>
          <li v-for="(item, index) in placedDecorations" :key="item.id">
            <button class="decor-list-select" :aria-pressed="decorSelected === item.id" :disabled="savingDecor" @click="selectDecor(item.id)">
              {{ decorLabel(item.type) }} {{ index + 1 }}{{ decorSelected === item.id ? t('world.selected') : '' }}
            </button>
            <button class="danger" :aria-label="t('world.delete', { value1: decorLabel(item.type), value2: index + 1 })" :disabled="savingDecor" @click="removeDecor(item.id)">{{ t('world.delete2') }}</button>
          </li>
        </ul>
      </div>
      <p v-if="decorNotice" class="decor-help" role="status">{{ decorNotice }}</p>
    </section>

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
      <button @click="ctxProfile">{{ t('world.viewProfile') }}</button>
      <button v-if="!friendStore.friendIds.has(String(ctxMenu.userId))" @click="ctxAddFriend">
        {{ t('world.addFriend') }}
      </button>
      <button @click="ctxWhisper">{{ t('world.whisper') }}</button>
      <button @click="ctxVisitPlaza">{{ t('world.visitPersonalPlaza') }}</button>
      <button @click="ctxToggleMute">
        {{ isUserMuted(ctxMenu.userId) ? t('world.unmute') : t('world.mute') }}
      </button>
      <button
        v-if="!friendStore.blockedIds.has(String(ctxMenu.userId))"
        class="danger" @click="ctxBlock"
      >{{ t('world.block') }}</button>
      <button v-else @click="ctxUnblock">{{ t('world.unblock') }}</button>
      <button class="danger" @click="ctxReport">{{ t('world.report') }}</button>
    </div>

    <!-- 프로필 모달 -->
    <div v-if="profile" class="modal-overlay" @click.self="profile = null">
      <div class="profile-card">
        <button class="close" @click="profile = null">✕</button>
        <div class="profile-avatar">{{ profile.nickname?.[0] ?? '?' }}</div>
        <h3>{{ profile.nickname }}</h3>
        <p class="profile-username">@{{ profile.username }}
          <span class="dot" :class="{ on: profile.online }" />{{ profile.online ? t('world.online') : t('world.offline') }}
        </p>
        <p v-if="profile.mainGame" class="profile-game">🎮 {{ profile.mainGame }}</p>
        <p class="profile-bio">{{ profile.bio || t('world.noBioYet') }}</p>
        <p class="profile-since">{{ t('world.joined', { value1: formatDate(profile.createdAt) }) }}</p>
        <div class="profile-actions" v-if="String(profile.id) !== String(userStore.user?.id)">
          <button v-if="!friendStore.friendIds.has(String(profile.id))" @click="profileAddFriend">{{ t('world.addFriend2') }}</button>
          <button @click="profileWhisper">{{ t('world.whisper2') }}</button>
        </div>
      </div>
    </div>

    <!-- 신고 모달 -->
    <div v-if="reportTarget" class="modal-overlay" @click.self="reportTarget = null">
      <div class="modal report-modal">
        <h3>{{ t('world.report2', { value1: reportTarget.nickname }) }}</h3>
        <select v-model="reportForm.reason">
          <option value="ABUSE">{{ t('world.abusiveLanguage') }}</option>
          <option value="SPAM">{{ t('world.spam') }}</option>
          <option value="INAPPROPRIATE">{{ t('world.inappropriateContent') }}</option>
          <option value="HARASSMENT">{{ t('world.harassment') }}</option>
          <option value="ETC">{{ t('world.other') }}</option>
        </select>
        <textarea v-model="reportForm.detail" :placeholder="t('world.detailsOptional')" rows="3" maxlength="500" />
        <div class="modal-actions">
          <button @click="reportTarget = null">{{ t('world.cancel') }}</button>
          <button class="primary" @click="submitReport">{{ t('world.report3') }}</button>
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

  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PhaserCanvas from '@/components/plaza/PhaserCanvas.vue'
import { useChatStore } from '@/stores/chatStore'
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
import { requestMembership, registrationRoute } from '@/services/authSession'
import { baseAppearanceParts } from '@/game/baseAppearance'
import { createPlazaChatBubbleHandler } from '@/services/plazaChatBubbles'
import { inject, watch, reactive } from 'vue'

const route  = useRoute()
const router = useRouter()
const userStore   = useUserStore()
const roomStore       = useRoomStore()
const socketStore     = useSocketStore()
const characterStore  = useCharacterStore()
const chatStore = useChatStore()

const plazaId  = route.params.id
const chatSession = chatStore.beginSpaceSession('plaza', plazaId)
const phaserRef = ref(null)
const myGuildName = ref('')
const emotesOpen = ref(false)
const sceneReady = ref(false)
let disposed = false
let waitConnected = null
let sceneTimer = null
let plazaJoinAttempt = 0

const onlineUsers = ref(new Map())  // userId → nickname
const userGenders = new Map()
const userParts   = ref(new Map())  // userId → parts[]
const userLayers  = ref(new Map())  // userId → layerOrder[]
const userRigs    = ref(new Map())  // userId → rigPivots {HEAD:{x,y},...}
const onlineCount = computed(() => onlineUsers.value.size + 1)  // +나
watch(onlineCount, (count) => {
  roomStore.currentPresenceCount = count
  if (roomStore.currentPlaza && String(roomStore.currentPlaza.id) === String(plazaId)) {
    roomStore.currentPlaza.currentUsers = count
  }
  const listed = roomStore.plazas.find(plaza => String(plaza.id) === String(plazaId))
  if (listed) listed.currentUsers = count
}, { immediate: true })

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
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  try {
    const res = await friendStore.sendRequest({ targetUserId: Number(ctxMenu.value.userId) })
    friendStore.toast(translateServerMessage(res.message, t('world.friendRequestSent')))
  } catch (e) {
    friendStore.toast(translateServerMessage(e.response?.data?.message, t('world.requestFailed')))
  }
  closeCtx()
}
function ctxWhisper() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  friendsPanel.value?.openWhisperWith(ctxMenu.value.userId, ctxMenu.value.nickname)
  closeCtx()
}
async function ctxVisitPlaza() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  const targetId = ctxMenu.value.userId
  closeCtx()
  try {
    const res = await (await import('@/services/api')).default.get(`/api/plazas/user/${targetId}`)
    router.push(`/plaza/${res.data.data.id}`)
  } catch {
    friendStore.toast(t('world.couldNotVisitThePlaza'))
  }
}
async function ctxBlock() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  try {
    await friendStore.block(ctxMenu.value.userId)
    friendStore.toast(t('world.blockedYouWillNoLongerSeeTheir'))
  } catch (e) {
    friendStore.toast(translateServerMessage(e.response?.data?.message, t('world.couldNotBlockThisUser')))
  }
  closeCtx()
}
async function ctxUnblock() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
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
  friendStore.toast(next ? t('world.muted') : t('world.unmuted'))
  closeCtx()
}

// 프로필 보기
const profile = ref(null)
async function ctxProfile() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  const uid = ctxMenu.value.userId
  closeCtx()
  try {
    const res = await api.get(`/api/users/${uid}/profile`)
    profile.value = res.data.data
  } catch {
    friendStore.toast(t('world.couldNotLoadTheProfile'))
  }
}
async function profileAddFriend() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  try {
    const res = await friendStore.sendRequest({ targetUserId: Number(profile.value.id) })
    friendStore.toast(translateServerMessage(res.message, t('world.friendRequestSent')))
  } catch (e) {
    friendStore.toast(translateServerMessage(e.response?.data?.message, t('world.requestFailed')))
  }
}
function profileWhisper() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  friendsPanel.value?.openWhisperWith(profile.value.id, profile.value.nickname)
  profile.value = null
}
function formatDate(d) {
  return d ? new Date(d).toLocaleDateString(localeTag()) : ''
}

// 신고
const reportTarget = ref(null)
const reportForm = reactive({ reason: 'ABUSE', detail: '' })
function ctxReport() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  reportTarget.value = { userId: ctxMenu.value.userId, nickname: ctxMenu.value.nickname }
  reportForm.reason = 'ABUSE'
  reportForm.detail = ''
  closeCtx()
}
async function submitReport() {
  if (userStore.isGuest) { requestMembership(t('world.profilesFriendsAndSettings')); return }
  try {
    await api.post('/api/friends/reports', {
      targetUserId: Number(reportTarget.value.userId),
      reason: reportForm.reason,
      detail: reportForm.detail || undefined,
      context: 'plaza',
    })
    friendStore.toast(t('world.yourReportHasBeenSubmitted'))
  } catch (e) {
    friendStore.toast(translateServerMessage(e.response?.data?.message, t('world.couldNotSubmitYourReport')))
  }
  reportTarget.value = null
}

// 이모트 전송 (로컬 즉시 표시 + 브로드캐스트)
function sendEmote(key) {
  phaserRef.value?.showEmote('__me__', key)
  socketStore.publish(`/app/plaza/${plazaId}/emote`, { emote: key })
}

function goSettings() {
  router.push({ name: 'Plaza', params: { id: plazaId }, query: { panel: 'settings' } })
}

// ── 개인 광장 꾸미기 ──────────────────────────────────
const decorMode = ref(false)
const decorSelected = ref(null)
const placedDecorations = ref([])
const savingDecor = ref(false)
const decorNotice = ref('')

// 서버와 동일하게 소유한 광장만 편집한다.
const canDecorate = computed(() =>
  roomStore.currentPlaza?.ownerId != null && userStore.user?.id != null &&
  String(roomStore.currentPlaza?.ownerId) === String(userStore.user?.id))

function toggleDecor() {
  if (savingDecor.value || !sceneReady.value || !canDecorate.value) return
  decorMode.value = !decorMode.value
  phaserRef.value?.setDecorEditMode(decorMode.value)
  syncDecorList()
  if (!decorMode.value) {
    // 종료 시 저장본으로 복원 (미저장 변경 폐기)
    restoreDecor()
  }
}
function restoreDecor() {
  if (savingDecor.value) return
  phaserRef.value?.loadDecorations(roomStore.currentPlaza?.decorations || [])
  decorSelected.value = null
  syncDecorList()
  decorNotice.value = ''
}
function syncDecorList() {
  placedDecorations.value = phaserRef.value?.getDecorations() ?? []
}
function decorLabel(type) {
  const item = DECOR_ITEMS.find(item => item.key === type)
  return item ? `${item.emoji} ${item.label}` : t('world.furniture')
}
function selectDecor(id) {
  if (savingDecor.value || !decorMode.value || !canDecorate.value) return
  phaserRef.value?.selectDecoration(id)
}
function addDecor(key) {
  if (savingDecor.value || !decorMode.value || !canDecorate.value) return
  if ((phaserRef.value?.getDecorations().length ?? 0) >= 120) {
    decorNotice.value = t('world.youCanPlaceUpToFurnitureItems')
    return
  }
  phaserRef.value?.addDecoration(key)
  syncDecorList()
}
function onDecorSelect(id) {
  decorSelected.value = id
  syncDecorList()
}
function removeDecor(id = null) {
  if (savingDecor.value || !decorMode.value || !canDecorate.value) return
  if (id != null) phaserRef.value?.selectDecoration(id)
  phaserRef.value?.removeSelectedDecoration()
  decorSelected.value = null
  syncDecorList()
  decorNotice.value = t('world.furnitureRemovedSaveTheLayoutToConfirm')
}
async function saveDecor() {
  if (savingDecor.value || !canDecorate.value) return
  savingDecor.value = true
  phaserRef.value?.setDecorEditMode(false)
  decorNotice.value = ''
  try {
    const decorations = phaserRef.value?.getDecorations() ?? []
    const res = await api.put(`/api/plazas/${plazaId}/decorations`, { decorations })
    if (disposed || String(roomStore.currentPlaza?.id) !== String(plazaId)) return
    roomStore.currentPlaza.decorations = res.data.data
    phaserRef.value?.loadDecorations(res.data.data)
    decorSelected.value = null
    syncDecorList()
    decorNotice.value = t('world.plazaSavedVisitorsWillSeeTheSaved')
  } catch (e) {
    decorNotice.value = translateServerMessage(e.response?.data?.message, t('world.couldNotSaveYourLayoutIsStill'))
  } finally {
    savingDecor.value = false
    if (!disposed && String(roomStore.currentPlaza?.id) === String(plazaId)) {
      phaserRef.value?.setDecorEditMode(decorMode.value)
    }
  }
}

// 설정 변경 → 게임 화면 즉시 반영 (닉네임 표시)
watch(() => settingsStore.settings.showNicknames, (v) => {
  phaserRef.value?.setNicknamesVisible(v)
})

// 화면 줌 — 저장된 값 복원 (슬라이더/휠 어느 쪽으로 바꿔도 동기화·저장됨)
let savedZoom = parseFloat(localStorage.getItem('plazaZoom'))
if (localStorage.getItem('plazaZoomVersion') !== '2') {
  savedZoom = ZOOM_DEFAULT
  localStorage.setItem('plazaZoom', String(ZOOM_DEFAULT))
  localStorage.setItem('plazaZoomVersion', '2')
}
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
let positionSub = null
let chatSub     = null
let userJoinSub = null
let userLeftSub = null
let rosterSub   = null
let emoteSub    = null
let offReconnect = null

const displayChatBubble = createPlazaChatBubbleHandler({
  plazaId,
  getMyUserId: () => userStore.user?.id,
  isBlocked: userId => friendStore.blockedIds.has(userId),
  isHidden: () => settingsStore.settings.hideChatBubbles,
  show: (target, message, attachments) => phaserRef.value?.showChatBubble(target, message, attachments),
})
function onSocialChatBubble(data) {
  if (!chatStore.isSpaceMessageVisible('plaza', plazaId, data)) return
  if (data?.channel === 'global' && !chatStore.isGlobalMessageVisible(data)) return
  displayChatBubble(data)
}

// Follow sockets created after mount and replacement sockets after reauthentication.
watch(() => socketStore.client, (socket, _previous, onCleanup) => {
  socket?.on('social:chat', onSocialChatBubble)
  onCleanup(() => socket?.off('social:chat', onSocialChatBubble))
}, { immediate: true })

// 재연결 시: 죽은 구독 정리 → 다른 플레이어 제거 → 재구독 + 재입장
async function recoverConnection() {
  if (disposed) return
  clearInterval(waitConnected)
  waitConnected = null
  ;[positionSub, chatSub, userJoinSub, userLeftSub, rosterSub, emoteSub].forEach((s) => {
    try { s?.unsubscribe() } catch { /* 이미 죽은 구독 */ }
  })
  for (const id of onlineUsers.value.keys()) phaserRef.value?.removeOtherPlayer(id)
  onlineUsers.value.clear()
  userParts.value.clear()
  userGenders.clear()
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
  try { await roomStore.fetchPlaza(plazaId) } catch (cause) {
    if (userStore.isGuest && cause.response?.status === 403) { await router.replace(registrationRoute(userStore.avatarGender, t('world.privatePlaza'))); return }
    if (!disposed) { roomStore.finishPlazaLoading(); alert(translateServerMessage(cause.response?.data?.message, t('world.couldNotLoadThePlazaDetails'))); router.replace({ name: 'Lobby' }) }
    return
  }
  if (disposed) return
  roomStore.updatePlazaLoading(
    t('world.preparingToEnterThePlaza'),
    38,
    roomStore.currentPlaza?.name ?? '',
  )
  if (roomStore.currentPlaza?.isPrivate && userStore.isGuest) {
    await router.replace(registrationRoute(userStore.avatarGender, t('world.privatePlaza'))); return
  }
  if (roomStore.currentPlaza?.isPrivate && !sessionStorage.getItem(`plazaAccess:${plazaId}`)) {
    const password = window.prompt(t('world.enterThePasswordForThisPrivatePlaza'))
    if (password == null) {
      const fallback = await roomStore.assignPlaza()
      router.replace(`/plaza/${fallback.id}`)
      return
    }
    try {
      await roomStore.requestPlazaAccess(plazaId, password)
    } catch (error) {
      alert(translateServerMessage(error.response?.data?.message, t('world.incorrectPlazaPassword')))
      const fallback = await roomStore.assignPlaza()
      router.replace(`/plaza/${fallback.id}`)
      return
    }
  }
  myGuildName.value = userStore.isGuest ? '' : (await api.get('/api/guilds/me').catch(() => null))?.data?.data?.name ?? ''
  // 캐릭터 preset + 파츠 사전 로드
  await Promise.all([
    ...(userStore.isGuest ? [] : [characterStore.fetchParts()]),
    characterStore.fetchPreset()
  ]).catch(() => {})
  if (disposed) return
  applySavedAppearance()
  phaserRef.value?.loadDecorations(roomStore.currentPlaza?.decorations || [])
  roomStore.updatePlazaLoading(t('world.preparingYourCharacter'), 68)
  // 소켓은 App.vue가 전역으로 관리 — 여기선 연결 보장만 (새로 connect하면 친구/귓속말 리스너가 끊김)
  socketStore.ensureConnected()
  roomStore.updatePlazaLoading(t('world.checkingTheLiveConnection'), 84)
  offReconnect = socketStore.onReconnect(recoverConnection)
  document.addEventListener('visibilitychange', onVisibilityChange)
  document.addEventListener('click', closeCtx)

  // WebSocket 연결 완료 대기 후 구독
  waitConnected = setInterval(async () => {
    if (socketStore.connected) {
      clearInterval(waitConnected)
      waitConnected = null
      if (disposed) return
      subscribeAll()
      // WebRTC 초기화
      await webrtcService.init(socketStore, userStore.user?.id)
    }
  }, 200)
})

onUnmounted(() => {
  disposed = true
  plazaJoinAttempt++
  chatStore.endSpaceSession('plaza', plazaId, chatSession)
  clearInterval(waitConnected)
  clearTimeout(sceneTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('click', closeCtx)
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
  const joinAttempt = ++plazaJoinAttempt

  // 입장 시 서버가 보내주는 기존 접속자 명단 수신 (join 발행 전에 구독해야 함)
  rosterSub = socketStore.subscribe(
    `/user/queue/plaza/${id}/roster`,
    (msg) => {
      const members = JSON.parse(msg.body)
      members.forEach(m => {
        m.userId = String(m.userId)
        onlineUsers.value.set(m.userId, m.nickname)
        userGenders.set(m.userId, m.avatarGender ?? 'female')
        userParts.value.set(m.userId, Array.isArray(m.parts) ? m.parts : [])
        userLayers.value.set(m.userId, Array.isArray(m.layerOrder) ? m.layerOrder : [])
        const rig = parseRigPivots(m.rigPivots)
        userRigs.value.set(m.userId, rig)
        // position이 null이면 스폰 지점에 생성됨
        phaserRef.value?.updateOtherPlayer(
          m.userId, m.position?.x ?? null, m.position?.y ?? null,
          m.position?.direction || 'down', m.nickname, m.parts, m.layerOrder,
          userRigs.value.get(m.userId), m.guildName, m.avatarGender
        )
        phaserRef.value?.setOtherPlayerAppearance(m.userId, userParts.value.get(m.userId), userLayers.value.get(m.userId), rig, m.avatarGender)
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
        userRigs.value.get(userId), null, userGenders.get(String(userId))
      )
    }
  )

  // 채팅 수신
  chatSub = socketStore.subscribe(
    `/topic/plaza/${id}/chat`,
    (msg) => {
      // The server echoes only saved messages. Include our own confirmed message.
      const data = JSON.parse(msg.body)
      if (chatStore.isSpaceMessageVisible('plaza', id, data)) onSocialChatBubble(data)
    }
  )

  // 유저 입장/퇴장
  userJoinSub = socketStore.subscribe(
    `/topic/plaza/${id}/users`,
    (msg) => {
      const { type, userId: rawUserId, nickname, guildName, parts, layerOrder, rigPivots, avatarGender } = JSON.parse(msg.body)
      const userId = String(rawUserId)
      if (userId === String(userStore.user?.id)) return  // 내 입장/퇴장 브로드캐스트는 무시
      if (type === 'joined') {
        onlineUsers.value.set(userId, nickname)
        userGenders.set(userId, avatarGender ?? 'female')
        userParts.value.set(userId, Array.isArray(parts) ? parts : [])
        userLayers.value.set(userId, Array.isArray(layerOrder) ? layerOrder : [])
        const rig = parseRigPivots(rigPivots)
        userRigs.value.set(userId, rig)
        // 움직이기 전에도 보이도록 스폰 지점에 바로 생성
        phaserRef.value?.updateOtherPlayer(userId, null, null, 'down', nickname, parts, layerOrder, userRigs.value.get(userId), guildName, avatarGender)
        phaserRef.value?.setOtherPlayerAppearance(userId, userParts.value.get(userId), userLayers.value.get(userId), rig, avatarGender)
      } else if (type === 'left') {
        onlineUsers.value.delete(userId)
        userGenders.delete(userId)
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
  const joiningSocket = socketStore.client
  joiningSocket?.timeout(8000).emit('plaza:join', {
    plazaId: id,
    userId:     String(userStore.user?.id),
    nickname:   userStore.user?.nickname,
    parts:      getMyEquippedParts(),
    layerOrder: characterStore.getSavedAppearance().layerOrder,
    rigPivots:  serializeRigPivots(characterStore.getSavedAppearance().rigPivots),
    accessToken: sessionStorage.getItem(`plazaAccess:${id}`) ?? undefined,
  }, (error, response) => {
    if (disposed || joinAttempt !== plazaJoinAttempt || socketStore.client !== joiningSocket) return
    if (error || !response?.success || String(response.data?.plazaId) !== String(id)) {
      chatStore.getStream('plaza', id).error = translateServerMessage(response?.message, t('world.couldNotConfirmThePlazaConnectionPlease'))
      return
    }
    if (chatStore.confirmSpaceSession('plaza', id, chatSession, response.data.chatJoinedAt)) {
      chatStore.loadHistory('plaza', id)
    }
  })
}

function getMyEquippedParts() {
  if (userStore.isGuest) return characterStore.resolvedParts.length ? characterStore.resolvedParts : baseAppearanceParts(userStore.avatarGender)
  const { preset } = characterStore.getSavedAppearance()
  const { parts } = characterStore
  // 7슬롯 프리셋 키와 일치해야 함 (armL/armR/legL/legR)
  return ['head', 'body', 'armL', 'armR', 'legL', 'legR', 'accessory'].flatMap(slot => {
    const partId = preset[`${slot}PartId`]
    if (!partId) return []
    const found = parts.find(p => String(p.id) === String(partId))
    if (!found?.imageUrl) return []
    return [{
      type: found.partType,
      url: found.imageUrl,
      pivotX: found.pivotX ?? null,
      pivotY: found.pivotY ?? null
    }]
  })
}

function applySavedAppearance() {
  if (!sceneReady.value || disposed) return
  const saved = characterStore.getSavedAppearance()
  phaserRef.value?.applyMyCharacterParts(getMyEquippedParts(), saved.layerOrder, saved.rigPivots, userStore.avatarGender)
}

// Draft selections in the editor stay previews; only successful saves reach the plaza.
watch(() => characterStore.savedVersion, () => {
  applySavedAppearance()
  if (!userStore.isGuest && socketStore.connected && !disposed) socketStore.publish(`/app/plaza/${plazaId}/appearance`, {})
})

function onSceneReady() {
  sceneReady.value = true
  // 저장해둔 화면 줌 복원 (create 전이면 Scene이 값을 보관했다가 적용)
  applyZoom()
  // 말하는 사람 초록 발광을 위해 내 userId 등록 + WebRTC 감지 콜백 연결
  phaserRef.value?.setMyUserId(userStore.user?.id)
  webrtcService.onSpeakingChange = (uid, speaking) => {
    phaserRef.value?.setPlayerSpeaking(uid, speaking)
  }
  // 씬 준비 완료 후 내 캐릭터 파츠 + 레이어 순서 + 뼈대 조정값 적용
  // GameScene이 완전히 초기화될 때까지 잠깐 대기
  sceneTimer = setTimeout(() => {
    if (disposed) return
    applySavedAppearance()
    phaserRef.value?.setNicknamesVisible(settingsStore.settings.showNicknames)
    // 광장 꾸미기 배치 렌더 (방문자도 보임)
    phaserRef.value?.loadDecorations(roomStore.currentPlaza?.decorations || [])
    roomStore.finishPlazaLoading()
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
.plaza-tools { position: absolute; top: 12px; left: 12px; display: flex; gap: 8px; align-items: center; z-index: 25; }
.zoom-tools { display: flex; border: 1px solid #475569; border-radius: 8px; background: #111a24ee; }
.zoom-tools button { color: #e2e8f0; background: none; border: 0; padding: 8px; cursor: pointer; }
.decor-help { margin: 0; color: #cbd5e1; font-size: 12px; line-height: 1.5; }
.decor-toolbar button:disabled, .decor-btn:disabled { opacity: .45; cursor: default; }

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
  left: 12px; top: 56px; bottom: auto; transform: none;
  width: min(640px, calc(100vw - 24px));
  max-height: calc(100% - 120px);
  overflow-y: auto;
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
  flex-shrink: 0;
  padding: 4px;
}
.decor-palette button {
  background: #172634; border: 1px solid #333; border-radius: 8px;
  display: inline-flex; align-items: center; justify-content: center;
  flex: 0 0 44px; min-height: 44px;
  font-family: "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
  font-size: 24px; line-height: 1.5; padding: 4px; cursor: pointer;
}
.decor-palette button:hover { border-color: #38bdf8; background: #223c50; }
.decor-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.decor-controls .hint { color: #999; font-size: 0.78rem; }
.decor-controls .spacer { flex: 1; }
.decor-controls button {
  background: #172634; border: 1px solid #444; border-radius: 6px;
  color: #ccc; padding: 6px 10px; cursor: pointer; font-size: 0.8rem;
}
.decor-controls button.danger { color: #f87171; border-color: #7a3030; }
.decor-controls button.save { background: #38bdf8; border-color: #38bdf8; color: #fff; }
.placed-decorations ul { list-style: none; padding: 0; margin: 6px 0 0; max-height: 150px; overflow-y: auto; }
.placed-decorations li { display: flex; gap: 6px; margin-bottom: 4px; }
.placed-decorations button { color: #e2e8f0; background: #172634; border: 1px solid #475569; border-radius: 6px; padding: 7px 10px; cursor: pointer; }
.placed-decorations .decor-list-select { flex: 1; text-align: left; }
.placed-decorations button[aria-pressed="true"] { border-color: #38bdf8; background: #17435b; }
.placed-decorations button.danger { color: #fca5a5; }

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
  width: 340px;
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
.room-filters { padding: 10px 12px; display: grid; gap: 7px; border-bottom: 1px solid #333; }
.room-filters input, .room-filters select {
  min-width: 0; padding: 7px 9px; color: #fff; background: #172634;
  border: 1px solid #334155; border-radius: 6px;
}
.room-filters label { color: #cbd5e1; font-size: .8rem; }
.room-filters button { padding: 7px; border: 0; border-radius: 6px; color: #fff; background: #0284c7; cursor: pointer; }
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
.room-category { margin-right: 6px; padding: 2px 5px; border-radius: 4px; color: #7dd3fc; background: #0ea5e933; font-size: .7rem; }
.room-tags { margin-top: 5px; display: flex; gap: 5px; flex-wrap: wrap; color: #67e8f9; font-size: .7rem; }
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
  .room-panel { width: min(340px, 92vw); }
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
