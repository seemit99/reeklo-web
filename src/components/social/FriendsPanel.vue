<template>
  <!-- 플로팅 버튼 (어느 화면에서나 상시 표시) -->
  <button class="friends-fab" :class="{ 'is-open': open }" @click="open = !open" title="친구">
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
      <div class="invite-text">
        🔔 <b>{{ iv.fromNickname }}</b>님이 {{ iv.kind === 'room' ? '방' : '광장' }}<span v-if="iv.targetName"> "{{ iv.targetName }}"</span>에 초대했어요
      </div>
      <div class="invite-actions">
        <button class="ok" @click="acceptInvite(iv)">참가</button>
        <button @click="friendStore.dismissInvite(iv.id)">거절</button>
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
        <div ref="threadEl" class="whisper-thread">
          <div
            v-for="(m, i) in thread"
            :key="i"
            class="whisper-msg"
            :class="{ mine: m.fromMe }"
          >{{ m.message }}</div>
          <p v-if="!thread.length" class="empty">귓속말을 시작해보세요</p>
        </div>
        <div class="whisper-input">
          <input
            v-model="whisperText"
            placeholder="귓속말 보내기..."
            maxlength="500"
            @keyup.enter="sendWhisper"
          />
          <button @click="sendWhisper">전송</button>
        </div>
      </template>

      <!-- 목록 화면 -->
      <template v-else>
        <div class="panel-header">
          <h3>친구</h3>
          <button class="icon-btn" @click="open = false">✕</button>
        </div>

        <div class="tabs">
          <button :class="{ active: tab === 'friends' }" @click="tab = 'friends'">
            친구 {{ friendStore.friends.length }}
          </button>
          <button :class="{ active: tab === 'requests' }" @click="tab = 'requests'">
            요청 <span v-if="friendStore.incoming.length" class="tab-badge">{{ friendStore.incoming.length }}</span>
          </button>
          <button :class="{ active: tab === 'blocks' }" @click="tab = 'blocks'">차단</button>
        </div>

        <!-- 친구 추가 -->
        <div v-if="tab === 'friends'" class="add-row">
          <input v-model="addUsername" placeholder="아이디로 친구 추가" @keyup.enter="addFriend" />
          <button @click="addFriend">추가</button>
        </div>
        <p v-if="addMessage" class="add-message">{{ addMessage }}</p>

        <div class="list">
          <!-- 친구 탭 -->
          <template v-if="tab === 'friends'">
            <div v-for="f in friendStore.friends" :key="f.userId" class="row">
              <span class="dot" :class="{ on: f.online }" />
              <span class="name">{{ f.nickname }}</span>
              <span class="sub">{{ f.online ? '온라인' : '오프라인' }}</span>
              <span class="actions">
                <button class="mini" title="귓속말" @click="openWhisper(f)">
                  💬<span v-if="unreadOf(f.userId)" class="mini-badge">{{ unreadOf(f.userId) }}</span>
                </button>
                <button v-if="f.online && myLocation" class="mini" title="내 위치로 초대" @click="invite(f)">🔔</button>
                <button class="mini" title="광장 방문" @click="visitPlaza(f.userId)">🏠</button>
                <button class="mini danger" title="친구 삭제" @click="removeFriend(f)">✕</button>
              </span>
            </div>
            <p v-if="!friendStore.friends.length" class="empty">아직 친구가 없어요</p>
          </template>

          <!-- 요청 탭 -->
          <template v-if="tab === 'requests'">
            <p class="section-label" v-if="friendStore.incoming.length">받은 요청</p>
            <div v-for="r in friendStore.incoming" :key="'in' + r.requestId" class="row">
              <span class="name">{{ r.nickname }}</span>
              <span class="sub">@{{ r.username }}</span>
              <span class="actions">
                <button class="mini ok" @click="friendStore.accept(r.requestId)">수락</button>
                <button class="mini danger" @click="friendStore.reject(r.requestId)">거절</button>
              </span>
            </div>
            <p class="section-label" v-if="friendStore.outgoing.length">보낸 요청</p>
            <div v-for="r in friendStore.outgoing" :key="'out' + r.requestId" class="row">
              <span class="name">{{ r.nickname }}</span>
              <span class="sub">대기 중</span>
              <span class="actions">
                <button class="mini" @click="friendStore.cancel(r.requestId)">취소</button>
              </span>
            </div>
            <p v-if="!friendStore.incoming.length && !friendStore.outgoing.length" class="empty">
              대기 중인 요청이 없어요
            </p>
          </template>

          <!-- 차단 탭 -->
          <template v-if="tab === 'blocks'">
            <div v-for="b in friendStore.blocks" :key="b.userId" class="row">
              <span class="name">{{ b.nickname }}</span>
              <span class="sub">@{{ b.username }}</span>
              <span class="actions">
                <button class="mini" @click="friendStore.unblock(b.userId)">해제</button>
              </span>
            </div>
            <p v-if="!friendStore.blocks.length" class="empty">차단한 유저가 없어요</p>
          </template>
        </div>
      </template>
    </div>
  </transition>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import api from '@/services/api'
import { useFriendStore } from '@/stores/friendStore'
import { useSocketStore } from '@/stores/socketStore'
import { useRoomStore } from '@/stores/roomStore'

const route = useRoute()
const router = useRouter()
const friendStore = useFriendStore()
const socketStore = useSocketStore()
const roomStore = useRoomStore()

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
const tab = ref('friends')
const addUsername = ref('')
const addMessage = ref('')
const whisperTarget = ref(null)   // {userId, nickname}
const whisperText = ref('')
const threadEl = ref(null)

const thread = computed(() =>
  friendStore.whisperThreads.get(String(whisperTarget.value?.userId)) ?? [])

// 새 메시지 오면 스크롤 맨 아래로
watch(() => thread.value.length, () => {
  nextTick(() => { if (threadEl.value) threadEl.value.scrollTop = threadEl.value.scrollHeight })
})

function unreadOf(userId) {
  return friendStore.unreadWhispers.get(String(userId)) ?? 0
}

async function addFriend() {
  if (!addUsername.value.trim()) return
  try {
    const res = await friendStore.sendRequest({ username: addUsername.value.trim() })
    addMessage.value = res.message
    addUsername.value = ''
  } catch (e) {
    addMessage.value = e.response?.data?.message ?? '요청에 실패했습니다.'
  }
  setTimeout(() => { addMessage.value = '' }, 3000)
}

async function removeFriend(f) {
  if (!confirm(`${f.nickname}님을 친구에서 삭제할까요?`)) return
  await friendStore.removeFriend(f.userId)
}

function openWhisper(f) {
  whisperTarget.value = f
  friendStore.openWhisper(f.userId)
}
function closeWhisper() {
  whisperTarget.value = null
  friendStore.closeWhisper()
}
function sendWhisper() {
  const msg = whisperText.value.trim()
  if (!msg) return
  friendStore.sendWhisper(socketStore.client, whisperTarget.value.userId, msg)
  whisperText.value = ''
}

async function visitPlaza(userId) {
  try {
    const res = await api.get(`/api/plazas/user/${userId}`)
    open.value = false
    // 같은 광장에 이미 있으면 라우터가 무시하므로 강제 이동
    const id = res.data.data.id
    if (String(router.currentRoute.value.params.id) === String(id)) return
    router.push(`/plaza/${id}`)
  } catch (e) {
    friendStore.toast('광장 방문에 실패했습니다.')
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
