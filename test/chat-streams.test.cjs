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
  return { id: randomUUID(), sequence: String(sequence), channel: 'global', userId: '1', nickname: 'one', message: `hello ${sequence}`, timestamp: '2026-09-21T10:00:01.000Z', attachments: [], ...extra }
}
function joinSpace(chat, channel, id, joinedAt = '2026-09-21T10:00:00.000Z') {
  const token = chat.beginSpaceSession(channel, id)
  assert.equal(chat.confirmSpaceSession(channel, id, token, joinedAt), true)
  return token
}
class Socket extends EventEmitter {
  connected = false
  sent = []
  ack = null
  emit(event, body, callback) {
    if (event === 'global:join') { queueMicrotask(() => callback(null, { success: true, data: { chatJoinedAt: '2026-09-21T10:00:00.000Z' } })); return this }
    this.sent.push({ event, body }); this.ack = callback; return this
  }
  deliver(event, body) { return super.emit(event, body) }
  timeout() { return this }
}
const page = (messages, extra = {}) => ({ data: { data: { messages, hasMore: false, nextCursor: null, ...extra } } })

test('image-only message survives timeout retry with one stable UUID and one history entry', async () => {
  const chat = store(), socket = new Socket(), imageId = randomUUID()
  chat.bindSocket(socket, () => 1); socket.connected = true
  chat.beginGlobalSession(); await chat.syncGlobalSession()
  const first = chat.send(socket, 'global', '', [imageId])
  const id = socket.sent[0].body.clientMessageId
  assert.deepEqual(socket.sent[0].body.attachmentIds, [imageId])
  socket.ack(new Error('timeout')); assert.equal(await first, false)
  const second = chat.send(socket, 'global', '', [imageId])
  assert.equal(socket.sent[1].body.clientMessageId, id)
  const message = dto(1, { id, message: '', attachments: [{ id: imageId }] })
  socket.deliver('social:chat', message)
  socket.ack(null, { success: true, data: message })
  assert.equal(await second, true)
  assert.equal(chat.getStream('global').messages.length, 1)
  assert.equal(chat.getStream('global').messages[0].attachments[0].id, imageId)
})

test('channels and different private conversation peers never mix their histories', async () => {
  const chat = store(), socket = new Socket()
  chat.bindSocket(socket, () => 1)
  socket.connected = true; chat.beginGlobalSession(); await chat.syncGlobalSession()
  joinSpace(chat, 'plaza', '10'); joinSpace(chat, 'room', '10')
  socket.deliver('social:chat', dto(1))
  socket.deliver('social:chat', dto(2, { channel: 'friends' }))
  socket.deliver('plaza:chat', dto(3, { channelId: '10' }))
  socket.deliver('room:chat', dto(4, { channelId: '10' }))
  socket.deliver('whisper:receive', dto(5, { userId: '2', targetUserId: '1' }))
  socket.deliver('whisper:sent', dto(6, { targetUserId: '3' }))
  for (const [channel, id, sequence] of [['global', null, '1'], ['friends', null, '2'], ['plaza', '10', '3'], ['room', '10', '4'], ['whisper', '2', '5'], ['whisper', '3', '6']]) {
    assert.deepEqual(chat.getStream(channel, id).messages.map(m => m.sequence), [sequence])
  }
})

test('friend history retains paging and live sequence ahead of history cannot skip disconnected pages', async () => {
  const requested = [], messages = Array.from({ length: 5 }, (_, index) => dto(index + 1, { channel: 'friends' }))
  const chat = store({ get: async (_url, { params }) => {
    requested.push(params)
    if (params.before) return page([messages[0]])
    if (params.after === '2') return page([messages[2], messages[3]], { hasMore: true, nextCursor: '4' })
    if (params.after === '4') return page([messages[4]])
    return page([messages[1]], { hasMore: true, nextCursor: '2' })
  } })
  await chat.loadHistory('friends')
  chat.receiveChat(messages[4])
  await chat.loadHistory('friends')
  await chat.loadHistory('friends', null, true)
  assert.deepEqual(chat.getStream('friends').messages.map(m => m.sequence), ['1', '2', '3', '4', '5'])
  assert.equal(requested[1].after, '2')
  assert.equal(requested[3].before, '2')
})

