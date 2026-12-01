<template>
  <div class="settings-view">
    <div class="header">
      <h2>{{ t('core.ui.settings') }}</h2>
    </div>

    <div class="sections">
      <section>
        <h3>{{ t('core.language') }}</h3>
        <LanguageSwitcher />
        <p class="hint">{{ t('core.deviceLanguage') }}</p>
      </section>
      <!-- 음성 -->
      <section>
        <h3>{{ t('core.ui.voiceChat') }}</h3>
        <label class="row">
          <span>{{ t('core.ui.plazaVoice') }} <small>{{ t('core.ui.voiceHint') }}</small></span>
          <input type="checkbox" :checked="s.voiceEnabled" @change="set('voiceEnabled', $event.target.checked)" />
        </label>
        <label class="row">
          <span>{{ t('core.ui.muteMic') }}</span>
          <input type="checkbox" :checked="s.micMuted" @change="set('micMuted', $event.target.checked)" />
        </label>
        <label class="row">
          <span>{{ t('core.ui.voiceVolume') }} <small>{{ s.voiceVolume }}%</small></span>
          <input
            type="range" min="0" max="100" step="5"
            :value="s.voiceVolume"
            @input="set('voiceVolume', Number($event.target.value))"
          />
        </label>
      </section>

      <!-- 채팅/표시 -->
      <section>
        <h3>{{ t('core.ui.chatDisplay') }}</h3>
        <label class="row">
          <span>{{ t('core.ui.hideBubbles') }}</span>
          <input type="checkbox" :checked="s.hideChatBubbles" @change="set('hideChatBubbles', $event.target.checked)" />
        </label>
        <label class="row">
          <span>{{ t('core.ui.showNames') }}</span>
          <input type="checkbox" :checked="s.showNicknames" @change="set('showNicknames', $event.target.checked)" />
        </label>
        <p class="hint">{{ t('core.ui.blockHint') }}</p>
      </section>

      <!-- 소셜 -->
      <section>
        <h3>{{ t('core.ui.social') }}</h3>
        <label class="row">
          <span>{{ t('core.ui.friendRequests') }}</span>
          <select :value="s.friendRequests" @change="set('friendRequests', $event.target.value)">
            <option value="all">{{ t('core.ui.everyone') }}</option>
            <option value="none">{{ t('core.ui.nobody') }}</option>
          </select>
        </label>
        <label class="row">
          <span>{{ t('core.ui.whispers') }}</span>
          <select :value="s.whisper" @change="set('whisper', $event.target.value)">
            <option value="all">{{ t('core.ui.everyone') }}</option>
            <option value="friends">{{ t('core.ui.friendsOnly') }}</option>
            <option value="none">{{ t('core.ui.nobody') }}</option>
          </select>
        </label>
        <label class="row">
          <span>{{ t('core.ui.ignoreInvites') }}</span>
          <input type="checkbox" :checked="s.ignoreInvites" @change="set('ignoreInvites', $event.target.checked)" />
        </label>
        <label class="row">
          <span>{{ t('core.ui.friendNotifications') }}</span>
          <input type="checkbox" :checked="s.notifyFriendOnline" @change="set('notifyFriendOnline', $event.target.checked)" />
        </label>
      </section>

      <!-- 프로필 -->
      <section>
        <h3>{{ t('core.ui.profile') }}</h3>
        <label class="row col">
          <span>{{ t('core.ui.bio') }}</span>
          <textarea v-model="profileForm.bio" rows="2" maxlength="200" :placeholder="t('core.ui.bioHint')" />
        </label>
        <label class="row">
          <span>{{ t('core.ui.mainGame') }}</span>
          <input v-model="profileForm.mainGame" maxlength="50" :placeholder="t('core.ui.gameExample')" />
        </label>
        <button class="btn primary" @click="saveProfile">{{ t('core.ui.saveProfile') }}</button>
        <p v-if="profileMsg" class="hint">{{ profileMsg }}</p>
      </section>

      <!-- 계정 -->
      <section>
        <h3>{{ t('core.ui.account') }}</h3>
        <div class="row">
          <span>{{ t('core.ui.changePassword') }}</span>
          <button class="btn" @click="showPwChange = !showPwChange">{{ t('core.ui.change') }}</button>
        </div>
        <div v-if="showPwChange" class="pw-form">
          <input v-model="pw.current" type="password" :placeholder="t('core.ui.currentPassword')" />
          <input v-model="pw.next" type="password" :placeholder="t('core.ui.newPassword')" />
          <input v-model="pw.confirm" type="password" :placeholder="t('core.ui.confirmNew')" />
          <button class="btn primary" @click="changePassword">{{ t('core.ui.applyChange') }}</button>
          <p v-if="pwMessage" class="hint">{{ pwMessage }}</p>
        </div>
        <div class="row">
          <span>
            {{ t('core.ui.recoveryQuestion') }}
            <small>{{ recoveryStatus.configured ? recoveryQuestionLabel(recoveryStatus.question) : t('core.ui.notConfigured') }}</small>
          </span>
          <button class="btn" @click="showRecoveryForm = !showRecoveryForm">
            {{ recoveryStatus.configured ? t('core.ui.change') : t('core.ui.settings') }}
          </button>
        </div>
        <div v-if="showRecoveryForm" class="pw-form">
          <input
            v-model="recoveryForm.currentPassword"
            type="password"
            :placeholder="t('core.ui.currentPassword')"
            autocomplete="current-password"
          />
          <select v-model="recoveryForm.question" :aria-label="t('core.ui.recoveryQuestion')">
            <option v-for="(question, questionIndex) in RECOVERY_QUESTIONS" :key="question" :value="question">
              {{ t(`core.recovery.${questionIndex}`) }}
            </option>
          </select>
          <input
            v-model="recoveryForm.answer"
            type="password"
            :placeholder="t('core.ui.recoveryAnswer')"
            autocomplete="off"
            minlength="2"
            maxlength="100"
          />
          <button class="btn primary" @click="saveRecoveryQuestion">{{ t('core.ui.saveQuestion') }}</button>
          <p class="hint">{{ t('core.ui.recoveryStorage') }}</p>
          <p v-if="recoveryMessage" class="hint">{{ recoveryMessage }}</p>
        </div>
      </section>

      <p v-if="saved" class="saved">{{ t('core.ui.saved') }}</p>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n({ useScope: 'global' })
