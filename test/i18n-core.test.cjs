const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path')
const Vue = require('vue')
const { createI18n, useI18n } = require('vue-i18n')
const { baseCompile } = require('@intlify/message-compiler')
const { parse, compileScript } = require('@vue/compiler-sfc')
const { renderToString } = require('@vue/server-renderer')
const localization = require('./i18n-fixture.cjs')
const root = path.join(__dirname, '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const domains = Object.fromEntries(['core', 'world', 'customize', 'extras'].map(name => [name,
  new Function(read(`src/i18n/messages/${name}.js`).replace('export default', 'return'))(),
]))
const localeFunctions = new Function(read('src/i18n/locale.js').replace(/^export /gm, '') +
  '; return {initialLocale, localizedPath, LOCALE_KEY, supportedLocales}')()
const RECOVERY_QUESTIONS = new Function(read('src/constants/recoveryQuestions.js').replace('export const', 'const') +
  '; return RECOVERY_QUESTIONS')()
const plain = value => JSON.parse(JSON.stringify(value))
afterEach(() => { localization.i18n.global.locale.value = 'ko' })

function leaves(value, prefix = '', result = {}) {
  for (const [key, child] of Object.entries(value)) {
    const name = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object') leaves(child, name, result)
    else result[name] = child
  }
  return result
}
const placeholders = value => [...new Set([...value.matchAll(/\{([a-zA-Z_]\w*|\d+)\}/g)].map(match => match[1]))].sort()
function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name)
    return entry.isDirectory() ? sourceFiles(filename) : /\.(?:vue|js)$/.test(entry.name) ? [filename] : []
  })
}

test('all four catalogs have identical Korean/English leaf keys and interpolation names, and every message compiles', () => {
  let messages = 0
  for (const [domain, catalogs] of Object.entries(domains)) {
    const ko = leaves(catalogs.ko), en = leaves(catalogs.en)
    assert.deepEqual(Object.keys(en).sort(), Object.keys(ko).sort(), `${domain}: locale keys differ`)
    for (const key of Object.keys(ko)) {
      assert.equal(typeof ko[key], 'string', `ko ${key}`)
      assert.equal(typeof en[key], 'string', `en ${key}`)
      assert.deepEqual(placeholders(en[key]), placeholders(ko[key]), `${key}: interpolation names differ`)
      for (const [locale, value] of [['ko', ko[key]], ['en', en[key]]]) {
        const errors = []
        baseCompile(value, { onError: error => errors.push(error.message) })
        assert.deepEqual(errors, [], `${locale} ${key}: ${JSON.stringify(value)}`)
        assert.equal(localization.i18n.global.te(key, locale), true, `${locale} ${key} must be loaded`)
        messages++
      }
    }
  }
  assert.ok(messages > 1000, 'must audit the complete installed catalogs')
})

