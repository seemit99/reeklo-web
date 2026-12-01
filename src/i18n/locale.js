export const LOCALE_KEY = 'reeklo:locale'
export const supportedLocales = ['ko', 'en']

export function initialLocale(pathname = '/', saved = '', preferredLanguage = '') {
  if (/^\/en(?:\/|$)/.test(pathname)) return 'en'
  if (supportedLocales.includes(saved)) return saved
  const language = typeof preferredLanguage === 'string' ? preferredLanguage.trim().replaceAll('_', '-').toLowerCase() : ''
  if (!language) return 'ko'
  return /^ko(?:-|$)/.test(language) ? 'ko' : 'en'
}

export function localizedPath(pathname, locale) {
  const path = pathname.replace(/^\/en(?=\/|$)/, '') || '/'
  return locale === 'en' ? `/en${path.startsWith('/') ? path : `/${path}`}` : path
}
