const localization = require('./i18n-fixture.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const vue = require('vue')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const base = path.join(__dirname, '../src')
const tick = async () => { await new Promise(setImmediate); await vue.nextTick() }
function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) }
}
function loadStore(file, api, extra = {}) {
  const source = fs.readFileSync(path.join(base, file), 'utf8').replace(/^import .*$/gm, '').replace(/export const (\w+) =/, 'const $1 =')
  const name = source.match(/const (use\w+Store) =/)[1]
  const sandbox = { ...vue, ...localization, api, defineStore: (_, setup) => setup, console, setTimeout: () => 1, clearTimeout() {}, sessionStorage: storage(), ...extra }
  vm.runInNewContext(`${source}\nthis.store = ${name}()`, sandbox)
  return { store: sandbox.store, sandbox }
}
function socketMock() {
  const events = new Map(), sends = []
  return { connected: true, events, sends,
    on(event, fn) { if (!events.has(event)) events.set(event, new Set()); events.get(event).add(fn) },
    off(event, fn) { events.get(event)?.delete(fn) },
    emit(event, payload, callback) { sends.push({ event, payload, callback }) },
    timeout() { return this },
    deliver(event, payload) { for (const fn of events.get(event) ?? []) fn(payload) },
  }
}
function loadComponent(file, globals, exposed) {
  const source = fs.readFileSync(path.join(base, file), 'utf8')
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: file })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: file, id: file }).errors, [])
  const script = descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
  const life = {}, scope = vue.effectScope(), sandbox = {
    ...vue, ...localization, console, setTimeout, clearTimeout, confirm: () => true,
    onMounted: fn => life.mount = fn, onUnmounted: fn => life.unmount = fn, defineExpose: api => life.exposed = api,
    ...globals,
  }
  scope.run(() => vm.runInNewContext(script + `\nthis.view = {${exposed.join(',')}}`, sandbox))
  return { view: sandbox.view, life, dispose() { life.unmount?.(); scope.stop() } }
}
function roomHarness(metadata = { id: '10', plazaId: '1', ownerId: '2', isPrivate: false, title: '테스트방' }) {
  const socket = socketMock(), sessionStorage = storage(), history = [], joins = [], left = [], streams = new Map(), sessions = []
  class Voice { setVoiceEnabled() {} setMicMuted() {} setVolume() {} init() { return Promise.resolve() } connect() { return Promise.resolve() } disconnect() {} destroy() {} }
  const roomStore = vue.reactive({ currentRoom: metadata, async fetchRoom() { return metadata }, async joinRoom(id, password) { joins.push({ id, password }); sessionStorage.setItem(`roomAccess:${id}`, 'ticket'); return 'ticket' }, async leaveRoom() { left.push('REST') }, async deleteRoom() {} })
  const socketStore = vue.shallowReactive({ client: socket, connected: true, ensureConnected() {} })
  const userStore = vue.reactive({ user: { id: '1', nickname: '나' }, async fetchMe() { this.user = { id: '1', nickname: '나' } } })
  const chatStore = {
    getStream(channel, id) { const key = `${channel}:${id}`; if (!streams.has(key)) streams.set(key, vue.reactive({ messages: [], error: '', loading: false, sending: false, hasMore: false })); return streams.get(key) },
    beginSpaceSession(channel, id) { sessions.push(['begin', channel, id]); return 'visit-token' },
    confirmSpaceSession(channel, id, token, joinedAt) { sessions.push(['confirm', channel, id, token, joinedAt]); return token === 'visit-token' && !!joinedAt },
    endSpaceSession(channel, id, token) { sessions.push(['end', channel, id, token]) },
    async loadHistory(...args) { history.push(args) }, async send(...args) { return args },
  }
  const component = loadComponent('views/RoomView.vue', {
    useRoute: () => ({ params: { id: '10' } }), useRouter: () => ({ push() {} }),
    useUserStore: () => userStore, useRoomStore: () => roomStore,
    useSocketStore: () => socketStore, useChatStore: () => chatStore, useSettingsStore: () => ({ settings: {} }),
    sessionStorage, webrtcService: new Voice(),
  }, ['joined','joining','needsPassword','password','entryError','onlineUsers','joinCurrentRoom','sendMessage'])
  return { ...component, socket, socketStore, roomStore, userStore, sessionStorage, history, joins, left, sessions }
}

