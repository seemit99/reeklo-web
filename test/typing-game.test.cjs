const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const vue = require('vue')
const { createI18n } = require('vue-i18n')
const translations = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/i18n/messages/extras.js'), 'utf8').replace(/^export default /, ''))
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const read = file => fs.readFileSync(path.join(__dirname, '../src/typing-game', file), 'utf8')
function moduleSource(file, names, globals = {}) {
  const sandbox = { console, setTimeout, clearTimeout, ...globals }
  vm.runInNewContext(read(file).replace(/^export /gm, '') + '\nthis.api={' + names.join(',') + '}', sandbox)
  return sandbox.api
}
const rules = moduleSource('gameRules.js', ['roomCode', 'canClaim', 'rankedPlayers', 'remainingSeconds', 'moveCellFocus', 'createImeGuard'])
const { createGameClient } = moduleSource('client.js', ['createGameClient'])
const plain = value => JSON.parse(JSON.stringify(value))
const tick = () => new Promise(setImmediate)
const session = { roomCode: '123456', playerId: 'p1', token: 'private-resume-token' }
function snapshot(revision = 1, overrides = {}) {
  return { roomCode: '123456', revision, serverNow: 1000, phase: 'playing', startAt: 1000, endAt: 91000, roundId: 'round-1', hostId: 'p1',
    players: [{ id: 'p1', nickname: '나', score: 1, connected: true, color: '#38bdf8' }, { id: 'p2', nickname: '친구', score: 1, connected: true, color: '#fb7185' }],
    cells: Array.from({ length: 49 }, (_, index) => ({ id: `${Math.floor(index / 7)}-${index % 7}`, row: Math.floor(index / 7), col: index % 7,
      word: '바다', ownerId: index === 0 ? 'p1' : index === 48 ? 'p2' : null, version: 1, home: index === 0 || index === 48 })), winnerIds: [], ...overrides }
}
function socketFixture() {
  const listeners = new Map(), sent = []
  const socket = {
    connected: false, connects: 0, disconnects: 0,
    on(event, handler) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(handler) },
    off(event, handler) { listeners.get(event)?.delete(handler) },
    emit(event, payload, ack) { sent.push({ event, payload, ack }) },
    connect() { this.connects++ },
    disconnect() { this.disconnects++; this.connected = false; this.server('disconnect') },
    server(event, data) { if (event === 'connect') this.connected = true; if (event === 'disconnect') this.connected = false; for (const handler of [...(listeners.get(event) ?? [])]) handler(data) },
  }
  return { socket, sent, listeners }
}
function clientFixture(saved = null, inviteCode = '', factory = createGameClient) {
  const transport = socketFixture(), values = new Map(), states = [], statuses = [], sessions = [], notices = []
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  if (saved) storage.setItem('reeklo:typing-game:session:v1', JSON.stringify(saved))
  const client = factory({ ...transport, storage, inviteCode, now: () => 900, onState: (...args) => states.push(args),
    onStatus: status => statuses.push(status), onSession: value => sessions.push(value), onNotice: value => notices.push(value) })
  return { ...transport, client, values, states, statuses, sessions, notices }
}
async function enterFixture(h) {
  h.client.connect(); h.socket.server('connect')
  const joining = h.client.enter('create', { nickname: '바다' })
  h.sent.at(-1).ack({ ok: true, session, state: snapshot() }); await joining
}

test('eligibility is four-direction adjacency and never includes own tiles or enemy homes', () => {
  const state = snapshot()
  assert.equal(rules.canClaim(state, 'p1', state.cells[1]), true)
  assert.equal(rules.canClaim(state, 'p1', state.cells[7]), true)
  assert.equal(rules.canClaim(state, 'p1', state.cells[8]), false)
  assert.equal(rules.canClaim(state, 'p1', state.cells[0]), false)
  state.cells[1].ownerId = 'p2'
  assert.equal(rules.canClaim(state, 'p1', state.cells[1]), true)
  state.cells[1].home = true
  assert.equal(rules.canClaim(state, 'p1', state.cells[1]), false)
  state.phase = 'finished'; assert.equal(rules.canClaim(state, 'p1', state.cells[7]), false)
})