import { computed, onMounted, reactive, ref } from 'vue'
import api from '@/services/api'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUserStore } from '@/stores/userStore'
import { RECOVERY_QUESTIONS } from '@/constants/recoveryQuestions'
import { translateServerMessage } from '@/i18n'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'

function recoveryQuestionLabel(question) {
  const index = RECOVERY_QUESTIONS.indexOf(question)
  return index < 0 ? question : t(`core.recovery.${index}`)
}

const settingsStore = useSettingsStore()
const userStore = useUserStore()
const s = computed(() => settingsStore.settings)
const saved = ref(false)

// 프로필 (bio / 주력 게임)
const profileForm = reactive({ bio: '', mainGame: '' })
const profileMsg = ref('')
onMounted(async () => {
  try {
    const res = await api.get('/api/users/me')
    profileForm.bio = res.data.data.bio ?? ''
    profileForm.mainGame = res.data.data.mainGame ?? ''
  } catch { /* 무시 */ }
  try {
    const res = await api.get('/api/auth/password/recovery-question')
    recoveryStatus.value = res.data.data
    if (res.data.data?.question) recoveryForm.question = res.data.data.question
  } catch { /* 이전 서버에서는 설정 상태를 표시하지 않는다. */ }
})
async function saveProfile() {
  try {
    const res = await api.put('/api/users/me/profile', {
      bio: profileForm.bio,
      mainGame: profileForm.mainGame,
    })
    profileMsg.value = translateServerMessage(res.data.message, t('core.profileSaved'))
    setTimeout(() => { profileMsg.value = '' }, 2000)
  } catch (e) {
    profileMsg.value = translateServerMessage(e.response?.data?.message, t('core.ui.saveFailed'))
  }
}

const showPwChange = ref(false)
const pw = ref({ current: '', next: '', confirm: '' })
const pwMessage = ref('')
const showRecoveryForm = ref(false)
const recoveryStatus = ref({ configured: false, question: null })
const recoveryForm = reactive({
  currentPassword: '',
  question: RECOVERY_QUESTIONS[0],
  answer: '',
})
const recoveryMessage = ref('')

async function set(key, value) {
  await settingsStore.update({ [key]: value })
  saved.value = true
  setTimeout(() => { saved.value = false }, 1500)
}

