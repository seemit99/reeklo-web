<template>
  <div class="login-container">
    <div class="login-box">
      <!-- 박스 테두리 글로우 -->
      <div class="box-glow"></div>

      <!-- 로고 -->
      <div class="logo-wrap">
        <h1 class="logo-text">Reeklo</h1>
      </div>

      <!-- 탭 -->
      <div class="tabs" v-if="mode !== 'forgot'">
        <button :class="{ active: mode === 'login' }" @click="switchMode('login')">로그인</button>
        <button :class="{ active: mode === 'register' }" @click="switchMode('register')">회원가입</button>
        <div class="tab-slider" :class="{ right: mode === 'register' }"></div>
      </div>

      <!-- 비밀번호 찾기 -->
      <form v-if="mode === 'forgot'" @submit.prevent="resetPassword">
        <p class="forgot-title">비밀번호 찾기</p>
        <div class="input-wrap">
          <input v-model="form.email" type="email" placeholder="가입한 이메일" required />
        </div>
        <div class="input-wrap">
          <select v-model="form.recoveryQuestion" aria-label="가입할 때 선택한 질문" required>
            <option v-for="question in RECOVERY_QUESTIONS" :key="question" :value="question">
              {{ question }}
            </option>
          </select>
        </div>
        <div class="input-wrap">
          <input
            v-model="form.recoveryAnswer"
            type="password"
            placeholder="가입할 때 입력한 답변"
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
            placeholder="새 비밀번호 (6자 이상)"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>
        <div class="input-wrap">
          <input
            v-model="form.confirmPassword"
            type="password"
            placeholder="새 비밀번호 확인"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button type="submit" class="submit-btn" :disabled="loading">
          비밀번호 재설정
        </button>
        <p class="forgot-link"><a @click="switchMode('login')">← 로그인으로 돌아가기</a></p>
      </form>

      <!-- 로그인/회원가입 폼 -->
      <form v-else @submit.prevent="submit">
        <template v-if="mode === 'register'">
          <div class="input-wrap">
            <input v-model="form.username" type="text" placeholder="아이디" required />
          </div>
          <div class="input-wrap">
            <input v-model="form.nickname" type="text" placeholder="닉네임" required />
          </div>
        </template>
        <div class="input-wrap">
          <input
            v-model="form.email"
            :type="mode === 'login' ? 'text' : 'email'"
            :placeholder="mode === 'login' ? '이메일 또는 아이디' : '이메일'"
            autocomplete="username"
            required
          />
        </div>

        <div class="input-wrap">
          <input
            v-model="form.password"
            type="password"
            :placeholder="mode === 'register' ? '비밀번호 (6자 이상)' : '비밀번호'"
            :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
            :minlength="mode === 'register' ? 6 : undefined"
            required
          />
        </div>
        <div v-if="mode === 'register'" class="input-wrap">
          <input
            v-model="form.confirmPassword"
            type="password"
            placeholder="비밀번호 확인"
            autocomplete="new-password"
            minlength="6"
            required
          />
        </div>
        <template v-if="mode === 'register'">
          <div class="input-wrap">
            <select v-model="form.recoveryQuestion" aria-label="비밀번호 찾기 질문" required>
              <option v-for="question in RECOVERY_QUESTIONS" :key="question" :value="question">
                {{ question }}
              </option>
            </select>
          </div>
          <div class="input-wrap">
            <input
              v-model="form.recoveryAnswer"
              type="password"
              placeholder="질문의 답변"
              autocomplete="off"
              minlength="2"
              maxlength="100"
              required
            />
          </div>
          <p class="recovery-hint">비밀번호를 잊었을 때 사용하므로 본인만 아는 답변을 입력해주세요.</p>
        </template>

        <label v-if="mode === 'register'" class="privacy-consent">
          <input v-model="form.privacyConsent" type="checkbox" required />
          <span>
            <strong>개인정보 수집 및 이용에 동의합니다. (필수)</strong>
            <small>아이디·이메일·닉네임을 회원 관리에 사용하며, 찾기 답변은 해시로만 저장합니다.</small>
          </span>
        </label>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button
          type="submit"
          class="submit-btn"
          :disabled="loading || (mode === 'register' && !form.privacyConsent)"
        >
          <span v-if="loading" class="loading-dots">처리 중<span>.</span><span>.</span><span>.</span></span>
          <span v-else>{{ mode === 'login' ? '로그인' : '회원가입' }}</span>
        </button>

        <p v-if="mode === 'login'" class="forgot-link">
          <a @click="switchMode('forgot')">비밀번호를 잊으셨나요?</a>
        </p>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import { useRoomStore } from '@/stores/roomStore'
import api from '@/services/api'
import { RECOVERY_QUESTIONS } from '@/constants/recoveryQuestions'

const router = useRouter()
const userStore = useUserStore()
const roomStore = useRoomStore()

const mode = ref('login')   // login | register | forgot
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
  mode.value = m
  error.value = ''
  success.value = ''
  form.password = ''
  form.confirmPassword = ''
  form.recoveryAnswer = ''
  form.privacyConsent = false
}

async function resetPassword() {
  if (form.password !== form.confirmPassword) {
    error.value = '새 비밀번호가 일치하지 않습니다.'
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
    switchMode('login')
    success.value = res.data.message
  } catch (e) {
    error.value = e.response?.data?.message || '재설정에 실패했습니다.'
  } finally {
    loading.value = false
  }
}

async function submit() {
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
        error.value = '비밀번호가 일치하지 않습니다.'
        return
      }
      if (!form.privacyConsent) {
        error.value = '개인정보 수집 및 이용에 동의해주세요.'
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
      success.value = '회원가입 완료! 로그인해주세요.'
      mode.value = 'login'
      form.username = ''
      form.nickname = ''
      form.password = ''
      form.confirmPassword = ''
      form.recoveryAnswer = ''
      form.privacyConsent = false
    }
  } catch (e) {
    error.value = e.response?.data?.message || '오류가 발생했습니다.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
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
  gap: 4px;
  line-height: 1.35;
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
  align-items: center;
  justify-content: center;
  height: 100vh;
  height: var(--app-vh, 100dvh);
  background: #0b1118;
  overflow: hidden;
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
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  padding: 44px 40px;
  width: min(380px, calc(100vw - 28px));
  color: #fff;
  z-index: 1;
  box-shadow:
    0 0 0 1px rgba(56, 189, 248, 0.2),
    0 24px 64px rgba(0, 0, 0, 0.5);
}

/* RGB 테두리 애니메이션 */
.box-glow {
  position: absolute;
  inset: -1px;
  border-radius: 21px;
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
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-bottom: 28px;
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
  flex: 1;
  padding: 9px;
  border: none;
  background: transparent;
  color: rgba(255,255,255,0.45);
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 600;
  border-radius: 7px;
  position: relative;
  z-index: 1;
  transition: color 0.25s;
}
.tabs button.active { color: #fff; }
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
  padding: 12px;
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 10px;
  background: rgba(0,0,0,0.25);
  color: #fff;
  font-size: 0.92rem;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.input-wrap select {
  appearance: none;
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
  .login-box input { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 */
}

/* ── 이메일 인증 / 비밀번호 찾기 ── */
.forgot-title { color: #fff; font-weight: bold; text-align: center; margin-bottom: 14px; }
.forgot-link { text-align: center; margin-top: 12px; }
.forgot-link a { color: #7dd3fc; font-size: 0.82rem; cursor: pointer; }
.forgot-link a:hover { text-decoration: underline; }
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