test('Korean composition and the composition-ending Enter never submit a claim', () => {
  let now = 10
  const ime = rules.createImeGuard(() => now)
  ime.start(); assert.equal(ime.canSubmit({ key: 'Enter' }), false)
  ime.end(); assert.equal(ime.canSubmit({ key: 'Enter' }), false)
  now += 41; assert.equal(ime.canSubmit({ key: 'Enter', isComposing: true }), false)
  assert.equal(ime.canSubmit({ key: 'Enter', keyCode: 229 }), false)
  assert.equal(ime.canSubmit({ key: 'Enter' }), true)
})

test('timer uses server clock offset without advancing phase locally and arrow navigation stays inside board', () => {
  assert.equal(rules.remainingSeconds(snapshot(), 1000, 5000), 85)
  assert.equal(rules.remainingSeconds(snapshot(1, { phase: 'countdown', startAt: 5000 }), 1000, 1000), 3)
  assert.equal(rules.remainingSeconds(snapshot(), 100000, 0), 0)
  assert.equal(rules.remainingSeconds(snapshot(1, { phase: 'finished' }), 1000, 0), 0)
  assert.equal(rules.moveCellFocus(6, 'ArrowRight'), 6)
  assert.equal(rules.moveCellFocus(0, 'ArrowUp'), 0)
  assert.equal(rules.moveCellFocus(8, 'ArrowDown'), 15)
  assert.equal(rules.roomCode(' 123-456 '), '123456')
})

test('actual client stores a private resume session, ignores old revisions and exposes no token to the view', async t => {
  const h = clientFixture(); t.after(() => h.client.destroy()); await enterFixture(h)
  assert.equal(h.sent[0].event, 'create')
  assert.deepEqual(plain(h.sessions.at(-1)), { roomCode: '123456', playerId: 'p1' })
  assert.match([...h.values.values()][0], /private-resume-token/)
  h.socket.server('state', snapshot(5))
  h.socket.server('state', snapshot(3, { serverNow: 9000 }))
  h.socket.server('state', snapshot(7, { roomCode: '987654' }))
  assert.equal(h.states.at(-1)[0].revision, 5)
  const claiming = h.client.action('claim', { roundId: 'round-1', cellId: '0-1', version: 1, word: '바다' })
  assert.equal(h.states.at(-1)[0].cells[1].ownerId, null, 'No optimistic local ownership change')
  h.sent.at(-1).ack({ ok: false, error: { code: 'STALE_CELL', message: '다른 참가자가 먼저 점령했습니다.' } })
  await assert.rejects(claiming, { code: 'STALE_CELL', message: '다른 참가자가 먼저 점령했습니다.' })
})

test('disconnect cancels pending claims; late ACK cannot resurrect a previous connection; resume carries private credentials', async t => {
  const h = clientFixture(); t.after(() => h.client.destroy()); await enterFixture(h)
  const claiming = h.client.action('claim', { cellId: '0-1', version: 1 })
  const oldAck = h.sent.at(-1).ack
  h.socket.server('disconnect'); await assert.rejects(claiming, { code: 'CONNECTION_CHANGED' })
  h.socket.server('connect')
  assert.equal(h.sent.at(-1).event, 'resume')
  assert.deepEqual(plain(h.sent.at(-1).payload), { code: '123456', playerId: 'p1', token: session.token })
  oldAck({ ok: true, state: snapshot(99) })
  h.sent.at(-1).ack({ ok: true, session, state: snapshot(6) }); await tick()
  assert.equal(h.states.at(-1)[0].revision, 6)
  assert.equal(h.statuses.at(-1), 'online')
})

