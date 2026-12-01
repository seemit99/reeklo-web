const localization = require('./i18n-fixture.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { randomUUID } = require('node:crypto')
const { ref } = require('vue')
const { defineStore, createPinia, setActivePinia } = require('pinia')

function store(api = { get: async () => ({ data: { data: null } }) }) {
  setActivePinia(createPinia())
  const source = fs.readFileSync(path.join(__dirname, '../src/stores/chatStore.js'), 'utf8')
    .replace(/^import .+\r?\n/gm, '').replace('export const useChatStore', 'const useChatStore')
  return new Function('defineStore', 'ref', 'api', 't', 'translateServerMessage', `${source}\nreturn useChatStore()`)(defineStore, ref, api, localization.t, localization.translateServerMessage)
}
function dto(sequence, extra = {}) {
  return { id: randomUUID(), sequence: String(sequence), guildId: '7', userId: '1', nickname: 'one', message: `hello ${sequence}`, timestamp: '2026-09-21T01:02:03.000Z', ...extra }
}
class Socket extends EventEmitter {
  connected = false
  sent = []
  ack = null
  emit(event, body, callback) { this.sent.push({ event, body }); this.ack = callback; return this }
  deliver(event, body) { return super.emit(event, body) }
  timeout() { return this }
}
const flush = () => new Promise(resolve => setImmediate(resolve))

test('two views share one guild message, deduping broadcast and ack', async () => {
  const chat = store()
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  socket.connected = true
  const pending = chat.send(socket, 'guild', 'hello')
  const payload = dto(1, { id: socket.sent[0].body.clientMessageId, message: 'hello' })
  socket.deliver('guild:chat', payload)
  socket.ack(null, { success: true, data: payload })
  assert.equal(await pending, true)
  assert.equal(chat.guildMessages.length, 1)
  assert.equal(chat.messages.length, 1)
  assert.equal(chat.messages[0].mine, true)
})

test('disconnected send preserves caller draft and never queues a network emission', async () => {
  const chat = store()
  chat.setGuild({ id: 7 })
  const socket = new Socket()
  assert.equal(await chat.send(socket, 'guild', 'unsent'), false)
  assert.equal(socket.sent.length, 0)
  assert.match(chat.guildError, /연결/)
})

test('an acknowledgement timeout retries the same UUID and cannot duplicate delivery', async () => {
  const chat = store()
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  socket.connected = true
  const first = chat.send(socket, 'guild', 'retry me')
  const firstId = socket.sent[0].body.clientMessageId
  socket.ack(new Error('timeout'))
  assert.equal(await first, false)
  const second = chat.send(socket, 'guild', 'retry me')
  assert.equal(socket.sent[1].body.clientMessageId, firstId)
  const payload = dto(1, { id: firstId, message: 'retry me' })
  socket.ack(null, { success: true, data: payload })
  socket.deliver('guild:chat', payload)
  assert.equal(await second, true)
  assert.equal(chat.guildMessages.length, 1)
})

test('a late broadcast confirms a timed-out send before another send attempt', async () => {
  const chat = store()
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  socket.connected = true
  const first = chat.send(socket, 'guild', 'late')
  socket.ack(new Error('timeout'))
  await first
  socket.deliver('guild:chat', dto(1, { id: socket.sent[0].body.clientMessageId, message: 'late' }))
  assert.equal(await chat.send(socket, 'guild', 'late'), true)
  assert.equal(socket.sent.length, 1)
})

test('reset and socket replacement remove listeners; other chat channels remain usable', async () => {
  const chat = store()
  const oldSocket = new Socket(), newSocket = new Socket()
  chat.bindSocket(oldSocket, () => 1)
  chat.bindSocket(newSocket, () => 1)
  assert.equal(oldSocket.listenerCount('guild:chat'), 0)
  assert.equal(newSocket.listenerCount('guild:chat'), 1)
  newSocket.deliver('social:chat', { channel: 'friends', nickname: 'two', userId: 2, message: 'friend' })
  newSocket.deliver('whisper:receive', { id: randomUUID(), sequence: '1', fromUserId: '2', fromNickname: 'two', targetUserId: '1', message: 'private' })
  assert.deepEqual(chat.messages.map(item => item.channel), ['friends', 'whisper'])
  chat.reset()
  assert.equal(newSocket.listenerCount('guild:chat'), 0)
  assert.equal(newSocket.listenerCount('connect'), 0)
  assert.equal(chat.messages.length, 0)
})

test('history and live overlap merge in sequence order, with correct older cursor', async () => {
  const first = dto(1), second = dto(2), third = dto(3)
  const requests = []
  const chat = store({ get: async (url, options) => {
    requests.push(options.params)
    return { data: { data: options.params.before
      ? { messages: [first], hasMore: false, nextCursor: null }
      : { messages: [second, third], hasMore: true, nextCursor: '2' } } }
  } })
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  socket.deliver('guild:chat', third)
  await chat.loadGuildHistory()
  await chat.loadGuildHistory(true)
  assert.deepEqual(chat.guildMessages.map(item => item.sequence), ['1', '2', '3'])
  assert.equal(chat.guildHasMore, false)
  assert.equal(requests[0].after, undefined, 'live event cannot bypass initial history')
  assert.equal(requests[1].before, '2')
})

test('reconnect catches up multiple forward pages while retaining the older history cursor', async () => {
  const requested = []
  const chat = store({ get: async (url, { params }) => {
    requested.push(params)
    let result
    if (params.after === '2') result = { messages: [dto(3), dto(4)], hasMore: true, nextCursor: '4' }
    else if (params.after === '4') result = { messages: [dto(5)], hasMore: false, nextCursor: null }
    else if (params.before) result = { messages: [dto(1)], hasMore: false, nextCursor: null }
    else result = { messages: [dto(2)], hasMore: true, nextCursor: '2' }
    return { data: { data: result } }
  } })
  chat.setGuild({ id: 7 })
  await chat.loadGuildHistory()
  await chat.loadGuildHistory()
  await chat.loadGuildHistory(true)
  assert.deepEqual(chat.guildMessages.map(item => item.sequence), ['1', '2', '3', '4', '5'])
  assert.equal(requested[3].before, '2')
})

test('kick immediately clears old messages and discards an in-flight history response', async () => {
  let completeHistory
  const chat = store({ get: async url => {
    if (url.endsWith('/me')) return { data: { data: null } }
    return new Promise(resolve => { completeHistory = resolve })
  } })
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  socket.deliver('guild:chat', dto(1))
  const history = chat.loadGuildHistory()
  socket.deliver('guild:membership-changed', { guildId: '7', removed: true })
  assert.equal(chat.guild, null)
  assert.equal(chat.guildMessages.length, 0)
  completeHistory({ data: { data: { messages: [dto(2)], hasMore: false } } })
  await history
  await flush()
  assert.equal(chat.guildMessages.length, 0)
  assert.equal(chat.messages.length, 0)
})

test('late ack from replaced socket cannot populate new session history', async () => {
  const chat = store()
  const oldSocket = new Socket(), nextSocket = new Socket()
  chat.bindSocket(oldSocket, () => 1)
  chat.setGuild({ id: 7 })
  oldSocket.connected = true
  const first = chat.send(oldSocket, 'guild', 'old session')
  chat.bindSocket(nextSocket, () => 2)
  oldSocket.ack(null, { success: true, data: dto(1, { id: oldSocket.sent[0].body.clientMessageId }) })
  assert.equal(await first, false)
  assert.equal(chat.guildMessages.length, 0)
})

test('live message arriving during reconnect membership lookup cannot skip the missing history gap', async () => {
  const hundred = dto(100)
  const backlog = Array.from({ length: 10 }, (_, index) => dto(101 + index))
  const requests = []
  let completeMembership
  let initial = true
  const chat = store({ get: async (url, options) => {
    if (url.endsWith('/me')) return new Promise(resolve => { completeMembership = resolve })
    requests.push(options.params)
    if (initial) {
      initial = false
      return { data: { data: { messages: [hundred], hasMore: true, nextCursor: '100' } } }
    }
    const messages = backlog.filter(item => BigInt(item.sequence) > BigInt(options.params.after))
    return { data: { data: { messages, hasMore: false, nextCursor: null } } }
  } })
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  await chat.loadGuildHistory()
  const reconnect = chat.syncGuild()
  socket.deliver('guild:chat', backlog.at(-1))
  assert.deepEqual(chat.guildMessages.map(item => item.sequence), ['100', '110'])
  completeMembership({ data: { data: { id: 7 } } })
  await reconnect
  assert.equal(requests[1].after, '100')
  assert.deepEqual(chat.guildMessages.map(item => Number(item.sequence)), Array.from({ length: 11 }, (_, index) => 100 + index))
  assert.equal(chat.guildHasMore, true, 'catchup preserves the existing older-history cursor')
  await chat.loadGuildHistory()
  assert.equal(requests[2].after, '110', 'only completed history advances the sync cursor')
})

test('empty initial history catches up all new pages even when the latest message arrived live', async () => {
  const backlog = Array.from({ length: 110 }, (_, index) => dto(index + 1))
  const requests = []
  let initial = true
  const chat = store({ get: async (url, { params }) => {
    requests.push(params)
    if (initial) {
      initial = false
      return { data: { data: { messages: [], hasMore: false, nextCursor: null } } }
    }
    const eligible = backlog.filter(item => !params.before || BigInt(item.sequence) < BigInt(params.before))
    const messages = eligible.slice(-50)
    const hasMore = eligible.length > 50
    return { data: { data: { messages, hasMore, nextCursor: hasMore ? messages[0].sequence : null } } }
  } })
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  await chat.loadGuildHistory()
  socket.deliver('guild:chat', backlog.at(-1))
  await chat.loadGuildHistory()
  assert.equal(requests[1].after, undefined)
  assert.equal(requests[2].before, '61')
  assert.equal(requests[3].before, '11')
  assert.deepEqual(chat.guildMessages.map(item => Number(item.sequence)), Array.from({ length: 110 }, (_, index) => index + 1))
  assert.equal(chat.guildHasMore, false)
})

test('a failed catchup page does not advance the confirmed cursor to partial or live messages', async () => {
  const first = dto(100), middle = dto(150), last = dto(200)
  const requests = []
  let failLastPage = true
  const chat = store({ get: async (url, { params }) => {
    requests.push(params)
    if (!params.after) return { data: { data: { messages: [first], hasMore: false, nextCursor: null } } }
    if (params.after === '100') return { data: { data: { messages: [middle], hasMore: true, nextCursor: '150' } } }
    if (failLastPage) throw new Error('offline')
    return { data: { data: { messages: [last], hasMore: false, nextCursor: null } } }
  } })
  const socket = new Socket()
  chat.bindSocket(socket, () => 1)
  chat.setGuild({ id: 7 })
  await chat.loadGuildHistory()
  await chat.loadGuildHistory()
  socket.deliver('guild:chat', last)
  failLastPage = false
  await chat.loadGuildHistory()
  assert.equal(requests[3].after, '100')
  assert.equal(requests[4].after, '150')
  assert.deepEqual(chat.guildMessages.map(item => item.sequence), ['100', '150', '200'])
})
