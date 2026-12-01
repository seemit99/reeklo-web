// Run the real catalogs/composer in legacy source-evaluation test harnesses.
const fs = require('node:fs')
const path = require('node:path')
const { createI18n } = require('vue-i18n')
const read = name => fs.readFileSync(path.join(__dirname, '../src/i18n', name), 'utf8')
const domains = Object.fromEntries(['core', 'world', 'customize', 'extras'].map(name => [name,
  new Function(read(`messages/${name}.js`).replace('export default', 'return'))(),
]))
const localeSource = read('locale.js').replace(/^export /gm, '')
const locale = new Function(`${localeSource}; return {initialLocale, localizedPath, LOCALE_KEY, supportedLocales}`)()
const source = read('index.js').replace(/^import .*\r?\n/gm, '').replace(/^export /gm, '')
const scope = { createI18n, ...domains, ...locale }
const api = new Function(...Object.keys(scope), `${source}; return {i18n,t,localeTag,translateServerMessage,featureLabel,categoryLabel,setLocale,localizedHref,syncLocaleDocument}`)(...Object.values(scope))
module.exports = { ...api, useI18n: () => api.i18n.global }