test('ACK followed by same-tick disconnect cannot install a newly created room session', async t => {
  const h = clientFixture(); t.after(() => h.client.destroy())
  h.client.connect(); h.socket.server('connect')
  const entering = h.client.enter('create', { nickname: '바다' })
  h.sent.at(-1).ack({ ok: true, session, state: snapshot() }); h.socket.server('disconnect')
  await assert.rejects(entering, { code: 'CONNECTION_CHANGED' })
  assert.equal(h.values.size, 0); assert.equal(h.states.length, 0)
})

test('transient resume failure preserves credentials; expired session clears it; close and replacement clean state', async t => {
  const h = clientFixture(session); t.after(() => h.client.destroy())
  h.client.connect(); h.socket.server('connect')
  h.sent.at(-1).ack({ ok: false, error: { code: 'SERVER_BUSY', message: '잠시 후 다시 연결해 주세요.' } }); await tick()
  assert.equal(h.values.size, 1); assert.equal(h.statuses.at(-1), 'resume-failed')
  h.client.retry(); h.sent.at(-1).ack({ ok: false, error: { code: 'INVALID_SESSION', message: '참가 시간이 만료됐어요.' } }); await tick()
  assert.equal(h.values.size, 0); assert.equal(h.sessions.at(-1), null); assert.equal(h.statuses.at(-1), 'online')
  const entering = h.client.enter('join', { code: '123456', nickname: '바다' })
  h.sent.at(-1).ack({ ok: true, session, state: snapshot() }); await entering
  h.socket.server('room:closed', { reason: 'ROOM_EXPIRED' })
  assert.equal(h.states.at(-1)[0], null); assert.equal(h.values.size, 0)
  assert.match(h.notices.at(-1), /한동안 활동이 없어/); assert.doesNotMatch(h.notices.at(-1), /ROOM_EXPIRED/)
  h.socket.server('session:replaced')
  assert.equal(h.statuses.at(-1), 'replaced'); assert.equal(h.socket.connected, false)
  await assert.rejects(h.client.action('start'), { code: 'NOT_READY' })
  h.client.destroy(); assert.ok([...h.listeners.values()].every(set => set.size === 0))
})

test('invite for another room does not auto-resume an unrelated session', () => {
  const h = clientFixture(session, '987654')
  h.client.connect(); h.socket.server('connect')
  assert.equal(h.sent.length, 0); assert.equal(h.sessions.length, 0)
  h.client.destroy()
})

test('server idle disconnect offers manual retry and orphaned entry ACK recovery resets the socket binding', async t => {
  const h = clientFixture(); t.after(() => h.client.destroy())
  h.client.connect(); h.socket.server('connect'); h.socket.server('disconnect', 'io server disconnect')
  assert.equal(h.statuses.at(-1), 'offline')
  h.client.retry(); assert.equal(h.socket.connects, 2); h.socket.server('connect')
  const entering = h.client.enter('join', { code: '123456', nickname: '바다' })
  h.sent.at(-1).ack({ ok: false, error: { code: 'ALREADY_IN_ROOM', message: '현재 방에서 나가세요.' } })
  await assert.rejects(entering, { code: 'ALREADY_IN_ROOM' })
  assert.equal(h.socket.disconnects, 1); assert.equal(h.socket.connects, 3)
})

test('lost or malformed entry ACK recovers through a new connection and ignores the late old ACK', async t => {
  const timers = []
  const { createGameClient: timedClient } = moduleSource('client.js', ['createGameClient'], {
    setTimeout: handler => { timers.push(handler); return timers.length }, clearTimeout() {},
  })
  const h = clientFixture(null, '', timedClient); t.after(() => h.client.destroy())
  h.client.connect(); h.socket.server('connect')
  const entering = h.client.enter('create', { nickname: '바다' }), lateAck = h.sent.at(-1).ack
  timers[0]()
  await assert.rejects(entering, { code: 'TIMEOUT' })
  assert.equal(h.socket.disconnects, 1); assert.equal(h.socket.connects, 2); assert.equal(h.values.size, 0)
  lateAck({ ok: true, session, state: snapshot(99) })
  assert.equal(h.states.length, 0)
  h.socket.server('connect'); assert.equal(h.statuses.at(-1), 'online')
  const malformed = h.client.enter('join', { code: '123456', nickname: '바다' })
  h.sent.at(-1).ack({ ok: true, state: snapshot() })
  await assert.rejects(malformed, { code: 'INVALID_RESPONSE' })
  assert.equal(h.socket.disconnects, 2); assert.equal(h.socket.connects, 3)
  h.socket.server('connect')
  const retry = h.client.enter('join', { code: '123456', nickname: '새이름' })
  h.sent.at(-1).ack({ ok: true, session, state: snapshot(2) }); await retry
  assert.equal(h.states.at(-1)[0].revision, 2); assert.equal(h.values.size, 1)
})