test('logout discards both delayed private history and conversation-list responses', async () => {
  let historyDone, peersDone
  const chat = store({ get: url => new Promise(resolve => { if (url.endsWith('conversations')) peersDone = resolve; else historyDone = resolve }) })
  const history = chat.loadHistory('whisper', '2'), peers = chat.loadConversations()
  chat.reset()
  historyDone(page([dto(1, { channel: 'whisper', userId: '2', targetUserId: '1' })]))
  peersDone({ data: { data: [{ peerId: '2', nickname: 'private' }] } })
  await Promise.all([history, peers])
  assert.deepEqual(Object.keys(chat.streams), [])
  assert.deepEqual(chat.conversations, [])
  assert.equal(chat.conversationsLoading, false)
})

test('whisper history uses server peer scope before the signed-in profile has loaded', async () => {
  const chat = store({ get: async () => page([dto(1, { channel: 'whisper', channelId: '2', targetUserId: '2' })]) })
  chat.bindSocket(new Socket(), () => null)
  await chat.loadHistory('whisper', '2')
  assert.equal(chat.getStream('whisper', '2').messages.length, 1)
  assert.equal(chat.streams['whisper:1'], undefined)
})

test('replacement socket permits retry while old acknowledgement cannot mutate new session', async () => {
  const chat = store(), firstSocket = new Socket(), nextSocket = new Socket()
  chat.bindSocket(firstSocket, () => 1); firstSocket.connected = true
  joinSpace(chat, 'room', '5')
  const first = chat.send(firstSocket, 'room', 'retry', [], '5')
  const id = firstSocket.sent[0].body.clientMessageId
  chat.bindSocket(nextSocket, () => 1); nextSocket.connected = true
  firstSocket.ack(null, { success: true, data: dto(1, { id, channelId: '5' }) })
  assert.equal(await first, false)
  assert.equal(chat.getStream('room', '5').messages.length, 0)
  const retry = chat.send(nextSocket, 'room', 'retry', [], '5')
  assert.equal(nextSocket.sent[0].body.clientMessageId, id)
  nextSocket.ack(null, { success: true, data: dto(1, { id, channelId: '5' }) })
  assert.equal(await retry, true)
})

test('revoked room access clears cached history and displays the authorization error', async () => {
  let allowed = false
  const chat = store({ get: async (_url, { params }) => {
    if (!allowed) throw { response: { status: 403, data: { message: '입장 후 확인해 주세요.' } } }
    assert.equal(params.after, undefined, 're-entry must reload the history cleared after denial')
    return page([dto(1, { channel: 'room', channelId: '5' })])
  } })
  joinSpace(chat, 'room', '5')
  chat.receiveChat(dto(1, { channel: 'room', channelId: '5' }))
  Object.assign(chat.getStream('room', '5'), { initialized: true, syncCursor: '1', nextCursor: '1', hasMore: true })
  await chat.loadHistory('room', '5')
  assert.equal(chat.getStream('room', '5').messages.length, 0)
  assert.match(chat.getStream('room', '5').error, /입장/)
  allowed = true
  await chat.loadHistory('room', '5')
  assert.equal(chat.getStream('room', '5').messages.length, 1)
})

test('space entry buffers live messages until server confirmation, rejects old or invalid times and does not read before joining', async () => {
  const requests = [], chat = store({ get: async (...args) => { requests.push(args); return page([]) } })
  chat.receiveChat(dto(1, { channel: 'plaza', channelId: '10' }))
  assert.equal(chat.getStream('plaza', '10').messages.length, 0)
  const token = chat.beginSpaceSession('plaza', '10')
  await chat.loadHistory('plaza', '10')
  assert.equal(requests.length, 0)
  chat.receiveChat(dto(2, { channel: 'plaza', channelId: '10', timestamp: '2026-09-21T09:59:59.999Z' }))
  const fresh = dto(3, { channel: 'plaza', channelId: '10' })
  chat.receiveChat(fresh)
  chat.receiveChat(dto(4, { channel: 'plaza', channelId: '10', timestamp: 'not-a-date' }))
  assert.equal(chat.getStream('plaza', '10').messages.length, 0)
  assert.equal(chat.isSpaceMessageVisible('plaza', '10', fresh), false)
  assert.equal(chat.confirmSpaceSession('plaza', '10', token, '2026-02-30T10:00:00.000Z'), false)
  assert.equal(chat.confirmSpaceSession('plaza', '10', token, '2026-09-21T10:00:00.000Z'), true)
  assert.deepEqual(chat.getStream('plaza', '10').messages.map(m => m.sequence), ['3'])
  assert.equal(chat.isSpaceMessageVisible('plaza', '10', fresh), true)
  assert.equal(chat.isSpaceMessageVisible('room', '10', fresh), false)
})

