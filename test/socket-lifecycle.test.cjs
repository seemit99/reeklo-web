const localization = require('./i18n-fixture.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { ref, shallowRef } = require('vue')
const { defineStore, createPinia, setActivePinia } = require('pinia')

class Socket extends EventEmitter {
  connected = false
  disconnect() { this.connected = false; super.emit('disconnect'); return this }
  connect() { this.connected = true; super.emit('connect'); return this }
}
function setup() {
  setActivePinia(createPinia())
  const sockets = []
  const io = (url, options) => { const socket = new Socket(); socket.url = url; socket.options = options; sockets.push(socket); return socket }
  const source = fs.readFileSync(path.join(__dirname, '../src/stores/socketStore.js'), 'utf8')
    .replace(/^import .+\r?\n/gm, '').replaceAll('import.meta.env', '({})')
    .replace('export const useSocketStore', 'const useSocketStore')
  const protocolSource = fs.readFileSync(path.join(__dirname, '../src/services/socketProtocol.js'), 'utf8').replaceAll('export function', 'function')
  const protocol = new Function(`${protocolSource}; return { toSubscribeEvent, toEmit }`)()
  const store = new Function('t', 'translateServerMessage', 'defineStore', 'ref', 'shallowRef', 'io', 'toSubscribeEvent', 'toEmit', 'window',
    `${source}; return useSocketStore()`)(localization.t, localization.translateServerMessage, defineStore, ref, shallowRef, io, protocol.toSubscribeEvent, protocol.toEmit,
    { location: { origin: 'https://reeklo.example' } })
  return { store, sockets, protocol }
}

test('subscription created before connection attaches once and follows a replacement socket', () => {
  const { store, sockets } = setup()
  const received = []
  const subscription = store.subscribe('/topic/plaza/1/chat', event => received.push(JSON.parse(event.body)))
  store.connect('first')
  assert.equal(store.client, sockets[0], 'socket identity is not wrapped in a reactive proxy')
  sockets[0].emit('plaza:chat', { message: 'first' })
  store.connect('second')
  assert.equal(sockets[0].listenerCount('plaza:chat'), 0)
  assert.equal(sockets[1].listenerCount('plaza:chat'), 1)
  sockets[1].emit('plaza:chat', { message: 'second' })
  subscription.unsubscribe()
  sockets[1].emit('plaza:chat', { message: 'ignored' })
  assert.deepEqual(received.map(item => item.message), ['first', 'second'])
  assert.equal(sockets[1].url, 'https://reeklo.example')
})

test('reconnect recovery runs once per reconnect and logout clears previous subscriptions', () => {
  const { store, sockets } = setup()
  let reconnects = 0
  store.onReconnect(() => reconnects++)
  store.connect('token')
  sockets[0].connect()
  assert.equal(reconnects, 0)
  sockets[0].disconnect()
  assert.equal(store.connected, false)
  sockets[0].connect()
  assert.equal(reconnects, 1)
  store.subscribe('/topic/room/1/chat', () => {})
  store.disconnect()
  store.connect('new-user')
  sockets[1].connect()
  assert.equal(sockets[1].listenerCount('room:chat'), 0)
  assert.equal(reconnects, 1)
})

test('appearance refresh maps to a dedicated event without changing existing protocol mappings', () => {
  const { protocol } = setup()
  assert.deepEqual(protocol.toEmit('/app/plaza/7/appearance', {}), ['plaza:appearance', { plazaId: '7' }])
  assert.deepEqual(protocol.toEmit('/app/plaza/7/position', { x: 4 }), ['plaza:position', { plazaId: '7', x: 4 }])
  assert.equal(protocol.toSubscribeEvent('/topic/plaza/7/users'), 'plaza:users')
})