test('actual Vue handlers block composing Enter, submit selected version, and clear stale selection after a rival capture', async t => {
  const { descriptor, errors } = parse(read('TypingGame.vue')); assert.deepEqual(errors, [])
  compileScript(descriptor, { id: 'typing-game' })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, id: 'typing-game', filename: 'TypingGame.vue' }).errors, [])
  const calls = [], hooks = [], unmount = [], scope = vue.effectScope()
  const client = { connect() {}, destroy() {}, async action(event, payload) { calls.push([event, payload]) } }
  let callbacks
  const i18n = createI18n({ legacy: false, locale: 'ko', fallbackLocale: 'ko', messages: translations }).global
  const sandbox = { ...vue, ...rules, console, URLSearchParams, window: { location: { search: '?room=123456' }, sessionStorage: {} },
    useI18n: () => i18n, translateServerMessage: (message, fallback) => fallback,
    io: () => ({}), createGameClient: options => { callbacks = options; return client },
    setInterval: () => 1, clearInterval() {}, onMounted: fn => hooks.push(fn), onUnmounted: fn => unmount.push(fn) }
  scope.run(() => vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm, '') + '\nthis.view={state,session,status,selected,answer,selectCell,submitClaim,answerKeydown,ime,entryMode,code,gameFailure,connectionLabel,cellLabel}', sandbox))
  t.after(() => { unmount.forEach(fn => fn()); scope.stop() })
  hooks.forEach(fn => fn())
  const view = sandbox.view
  assert.equal(view.entryMode.value, 'join'); assert.equal(view.code.value, '123456')
  callbacks.onSession({ roomCode: '123456', playerId: 'p1' }); callbacks.onStatus('online'); callbacks.onState(snapshot(), 0)
  await vue.nextTick(); view.selectCell(view.state.value.cells[1]); view.answer.value = '바다'
  view.ime.start(); view.answerKeydown({ key: 'Enter', preventDefault() { throw new Error('IME acceptance must remain available') } })
  await view.submitClaim(); assert.equal(calls.length, 0)
  view.ime.end(); await view.submitClaim(); assert.equal(calls.length, 0)
  await new Promise(resolve => setTimeout(resolve, 45))
  await view.submitClaim()
  assert.deepEqual(plain(calls[0]), ['claim', { cellId: '0-1', version: 1, roundId: 'round-1', word: '바다' }])
  view.selectCell(view.state.value.cells[1]); view.answer.value = '바'
  const changed = snapshot(2); changed.cells[1].ownerId = 'p2'; changed.cells[1].version = 2; changed.cells[1].word = '나무'
  callbacks.onState(changed, 0); await vue.nextTick()
  assert.equal(view.selected.value, null); assert.equal(view.answer.value, '')
  i18n.locale.value = 'en'
  assert.equal(view.connectionLabel.value, 'Connected')
  assert.equal(view.gameFailure('NICKNAME_TAKEN', '이 방에서 사용 중인 닉네임입니다.'), 'This nickname is already in use in the room.')
  assert.match(view.gameFailure('ENTRY_RETRY'), /30 seconds/)
  assert.match(view.cellLabel(view.state.value.cells[1]), /^Row 1, column 2, 나무, 친구/)
  assert.equal(view.state.value.cells[1].word, '나무')
  assert.equal(view.state.value.players[1].nickname, '친구')
})
