const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const vue = require('vue')
const { createI18n } = require('vue-i18n')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const messages = JSON.parse(read('i18n/messages/customize.js').replace(/^export default /, ''))
const locale = () => createI18n({ legacy: false, locale: 'ko', fallbackLocale: 'ko', messages }).global

function view(file, translator, mocks, names) {
  const { descriptor, errors } = parse(read(file), { filename: file })
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: file })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, id: file, filename: file }).errors, [])
  const scope = vue.effectScope()
  const context = {
    ...vue, onMounted() {}, onUnmounted() {}, useI18n: () => translator,
    useRoute: () => ({ name: 'Plaza', query: {} }), useRouter: () => ({}),
    ...mocks,
  }
  scope.run(() => vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm, '') + `\nthis.result = {${names.join(',')}}`, context))
  return { ...context.result, dispose: () => scope.stop() }
}

test('customization message keys and interpolation agree across languages', () => {
  const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value]] : flatten(value, prefix + key + '.'))
  const ko = Object.fromEntries(flatten(messages.ko))
  const en = Object.fromEntries(flatten(messages.en))
  assert.deepEqual(Object.keys(ko).sort(), Object.keys(en).sort())
  const composer = locale()
  for (const language of ['ko', 'en']) {
    composer.locale.value = language
    for (const [key, value] of flatten(messages[language])) {
      const placeholders = [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
      assert.deepEqual(placeholders, [...ko[key].matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort(), key)
      const translated = composer.t(key, Object.fromEntries(placeholders.map(name => [name, 'Sample'])))
      assert.notEqual(translated, key)
      if (language === 'en') assert.doesNotMatch(translated, /[가-힣]/)
    }
  }
  assert.equal(composer.n(1200), '1,200')
  assert.match(composer.t('customize.purchased', { name: '내 @ 모자 {name}' }), /내 @ 모자 \{name\}/)
})

test('changing locale updates character categories, base names and editor joints without changing the rig', () => {
  const composer = locale()
  const characterStore = { parts: [], preset: {}, rigPivots: {}, layerOrder: ['HEAD'] }
  const screen = view('views/CharacterView.vue', composer, {
    useCharacterStore: () => characterStore, useUserStore: () => ({ user: { id: 1 } }),
    RIG_SPEC: { canvasWidth: 360, canvasHeight: 480 },
    BASE_SLOTS: { HEAD: 'head' }, basePartUrl: slot => `/parts/${slot}.png`,
  }, ['categories', 'BASE_PARTS', 'BONES', 'effectiveBones', 'activeBone', 'alignHint', 'pinMode'])
  try {
    const positions = bones => JSON.stringify(Object.fromEntries(Object.entries(bones).map(([slot, bone]) => [slot, [bone.from, bone.to]])))
    const before = positions(screen.effectiveBones.value)
    assert.equal(screen.categories.value[0].label, '머리')
    assert.equal(screen.BASE_PARTS.value.HEAD.name, '기본 머리')
    screen.pinMode.value = true
    assert.match(screen.alignHint.value, /목\(턱 밑\)/)
    composer.locale.value = 'en'
    assert.equal(screen.categories.value[0].label, 'Head')
    assert.equal(screen.BASE_PARTS.value.HEAD.name, 'Default Head')
    assert.equal(screen.BASE_PARTS.value.HEAD.url, '/parts/head.png')
    assert.equal(screen.activeBone.value.label[0], 'Neck (below chin)')
    assert.match(screen.alignHint.value, /Neck \(below chin\)/)
    assert.equal(positions(screen.effectiveBones.value), before)
  } finally { screen.dispose() }
})

test('market locale switch keeps API part codes and user-authored names unchanged', () => {
  const composer = locale()
  const part = { id: 11, name: '내 모자', partType: 'HEAD', creatorId: 1, price: 1500 }
  const screen = view('views/MarketplaceView.vue', composer, {
    useCharacterStore: () => ({ marketParts: [part], canEquip: () => true }),
    useUserStore: () => ({ user: { id: 1, coin: 1500 } }),
  }, ['TYPE_TABS', 'typeLabel', 'activeType', 'filtered', 'search'])
  try {
    assert.equal(screen.typeLabel('HEAD'), '머리')
    screen.activeType.value = 'HEAD'
    screen.search.value = '내 모자'
    composer.locale.value = 'en'
    assert.equal(screen.typeLabel('HEAD'), 'Head')
    assert.equal(screen.TYPE_TABS.value[1].key, 'HEAD')
    assert.equal(screen.filtered.value[0], part)
    assert.equal(screen.filtered.value[0].name, '내 모자')
  } finally { screen.dispose() }
})

test('decoration and emote catalogues react to locale without replacing IDs or emoji', () => {
  const composer = locale()
  for (const [file, name, korean, english] of [
    ['game/decor.js', 'DECOR_ITEMS', '소파', 'Sofa'],
    ['game/emote.js', 'EMOTES', '인사', 'Wave'],
  ]) {
    composer.locale.value = 'ko'
    const context = { t: composer.t }
    vm.runInNewContext(read(file).replace(/^import .*$/gm, '').replace(/^export /gm, '') + `\nthis.items = ${name}`, context)
    const label = vue.computed(() => context.items[0].label)
    const identifiers = context.items.map(item => [item.key, item.emoji])
    assert.equal(label.value, korean)
    composer.locale.value = 'en'
    assert.equal(label.value, english)
    assert.deepEqual(context.items.map(item => [item.key, item.emoji]), identifiers)
  }
})
