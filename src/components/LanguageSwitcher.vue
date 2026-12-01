<template>
  <nav class="language-switcher" aria-label="Language / 언어">
    <a v-for="language in languages" :key="language.code" :href="localizedHref(language.code)"
       :lang="language.code" :hreflang="language.code" :aria-current="locale === language.code ? 'true' : undefined"
       @click.prevent="setLocale(language.code)">{{ language.label }}</a>
  </nav>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { localizedHref, setLocale } from '@/i18n'
const { locale } = useI18n({ useScope: 'global' })
const languages = [{ code: 'ko', label: '한국어' }, { code: 'en', label: 'English' }]
</script>

<style scoped>
.language-switcher { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; font: 12px/1.3 system-ui, sans-serif; }
.language-switcher a { color: #a8bacd; text-decoration: none; padding: 6px; border-radius: 5px; white-space: nowrap; }
.language-switcher a[aria-current='true'] { color: #e7f7ff; background: #203449; }
.language-switcher a:hover, .language-switcher a:focus-visible { color: #7dd3fc; outline: 1px solid #7dd3fc; }
</style>
