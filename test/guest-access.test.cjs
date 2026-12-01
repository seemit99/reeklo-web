const localization = require('./i18n-fixture.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const vue = require('vue')
const { defineStore, createPinia, setActivePinia } = require('pinia')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const { EventEmitter } = require('node:events')
const { randomUUID } = require('node:crypto')
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const source = file => read(file).replace(/^import .*$/gm, '').replace(/^export /gm, '')
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const plain = value => JSON.parse(JSON.stringify(value))
const storage = () => { const values = new Map(); return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,String(v)), removeItem: k => values.delete(k) } }
function authFixture() {
  const window = new EventTarget()
  window.location = { href: '', pathname: '/' }
  const sandbox = { ...localization, window, localStorage: storage(), sessionStorage: storage(), Event, CustomEvent }
  vm.runInNewContext(source('services/authSession.js') + '\nthis.auth={readToken,writeToken,clearToken,isGuestSession,requestMembership,registrationRoute,AUTH_CHANGED}', sandbox)
  return { ...sandbox, ...sandbox.auth }
}
function setupStore(file, globals) {
  setActivePinia(createPinia())
  const name = read(file).match(/export const (use\w+Store)/)[1]
  const sandbox = { ...vue, ...localization, defineStore, crypto: { randomUUID }, ...globals }
  vm.runInNewContext(source(file) + `\nthis.store=${name}()`, sandbox)
  return sandbox.store
}
function component(file, globals, names) {
  const { descriptor, errors } = parse(read(file)); assert.deepEqual(errors, [])
  compileScript(descriptor, { id: file })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, id: file, filename: file }).errors, [])
  const scope = vue.effectScope(), hooks = { mount: [], unmount: [] }
  const sandbox = { ...vue, ...localization, provide(){}, onMounted: fn => hooks.mount.push(fn), onUnmounted: fn => hooks.unmount.push(fn), ...globals }
  scope.run(() => vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm, '') + `\nthis.view={${names.join(',')}}`, sandbox))
  return { ...sandbox.view, mount: () => Promise.all(hooks.mount.map(fn => fn())), dispose() { hooks.unmount.forEach(fn => fn()); scope.stop() } }
}

