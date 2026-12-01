<template>
  <div class="login-container">
    <div class="login-box" :class="{ 'login-box--expanded': mode === 'register' || mode === 'forgot' }">
      <!-- 박스 테두리 글로우 -->
      <div class="box-glow"></div>

      <!-- 로고 -->
      <div class="logo-wrap">
        <h1 class="logo-text">Reeklo</h1>
        <p class="brand-alias" lang="ko">리클로</p>
      </div>
      <div class="login-language"><LanguageSwitcher /></div>

      <!-- 탭 -->
      <div class="tabs" v-if="mode !== 'forgot'">
        <button :class="{ active: mode === 'guest' }" @click="switchMode('guest')">{{ t('core.ui.guest') }}</button>
        <button :class="{ active: mode === 'login' }" @click="switchMode('login')">{{ t('core.ui.login') }}</button>
        <button :class="{ active: mode === 'register' }" @click="switchMode('register')">{{ t('core.ui.register') }}</button>

      </div>

      <p v-if="route.query.feature && mode !== 'guest'" class="recovery-hint" role="status">{{ t('core.registerFeature', { feature: featureLabel(String(route.query.feature)) }) }}</p>
      <form v-if="mode === 'guest'" @submit.prevent="enterGuest">
        <div class="input-wrap"><input v-model="guestNickname" :aria-label="t('core.ui.guestNickname')" :placeholder="t('core.ui.nicknameHint')" minlength="2" maxlength="20" autocomplete="nickname" :disabled="loading" required /></div>
        <p class="recovery-hint">{{ t('core.ui.guestWelcome') }}<br />{{ t('core.ui.guestFeatures') }}</p>
        <p class="recovery-hint">{{ t('core.ui.guestLifetime') }}</p>
        <p v-if="error" class="msg error" role="alert">{{ error }}</p>
        <button class="submit-btn" type="submit" :disabled="loading">{{ loading ? t('core.ui.preparing') : t('core.ui.enterPlaza') }}</button>
      </form>
      <!-- 비밀번호 찾기 -->
      <form v-else-if="mode === 'forgot'" @submit.prevent="resetPassword">
        <p class="forgot-title">{{ t('core.ui.forgotTitle') }}</p>
        <div class="input-wrap">
          <input v-model="form.email" type="email" :placeholder="t('core.ui.registeredEmail')" required />
        </div>
        <div class="input-wrap">
          <select v-model="form.recoveryQuestion" :aria-label="t('core.ui.originalQuestion')" aria-describedby="forgot-question" required>
            <option v-for="(question, questionIndex) in RECOVERY_QUESTIONS" :key="question" :value="question">
              {{ t(`core.recovery.${questionIndex}`) }}
            </option>
          </select>
        </div>
        <p id="forgot-question" class="selected-question">{{ selectedQuestionLabel() }}</p>
        <div class="input-wrap">
          <input
            v-model="form.recoveryAnswer"
            type="password"
            :placeholder="t('core.ui.originalAnswer')"
            autocomplete="off"
            minlength="2"
            maxlength="100"
            required
          />
        </div>
        <div class="input-wrap">
          <input
            v-model="form.password"
            type="password"
            :placeholder="t('core.ui.newPassword')"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>
        <div class="input-wrap">
          <input
            v-model="form.confirmPassword"
            type="password"
            :placeholder="t('core.ui.confirmNew')"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button type="submit" class="submit-btn" :disabled="loading">
          {{ t('core.ui.resetPassword') }}
        </button>
        <p class="forgot-link"><button type="button" :disabled="loading" @click="switchMode('login')">{{ t('core.ui.backLogin') }}</button></p>
      </form>

      <!-- 로그인/회원가입 폼 -->
      <form v-else @submit.prevent="submit">
        <template v-if="mode === 'register'">
          <div class="input-wrap">
            <input v-model="form.username" type="text" :placeholder="t('core.ui.username')" required />
          </div>
          <div class="input-wrap">
            <input v-model="form.nickname" type="text" :placeholder="t('core.ui.nickname')" required />
          </div>
        </template>
        <div class="input-wrap">
          <input
            v-model="form.email"
            :type="mode === 'login' ? 'text' : 'email'"
            :placeholder="mode === 'login' ? t('core.ui.emailOrUsername') : t('core.ui.email')"
            autocomplete="username"
            required
          />
        </div>

        <div class="input-wrap">
          <input
            v-model="form.password"
            type="password"
            :placeholder="mode === 'register' ? t('core.ui.passwordHint') : t('core.ui.password')"
            :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
            :minlength="mode === 'register' ? 6 : undefined"
            required
          />
        </div>
        <div v-if="mode === 'register'" class="input-wrap">
          <input
            v-model="form.confirmPassword"
            type="password"
            :placeholder="t('core.ui.confirmPassword')"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>
        <template v-if="mode === 'register'">
          <div class="input-wrap">
            <select v-model="form.recoveryQuestion" :aria-label="t('core.ui.recoveryQuestion')" aria-describedby="register-question" required>
              <option v-for="(question, questionIndex) in RECOVERY_QUESTIONS" :key="question" :value="question">
                {{ t(`core.recovery.${questionIndex}`) }}
              </option>
            </select>
          </div>
          <p id="register-question" class="selected-question">{{ selectedQuestionLabel() }}</p>
          <div class="input-wrap">
            <input
              v-model="form.recoveryAnswer"
              type="password"
              :placeholder="t('core.ui.recoveryAnswer')"
              autocomplete="off"
              minlength="2"
              maxlength="100"
              required
            />
          </div>
          <p class="recovery-hint">{{ t('core.ui.recoveryHint') }}</p>
        </template>

        <label v-if="mode === 'register'" class="privacy-consent">
          <input v-model="form.privacyConsent" type="checkbox" required />
          <span>
            <strong>{{ t('core.ui.privacyConsent') }}</strong>
            <small>{{ t('core.ui.privacyDetail') }}</small>
          </span>
        </label>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button
          type="submit"
          class="submit-btn"
          :disabled="loading || (mode === 'register' && !form.privacyConsent)"
        >
          <span v-if="loading" class="loading-dots">{{ t('core.ui.processing') }}<span>.</span><span>.</span><span>.</span></span>
          <span v-else>{{ mode === 'login' ? t('core.ui.login') : t('core.ui.register') }}</span>
        </button>

        <p v-if="mode === 'login'" class="forgot-link">
          <button type="button" :disabled="loading" @click="switchMode('forgot')">{{ t('core.ui.forgotLink') }}</button>
        </p>
      </form>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n({ useScope: 'global' })
