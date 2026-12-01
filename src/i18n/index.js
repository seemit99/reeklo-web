import { createI18n } from 'vue-i18n'
import core from './messages/core.js'
import world from './messages/world.js'
import customize from './messages/customize.js'
import extras from './messages/extras.js'
import { initialLocale, localizedPath, LOCALE_KEY, supportedLocales } from './locale.js'

function savedLocale() {
  try { return localStorage.getItem(LOCALE_KEY) || '' } catch { return '' }
}
function browserLanguage() {
  // Some server runtimes expose navigator too; only infer language in a browser.
  if (typeof location === 'undefined' || typeof navigator === 'undefined' || !navigator) return ''
  try {
    const languages = navigator.languages
    if (Array.isArray(languages) && typeof languages[0] === 'string' && languages[0].trim()) return languages[0]
  } catch { /* Use the single-language fallback if browser preferences are unavailable. */ }
  try { return typeof navigator.language === 'string' ? navigator.language : '' } catch { return '' }
}
const messages = { ko: {}, en: {} }
for (const domain of [core, world, customize, extras]) {
  for (const locale of supportedLocales) Object.assign(messages[locale], domain[locale])
}
export const i18n = createI18n({
  legacy: false, globalInjection: true,
  locale: initialLocale(typeof location === 'undefined' ? '/' : location.pathname, savedLocale(), browserLanguage()),
  fallbackLocale: 'ko', messages,
})
export const t = (...args) => i18n.global.t(...args)
export const localeTag = () => i18n.global.locale.value === 'en' ? 'en-US' : 'ko-KR'

export function localizedHref(locale) {
  if (typeof location === 'undefined') return localizedPath('/', locale)
  return `${localizedPath(location.pathname, locale)}${location.search}${location.hash}`
}

// Only app-owned paths are localized. Other independently deployed apps keep their URLs.
export function syncLocaleDocument() {
  if (typeof document === 'undefined') return
  const locale = i18n.global.locale.value
  const game = /\/game(?:\/|$)/.test(location.pathname)
  const url = `https://reeklo.com${localizedPath(game ? '/game/' : '/', locale)}`
  document.documentElement.lang = locale
  document.title = t(game ? 'core.seo.gameTitle' : 'core.seo.title')
  const description = t(game ? 'core.seo.gameDescription' : 'core.seo.description')
  for (const [selector, value] of [
    ['meta[name="description"]', description], ['meta[property="og:title"]', document.title],
    ['meta[property="og:description"]', description], ['meta[property="og:url"]', url],
    ['meta[property="og:site_name"]', 'Reeklo'],
    ['meta[property="og:locale"]', locale === 'en' ? 'en_US' : 'ko_KR'],
  ]) document.querySelector(selector)?.setAttribute('content', value)
  document.querySelector('link[rel="canonical"]')?.setAttribute('href', url)
  const schema = document.querySelector('script[type="application/ld+json"]')
  if (schema) schema.textContent = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'WebSite', '@id': 'https://reeklo.com/#website',
    name: 'Reeklo', alternateName: ['리클로'], url: 'https://reeklo.com/',
    inLanguage: ['ko-KR', 'en-US'], description: t('core.seo.description'),
  })
  const next = localizedHref(locale)
  if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next)
}

export function setLocale(locale) {
  if (!supportedLocales.includes(locale)) return
  i18n.global.locale.value = locale
  try { localStorage.setItem(LOCALE_KEY, locale) } catch { /* Browsing still works with storage disabled. */ }
  syncLocaleDocument()
}

export function categoryLabel(code, fallback = '') {
  const key = `core.categories.${code}`
  return i18n.global.te(key) ? t(key) : fallback
}

export function featureLabel(feature) {
  const entry = Object.entries(core.ko.core.features).find(([, value]) => value === feature)
  return entry ? t(`core.features.${entry[0]}`) : feature
}

// Translate server-owned status messages only; never run chat, names or item descriptions through this.
export function translateServerMessage(message, fallback = t('core.error')) {
  if (Array.isArray(message)) return message.map(item => translateServerMessage(item, fallback)).join(' ')
  if (typeof message !== 'string' || !message.trim()) return fallback
  if (i18n.global.locale.value === 'ko') return message
  const entry = Object.entries(core.ko.core.server).find(([, value]) => value === message)
  if (entry) return t(`core.server.${entry[0]}`)
  const attendance = /^출석 완료! \+(\d+)🪙 \(연속 (\d+)일\)$/.exec(message)
  if (attendance) return t('core.checkInReward', { reward: attendance[1], days: attendance[2] })
  return /[가-힣]/.test(message) ? fallback : message
}
