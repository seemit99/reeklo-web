import { t, translateServerMessage } from '@/i18n'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import api from '@/services/api'

/**
 * 친구/차단/귓속말 전역 상태.
 * 소켓 이벤트(friend:*, whisper:*)는 bindSocket()으로 연결한다 (App.vue에서 로그인 시 1회).
 */
export const useFriendStore = defineStore('friends', () => {
  const friends = ref([])        // [{userId, username, nickname, online}]
  const incoming = ref([])       // 받은 요청 [{requestId, userId, username, nickname}]
  const outgoing = ref([])       // 보낸 요청
  const blocks = ref([])         // 차단 목록 [{userId, username, nickname}]

  // Persisted threads live in chatStore. This store only tracks live unread notifications.
  const seenWhisperIds = new Set()
  const unreadWhispers = ref(new Map())   // userId → count
  const activeWhisperUserId = ref(null)   // 현재 열려있는 귓속말 상대 (열려있으면 unread 안 올림)

  // 받은 초대 [{id, fromUserId, fromNickname, kind, targetId, targetName}]
  const invites = ref([])
  let inviteSeq = 0
  let identityEpoch = 0

  const blockedIds = computed(() => new Set(blocks.value.map((b) => String(b.userId))))
  const friendIds = computed(() => new Set(friends.value.map((f) => String(f.userId))))
  const totalUnread = computed(() =>
    [...unreadWhispers.value.values()].reduce((a, b) => a + b, 0) + incoming.value.length)

  // 친구 접속 등 짧은 안내 토스트
  const toasts = ref([])
  function toast(message) {
    const id = Date.now() + Math.random()
    toasts.value.push({ id, message })
    setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id) }, 4000)
  }

  async function fetchAll() {
    const epoch = identityEpoch
    try {
      const [f, r, b] = await Promise.all([
        api.get('/api/friends'),
        api.get('/api/friends/requests'),
        api.get('/api/friends/blocks'),
      ])
      if (epoch !== identityEpoch) return
      friends.value = f.data.data ?? []
      incoming.value = r.data.data?.incoming ?? []
      outgoing.value = r.data.data?.outgoing ?? []
      blocks.value = b.data.data ?? []
    } catch (e) {
      console.warn('[friends] 목록 로드 실패:', e)
    }
  }

  // ── 액션 (서버 메시지를 그대로 사용자에게 보여줌) ──────────
  async function sendRequest(target) {
    const res = await api.post('/api/friends/requests', target)
    await fetchAll()
    return res.data
  }
  async function accept(requestId) {
    await api.post(`/api/friends/requests/${requestId}/accept`)
    await fetchAll()
  }
  async function reject(requestId) {
    await api.post(`/api/friends/requests/${requestId}/reject`)
    await fetchAll()
  }
  async function cancel(requestId) {
    await api.delete(`/api/friends/requests/${requestId}`)
    await fetchAll()
  }
  async function removeFriend(userId) {
    await api.delete(`/api/friends/${userId}`)
    await fetchAll()
  }
  async function block(userId) {
    await api.post('/api/friends/blocks', { targetUserId: Number(userId) })
    await fetchAll()
  }
  async function unblock(userId) {
    await api.delete(`/api/friends/blocks/${userId}`)
    await fetchAll()
  }

  // ── 초대 ──────────────────────────────────────────────
  function sendInvite(socket, targetUserId, location) {
    // location: { kind: 'plaza'|'room', id, name }
    if (!location?.id) { toast(t('world.enterAPlazaOrRoomBeforeInviting')); return }
    socket?.emit('invite:send', {
      targetUserId: String(targetUserId),
      kind: location.kind,
      targetId: String(location.id),
      targetName: location.name ?? null,
    })
  }
  function dismissInvite(id) {
    invites.value = invites.value.filter((i) => i.id !== id)
  }

  function openWhisper(userId) {
    activeWhisperUserId.value = String(userId)
    const unread = new Map(unreadWhispers.value)
    unread.delete(String(userId))
    unreadWhispers.value = unread
  }
  function closeWhisper() {
    activeWhisperUserId.value = null
  }

  // ── 소켓 바인딩 (로그인 후 1회) ────────────────────────
  function bindSocket(socket, { notifyFriendOnline = () => true } = {}) {
    socket.on('friend:request', (d) => {
      toast(t('world.sentYouAFriendRequest', { value1: d.nickname }))
      fetchAll()
    })
    socket.on('friend:accepted', (d) => {
      toast(t('world.youAndAreNowFriends', { value1: d.nickname }))
      fetchAll()
    })
    socket.on('friend:removed', () => fetchAll())
    socket.on('friend:online', (d) => {
      const f = friends.value.find((x) => String(x.userId) === String(d.userId))
      if (f) {
        f.online = true
        if (notifyFriendOnline()) toast(t('world.isOnline', { value1: f.nickname }))
      }
    })
    socket.on('friend:offline', (d) => {
      const f = friends.value.find((x) => String(x.userId) === String(d.userId))
      if (f) f.online = false
    })

    socket.on('whisper:receive', (d) => {
      const senderId = d.userId ?? d.fromUserId
      if (senderId == null || (d.id && seenWhisperIds.has(d.id))) return
      if (d.id) {
        seenWhisperIds.add(d.id)
        if (seenWhisperIds.size > 1000) seenWhisperIds.delete(seenWhisperIds.values().next().value)
      }
      const uid = String(senderId)
      if (activeWhisperUserId.value !== uid) {
        const unread = new Map(unreadWhispers.value)
        unread.set(uid, (unread.get(uid) ?? 0) + 1)
        unreadWhispers.value = unread
        toast(`💬 ${d.nickname ?? d.fromNickname ?? t('world.user')}: ${d.message?.slice(0, 30) || t('world.image')}`)
      }
    })
    socket.on('whisper:error', (d) => toast(t('world.whisperFailed', { value1: translateServerMessage(d.reason, t('world.couldNotSendTheMessage')) })))

    socket.on('invite:receive', (d) => {
      invites.value = [...invites.value, { id: ++inviteSeq, ...d }]
      const where = d.kind === 'room' ? t('world.room') : t('world.plaza')
      toast(t('world.invitedYouToA', { value1: d.fromNickname, value2: where }))
    })
    socket.on('invite:sent', () => toast(t('world.invitationSent')))
    socket.on('invite:error', (d) => toast(t('world.invitationFailed', { value1: translateServerMessage(d.reason, t('world.requestFailed')) })))
  }

  function reset() {
    identityEpoch++
    toasts.value = []
    friends.value = []
    incoming.value = []
    outgoing.value = []
    blocks.value = []
    seenWhisperIds.clear()
    unreadWhispers.value = new Map()
    activeWhisperUserId.value = null
    invites.value = []
  }

  return {
    friends, incoming, outgoing, blocks, unreadWhispers, activeWhisperUserId, invites,
    blockedIds, friendIds, totalUnread, toasts, toast,
    fetchAll, sendRequest, accept, reject, cancel, removeFriend, block, unblock,
    openWhisper, closeWhisper, sendInvite, dismissInvite, bindSocket, reset,
  }
})