test('space window caps pending, live, and history at 100 without older pagination or changing database records', async () => {
  const requests = [], persisted = Array.from({ length: 160 }, (_, index) => dto(index + 1, { channel: 'room', channelId: '5' }))
  const chat = store({ get: async (_url, { params }) => { requests.push(params); return page(persisted.slice(-100), { hasMore: true, nextCursor: '61' }) } })
  const token = chat.beginSpaceSession('room', '5')
  for (const message of persisted) chat.receiveChat(message)
  const state = chat.getStream('room', '5')
  assert.equal(state.spaceSession.buffer.length, 100)
  assert.equal(state.messages.length, 0)
  chat.confirmSpaceSession('room', '5', token, '2026-09-21T10:00:00.000Z')
  await chat.loadHistory('room', '5')
  chat.receiveChat(dto(161, { channel: 'room', channelId: '5' }))
  // A delayed old event and an older-history request must not restore the trimmed first message.
  chat.receiveChat(persisted[0])
  await chat.loadHistory('room', '5', true)
  assert.equal(requests.length, 1)
  assert.deepEqual(requests[0], { channel: 'room', channelId: '5', limit: 100 })
  assert.equal(state.messages.length, 100)
  assert.equal(state.messages[0].sequence, '62')
  assert.equal(state.messages.at(-1).sequence, '161')
  assert.equal(state.hasMore, false)
  assert.equal(state.nextCursor, null)
  assert.equal(persisted.length, 160)
})

test('same-visit reconnect preserves initial cutoff and restores only recent 100 in one request', async () => {
  const history = [dto(1, { channel: 'plaza', channelId: '10', timestamp: '2026-09-21T09:59:00.000Z' }),
    dto(2, { channel: 'plaza', channelId: '10', timestamp: '2026-09-21T10:00:10.000Z' })]
  const requests = [], chat = store({ get: async (_url, { params }) => {
    requests.push(params)
    return page(history)
  } })
  const token = joinSpace(chat, 'plaza', '10'), socket = new Socket()
  chat.bindSocket(socket, () => 1)
  await chat.loadHistory('plaza', '10')
  assert.equal(chat.confirmSpaceSession('plaza', '10', token, '2026-09-21T10:30:00.000Z'), true)
  await chat.loadHistory('plaza', '10')
  assert.equal(chat.getStream('plaza', '10').spaceSession.joinedAt, '2026-09-21T10:00:00.000Z')
  assert.deepEqual(chat.getStream('plaza', '10').messages.map(m => m.sequence), ['2'])
  assert.equal(requests.length, 2)
  assert.equal(requests[1].after, undefined)
  assert.equal(requests[1].before, undefined)
})

test('leaving and revisiting invalidates old history, cleanup and join confirmation while rejecting late old live messages', async () => {
  let resolveHistory
  const chat = store({ get: () => new Promise(resolve => { resolveHistory = resolve }) })
  const firstToken = joinSpace(chat, 'room', '5')
  const history = chat.loadHistory('room', '5')
  assert.equal(chat.endSpaceSession('room', '5', firstToken), true)
  chat.receiveChat(dto(1, { channel: 'room', channelId: '5' }))
  assert.equal(chat.getStream('room', '5').messages.length, 0)
  const secondToken = joinSpace(chat, 'room', '5', '2026-09-21T11:00:00.000Z')
  assert.notEqual(secondToken, firstToken)
  assert.equal(chat.endSpaceSession('room', '5', firstToken), false)
  assert.equal(chat.confirmSpaceSession('room', '5', firstToken, '2026-09-21T10:00:00.000Z'), false)
  resolveHistory(page([dto(2, { channel: 'room', channelId: '5', timestamp: '2026-09-21T11:00:01.000Z' })]))
  await history
  chat.receiveChat(dto(3, { channel: 'room', channelId: '5' }))
  assert.equal(chat.getStream('room', '5').messages.length, 0)
  chat.receiveChat(dto(4, { channel: 'room', channelId: '5', timestamp: '2026-09-21T11:00:01.000Z' }))
  assert.deepEqual(chat.getStream('room', '5').messages.map(m => m.sequence), ['4'])
})