test('guest JWT stays in tab storage; member login and logout clear the previous identity', () => {
  const h = authFixture()
  h.writeToken('member-1'); assert.equal(h.localStorage.getItem('token'), 'member-1')
  h.writeToken('guest-1', true)
  assert.equal(h.localStorage.getItem('token'), null); assert.equal(h.sessionStorage.getItem('guestToken'), 'guest-1')
  assert.equal(h.readToken(), 'guest-1'); assert.equal(h.isGuestSession(), true)
  h.writeToken('member-2')
  assert.equal(h.sessionStorage.getItem('guestToken'), null); assert.equal(h.isGuestSession(), false)
  assert.equal(h.clearToken('guest-1'), false); assert.equal(h.readToken(), 'member-2')
  assert.equal(h.clearToken('member-2'), true); assert.equal(h.readToken(), null)
})
test('API bearer reads guest storage, ignores stale 401, and failed login never deletes current guest', async () => {
  const h = authFixture(); let request, rejection
  const api = { interceptors: { request: { use: fn => request = fn }, response: { use: (_success, fail) => rejection = fail } } }
  vm.runInNewContext(read('services/api.js').replace(/^import .*$/gm, '').replace(/import\.meta\.env\.VITE_API_BASE_URL/g, "''").replace('export default api', ''), { ...h, axios: { create: () => api } })
  h.writeToken('guest', true)
  const old = request({ url: '/api/users/me', headers: {} })
  assert.equal(old.headers.Authorization, 'Bearer guest')
  for (const url of ['/api/auth/password/change', '/api/auth/password/recovery-question']) assert.equal(request({ url, headers: {} }).headers.Authorization, 'Bearer guest')
  const login = request({ url: '/api/auth/login', headers: {} })
  assert.equal(login.headers.Authorization, undefined)
  await assert.rejects(rejection({ response: { status: 401 }, config: login }))
  assert.equal(h.readToken(), 'guest'); assert.equal(h.window.location.href, '')
  h.writeToken('member')
  await assert.rejects(rejection({ response: { status: 401 }, config: old }))
  assert.equal(h.readToken(), 'member'); assert.equal(h.window.location.href, '')
  await assert.rejects(rejection({ response: { status: 401 }, config: request({ url: '/api/users/me', headers: {} }) }))
  assert.equal(h.readToken(), null); assert.equal(h.window.location.href, '/#/login')
})
const jwt = identity => 'e30.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now()/1000) + 86400, sub: identity })).toString('base64url') + '.fixture'
test('guest creation sends only trimmed nickname and requires the real me response', async () => {
  const h = authFixture(), requests = [], pending = deferred()
  const store = setupStore('stores/userStore.js', { ...h, atob, api: {
    post: async (url, body) => { requests.push({ url, body }); return { data: { data: { accessToken: jwt('g') } } } },
    get: () => pending.promise,
  } })
  let completed = false
  const creating = store.guest('  바다  ', 'male').then(() => { completed = true })
  await new Promise(setImmediate)
  assert.deepEqual(plain(requests[0]), { url: '/api/auth/guest', body: { nickname: '바다' } })
  assert.equal(completed, false); assert.equal(store.isGuest, true); assert.equal(store.user, null)
  pending.resolve({ data: { data: { id: '9', nickname: '바다', isGuest: true, avatarGender: 'male' } } }); await creating
  assert.equal(store.user.id, '9'); assert.equal(store.avatarGender, 'male'); assert.equal(completed, true)
})
test('late me from the prior account cannot replace current user and registration omits gender', async () => {
  const h = authFixture(); h.writeToken(jwt('old'))
  const pending = deferred(), posts = []; let delayed = true
  const store = setupStore('stores/userStore.js', { ...h, atob, api: {
    get: () => delayed ? pending.promise : Promise.resolve({ data: { data: { id: 'new', isGuest: false } } }),
    post: async (_url, body) => { posts.push(body); return { data: { data: { accessToken: jwt('new') } } } },
  } })
  const old = store.fetchMe(); h.writeToken(jwt('new')); delayed = false; await store.fetchMe()
  pending.resolve({ data: { data: { id: 'old' } } }); await old
  assert.equal(store.user.id, 'new')
  await store.register('u', 'e', 'p', 'n', true, 'q', 'a')
  assert.equal(Object.hasOwn(posts[0], 'avatarGender'), false); assert.equal(store.isGuest, false)
})
test('guest routes and query panels require registration, while public plaza and upgrade login stay reachable', async () => {
  const h = authFixture(), user = { isLoggedIn: true, isGuest: true, avatarGender: 'male', user: { id: '1', isGuest: true }, logout(){} }
  let guard
  vm.runInNewContext(source('router/index.js').replace('default router', ''), { ...h, useUserStore: () => user,
    useRoomStore: () => ({ assignPlaza: async () => ({ id: '7' }) }), createWebHashHistory(){}, createRouter: () => ({ beforeEach: fn => guard = fn, afterEach() {} }) })
  for (const name of ['Marketplace', 'Guilds', 'Character', 'Settings', 'Room', 'Admin']) {
    const result = await guard({ name, meta: { requiresAuth: true }, query: {} })
    assert.equal(result.name, 'Login'); assert.equal(result.query.mode, 'register'); assert.equal(result.query.gender, 'male')
  }
  for (const panel of ['marketplace', 'guilds', 'character', 'settings']) assert.equal((await guard({ name: 'Plaza', meta: {}, query: { panel } })).name, 'Login')
  assert.equal(await guard({ name: 'Plaza', meta: { requiresAuth: true }, query: {} }), undefined)
  assert.equal(await guard({ name: 'Login', meta: {}, query: { mode: 'register' } }), undefined)
  assert.equal((await guard({ name: 'Lobby', meta: {}, query: {} })).params.id, '7')
})
test('guest login UI retains original layout, rejects invalid nicknames, and submits nickname once', async t => {
  const calls = [], pending = deferred()
  const h = component('views/LoginView.vue', { RECOVERY_QUESTIONS: ['q'], useRoute: () => ({ query: {} }),
    useRouter: () => ({ push: x => calls.push(['route', x]) }), useUserStore: () => ({ guest: (...args) => { calls.push(['guest', ...args]); return pending.promise } }),
    useRoomStore: () => ({ assignPlaza: async () => ({ id: '3' }) }),
  }, ['mode', 'guestNickname', 'enterGuest', 'error', 'loading']); t.after(() => h.dispose())
  assert.equal(h.mode.value, 'guest'); assert.match(read('views/LoginView.vue'), /class="login-box"/)
  h.guestNickname.value = ' a '; await h.enterGuest(); assert.equal(calls.length, 0)
  h.guestNickname.value = ' 바다 '
  const sending = h.enterGuest(); await h.enterGuest(); assert.equal(calls.length, 1); assert.equal(h.loading.value, true)
  assert.deepEqual(calls[0], ['guest', '바다'])
  pending.resolve(); await sending
  assert.equal(calls[1][1].name, 'Plaza'); assert.equal(h.loading.value, false)
})
test('guest and registration render no gender controls or avatar preview even with legacy male query', async () => {
  const { renderToString } = require('@vue/server-renderer')
  function compiledComponent(file, globals = {}) {
    const { descriptor } = parse(read(file))
    const compiled = compileScript(descriptor, { id: file, inlineTemplate: true })
    const code = compiled.content
      .replace(/import\s+\{([^}]+)\}\s+from\s+['"]vue['"]/g, (_line, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
      .replace(/^import .*$/gm, '').replace('export default', 'return')
    const scope = { ...localization, Vue: vue, LanguageSwitcher: { render: () => null }, ...globals }
    return new Function(...Object.keys(scope), code)(...Object.values(scope))
  }
  async function renderLogin(mode) {
    const Login = compiledComponent('views/LoginView.vue', {
      RECOVERY_QUESTIONS: ['q'], useRouter: () => ({}), useRoomStore: () => ({}),
      useUserStore: () => ({}), useRoute: () => ({ query: { mode, gender: 'male' } }),
    })
    return renderToString(vue.createSSRApp(Login))
  }
  const guest = await renderLogin('guest')
  assert.match(guest, /게스트 닉네임/)
  assert.doesNotMatch(guest, /type="radio"|<img\b|avatar-preview|\/character\/previews\/|남성|여성|성별/)
  const registered = await renderLogin('register')
  assert.match(registered, /개인정보 수집 및 이용/)
  assert.doesNotMatch(registered, /type="radio"|<img\b|avatar-preview|\/character\/previews\/|남성|여성|성별/)
})
test('token changes while logged in reset private stores, remount UI and reconnect; query panels do not', async t => {
  const user = vue.reactive({ isLoggedIn: true, isGuest: true, token: 'guest', user: { id: 'g' } })
  const route = vue.reactive({ name: 'Plaza', params: { id: '1' }, query: {} }), calls = []
  const record = name => () => calls.push(name)
  const socket = vue.shallowReactive({ client: {}, disconnect: record('disconnect'), connect: token => calls.push('connect:' + token) })
  const h = component('App.vue', { window: new EventTarget(), useRoute: () => route, useRouter: () => ({}), useUserStore: () => user,
    useSocketStore: () => socket, useFriendStore: () => ({ reset: record('friends.reset'), fetchAll: record('friends.fetch'), bindSocket(){} }),
    useSettingsStore: () => ({ settings: {}, reset: record('settings.reset'), load: record('settings.load') }),
    useChatStore: () => ({ reset: record('chat.reset'), bindSocket(){}, beginGlobalSession: record('chat.begin'), endGlobalSession(){} }),
    useCharacterStore: () => ({ reset: record('character.reset') }), useRoomStore: () => ({ reset: record('room.reset'), plazas: [], beginPlazaLoading(){} }),
  }, ['identityRevision', 'panelComponent']); t.after(() => h.dispose())
  assert.equal(calls.includes('friends.fetch'), false); assert.equal(calls.includes('settings.load'), false)
  route.query = { panel: 'guilds' }; await vue.nextTick(); assert.equal(h.panelComponent.value, null)
  const before = h.identityRevision.value
  user.isGuest = false; user.token = 'member'; user.user = { id: 'm' }; await vue.nextTick()
  assert.equal(h.identityRevision.value, before + 1)
  for (const name of ['chat', 'friends', 'settings', 'character', 'room']) assert.equal(calls.filter(x => x === name + '.reset').length, 2)
  assert.deepEqual(calls.filter(x => x.startsWith('connect:')), ['connect:guest', 'connect:member'])
  assert.equal(calls.filter(x => x === 'friends.fetch').length, 1)
  route.query = {}; await vue.nextTick(); assert.equal(h.identityRevision.value, before + 1)
})
test('guest chat connects only public history and cannot send images, whisper command or private channels', async () => {
  const calls = [], sent = [], socket = new EventEmitter(); socket.connected = true; socket.timeout = () => socket
  socket.emit = (...args) => { sent.push(args); return true }
  const chat = setupStore('stores/chatStore.js', { api: { get: async (url, options) => { calls.push([url, options]); return { data: { data: { messages: [] } } } } } })
  chat.beginGlobalSession(); chat.bindSocket(socket, () => 'g', () => true)
  assert.equal(sent[0][0], 'global:join'); assert.equal(calls.length, 0)
  await sent[0][2](null, { success: true, data: { chatJoinedAt: '2026-09-23T00:00:00.000Z' } })
  assert.equal(calls.length, 1); assert.equal(calls[0][1].params.channel, 'global')
  for (const [channel, text, attachments] of [['global','/msg user hello',[]], ['global','photo',['uuid']], ['friends','hello',[]], ['guild','hello',[]], ['whisper','hello',[]], ['room','hello',[]]]) assert.equal(await chat.send(socket, channel, text, attachments), false)
  await chat.loadHistory('friends'); await chat.syncGuild(); await chat.loadConversations(); assert.equal(calls.length, 1)
  const result = chat.send(socket, 'global', '안녕하세요')
  const outgoing = sent.at(-1); assert.equal(outgoing[0], 'social:chat')
  outgoing[2](null, { success: true, data: { id: outgoing[1].clientMessageId, sequence: '1', channel: 'global', userId: 'g', message: '안녕하세요', timestamp: '2026-09-23T00:00:01.000Z', attachments: [] } })
  assert.equal(await result, true)
  chat.receiveChat({ id: randomUUID(), sequence: '2', channel: 'global', userId: 'member', message: '', timestamp: '2026-09-23T00:00:02.000Z', attachments: [{ id: randomUUID() }] })
  assert.equal(chat.getStream('global').messages.at(-1).attachments.length, 1)
})
test('composer attachment denial does not open upload or call its endpoint', async t => {
  const emissions = [], props = { allowAttachments: false }, calls = []
  const h = component('components/social/ChatComposer.vue', { defineProps: () => props, defineEmits: () => (...args) => emissions.push(args), defineExpose(){}, api: { post: () => calls.push('upload') } }, ['chooseImage', 'upload', 'fileInput']); t.after(() => h.dispose())
  h.fileInput.value = { click: () => calls.push('picker') }
  h.chooseImage(); await h.upload({ target: { files: [{ type: 'image/png' }], value: 'file' } })
  assert.equal(calls.length, 0); assert.equal(emissions.filter(x => x[0] === 'attachmentDenied').length, 2)
})
test('previous account character and friend HTTP responses cannot repopulate reset stores', async () => {
  const p = deferred(), friend = setupStore('stores/friendStore.js', { api: { get: () => p.promise }, setTimeout })
  const fetching = friend.fetchAll(); friend.reset(); p.resolve({ data: { data: [{ userId: 'private-old-friend' }] } }); await fetching
  assert.equal(friend.friends.length, 0); assert.equal(friend.blocks.length, 0)
  const old = deferred(), character = setupStore('stores/characterStore.js', { api: { get: () => old.promise }, DEFAULT_LAYER_ORDER: [], parseRigPivots: () => ({}), serializeRigPivots: () => null })
  const appearance = character.fetchPreset(); character.reset(); old.resolve({ data: { headPartId: 55, avatarGender: 'male' } }); await appearance
  assert.equal(character.preset.headPartId, null); assert.equal(character.avatarGender, 'female')
})

test('rendered App siblings have distinct keys across guest entry, membership prompt and member panels', () => {
  const { descriptor } = parse(read('App.vue'))
  const compiled = compileTemplate({ source: descriptor.template.content, filename: 'App.vue', id: 'app' })
  const code = compiled.code
    .replace(/^import \{(.*?)\} from "vue"/m, (_line, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
    .replace('export function render', 'function render')
  const sandbox = { Vue: { ...vue, ...localization, resolveComponent: name => name, resolveDynamicComponent: value => value } }
  vm.runInNewContext(code + '\nthis.render = render', sandbox)
  const context = { ...localization, isElectron: false, showAppHeader: false, identityRevision: 0, routeViewKey: 'Login:',
    memberFeature: '', panelComponent: null, panelClass: '', route: { query: {} }, isLoginPage: true,
    userStore: { isLoggedIn: false, isGuest: false }, closePanel(){}, signUp(){} }
  const render = () => {
    const tree = sandbox.render(context, [])
    const body = tree.children.find(child => child.props?.class === 'app-body')
    const keyed = body.children.filter(child => child.key != null)
    assert.equal(new Set(keyed.map(child => child.key)).size, keyed.length, 'simultaneous App siblings must not reuse the same identity key')
    return keyed
  }
  render()
  Object.assign(context, { showAppHeader: true, identityRevision: 1, routeViewKey: 'Plaza:1', isLoginPage: false })
  context.userStore = { isLoggedIn: true, isGuest: true }
  const guest = render()
  assert.equal(guest.filter(node => node.type === 'AppHeader').length, 1)
  assert.equal(guest.filter(node => node.type === 'GlobalChatPanel').length, 1)
  context.memberFeature = '마켓'; render() // Includes Vue's automatic numeric conditional key.
  context.userStore.isGuest = false; context.identityRevision = 2
  context.memberFeature = ''; context.panelComponent = 'CharacterView'; context.route.query.panel = 'character'
  const member = render()
  assert.equal(member.filter(node => node.type === 'FriendsPanel').length, 1)
  assert.notEqual(member.find(node => node.type === 'AppHeader').key, guest.find(node => node.type === 'AppHeader').key)
})