import { ref, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'
import api from '@/services/api'
import { RECOVERY_QUESTIONS } from '@/constants/recoveryQuestions'
import { featureLabel, translateServerMessage } from '@/i18n'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()
const roomStore = useRoomStore()

const mode = ref(['login', 'register'].includes(route.query.mode) ? route.query.mode : 'guest')
const guestNickname = ref(userStore.isGuest ? userStore.user?.nickname ?? '' : '')
const loading = ref(false)
const error = ref('')
const success = ref('')
const form = reactive({
  username: '',
  email: '',
  password: '',
  confirmPassword: '',
  nickname: '',
  recoveryQuestion: RECOVERY_QUESTIONS[0],
  recoveryAnswer: '',
  privacyConsent: false,
})

function switchMode(m) {
  if (loading.value) return
  changeMode(m)
}

function selectedQuestionLabel() {
  return t(`core.recovery.${RECOVERY_QUESTIONS.indexOf(form.recoveryQuestion)}`)
}

function changeMode(m) {
  mode.value = m
  error.value = ''
  success.value = ''
  form.password = ''
  form.confirmPassword = ''
  form.recoveryAnswer = ''
  form.privacyConsent = false
}

async function enterGuest() {
  if (loading.value) return
  const nickname = guestNickname.value.trim()
  if (nickname.length < 2 || nickname.length > 20) { error.value = t('core.ui.nicknameLength'); return }
  loading.value = true
  error.value = ''
  try {
    await userStore.guest(nickname)
    const plaza = await roomStore.assignPlaza()
    await router.push({ name: 'Plaza', params: { id: plaza.id } })
  } catch (cause) { error.value = translateServerMessage(cause.response?.data?.message, t('core.ui.entryFailed')) }
  finally { loading.value = false }
}

async function resetPassword() {
  if (loading.value) return
  if (form.password !== form.confirmPassword) {
    error.value = t('core.ui.newMismatch')
    return
  }
  loading.value = true
  error.value = ''
  success.value = ''
  try {
    const res = await api.post('/api/auth/password/reset-by-question', {
      email: form.email,
      recoveryQuestion: form.recoveryQuestion,
      recoveryAnswer: form.recoveryAnswer,
      newPassword: form.password,
    })
    changeMode('login')
    success.value = translateServerMessage(res.data.message, t('core.passwordSaved'))
  } catch (e) {
    error.value = translateServerMessage(e.response?.data?.message, t('core.ui.resetFailed'))
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  success.value = ''
  try {
    if (mode.value === 'login') {
      await userStore.login(form.email, form.password)
      const plaza = await roomStore.assignPlaza()
      router.push(`/plaza/${plaza.id}`)
    } else {
      if (form.password !== form.confirmPassword) {
        error.value = t('core.ui.passwordMismatch')
        return
      }
      if (!form.privacyConsent) {
        error.value = t('core.ui.privacyRequired')
        return
      }
      await userStore.register(
        form.username,
        form.email,
        form.password,
        form.nickname,
        form.privacyConsent,
        form.recoveryQuestion,
        form.recoveryAnswer,
      )
      userStore.logout()
      success.value = t('core.ui.registered')
      mode.value = 'login'
      form.username = ''
      form.nickname = ''
      form.password = ''
      form.confirmPassword = ''
      form.recoveryAnswer = ''
      form.privacyConsent = false
    }
  } catch (e) {
    error.value = translateServerMessage(e.response?.data?.message, t('core.ui.error'))
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-language { display: flex; justify-content: center; margin: -12px 0 20px; }
/* ── 회원가입 필수 동의 ── */
.privacy-consent {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 4px 0 14px;
  padding: 12px 14px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.45);
  color: #e2e8f0;
  cursor: pointer;
}

.privacy-consent input {
  width: 17px;
  height: 17px;
  margin-top: 2px;
  accent-color: #38bdf8;
  flex: 0 0 auto;
}

.privacy-consent span {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 4px;
  line-height: 1.5;
  white-space: normal;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.privacy-consent strong {
  font-size: 0.82rem;
}

.privacy-consent small {
  color: #94a3b8;
  font-size: 0.72rem;
}

/* ── 배경 ── */
.login-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100vh;
  height: var(--app-vh, 100dvh);
  padding: 24px 14px;
  background: #0b1118;
  overflow-x: hidden;
  overflow-y: auto;
  scroll-padding-block: 24px;
}

/* 배경 글로우 오브 */
.bg-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.35;
  animation: float 8s ease-in-out infinite;
}
.bg-orb--1 {
  width: 400px; height: 400px;
  background: #38bdf8;
  top: -100px; left: -100px;
  animation-delay: 0s;
}
.bg-orb--2 {
  width: 350px; height: 350px;
  background: #06b6d4;
  bottom: -80px; right: -80px;
  animation-delay: -3s;
}
.bg-orb--3 {
  width: 280px; height: 280px;
  background: #64748b;
  bottom: 20%; left: 10%;
  animation-delay: -5s;
}
@keyframes float {
  0%, 100% { transform: translateY(0px) scale(1); }
  50%       { transform: translateY(-20px) scale(1.05); }
}

/* 격자 오버레이 */
.grid-overlay {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
  background-size: 40px 40px;
}

/* ── 카드 박스 ── */
.login-box {
  position: relative;
  box-sizing: border-box;
  flex: 0 0 auto;
  margin-block: auto;
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  padding: 44px 40px;
  width: min(380px, 100%);
  color: #fff;
  z-index: 1;
  box-shadow:
    0 0 0 1px rgba(56, 189, 248, 0.2),
    0 24px 64px rgba(0, 0, 0, 0.5);
}
.login-box--expanded { width: min(480px, 100%); }

/* RGB 테두리 애니메이션 */
.box-glow {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(135deg, #38bdf8, #67e8f9, #e2e8f0, #38bdf8);
  background-size: 300% 300%;
  animation: rgb-border 4s linear infinite;
  z-index: -1;
  opacity: 0.6;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  padding: 1px;
}
@keyframes rgb-border {
  0%   { background-position: 0% 50%; }
  50%  { background-position: 100% 50%; }
  100% { background-position: 0% 50%; }
}

/* ── 로고 ── */
.logo-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-bottom: 28px;
}
.brand-alias {
  margin: 0;
  color: #a8bfce;
  font-size: 0.82rem;
  line-height: 1.4;
  letter-spacing: 0.08em;
}
.logo-text {
  font-size: 2rem;
  font-weight: 800;
  background: linear-gradient(90deg, #e2e8f0, #7dd3fc, #38bdf8);
  background-size: 200% auto;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  animation: shimmer 3s linear infinite;
}
@keyframes shimmer {
  0%   { background-position: 0% center; }
  100% { background-position: 200% center; }
}
.subtitle {
  text-align: center;
  color: rgba(255,255,255,0.4);
  font-size: 0.85rem;
  margin-bottom: 28px;
  letter-spacing: 0.05em;
}

/* ── 탭 ── */
.tabs {
  position: relative;
  display: flex;
  background: rgba(0,0,0,0.3);
  border-radius: 10px;
  padding: 4px;
  margin-bottom: 24px;
  border: 1px solid rgba(255,255,255,0.06);
}
.tabs button {
  flex: 1 1 0;
  min-width: 0;
  padding: 9px 6px;
  white-space: nowrap;
  border: none;
  background: transparent;
  color: rgba(255,255,255,0.45);
  cursor: pointer;
  font-size: 0.88rem;
  font-weight: 600;
  border-radius: 7px;
  position: relative;
  z-index: 1;
  transition: color 0.25s;
}
.tabs button.active { color: #fff; background: linear-gradient(135deg, #38bdf8, #06b6d4); box-shadow: 0 0 16px rgba(56, 189, 248, 0.25); }
.tab-slider {
  position: absolute;
  top: 4px; left: 4px;
  width: calc(50% - 4px);
  height: calc(100% - 8px);
  background: linear-gradient(135deg, #38bdf8, #06b6d4);
  border-radius: 7px;
  transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 16px rgba(56, 189, 248, 0.5);
}
.tab-slider.right { transform: translateX(100%); }

/* ── 입력 필드 ── */
form { display: flex; flex-direction: column; gap: 12px; }
.input-wrap {
  position: relative;
  display: flex;
  min-width: 0;
  align-items: center;
}
.input-icon {
  position: absolute;
  left: 12px;
  font-size: 0.95rem;
  pointer-events: none;
  opacity: 0.6;
}
.input-wrap input,
.input-wrap select {
  width: 100%;
  min-width: 0;
  padding: 12px;
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 10px;
  background: rgba(0,0,0,0.25);
  color: #fff;
  font-size: 0.92rem;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.input-wrap select {
  appearance: auto;
}
.input-wrap select option { background: #111a24; color: #fff; }
.selected-question {
  margin: -4px 2px 2px;
  color: #cbd5e1;
  font-size: 0.8rem;
  line-height: 1.5;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.input-wrap input::placeholder { color: rgba(255,255,255,0.3); }
.input-wrap input:focus,
.input-wrap select:focus {
  outline: none;
  border-color: #38bdf8;
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2), 0 0 16px rgba(56, 189, 248, 0.15);
  background: rgba(56, 189, 248, 0.06);
}
.recovery-hint {
  color: #94a3b8;
  font-size: 0.72rem;
  line-height: 1.45;
  margin: -4px 2px 2px;
}

/* ── 메시지 ── */
.msg {
  font-size: 0.82rem;
  text-align: center;
  padding: 8px 12px;
  border-radius: 8px;
  margin: 0;
}
.msg.success {
  color: #4ade80;
  background: rgba(74, 222, 128, 0.1);
  border: 1px solid rgba(74, 222, 128, 0.2);
}
.msg.error {
  color: #f87171;
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.2);
}

/* ── 제출 버튼 ── */
.submit-btn {
  position: relative;
  padding: 13px;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #38bdf8 0%, #06b6d4 100%);
  background-size: 200% 200%;
  color: #fff;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  margin-top: 4px;
  overflow: hidden;
  transition: transform 0.15s, box-shadow 0.15s;
  letter-spacing: 0.03em;
  box-shadow: 0 4px 24px rgba(56, 189, 248, 0.4);
}
.submit-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, #06b6d4 0%, #38bdf8 100%);
  opacity: 0;
  transition: opacity 0.3s;
}
.submit-btn:hover:not(:disabled)::before { opacity: 1; }
.submit-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 8px 32px rgba(56, 189, 248, 0.55);
}
.submit-btn:active:not(:disabled) { transform: translateY(0); }
.submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.submit-btn span { position: relative; z-index: 1; }

/* 로딩 점 애니메이션 */
.loading-dots span {
  animation: blink 1.2s infinite;
}
.loading-dots span:nth-child(2) { animation-delay: 0.2s; }
.loading-dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes blink {
  0%, 80%, 100% { opacity: 0; }
  40%           { opacity: 1; }
}

/* ── 모바일 ── */
@media (max-width: 480px) {
  .login-box { padding: 30px 20px; }
  .login-box input, .login-box select { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 */
}

/* ── 이메일 인증 / 비밀번호 찾기 ── */
.forgot-title { color: #fff; font-weight: bold; text-align: center; margin-bottom: 14px; }
.forgot-link { text-align: center; margin-top: 12px; }
.forgot-link button { border: 0; padding: 4px; background: none; color: #7dd3fc; font: inherit; font-size: 0.82rem; cursor: pointer; }
.forgot-link button:hover { text-decoration: underline; }
.forgot-link button:focus-visible { outline: 2px solid #38bdf8; outline-offset: 3px; border-radius: 4px; }
.forgot-link button:disabled { opacity: 0.5; cursor: not-allowed; }
.code-row { display: flex; gap: 8px; align-items: stretch; }
.code-row .code-input { flex: 1; }
.code-btn {
  width: 100%;
  background: #111a24;
  border: 1px solid #38bdf8;
  border-radius: 10px;
  color: #7dd3fc;
  padding: 10px;
  cursor: pointer;
  font-size: 0.85rem;
  margin-bottom: 12px;
}
.code-btn.inline { width: auto; padding: 0 12px; margin-bottom: 12px; white-space: nowrap; }
.code-btn:disabled { opacity: 0.5; cursor: default; }
.code-btn:hover:not(:disabled) { background: #203342; }
</style>