test('every static t("key") reference in Vue and JavaScript source resolves in both languages', () => {
  let references = 0
  const failures = []
  for (const file of sourceFiles(path.join(root, 'src'))) {
    if (file.includes(`${path.sep}i18n${path.sep}messages${path.sep}`)) continue
    const source = fs.readFileSync(file, 'utf8')
    for (const match of source.matchAll(/\bt\(\s*(['"`])([^'"`\n]+)\1/g)) {
      const key = match[2]
      if (key.includes('${')) continue
      references++
      for (const locale of ['ko', 'en']) if (!localization.i18n.global.te(key, locale)) {
        const line = source.slice(0, match.index).split('\n').length
        failures.push(`${path.relative(root, file)}:${line} ${locale} ${key}`)
      }
    }
  }
  assert.ok(references > 500, 'must inspect application source, including templates and service code')
  assert.deepEqual(failures, [])
})

function browserFixture(url, { saved = '', blockedStorage = false, noDocument = false, noLocation = false, noNavigator = false,
  noStorage = false, navigator = { languages: ['ko-KR'], language: 'ko-KR' } } = {}) {
  const location = new URL(url), attributes = new Map(), writes = []
  const originalState = { back: '/login', current: '/plaza/7', forward: null, position: 4, scroll: { left: 0, top: 40 } }
  const history = {
    state: originalState, replacements: [],
    replaceState(state, _title, next) { this.state = state; this.replacements.push(next); location.href = new URL(next, location).href },
  }
  const schema = { textContent: '' }
  const document = noDocument ? undefined : {
    documentElement: { lang: '' }, title: '',
    querySelector(selector) {
      if (selector === 'script[type="application/ld+json"]') return schema
      return { setAttribute: (name, value) => attributes.set(`${selector} ${name}`, value) }
    },
  }
  const localStorage = {
    getItem(key) { if (blockedStorage) throw new Error('Storage disabled'); return key === localeFunctions.LOCALE_KEY ? saved : null },
    setItem(key, value) { if (blockedStorage) throw new Error('Storage disabled'); writes.push([key, value]); saved = value },
  }
  const globals = { createI18n, ...domains, ...localeFunctions, location: noLocation ? undefined : location,
    document, history, localStorage: noStorage ? undefined : localStorage, navigator: noNavigator ? undefined : navigator }
  const source = read('src/i18n/index.js').replace(/^import .*\r?\n/gm, '').replace(/^export /gm, '')
  const api = new Function(...Object.keys(globals), source + '; return {i18n,setLocale,localizedHref,syncLocaleDocument}')(...Object.values(globals))
  return { ...api, location, document, history, originalState, attributes, schema, writes }
}

test('first visits use the primary browser language only, with Korean variants and English fallback', () => {
  for (const [language, expected] of [
    ['ko', 'ko'], ['ko-KR', 'ko'], ['KO_kr', 'ko'], ['ko-US', 'ko'], ['  Ko_kR  ', 'ko'],
    ['en', 'en'], ['en-US', 'en'], ['en-KR', 'en'], ['fr-FR', 'en'], ['ja-JP', 'en'],
  ]) {
    assert.equal(localeFunctions.initialLocale('/', '', language), expected, language)
    const h = browserFixture('https://reeklo.com/', { navigator: { languages: [language, 'ko-KR'], language: 'ko-KR' } })
    assert.equal(h.i18n.global.locale.value, expected, language)
    h.syncLocaleDocument()
    assert.equal(h.document.documentElement.lang, expected)
    assert.deepEqual(h.writes, [], 'automatic language choice must not become a saved manual preference')
  }
})

test('explicit English URLs override saved choices, which override device language', () => {
  for (const [pathname, saved, language, expected] of [
    ['/', '', '', 'ko'], ['/', 'en', 'ko-KR', 'en'], ['/', 'ko', 'en-US', 'ko'],
    ['/', 'unknown', 'en-US', 'en'], ['/', 'unknown', 'ko-KR', 'ko'],
    ['/en/', 'ko', 'ko-KR', 'en'], ['/en/game/', 'ko', 'ko-KR', 'en'],
    ['/en', 'ko', 'ko-KR', 'en'], ['/enigma/', '', 'ko-KR', 'ko'],
  ]) {
    assert.equal(localeFunctions.initialLocale(pathname, saved, language), expected, `${pathname}, ${saved}, ${language}`)
    const h = browserFixture(`https://reeklo.com${pathname}`, { saved, navigator: { languages: [language] } })
    assert.equal(h.i18n.global.locale.value, expected)
    assert.deepEqual(h.writes, [])
  }
})

test('missing or malformed browser preferences and unavailable storage remain usable without persisting automatic choices', () => {
  const throwingLanguages = { get languages() { throw new Error('Unavailable') }, language: 'en-GB' }
  const throwingNavigator = { get languages() { throw new Error('Unavailable') }, get language() { throw new Error('Unavailable') } }
  for (const [navigator, expected] of [
    [null, 'ko'], [{}, 'ko'], [42, 'ko'], [throwingNavigator, 'ko'],
    [{ languages: [], language: 'en-GB' }, 'en'], [throwingLanguages, 'en'],
    [{ languages: 'ko-KR', language: 'en-GB' }, 'en'],
    [{ languages: [null, 'ko-KR'], language: 'en-GB' }, 'en'],
    [{ languages: [''], language: 'en-GB' }, 'en'], [{ languages: [123], language: 123 }, 'ko'],
  ]) assert.equal(browserFixture('https://reeklo.com/', { navigator }).i18n.global.locale.value, expected)
  // Explicitly shadow Node's built-in navigator to model a runtime without this browser API.
  assert.equal(browserFixture('https://reeklo.com/', { noNavigator: true, noDocument: true }).i18n.global.locale.value, 'ko')
  assert.equal(browserFixture('https://reeklo.com/', { noLocation: true, noDocument: true,
    navigator: { languages: ['en-US'] } }).i18n.global.locale.value, 'ko', 'SSR must not infer language from Node navigator')
  for (const storage of [{ blockedStorage: true }, { noStorage: true }]) {
    const h = browserFixture('https://reeklo.com/?ref=search#/plaza/7', { ...storage, navigator: { language: 'en-US' } })
    assert.equal(h.i18n.global.locale.value, 'en')
    assert.doesNotThrow(() => h.syncLocaleDocument())
    assert.deepEqual(h.writes, [])
    assert.equal(h.location.pathname, '/en/')
    assert.doesNotThrow(() => h.setLocale('ko'))
    assert.equal(h.document.documentElement.lang, 'ko')
    assert.doesNotThrow(() => browserFixture('https://reeklo.com/', { ...storage, noDocument: true }).setLocale('en'))
  }
})

test('automatic English selection preserves routes, invitation links, query/hash and existing history state', () => {
  for (const suffix of ['/?ref=search#/plaza/7?panel=settings', '/game/?room=123456']) {
    const h = browserFixture(`https://reeklo.com${suffix}`, { navigator: { languages: ['en-US', 'ko-KR'] } })
    const { pathname, search, hash } = h.location
    h.syncLocaleDocument()
    assert.equal(h.location.pathname, `/en${pathname}`)
    assert.equal(h.location.search, search)
    assert.equal(h.location.hash, hash)
    assert.equal(h.history.state, h.originalState)
    assert.deepEqual(h.history.replacements, [`/en${pathname}${search}${hash}`])
    assert.deepEqual(h.writes, [])
    h.syncLocaleDocument()
    assert.equal(h.history.replacements.length, 1, 'repeated synchronization must not change history again')
    h.setLocale('ko')
    assert.equal(h.location.pathname, pathname)
    assert.equal(h.location.search, search)
    assert.equal(h.location.hash, hash)
    assert.equal(h.history.state, h.originalState)
    assert.deepEqual(h.writes, [[localeFunctions.LOCALE_KEY, 'ko']], 'an explicit selection is still saved')
  }
})

test('switching locale preserves route, room invite, query, hash and Vue history state without navigation reload', () => {
  for (const suffix of ['/?ref=search#/plaza/7?panel=settings', '/game/?room=123456']) {
    const h = browserFixture(`https://reeklo.com${suffix}`)
    const search = h.location.search, hash = h.location.hash, pathname = h.location.pathname
    h.setLocale('en')
    assert.equal(h.location.pathname, `/en${pathname}`)
    assert.equal(h.location.search, search); assert.equal(h.location.hash, hash)
    assert.equal(h.history.state, h.originalState)
    assert.deepEqual(h.writes, [[localeFunctions.LOCALE_KEY, 'en']])
    assert.equal(h.localizedHref('ko'), pathname + search + hash)
    h.setLocale('ko')
    assert.equal(h.location.pathname, pathname)
    assert.equal(h.location.search, search); assert.equal(h.location.hash, hash)
    assert.equal(h.history.state, h.originalState)
    const count = h.history.replacements.length
    h.setLocale('unsupported')
    assert.equal(h.history.replacements.length, count)
    assert.equal(h.i18n.global.locale.value, 'ko')
    assert.equal(h.writes.length, 2)
  }
})

function assertSiteIdentity(schema, locale) {
  assert.deepEqual(schema, {
    '@context': 'https://schema.org', '@type': 'WebSite', '@id': 'https://reeklo.com/#website',
    name: 'Reeklo', alternateName: ['리클로'], url: 'https://reeklo.com/',
    inLanguage: ['ko-KR', 'en-US'], description: domains.core[locale].core.seo.description,
  })
}

test('runtime metadata keeps page URLs separate from the bilingual site identity across language changes', () => {
  for (const game of [false, true]) for (const locale of ['ko', 'en']) {
    const h = browserFixture(`https://reeklo.com/${game ? 'game/?room=123456' : '?campaign=search#/plaza/7'}`)
    h.setLocale(locale)
    const expected = `https://reeklo.com/${locale === 'en' ? 'en/' : ''}${game ? 'game/' : ''}`
    const seo = domains.core[locale].core.seo
    assert.equal(h.document.documentElement.lang, locale)
    assert.equal(h.document.title, seo[game ? 'gameTitle' : 'title'])
    assert.equal(h.attributes.get('meta[name="description"] content'), seo[game ? 'gameDescription' : 'description'])
    assert.equal(h.attributes.get('link[rel="canonical"] href'), expected)
    assert.equal(h.attributes.get('meta[property="og:url"] content'), expected)
    assert.equal(h.attributes.get('meta[property="og:locale"] content'), locale === 'en' ? 'en_US' : 'ko_KR')
    assert.equal(h.attributes.get('meta[property="og:site_name"] content'), 'Reeklo')
    assertSiteIdentity(JSON.parse(h.schema.textContent), locale)
    const nextLocale = locale === 'ko' ? 'en' : 'ko'
    h.setLocale(nextLocale)
    assertSiteIdentity(JSON.parse(h.schema.textContent), nextLocale)
    h.syncLocaleDocument()
    assertSiteIdentity(JSON.parse(h.schema.textContent), nextLocale)
    h.setLocale(locale)
    assertSiteIdentity(JSON.parse(h.schema.textContent), locale)
    assert.equal(h.attributes.get('link[rel="canonical"] href'), expected)
    assert.equal(h.attributes.get('meta[property="og:url"] content'), expected)
  }
})

function compiledComponent(file, globals, captureNames) {
  const source = read(`src/${file}`).replace('</script>', `\n__capture({${captureNames.join(',')}})\n</script>`)
  const { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  const compiled = compileScript(descriptor, { id: file, inlineTemplate: true })
  const code = compiled.content
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]vue['"]/g, (_line, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
    .replace(/^import .*$/gm, '').replace('export default', 'return')
  const scope = { Vue, ...localization, useI18n, RECOVERY_QUESTIONS, LanguageSwitcher: { render: () => null }, ...globals }
  return new Function(...Object.keys(scope), code)(...Object.values(scope))
}
async function renderComponent(file, globals, captureNames, beforeRender = () => {}) {
  let state
  const component = compiledComponent(file, { ...globals, __capture(value) { state = value; beforeRender(value) } }, captureNames)
  const app = Vue.createSSRApp(component)
  app.use(localization.i18n)
  return { html: await renderToString(app), state }
}
const unescapeHtml = value => value.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
function assertRecoveryOptions(html) {
  const options = [...html.matchAll(/<option\b[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/g)]
    .map(match => ({ value: unescapeHtml(match[1]), label: unescapeHtml(match[2].replace(/<[^>]+>/g, '').trim()) }))
    .filter(option => RECOVERY_QUESTIONS.includes(option.value))
  assert.equal(options.length, RECOVERY_QUESTIONS.length)
  options.forEach((option, index) => {
    assert.equal(option.value, RECOVERY_QUESTIONS[index])
    assert.equal(option.label, domains.core.en.core.recovery[index])
    assert.doesNotMatch(option.label, /[가-힣]/)
  })
}

test('English registration and password reset render translated recovery labels but send the original selected question and answer', async () => {
  localization.i18n.global.locale.value = 'en'
  const posts = [], registrations = []
  const h = await renderComponent('views/LoginView.vue', {
    useRouter: () => ({}), useRoute: () => ({ query: { mode: 'register' } }), useRoomStore: () => ({}),
    useUserStore: () => ({ register: async (...args) => registrations.push(args), logout() {} }),
    api: { post: async (url, payload) => { posts.push([url, plain(payload)]); return { data: { message: '' } } } },
  }, ['form', 'mode', 'submit', 'resetPassword', 'loading', 'success'])
  assertRecoveryOptions(h.html)
  Object.assign(h.state.form, { username: 'tester', email: 'tester@example.invalid', password: 'test-password', confirmPassword: 'test-password', nickname: '한글닉네임', privacyConsent: true, recoveryQuestion: RECOVERY_QUESTIONS[3], recoveryAnswer: '내 답변 unchanged' })
  await h.state.submit()
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0][5], RECOVERY_QUESTIONS[3]); assert.equal(registrations[0][6], '내 답변 unchanged')
  h.state.mode.value = 'forgot'
  Object.assign(h.state.form, { email: 'tester@example.invalid', password: 'new-password', confirmPassword: 'new-password', recoveryQuestion: RECOVERY_QUESTIONS.at(-1), recoveryAnswer: '다른 원문 답변' })
  await h.state.resetPassword()
  assert.deepEqual(posts[0], ['/api/auth/password/reset-by-question', { email: 'tester@example.invalid', recoveryQuestion: RECOVERY_QUESTIONS.at(-1), recoveryAnswer: '다른 원문 답변', newPassword: 'new-password' }])
  assert.equal(h.state.mode.value, 'login', 'successful recovery must return to login')
  assert.equal(h.state.form.password, '')
  assert.equal(h.state.form.confirmPassword, '')
  assert.equal(h.state.form.recoveryAnswer, '')
  assert.equal(h.state.form.email, 'tester@example.invalid')
  assert.equal(h.state.loading.value, false)
  assert.equal(h.state.success.value, domains.core.en.core.passwordSaved)
})

test('password recovery ignores a duplicate submission while its request is pending', async () => {
  let finish
  const posts = []
  const h = await renderComponent('views/LoginView.vue', {
    useRouter: () => ({}), useRoute: () => ({ query: {} }), useRoomStore: () => ({}), useUserStore: () => ({}),
    api: { post: (url, payload) => { posts.push([url, plain(payload)]); return new Promise(resolve => { finish = resolve }) } },
  }, ['form', 'mode', 'resetPassword', 'loading'])
  h.state.mode.value = 'forgot'
  Object.assign(h.state.form, { email: 'tester@example.invalid', password: 'new-password', confirmPassword: 'new-password', recoveryAnswer: 'my private answer' })
  const pending = h.state.resetPassword()
  assert.equal(h.state.loading.value, true)
  await h.state.resetPassword()
  assert.equal(posts.length, 1)
  finish({ data: { message: '' } })
  await pending
  assert.equal(h.state.mode.value, 'login')
  assert.equal(h.state.loading.value, false)
})

test('English Settings displays the configured recovery question and preserves original values when saving a changed question', async () => {
  localization.i18n.global.locale.value = 'en'
  const posts = []
  const h = await renderComponent('views/SettingsView.vue', {
    useSettingsStore: () => ({ settings: {}, update() {} }), useUserStore: () => ({}),
    api: { post: async (url, payload) => { posts.push([url, plain(payload)]); return { data: { message: '' } } } },
  }, ['showRecoveryForm', 'recoveryStatus', 'recoveryForm', 'saveRecoveryQuestion'], state => {
    state.showRecoveryForm.value = true
    state.recoveryStatus.value = { configured: true, question: RECOVERY_QUESTIONS[2] }
  })
  assertRecoveryOptions(h.html)
  assert.ok(h.html.includes(domains.core.en.core.recovery[2]))
  Object.assign(h.state.recoveryForm, { currentPassword: 'old-password', question: RECOVERY_QUESTIONS[4], answer: '선택한 답변' })
  await h.state.saveRecoveryQuestion()
  assert.deepEqual(posts[0], ['/api/auth/password/recovery-question', { currentPassword: 'old-password', recoveryQuestion: RECOVERY_QUESTIONS[4], recoveryAnswer: '선택한 답변' }])
  assert.equal(h.state.recoveryStatus.value.question, RECOVERY_QUESTIONS[4])
})

function htmlTags(html, tag) {
  return [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'gi'))].map(match => Object.fromEntries(
    [...match[1].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(attribute => [attribute[1], unescapeHtml(attribute[2])]),
  ))
}
test('four static entry pages have reciprocal language links, self canonicals, matching SEO text and preserved Google verification', () => {
  const expectedVerification = 'pt7f8y9lEHw_H3dMiJOyjtgosRIFjkmZOIOraSYLGlo'
  const urls = []
  for (const [file, locale, game] of [
    ['index.html', 'ko', false], ['en/index.html', 'en', false],
    ['game/index.html', 'ko', true], ['en/game/index.html', 'en', true],
  ]) {
    const html = read(file), links = htmlTags(html, 'link'), metas = htmlTags(html, 'meta')
    const url = `https://reeklo.com/${locale === 'en' ? 'en/' : ''}${game ? 'game/' : ''}`
    urls.push(url)
    assert.equal(htmlTags(html, 'html')[0].lang, locale, file)
    assert.equal(links.find(link => link.rel === 'canonical')?.href, url, file)
    const seo = domains.core[locale].core.seo
    assert.equal(unescapeHtml(html.match(/<title>([\s\S]*?)<\/title>/)[1]), seo[game ? 'gameTitle' : 'title'], file)
    assert.equal(metas.find(meta => meta.name === 'description')?.content, seo[game ? 'gameDescription' : 'description'], file)
    assert.equal(metas.find(meta => meta.property === 'og:title')?.content, seo[game ? 'gameTitle' : 'title'], file)
    assert.equal(metas.find(meta => meta.property === 'og:description')?.content, seo[game ? 'gameDescription' : 'description'], file)
    assert.equal(metas.find(meta => meta.property === 'og:url')?.content, url, file)
    assert.equal(metas.find(meta => meta.property === 'og:site_name')?.content, 'Reeklo', file)
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    assert.equal(schemas.length, 1, `${file}: one site identity`)
    assertSiteIdentity(JSON.parse(schemas[0][1]), locale)
    if (locale === 'ko') {
      assert.match(seo[game ? 'gameTitle' : 'title'], /^리클로\(Reeklo\) · /)
      assert.match(seo[game ? 'gameDescription' : 'description'], /^리클로\(Reeklo\)에서 /)
    } else {
      assert.match(seo[game ? 'gameTitle' : 'title'], /^Reeklo · /)
      if (!game) assert.match(seo.description, /Reeklo \(리클로\)/)
    }
    for (const [language, prefix] of [['ko', ''], ['en', 'en/'], ['x-default', '']]) {
      assert.equal(links.find(link => link.rel === 'alternate' && link.hreflang === language)?.href,
        `https://reeklo.com/${prefix}${game ? 'game/' : ''}`, `${file} alternate ${language}`)
    }
    assert.doesNotMatch(html, /noindex/i, file)
    if (!game) assert.equal(metas.find(meta => meta.name === 'google-site-verification')?.content, expectedVerification, file)
    if (game && locale === 'en') assert.match(metas.find(meta => meta.name === 'description').content, /Korean typing/)
  }
  const sitemap = [...read('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  for (const url of urls) assert.ok(sitemap.includes(url), `sitemap missing ${url}`)
  assert.match(read('public/robots.txt'), /Sitemap: https:\/\/reeklo\.com\/sitemap\.xml/)
})
