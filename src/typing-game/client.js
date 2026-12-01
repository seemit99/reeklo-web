const SESSION_KEY = 'reeklo:typing-game:session:v1'

function failure(code, message) { return Object.assign(new Error(message), { code }) }

export function createGameClient({ socket, storage, inviteCode = '', onState, onStatus, onSession, onNotice, now = Date.now }) {
  let session = null, state = null, epoch = 0, disposed = false, stopped = false, ready = false
  const pending = new Set()
  try {
    const saved = JSON.parse(storage.getItem(SESSION_KEY) || 'null')
    if (saved && /^\d{6}$/.test(saved.roomCode) && typeof saved.playerId === 'string' && typeof saved.token === 'string'
      && (!inviteCode || inviteCode === saved.roomCode)) session = saved
  } catch { /* Storage can be unavailable in private browsing. */ }

  function saveSession(next) {
    session = next
    try { if (next) storage.setItem(SESSION_KEY, JSON.stringify(next)); else storage.removeItem(SESSION_KEY) } catch {}
    onSession?.(next ? { roomCode: next.roomCode, playerId: next.playerId } : null)
  }
  function resetRoom() { state = null; saveSession(null); onState?.(null, 0) }
  function invalidate() {
    epoch++
    for (const cancel of [...pending]) cancel()
  }
  function acceptState(next) {
    if (!session || next?.roomCode !== session.roomCode || !Number.isFinite(next.serverNow)) return
    if (state && (Number.isFinite(next.revision) && Number.isFinite(state.revision)
      ? next.revision < state.revision : next.serverNow < state.serverNow)) return
    state = next
    onState?.(next, next.serverNow - now())
  }
  function request(event, payload) {
    if (disposed || stopped || !socket.connected) return Promise.reject(failure('OFFLINE', '서버에 다시 연결한 뒤 시도해 주세요.'))
    const requestEpoch = epoch
    return new Promise((resolve, reject) => {
      let done = false, timer
      const finish = (error, response) => {
        if (done) return
        done = true; clearTimeout(timer); pending.delete(cancel)
        if (error) reject(error); else resolve(response)
      }
      const cancel = () => finish(failure('CONNECTION_CHANGED', '연결이 바뀌었어요. 방 상태를 다시 확인하고 있습니다.'))
      pending.add(cancel)
      timer = setTimeout(() => finish(failure('TIMEOUT', '서버 응답을 확인하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.')), 7000)
      socket.emit(event, payload, response => {
        if (requestEpoch !== epoch || disposed || !socket.connected) { cancel(); return }
        if (!response?.ok) {
          finish(failure(response?.error?.code || 'FAILED', response?.error?.message || '요청을 처리하지 못했어요. 다시 시도해 주세요.'))
        } else finish(null, response)
      })
    })
  }
  async function connected() {
    if (disposed || stopped) return
    ready = false; invalidate()
    if (!session) { ready = true; onStatus?.('online'); return }
    const reconnectEpoch = epoch
    onStatus?.('resuming')
    try {
      const response = await request('resume', { code: session.roomCode, playerId: session.playerId, token: session.token })
      if (reconnectEpoch !== epoch) return
      if (response.session) saveSession(response.session)
      acceptState(response.state); ready = true; onStatus?.('online')
    } catch (error) {
      if (reconnectEpoch !== epoch || disposed) return
      if (['ROOM_NOT_FOUND', 'INVALID_SESSION'].includes(error.code)) resetRoom()
      ready = !session; onStatus?.(session ? 'resume-failed' : 'online'); onNotice?.(error.message, error.code)
    }
  }
  function disconnected(reason) { if (disposed || stopped) return; ready = false; invalidate(); onStatus?.(reason === 'io server disconnect' ? 'offline' : 'reconnecting') }
  function connectionError() { if (!disposed && !stopped) { ready = false; onStatus?.('offline') } }
  function receive(next) { if (!disposed && !stopped) acceptState(next) }
  function closed(data) {
    invalidate(); resetRoom(); ready = !!socket.connected
    onStatus?.(ready ? 'online' : 'reconnecting')
    onNotice?.(data?.reason === 'ROOM_EXPIRED'
      ? '한동안 활동이 없어 방이 종료됐어요. 새 방을 만들어 주세요.'
      : '방이 종료되었습니다. 새 방을 만들거나 다른 방에 참가해 주세요.', data?.reason === 'ROOM_EXPIRED' ? 'ROOM_EXPIRED' : 'ROOM_CLOSED')
  }
  function replaced() {
    stopped = true; ready = false; invalidate(); resetRoom(); socket.disconnect()
    onStatus?.('replaced'); onNotice?.('다른 창에서 이 참가자로 연결했어요. 이 창에서는 새로 입장해 주세요.', 'SESSION_REPLACED')
  }
  const handlers = { connect: connected, disconnect: disconnected, connect_error: connectionError, state: receive, 'room:closed': closed, 'session:replaced': replaced }
  for (const [event, handler] of Object.entries(handlers)) socket.on(event, handler)
  if (session) onSession?.({ roomCode: session.roomCode, playerId: session.playerId })

  return {
    connect() { stopped = false; onStatus?.('connecting'); if (socket.connected) connected(); else socket.connect() },
    retry() { if (disposed) return; stopped = false; if (socket.connected) return connected(); onStatus?.('connecting'); socket.connect() },
    async enter(event, payload) {
      if (!ready) throw failure('NOT_READY', '서버 연결을 기다려 주세요.')
      const enterEpoch = epoch
      let response
      try {
        response = await request(event, payload)
        if (!response.session || !response.state) throw failure('INVALID_RESPONSE', '입장 정보를 확인하지 못했어요. 다시 시도해 주세요.')
      }
      catch (error) {
        // A lost entry ACK can leave a server-side player with no resume token in
        // this tab. Drop that binding before allowing another entry attempt.
        if (enterEpoch === epoch && !session && ['TIMEOUT', 'INVALID_RESPONSE', 'ALREADY_IN_ROOM'].includes(error.code)) {
          ready = false; invalidate(); socket.disconnect(); socket.connect()
          throw Object.assign(failure(error.code, '입장 확인이 늦어 연결을 새로 시작했어요. 같은 닉네임으로 참가가 안 되면 30초 뒤 다시 시도해 주세요.'), { displayCode: 'ENTRY_RETRY' })
        }
        throw error
      }
      if (enterEpoch !== epoch || disposed) throw failure('CONNECTION_CHANGED', '연결이 바뀌었어요. 다시 입장해 주세요.')
      saveSession(response.session); state = null; acceptState(response.state)
      return response
    },
    async action(event, payload = {}) {
      if (!ready || !session) throw failure('NOT_READY', '방에 다시 연결한 뒤 시도해 주세요.')
      const actionEpoch = epoch
      const response = await request(event, payload)
      if (actionEpoch !== epoch || disposed) throw failure('CONNECTION_CHANGED', '연결이 바뀌었어요. 방 상태를 다시 확인해 주세요.')
      if (response.state) acceptState(response.state)
      return response
    },
    async leave() {
      try { if (socket.connected && ready && session) await request('leave', {}) }
      finally { invalidate(); resetRoom(); ready = false; socket.disconnect(); if (!disposed) socket.connect() }
    },
    destroy() { disposed = true; ready = false; invalidate(); for (const [event, handler] of Object.entries(handlers)) socket.off(event, handler); socket.disconnect() },
  }
}