async function changePassword() {
  pwMessage.value = ''
  if (pw.value.next !== pw.value.confirm) {
    pwMessage.value = t('core.ui.newMismatch')
    return
  }
  try {
    const res = await api.post('/api/auth/password/change', {
      currentPassword: pw.value.current,
      newPassword: pw.value.next,
    })
    pwMessage.value = translateServerMessage(res.data.message, t('core.passwordSaved'))
    pw.value = { current: '', next: '', confirm: '' }
  } catch (e) {
    pwMessage.value = translateServerMessage(e.response?.data?.message, t('core.ui.changeFailed'))
  }
}

async function saveRecoveryQuestion() {
  recoveryMessage.value = ''
  if (!recoveryForm.currentPassword || recoveryForm.answer.trim().length < 2) {
    recoveryMessage.value = t('core.ui.recoveryValidation')
    return
  }
  try {
    const res = await api.post('/api/auth/password/recovery-question', {
      currentPassword: recoveryForm.currentPassword,
      recoveryQuestion: recoveryForm.question,
      recoveryAnswer: recoveryForm.answer,
    })
    recoveryMessage.value = translateServerMessage(res.data.message, t('core.questionSaved'))
    recoveryStatus.value = { configured: true, question: recoveryForm.question }
    recoveryForm.currentPassword = ''
    recoveryForm.answer = ''
  } catch (e) {
    recoveryMessage.value = translateServerMessage(e.response?.data?.message, t('core.ui.questionFailed'))
  }
}
</script>

<style scoped>
.settings-view {
  height: var(--app-vh, 100dvh);
  overflow-y: auto;            /* 내용이 길면 내부 스크롤 (프로필/계정 섹션이 잘리던 문제) */
  -webkit-overflow-scrolling: touch;
  background: #0b1118;
  color: #fff;
  padding: 20px;
  padding-bottom: 80px;        /* 친구 FAB·하단 여백 확보 */
  box-sizing: border-box;
}
.header {
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 560px;
  margin: 0 auto 20px;
}
.header button {
  background: #111a24;
  border: 1px solid #444;
  border-radius: 8px;
  color: #ccc;
  padding: 7px 14px;
  cursor: pointer;
}
.header h2 { font-size: 1.2rem; }

.sections {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
section {
  background: #111a24;
  border: 1px solid #24313d;
  border-radius: 12px;
  padding: 16px;
}
section h3 { font-size: 0.95rem; color: #7dd3fc; margin-bottom: 12px; }
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  font-size: 0.9rem;
  cursor: pointer;
}
.row.col { flex-direction: column; align-items: stretch; }
.row.col span { margin-bottom: 6px; }
.row textarea, .row input {
  background: #172634; border: 1px solid #444; border-radius: 6px;
  color: #fff; padding: 8px 10px; outline: none; font-family: inherit; width: 100%;
}
.row input { max-width: 200px; }
.row span { display: flex; flex-direction: column; gap: 2px; }
.row small { color: #777; font-size: 0.75rem; }
.row input[type='checkbox'] { width: 18px; height: 18px; accent-color: #38bdf8; cursor: pointer; }
.row input[type='range'] { width: 160px; accent-color: #38bdf8; }
.row select {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 6px 10px;
  outline: none;
}
.hint { color: #666; font-size: 0.78rem; margin-top: 8px; }
.btn {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 6px 14px;
  cursor: pointer;
}
.btn.primary { background: #38bdf8; border-color: #38bdf8; }
.pw-form { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.pw-form input,
.pw-form select {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 9px 12px;
  outline: none;
}
.saved { text-align: center; color: #22c55e; font-size: 0.85rem; }

.settings-view {
  background:
    radial-gradient(circle at 12% 5%, rgba(56,189,248,.13), transparent 30%),
    radial-gradient(circle at 90% 90%, rgba(148,163,184,.09), transparent 34%),
    #0b1118;
}
.header button, section {
  background: rgba(17,26,36,.66);
  border-color: rgba(255,255,255,.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 14px 38px rgba(0,0,0,.18);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
}
.row textarea, .row input, .row select, .pw-form input, .pw-form select, .btn {
  background: rgba(255,255,255,.07);
  border-color: rgba(255,255,255,.14);
}
</style>
