const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const Vue = require('vue')
const { renderToString } = require('@vue/server-renderer')
const { parse, compileScript } = require('@vue/compiler-sfc')
const { useI18n } = require('vue-i18n')
const localization = require('./i18n-fixture.cjs')
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const emptyChild = { template: '<span />' }
afterEach(() => { localization.i18n.global.locale.value = 'ko' })

function component(file, globals = {}) {
  const { descriptor } = parse(read(file))
  const compiled = compileScript(descriptor, { id: file, inlineTemplate: true })
  const code = compiled.content
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]vue['"]/g, (_line, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
    .replace(/^import .*$/gm, '').replace('export default', 'return')
  const scope = { Vue, ...localization, useI18n, ChatImage: emptyChild, ChatComposer: emptyChild, ...globals }
  return new Function(...Object.keys(scope), code)(...Object.values(scope))
}
async function render(file, globals, props) {
  const app = Vue.createSSRApp(component(file, globals), props)
  app.use(localization.i18n)
  return renderToString(app)
}

test('chat composer renders Korean then English controls and leaves a caller-provided placeholder untouched', async () => {
  const props = { send: async () => true }
  const ko = await render('components/social/ChatComposer.vue', {}, props)
  assert.match(ko, /메시지 입력…/)
  assert.match(ko, /이미지 첨부/)
  localization.i18n.global.locale.value = 'en'
  const en = await render('components/social/ChatComposer.vue', {}, props)
  assert.match(en, /Type a message…/)
  assert.match(en, /Attach images \(up to 3, 4 MB each\)/)
  assert.doesNotMatch(en, /[가-힣]/)
  assert.match(await render('components/social/ChatComposer.vue', {}, { ...props, placeholder: '내 사용자 문구' }), /내 사용자 문구/)
})

test('English guild actions preserve Korean guild descriptions, nicknames, and chat messages', async () => {
  localization.i18n.global.locale.value = 'en'
  const guild = { id: 3, name: '친구들의 길드', tag: 'TEAM', description: '직접 쓴 소개', gameType: 'LOL', currentMembers: 2, maxMembers: 20, myRole: 'MASTER', leaderId: 1,
    members: [{ userId: 2, nickname: '우리친구', role: 'MEMBER', online: true }] }
  const html = await render('views/GuildView.vue', {
    useUserStore: () => ({ user: { id: 1 } }), useSocketStore: () => ({ connected: true }),
    useChatStore: () => ({ guild, guildMessages: [{ id: 7, userId: 2, nickname: '우리친구', message: '한글 채팅 원문', timestamp: '2026-10-19T12:00:00Z' }], guildError: '' }),
    useRouter: () => ({}),
  })
  for (const original of ['친구들의 길드', '직접 쓴 소개', '우리친구', '한글 채팅 원문']) assert.ok(html.includes(original))
  assert.match(html, /Guild chat/)
  assert.match(html, /Members 2\/20/)
  assert.match(html, /Promote to officer/)
  assert.doesNotMatch(html, /길드 채팅|임원 임명|길드 탈퇴/)
})

test('live friend notices translate system wording without translating a Korean name or message', () => {
  localization.i18n.global.locale.value = 'en'
  const handlers = new Map()
  const sandbox = { ...Vue, ...localization, defineStore: (_name, setup) => setup,
    api: { get: async () => ({ data: { data: [] } }) }, setTimeout: () => 1, console }
  vm.runInNewContext(read('stores/friendStore.js').replace(/^import .*$/gm, '').replace('export const useFriendStore', 'const useFriendStore') + '\nthis.store = useFriendStore()', sandbox)
  sandbox.store.bindSocket({ on: (event, fn) => handlers.set(event, fn) })
  handlers.get('friend:request')({ nickname: '새친구' })
  handlers.get('whisper:receive')({ id: 'one', userId: '2', nickname: '새친구', message: '번역하지 말아야 할 메시지' })
  assert.equal(sandbox.store.toasts.value[0].message, '새친구 sent you a friend request')
  assert.equal(sandbox.store.toasts.value[1].message, '💬 새친구: 번역하지 말아야 할 메시지')
})

test('global channel labels respond to a language change without changing channel IDs', () => {
  const { descriptor } = parse(read('components/social/GlobalChatPanel.vue'))
  const scope = Vue.effectScope()
  const sandbox = { ...Vue, ...localization, onMounted() {}, onUnmounted() {},
    useRoute: () => ({ name: 'Plaza', params: { id: '1' } }),
    useUserStore: () => ({ isGuest: false }), useSocketStore: () => ({ connected: false }),
    useChatStore: () => ({ guild: null, getStream: () => ({ messages: [] }), loadHistory() {} }),
    window: { matchMedia: () => ({ matches: false }) },
  }
  scope.run(() => vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm, '') + '\nthis.labels = labels; this.channel = channel', sandbox))
  assert.equal(sandbox.labels.value.guild, '길드')
  localization.i18n.global.locale.value = 'en'
  assert.equal(sandbox.labels.value.guild, 'Guild')
  assert.equal(sandbox.labels.value.plaza, 'Plaza')
  assert.equal(sandbox.channel.value, 'global')
  scope.stop()
})
