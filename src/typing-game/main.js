import { createApp } from 'vue'
import TypingGame from './TypingGame.vue'
import { i18n, syncLocaleDocument } from '../i18n'

syncLocaleDocument()
createApp(TypingGame).use(i18n).mount('#typing-game')
