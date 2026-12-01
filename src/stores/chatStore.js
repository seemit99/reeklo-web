import { t, translateServerMessage } from '@/i18n'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'

export const useChatStore = defineStore('chat', () => {
  const messages = ref([])
  const guild = ref(null)
  const guildMessages = ref([])
  const guildLoading = ref(false)
  const guildError = ref('')
  const guildHasMore = ref(false)
  const guildSending = ref(false)
  const guildPending = ref(null)
  const streams = ref({})
  const conversations = ref([])
  const conversationsLoading = ref(false)
  const conversationsError = ref('')
  let conversationsRequest = 0
  let nextCursor = null
  let boundSocket = null
  let getMyUserId = () => null
  let getIsGuest = () => false
  let listeners = []
  let guildRequest = 0
  let historyRequest = 0
  let socketEpoch = 0
  let spaceSessionVersion = 0
  let globalJoinRequest = 0
  let globalJoinInFlight = null
  let historyInitialized = false
  // Only completed history reads advance this cursor. Live events can arrive
  // ahead of messages missed while disconnected and must never skip that gap.
  let historySyncCursor = null

  function streamKey(channel, channelId = null) { return `${channel}:${channelId ?? ''}` }
  function isSpace(channel) { return channel === 'plaza' || channel === 'room' }
  function isWindowed(channel) { return channel === 'global' || isSpace(channel) }
  function getStream(channel, channelId = null) {
    const key = streamKey(channel, channelId)
    if (!streams.value[key]) streams.value[key] = { channel, channelId, messages: [], loading: false, error: '',
      hasMore: false, nextCursor: null, initialized: false, syncCursor: null, request: 0, sending: false, pending: null,
      spaceSession: null }
    return streams.value[key]
  }
  function clearSpaceState(state, preserveSend = false) {
    state.request++
    Object.assign(state, { messages: [], loading: false, error: '', hasMore: false, nextCursor: null,
      initialized: false, syncCursor: null, ...(preserveSend ? {} : { sending: false, pending: null }) })
    messages.value = messages.value.filter(item => item.channel !== state.channel || String(item.channelId) !== String(state.channelId))
  }
  function invalidateGlobalJoin() {
    globalJoinRequest++
    globalJoinInFlight?.resolve(false)
    globalJoinInFlight = null
  }
  function beginGlobalSession() {
    invalidateGlobalJoin()
    const state = getStream('global')
    // Moving screens changes visibility, not the destination of an in-flight send.
    clearSpaceState(state, true)
    const token = ++spaceSessionVersion
    state.spaceSession = { token, joinedAt: null, cutoff: null, trimmedThrough: null, buffer: [], confirmedEpoch: null }
    syncGlobalSession()
    return token
  }
  function endGlobalSession(token) {
    const state = streams.value[streamKey('global')]
    if (!state?.spaceSession || state.spaceSession.token !== token) return false
    invalidateGlobalJoin()
    state.spaceSession = null
    clearSpaceState(state, true)
    return true
  }
  function isGlobalMessageVisible(message) { return isSpaceMessageVisible('global', null, message) }
  function syncGlobalSession() {
    const state = streams.value[streamKey('global')], session = state?.spaceSession, socket = boundSocket
    if (!session || !socket?.connected) return Promise.resolve(false)
    if (globalJoinInFlight?.token === session.token && globalJoinInFlight.epoch === socketEpoch) return globalJoinInFlight.promise
    const token = session.token, epoch = socketEpoch, request = ++globalJoinRequest
    const current = () => request === globalJoinRequest && epoch === socketEpoch && boundSocket === socket
      && streams.value[streamKey('global')] === state && state.spaceSession?.token === token
    let resolve
    const promise = new Promise(done => { resolve = done })
    globalJoinInFlight = { token, epoch, promise, resolve }
    state.loading = true
    state.error = ''
    const fail = message => {
      if (current()) {
        globalJoinInFlight = null
        session.confirmedEpoch = null
        state.loading = false
        state.error = message
      }
      resolve(false)
    }
    try {
      socket.timeout(8000).emit('global:join', {}, async (error, response) => {
        if (!current()) { resolve(false); return }
        if (!socket.connected) {
          fail(t('world.disconnectedBeforeJoiningGlobalChatReconnectAnd'))
          return
        }
        if (error || !response?.success) {
          fail(error ? t('world.globalChatConfirmationIsTakingLongerThan')
            : translateServerMessage(response?.message, t('world.couldNotConfirmTheGlobalChatConnection')))
          return
        }
        if (!confirmSpaceSession('global', null, token, response.data?.chatJoinedAt)) {
          fail(t('world.couldNotConfirmWhenYouJoinedGlobal'))
          return
        }
        session.confirmedEpoch = epoch
        await loadSpaceHistory('global', null)
        if (current()) globalJoinInFlight = null
        resolve(current() && !state.error)
      })
    } catch {
      fail(t('world.couldNotConfirmTheGlobalChatConnection'))
    }
    return promise
  }
  function beginSpaceSession(channel, channelId) {
    if (!isSpace(channel) || channelId == null) return null
    const state = getStream(channel, channelId)
    clearSpaceState(state)
    const token = ++spaceSessionVersion
    state.spaceSession = { token, joinedAt: null, cutoff: null, trimmedThrough: null, buffer: [] }
    return token
  }
  function confirmSpaceSession(channel, channelId, token, joinedAt) {
    const state = streams.value[streamKey(channel, channelId)], session = state?.spaceSession
    if (!session || session.token !== token) return false
    const cutoff = typeof joinedAt === 'string' ? Date.parse(joinedAt) : NaN
    if (!Number.isFinite(cutoff) || new Date(cutoff).toISOString() !== joinedAt) {
      state.error = t('world.couldNotConfirmWhenYouJoinedPlease')
      return false
    }
    // Reconnecting belongs to the same visit; only leaving starts a new window.
    state.error = ''
    if (session.joinedAt !== null) return true
    session.joinedAt = joinedAt
    session.cutoff = cutoff
    const buffered = session.buffer
    session.buffer = []
    for (const message of buffered) receiveChat(message, channel)
    return true
  }
  function endSpaceSession(channel, channelId, token) {
    const state = streams.value[streamKey(channel, channelId)]
    if (!state?.spaceSession || state.spaceSession.token !== token) return false
    state.spaceSession = null
    clearSpaceState(state)
    return true
  }
  function isSpaceMessageVisible(channel, channelId, message) {
    const session = streams.value[streamKey(channel, channelId)]?.spaceSession
    const timestamp = Date.parse(message?.timestamp)
    if (!session || session.joinedAt === null || !Number.isFinite(timestamp) || timestamp < session.cutoff) return false
    if (session.trimmedThrough === null) return true
    try { return BigInt(message.sequence) > BigInt(session.trimmedThrough) } catch { return false }
  }
  function trimSpaceMessages(state) {
    if (state.messages.length > 100) {
      const removed = state.messages.splice(0, state.messages.length - 100)
      state.spaceSession.trimmedThrough = removed.at(-1).sequence
    }
    const visible = new Set(state.messages.map(message => message.id))
    messages.value = messages.value.filter(item => item.channel !== state.channel
      || String(item.channelId) !== String(state.channelId) || visible.has(item.id))
  }
  function mergeMessage(list, message) {
    const index = list.findIndex(item => item.id === message.id)
    if (index < 0) list.push(message)
    else list[index] = message
    list.sort((a, b) => {
      const left = BigInt(a.sequence ?? 0), right = BigInt(b.sequence ?? 0)
      return left < right ? -1 : left > right ? 1 : 0
    })
  }
  function receiveChat(data, channelOverride = null) {
    const channel = channelOverride ?? data.channel
    if (channel === 'guild') { receiveGuild(data); return }
    if (!['global', 'friends', 'plaza', 'room', 'whisper'].includes(channel) || !data?.id) return
    const userId = data.userId ?? data.fromUserId
    const mine = String(userId) === String(getMyUserId())
    const channelId = channel === 'whisper' ? (data.channelId ?? (mine ? data.targetUserId ?? data.recipientId : userId))
      : ['plaza', 'room'].includes(channel) ? data.channelId ?? data.plazaId ?? data.roomId : null
    if (['plaza', 'room', 'whisper'].includes(channel) && channelId == null) return
    const state = getStream(channel, channelId)
    const message = { ...data, channel, channelId, userId, mine, nickname: data.nickname ?? data.fromNickname ?? t('world.me') }
    // A saved echo can confirm a pending retry even if its original timestamp
    // is no longer visible after moving to another screen.
    if (mine && state.pending?.clientMessageId === data.id) state.pending.state = 'sent'
    if (isWindowed(channel)) {
      const session = state.spaceSession
      if (!session) return
      const timestamp = Date.parse(message.timestamp)
      if (!Number.isFinite(timestamp)) return
      if (session.joinedAt === null) {
        mergeMessage(session.buffer, message)
        if (session.buffer.length > 100) session.buffer.splice(0, session.buffer.length - 100)
        return
      }
      if (!isSpaceMessageVisible(channel, channelId, message)) return
    }
    mergeMessage(state.messages, message)
    if (isWindowed(channel)) {
      trimSpaceMessages(state)
      if (!state.messages.some(item => item.id === message.id)) return
    }
    if (state.pending?.clientMessageId === data.id) state.pending.state = 'sent'
    add(channel, message.nickname, data.message, mine, message)
  }

  async function loadHistory(channel, channelId = null, older = false) {
    if (getIsGuest() && !['global', 'plaza'].includes(channel)) return
    if (channel === 'guild') return loadGuildHistory(older)
    if (channel === 'global') {
      if (older) return
      const session = streams.value[streamKey('global')]?.spaceSession
      if (!session || !boundSocket?.connected) return
      if (session.joinedAt === null || session.confirmedEpoch !== socketEpoch || globalJoinInFlight) return syncGlobalSession()
      return loadSpaceHistory('global', null)
    }
    if (isSpace(channel)) return older ? undefined : loadSpaceHistory(channel, channelId)
    const state = getStream(channel, channelId), key = streamKey(channel, channelId)
    if (older && (!state.hasMore || state.loading)) return
    const request = ++state.request
    const epoch = socketEpoch
    state.loading = true; state.error = ''
    let after = !older && state.initialized ? state.syncCursor : null
    let before = older ? state.nextCursor : null
    let confirmed = state.syncCursor
    const fromEmpty = !older && state.initialized && !state.syncCursor
    try {
      do {
        const response = await api.get('/api/chat/messages', {
          params: { channel, ...(channelId != null ? { channelId } : {}), limit: 50, ...(before ? { before } : after ? { after } : {}) },
        })
        if (epoch !== socketEpoch || request !== state.request || streams.value[key] !== state) return
        const page = response.data.data ?? { messages: [], hasMore: false, nextCursor: null }
        for (const message of page.messages ?? []) {
          receiveChat(message, channel)
          if (!older && (confirmed == null || BigInt(message.sequence) > BigInt(confirmed))) confirmed = message.sequence
        }
        if (!after) {
          state.nextCursor = page.nextCursor; state.hasMore = !!page.hasMore
          if (fromEmpty && page.hasMore && page.nextCursor && page.nextCursor !== before) { before = page.nextCursor; continue }
          break
        }
        after = page.hasMore && page.nextCursor !== after ? page.nextCursor : null
      } while (after || before)
      state.initialized = true
      if (!older) state.syncCursor = confirmed
    } catch (error) {
      if (request !== state.request || epoch !== socketEpoch) return
      state.error = translateServerMessage(error.response?.data?.message, t('world.couldNotLoadChatHistoryPleaseTry'))
      if ([403, 404].includes(error.response?.status)) {
        state.messages = []
        state.initialized = false
        state.syncCursor = null
        state.nextCursor = null
        state.hasMore = false
      }
    } finally { if (request === state.request) state.loading = false }
  }

  async function loadSpaceHistory(channel, channelId) {
    const state = getStream(channel, channelId), key = streamKey(channel, channelId), session = state.spaceSession
    if (!session || session.joinedAt === null) return
    const token = session.token, request = ++state.request, epoch = socketEpoch
    const current = () => epoch === socketEpoch && request === state.request && streams.value[key] === state
      && state.spaceSession?.token === token
      && (channel !== 'global' || boundSocket?.connected)
    state.loading = true; state.error = ''
    try {
      // Only the latest visible page is needed. No pagination can resurrect
      // messages from before this visit or older messages trimmed from the UI.
      const response = await api.get('/api/chat/messages', { params: { channel, channelId, limit: 100 } })
      if (!current()) return
      for (const message of response.data.data?.messages ?? []) receiveChat(message, channel)
      state.initialized = true
      state.hasMore = false; state.nextCursor = null; state.syncCursor = null
    } catch (error) {
      if (!current()) return
      state.error = translateServerMessage(error.response?.data?.message, t('world.couldNotLoadMessagesPleaseTryAgain'))
      if ([403, 404].includes(error.response?.status)) { state.messages = []; state.initialized = false }
    } finally { if (current()) state.loading = false }
  }

  async function loadConversations() {
    if (getIsGuest()) return
    const epoch = socketEpoch
    const request = ++conversationsRequest
    conversationsLoading.value = true
    conversationsError.value = ''
    try {
      const response = await api.get('/api/chat/conversations')
      if (epoch === socketEpoch && request === conversationsRequest) conversations.value = response.data.data ?? []
    } catch {
      if (epoch === socketEpoch && request === conversationsRequest) conversationsError.value = t('world.couldNotLoadConversationsPleaseTryAgain')
    } finally { if (request === conversationsRequest) conversationsLoading.value = false }
  }
  function syncAll() {
    if (getIsGuest()) { syncGlobalSession(); return }
    syncGuild()
    loadConversations()
    syncGlobalSession()
    loadHistory('friends')
    for (const state of Object.values(streams.value)) {
      if (state.channel === 'whisper') loadHistory(state.channel, state.channelId)
    }
  }

  function add(channel, nickname, message, mine = false, extra = {}) {
    const id = extra.id ?? crypto.randomUUID()
    if (messages.value.some(item => item.id === id)) return
    messages.value.push({ channel, nickname, message, mine, ...extra, id })
    if (messages.value.length > 200) messages.value.shift()
  }

  function setGuild(value) {
    if (String(guild.value?.id ?? '') !== String(value?.id ?? '')) {
      historyRequest++
      guildMessages.value = []
      messages.value = messages.value.filter(item => item.channel !== 'guild')
      guildPending.value = null
      guildSending.value = false
      nextCursor = null
      historyInitialized = false
      historySyncCursor = null
      guildHasMore.value = false
      guildLoading.value = false
    }
    guild.value = value
  }

  function receiveGuild(data, includeInFeed = true) {
    if (!data?.id || String(data.guildId) !== String(guild.value?.id)) return
    const existing = guildMessages.value.findIndex(item => item.id === data.id)
    if (existing < 0) guildMessages.value.push(data)
    else guildMessages.value[existing] = data
    guildMessages.value.sort((a, b) => {
      const left = BigInt(a.sequence), right = BigInt(b.sequence)
      return left < right ? -1 : left > right ? 1 : 0
    })
    if (includeInFeed) add('guild', data.nickname, data.message,
      String(data.userId) === String(getMyUserId()), data)
    if (guildPending.value?.clientMessageId === data.id) guildPending.value.state = 'sent'
  }

  async function loadGuildHistory(older = false) {
    const guildId = guild.value?.id
    if (!guildId || (older && (!guildHasMore.value || guildLoading.value))) return
    const request = ++historyRequest
    guildLoading.value = true
    guildError.value = ''
    try {
      let after = !older && historyInitialized ? historySyncCursor : null
      let before = older ? nextCursor : null
      let confirmedCursor = historySyncCursor
      // An empty completed history has no positive after cursor. If messages
      // appeared since then, walk all returned older pages to recover the gap.
      const catchUpFromEmpty = !older && historyInitialized && historySyncCursor == null
      do {
        const response = await api.get(`/api/guilds/${guildId}/messages`, {
          params: { limit: 50, ...(before ? { before } : after ? { after } : {}) },
        })
        if (request !== historyRequest || String(guild.value?.id) !== String(guildId)) return
        const page = response.data.data
        for (const item of page.messages ?? []) {
          receiveGuild(item, !older)
          if (!older && (confirmedCursor == null || BigInt(item.sequence) > BigInt(confirmedCursor))) {
            confirmedCursor = item.sequence
          }
        }
        if (!after) {
          nextCursor = page.nextCursor
          guildHasMore.value = page.hasMore
          historyInitialized = true
          if (catchUpFromEmpty && page.hasMore && page.nextCursor && page.nextCursor !== before) {
            before = page.nextCursor
            continue
          }
          break
        }
        // Catch up every missed page on reconnect, without overwriting the older-history cursor.
        after = page.hasMore && page.nextCursor !== after ? page.nextCursor : null
      } while (after || before)
      if (!older) historySyncCursor = confirmedCursor
    } catch (error) {
      if (request !== historyRequest) return
      guildError.value = translateServerMessage(error.response?.data?.message, t('world.couldNotLoadGuildChatHistoryPlease'))
      if (error.response?.status === 403) setGuild(null)
    } finally {
      if (request === historyRequest) guildLoading.value = false
    }
  }

  async function syncGuild() {
    if (getIsGuest()) return
    const request = ++guildRequest
    try {
      const response = await api.get('/api/guilds/me')
      if (request !== guildRequest) return
      setGuild(response.data.data)
      if (guild.value) await loadGuildHistory()
    } catch (error) {
      if (request === guildRequest) guildError.value = translateServerMessage(error.response?.data?.message, t('world.couldNotVerifyGuildDetailsPleaseTry'))
    }
  }

  function unbindSocket() {
    for (const [event, handler] of listeners) boundSocket?.off(event, handler)
    listeners = []
    boundSocket = null
    invalidateSocketWork()
  }

  function invalidateSocketWork() {
    invalidateGlobalJoin()
    socketEpoch++
    guildSending.value = false
    for (const state of Object.values(streams.value)) {
      state.sending = false
      if (isWindowed(state.channel)) { state.request++; state.loading = false }
    }
  }

  function bindSocket(socket, myUserId, isGuest = () => false) {
    getMyUserId = myUserId
    getIsGuest = isGuest
    if (boundSocket === socket) return
    unbindSocket()
    if (!socket) return
    boundSocket = socket
    const on = (event, handler) => { listeners.push([event, handler]); socket.on(event, handler) }
    on('social:chat', data => data.id ? receiveChat(data) : add(data.channel, data.nickname, data.message,
      String(data.userId) === String(getMyUserId()), data))
    on('plaza:chat', data => receiveChat(data, 'plaza'))
    on('room:chat', data => receiveChat(data, 'room'))
    on('guild:chat', data => receiveGuild(data))
    on('guild:error', data => {
      guildError.value = translateServerMessage(data.message, t('world.couldNotSendTheGuildMessage'))
      if (data.code === 'NOT_GUILD_MEMBER') { setGuild(null); syncGuild() }
    })
    on('guild:membership-changed', data => {
      if (data.removed && String(data.guildId) === String(guild.value?.id)) setGuild(null)
      syncGuild()
    })
    on('connect', syncAll)
    on('disconnect', invalidateSocketWork)
    on('whisper:receive', data => { receiveChat(data, 'whisper'); loadConversations() })
    on('whisper:sent', data => { receiveChat(data, 'whisper'); loadConversations() })
    on('whisper:error', data => add('system', t('world.notice'), translateServerMessage(data.reason, t('world.couldNotSendTheMessage')), false))
    if (socket.connected) syncAll()
  }

  async function sendGuild(socket, message, attachmentIds = []) {
    if (!guild.value) { guildError.value = t('world.joinAGuildBeforeSendingAMessage'); return false }
    if (guildSending.value) return false
    const guildId = String(guild.value.id)
    const epoch = socketEpoch
    const previous = guildPending.value
    const retry = previous?.guildId === guildId && previous.message === message
      && JSON.stringify(previous.attachmentIds ?? []) === JSON.stringify(attachmentIds)
    if (retry && previous.state === 'sent') { guildPending.value = null; return true }
    const clientMessageId = retry ? previous.clientMessageId : crypto.randomUUID()
    guildPending.value = { guildId, message, attachmentIds, clientMessageId, state: 'sending' }
    guildSending.value = true
    guildError.value = ''
    return new Promise(resolve => {
      socket.timeout(8000).emit('guild:chat', { guildId, message, attachmentIds, clientMessageId }, (error, response) => {
        if (epoch !== socketEpoch || String(guild.value?.id) !== guildId) { resolve(false); return }
        guildSending.value = false
        if (guildPending.value?.clientMessageId === clientMessageId && guildPending.value.state === 'sent') {
          guildPending.value = null
          resolve(true)
          return
        }
        if (error || !response?.success) {
          if (guildPending.value?.clientMessageId === clientMessageId) guildPending.value.state = 'uncertain'
          guildError.value = error
            ? t('world.sendConfirmationIsDelayedRetryTheSame')
            : translateServerMessage(response?.message, t('world.couldNotSendTheMessage'))
          resolve(false)
          return
        }
        receiveGuild(response.data)
        guildPending.value = null
        resolve(true)
      })
    })
  }

  async function send(socket, channel, text, attachmentIds = [], channelId = null) {
    const message = text.trim()
    if (getIsGuest() && (!['global', 'plaza'].includes(channel) || attachmentIds.length || /^\/msg(?:\s|$)/i.test(message))) return false
    if ((!message && !attachmentIds.length) || message.length > 500 || attachmentIds.length > 3) return false
    if (!socket?.connected) {
      const reason = t('world.disconnectedBeforeSendingPleaseReconnectAndSend')
      if (channel === 'guild') guildError.value = reason
      else add('system', t('world.notice'), reason)
      return false
    }
    const command = message.match(/^\/msg\s+(\S+)\s+(.+)$/i)
    if (command) {
      return sendGeneral(socket, 'whisper', command[2], attachmentIds, null, command[1])
    }
    if (message.startsWith('/msg')) { add('system', t('world.notice'), t('world.usageMsgNicknameMessage')); return false }
    if (channel === 'guild') return sendGuild(socket, message, attachmentIds)
    return sendGeneral(socket, channel, message, attachmentIds, channelId)
  }

  async function sendGeneral(socket, channel, message, attachmentIds, channelId, targetNickname = null) {
    const state = getStream(channel, channelId ?? targetNickname)
    if (channel === 'global' && (!state.spaceSession?.joinedAt || state.spaceSession.confirmedEpoch !== socketEpoch)) {
      state.error = t('world.waitForGlobalChatToConnectThen')
      return false
    }
    const sessionToken = isSpace(channel) ? state.spaceSession?.token : null
    if (isSpace(channel) && (!sessionToken || state.spaceSession.joinedAt === null)) return false
    if (state.sending) return false
    const epoch = socketEpoch
    const previous = state.pending
    const same = previous?.message === message && JSON.stringify(previous.attachmentIds) === JSON.stringify(attachmentIds)
    if (same && previous.state === 'sent') { state.pending = null; return true }
    const clientMessageId = same ? previous.clientMessageId : crypto.randomUUID()
    state.pending = { message, attachmentIds, clientMessageId, state: 'sending' }
    state.sending = true; state.error = ''
    const event = { guild: 'guild:chat', plaza: 'plaza:chat', room: 'room:chat', whisper: 'whisper:send' }[channel] ?? 'social:chat'
    const payload = { channel, message, clientMessageId, attachmentIds,
      ...(channel === 'plaza' ? { plazaId: channelId } : channel === 'room' ? { roomId: channelId }
        : channel === 'whisper' ? targetNickname ? { targetNickname } : { targetUserId: channelId } : {}) }
    return new Promise(resolve => {
      socket.timeout(8000).emit(event, payload, (error, response) => {
        if (epoch !== socketEpoch || (isSpace(channel) && state.spaceSession?.token !== sessionToken)) { resolve(false); return }
        state.sending = false
        if (state.pending?.state === 'sent') { state.pending = null; resolve(true); return }
        if (error || !response?.success) {
          state.pending.state = 'uncertain'
          state.error = error ? t('world.sendConfirmationIsDelayedRetryingWillNot')
            : translateServerMessage(response?.message, t('world.couldNotSend'))
          resolve(false); return
        }
        receiveChat(response.data, channel)
        state.pending = null
        resolve(true)
      })
    })
  }

  function reset() {
    unbindSocket()
    guildRequest++
    historyRequest++
    setGuild(null)
    messages.value = []
    guildMessages.value = []
    guildError.value = ''
    guildLoading.value = false
    guildSending.value = false
    guildPending.value = null
    streams.value = {}
    conversations.value = []
    conversationsRequest++
    conversationsLoading.value = false
    conversationsError.value = ''
  }

  return { messages, guild, guildMessages, guildLoading, guildError, guildHasMore, guildSending,
    guildPending, streams, conversations, conversationsLoading, conversationsError, getStream, receiveChat, loadHistory, loadConversations,
    beginSpaceSession, confirmSpaceSession, endSpaceSession, isSpaceMessageVisible,
    beginGlobalSession, endGlobalSession, isGlobalMessageVisible, syncGlobalSession,
    add, setGuild, syncGuild, loadGuildHistory, bindSocket, send, reset }
})