test('room join stores the grant without changing occupancy or the active room', async () => {
  const requests = [], cache = storage()
  const { store } = loadStore('stores/roomStore.js', { post: async (...args) => { requests.push(args); return { data: { data: { accessToken: 'signed' } } } } }, { sessionStorage: cache })
  store.currentRoom.value = { id: '99', currentUsers: 4 }
  assert.equal(await store.joinRoom('10', 'secret'), 'signed')
  assert.equal(cache.getItem('roomAccess:10'), 'signed')
  assert.equal(store.currentRoom.value.id, '99')
  assert.equal(store.currentRoom.value.currentUsers, 4)
  assert.equal(requests[0][1].password, 'secret')
})
test('room history waits for matching successful join ack; reconnect reuses ticket and cleanup leaves once', async () => {
  const h = roomHarness()
  h.life.mount(); await tick()
  assert.equal(h.joins.length, 1)
  assert.equal(h.history.length, 0)
  let pending = h.socket.sends.find(item => item.event === 'room:join')
  assert.equal(pending.payload.accessToken, 'ticket')
  h.socket.deliver('room:roster', { roomId: '10', users: [{ userId: '2', nickname: '친구' }] })
  pending.callback(null, { success: true, data: { roomId: '10', chatJoinedAt: '2026-09-21T10:00:00.000Z' } }); await tick()
  assert.equal(h.view.joined.value, true)
  assert.equal(h.history.length, 1)
  assert.equal(h.view.onlineUsers.value.get('2'), '친구')
  h.socket.deliver('room:event', { roomId: '99', type: 'user:left', userId: '2' })
  assert.equal(h.view.onlineUsers.value.get('2'), '친구')
  h.socketStore.connected = false; await tick()
  assert.equal(h.view.joined.value, false)
  h.socketStore.connected = true; await tick()
  assert.equal(h.joins.length, 1)
  pending = h.socket.sends.filter(item => item.event === 'room:join').at(-1)
  pending.callback(null, { success: true, data: { roomId: '10', chatJoinedAt: '2026-09-21T10:30:00.000Z' } }); await tick()
  assert.equal(h.history.length, 2)
  assert.equal(h.socket.events.get('room:event').size, 1)
  h.dispose()
  assert.equal(h.socket.events.get('room:event').size, 0)
  assert.equal(h.socket.sends.filter(item => item.event === 'room:leave').length, 1)
  assert.equal(h.left.length, 0)
  assert.equal(h.sessions.filter(call => call[0] === 'begin').length, 1, 'reconnection must keep the existing visit')
  assert.equal(h.sessions.filter(call => call[0] === 'confirm').length, 2)
  assert.equal(h.sessions.filter(call => call[0] === 'end').length, 1)
})
test('direct private room requests password before granting access and never reads denied history', async () => {
  const h = roomHarness({ id: '10', ownerId: '2', isPrivate: true })
  h.life.mount(); await tick()
  assert.equal(h.view.needsPassword.value, true)
  assert.equal(h.joins.length, 0)
  h.view.password.value = 'secret'
  const joining = h.view.joinCurrentRoom(true); await tick()
  assert.equal(h.joins[0].password, 'secret')
  h.socket.sends.find(item => item.event === 'room:join').callback(null, { success: false, message: '비밀번호를 다시 확인해 주세요.' })
  await joining
  assert.equal(h.history.length, 0)
  assert.equal(h.view.joined.value, false)
  assert.equal(h.sessionStorage.getItem('roomAccess:10'), null)
  assert.match(h.view.entryError.value, /비밀번호/)
  h.dispose()
})
test('late room ack after unmount cannot load history or revive room state', async () => {
  const h = roomHarness()
  h.life.mount(); await tick()
  const pending = h.socket.sends.find(item => item.event === 'room:join')
  h.dispose()
  pending.callback(null, { success: true, data: { roomId: '10', chatJoinedAt: '2026-09-21T10:00:00.000Z' } }); await tick()
  assert.equal(h.history.length, 0)
  assert.equal(h.view.joined.value, false)
})
test('direct private-room reload waits for profile so the owner bypasses password entry', async () => {
  const h = roomHarness({ id: '10', ownerId: '1', isPrivate: true })
  h.userStore.user = null
  h.life.mount(); await tick()
  assert.equal(h.view.needsPassword.value, false)
  assert.equal(h.joins.length, 1)
  const pending = h.socket.sends.find(item => item.event === 'room:join')
  pending.callback(null, { success: true, data: { roomId: '10', chatJoinedAt: '2026-09-21T10:00:00.000Z' } }); await tick()
  assert.equal(h.view.onlineUsers.value.has('undefined'), false)
  assert.equal(h.view.onlineUsers.value.get('1'), '나')
  h.dispose()
})
test('room refuses history when the join acknowledgement has no confirmed server time', async () => {
  const h = roomHarness()
  h.life.mount(); await tick()
  h.socket.sends.find(item => item.event === 'room:join').callback(null, { success: true, data: { roomId: '10' } })
  await tick()
  assert.equal(h.view.joined.value, false)
  assert.equal(h.history.length, 0)
  assert.match(h.view.entryError.value, /입장 시점/)
  h.dispose()
})
test('canonical whisper notifications dedupe IDs, support image-only messages and respect active thread', () => {
  const socket = socketMock()
  const { store } = loadStore('stores/friendStore.js', {})
  store.bindSocket(socket)
  const message = { id: 'id1', userId: '20', nickname: '새친구', message: '', attachments: [{ id: 'image' }] }
  socket.deliver('whisper:receive', message)
  socket.deliver('whisper:receive', message)
  assert.equal(store.unreadWhispers.value.get('20'), 1)
  assert.match(store.toasts.value[0].message, /새친구: 이미지/)
  store.openWhisper('20')
  socket.deliver('whisper:receive', { ...message, id: 'id2' })
  assert.equal(store.unreadWhispers.value.has('20'), false)
  store.closeWhisper()
  socket.deliver('whisper:receive', { ...message, id: 'id3' })
  assert.equal(store.unreadWhispers.value.get('20'), 1)
  assert.equal(store.whisperThreads, undefined)
  store.reset()
  assert.equal(store.toasts.value.length, 0)
  socket.deliver('whisper:receive', message)
  assert.equal(store.unreadWhispers.value.get('20'), 1)
})
test('nonfriend whispers restore history, late profile load corrects mine, hiding panel releases unread suppression', async () => {
  const history = [], sending = [], active = [], stream = vue.reactive({ messages: [{ id: 'saved', userId: '1', message: '예전 대화', mine: false }], loading: false })
  const userStore = vue.reactive({ user: null })
  const friendStore = { friends: [], unreadWhispers: new Map(), openWhisper: id => active.push(String(id)), closeWhisper: () => active.push(null) }
  const chatStore = { conversations: [{ peerId: '25', nickname: '예전 대화 상대' }], getStream: () => stream, async loadHistory(...args) { history.push(args) }, async loadConversations() {}, async send(...args) { sending.push(args); return true } }
  const h = loadComponent('components/social/FriendsPanel.vue', {
    useRoute: () => ({}), useRouter: () => ({}), useFriendStore: () => friendStore,
    useSocketStore: () => ({ connected: true, client: {} }), useRoomStore: () => ({}), useChatStore: () => chatStore,
    useUserStore: () => userStore,
  }, ['open','whisperTarget','thread','sendWhisper','closeWhisper'])
  h.life.exposed.openWhisperWith('25', '예전 대화 상대'); await tick()
  assert.equal(h.view.thread.value[0].id, 'saved')
  assert.equal(h.view.thread.value[0].mine, false)
  userStore.user = { id: '1' }
  assert.equal(h.view.thread.value[0].mine, true)
  assert.equal(history[0][0], 'whisper')
  assert.equal(history[0][1], '25')
  await h.view.sendWhisper('', ['image-id'])
  assert.equal(sending[0][1], 'whisper')
  assert.equal(sending[0][4], '25')
  h.view.open.value = false; await tick()
  assert.equal(active.at(-1), null)
  h.dispose()
})