test('a late send acknowledgement from a previous visit cannot revive messages or clear a new pending send', async () => {
  const chat = store(), socket = new Socket()
  chat.bindSocket(socket, () => 1); socket.connected = true
  const token = joinSpace(chat, 'room', '5')
  const sending = chat.send(socket, 'room', 'old', [], '5'), oldAck = socket.ack
  chat.endSpaceSession('room', '5', token)
  joinSpace(chat, 'room', '5', '2026-09-21T11:00:00.000Z')
  const fresh = chat.send(socket, 'room', 'new', [], '5'), newAck = socket.ack
  oldAck(null, { success: true, data: dto(1, { channelId: '5' }) })
  assert.equal(await sending, false)
  assert.equal(chat.getStream('room', '5').sending, true)
  assert.equal(chat.getStream('room', '5').pending.message, 'new')
  newAck(null, { success: true, data: dto(2, { channelId: '5', timestamp: '2026-09-21T11:00:01.000Z' }) })
  assert.equal(await fresh, true)
  assert.deepEqual(chat.getStream('room', '5').messages.map(m => m.sequence), ['2'])
})

test('newer space history beats delayed older response and ended-session errors cannot change next visit', async () => {
  const reads = [], chat = store({ get: () => new Promise((resolve, reject) => reads.push({ resolve, reject })) })
  const token = joinSpace(chat, 'plaza', '10')
  const oldRead = chat.loadHistory('plaza', '10'), newRead = chat.loadHistory('plaza', '10')
  reads[1].resolve(page([dto(2, { channel: 'plaza', channelId: '10' })])); await newRead
  reads[0].resolve(page([dto(1, { channel: 'plaza', channelId: '10' })])); await oldRead
  assert.deepEqual(chat.getStream('plaza', '10').messages.map(m => m.sequence), ['2'])
  const denied = chat.loadHistory('plaza', '10')
  chat.endSpaceSession('plaza', '10', token)
  joinSpace(chat, 'plaza', '10', '2026-09-21T11:00:00.000Z')
  reads[2].reject({ response: { status: 403, data: { message: 'old denied' } } }); await denied
  assert.equal(chat.getStream('plaza', '10').error, '')
})

test('trimmed space messages remain hidden after authorization retry and cannot replay a bubble', async () => {
  let denied = true
  const persisted = Array.from({ length: 101 }, (_, index) => dto(index + 1, { channel: 'room', channelId: '5' }))
  const chat = store({ get: async () => {
    if (denied) throw { response: { status: 403, data: { message: '입장 확인 필요' } } }
    return page(persisted.slice(0, 100))
  } })
  joinSpace(chat, 'room', '5')
  for (const message of persisted) chat.receiveChat(message)
  const state = chat.getStream('room', '5')
  assert.equal(state.spaceSession.trimmedThrough, '1')
  assert.equal(chat.messages.some(message => message.id === persisted[0].id), false)
  assert.equal(chat.isSpaceMessageVisible('room', '5', persisted[0]), false)
  await chat.loadHistory('room', '5')
  assert.equal(state.messages.length, 0)
  denied = false
  await chat.loadHistory('room', '5')
  assert.equal(state.messages.some(message => message.id === persisted[0].id), false)
  assert.equal(state.messages[0].sequence, '2')
  assert.equal(state.spaceSession.trimmedThrough, '1')
  assert.equal(chat.isSpaceMessageVisible('room', '5', persisted[0]), false)
})
