<template>
  <div class="login-container">
    <!-- 배경 장식 -->
    <div class="bg-orb bg-orb--1"></div>
    <div class="bg-orb bg-orb--2"></div>
    <div class="bg-orb bg-orb--3"></div>
    <div class="grid-overlay"></div>

    <div class="login-box">
      <!-- 박스 테두리 글로우 -->
      <div class="box-glow"></div>

      <!-- 로고 -->
      <div class="logo-wrap">
        <span class="logo-icon">⚡</span>
        <h1 class="logo-text">GamerSpace</h1>
      </div>
      <p class="subtitle">게이머들의 2D 소통 공간</p>

      <!-- 탭 -->
      <div class="tabs" v-if="mode !== 'forgot'">
        <button :class="{ active: mode === 'login' }" @click="mode = 'login'">로그인</button>
        <button :class="{ active: mode === 'register' }" @click="mode = 'register'">회원가입</button>
        <div class="tab-slider" :class="{ right: mode === 'register' }"></div>
      </div>

      <!-- 비밀번호 찾기 -->
      <form v-if="mode === 'forgot'" @submit.prevent="resetPassword">
        <p class="forgot-title">비밀번호 찾기</p>
        <div class="input-wrap">
          <span class="input-icon">📧</span>
          <input v-model="form.email" type="email" placeholder="가입한 이메일" required />
        </div>
        <button type="button" class="code-btn" :disabled="codeSending" @click="sendResetCode">
          {{ codeSending ? '발송 중...' : (codeSent ? '인증 코드 재발송' : '인증 코드 발송') }}
        </button>
        <template v-if="codeSent">
          <div class="input-wrap">
            <span class="input-icon">🔢</span>
            <input v-model="form.code" type="text" placeholder="메일로 받은 6자리 코드" required />
          </div>
          <div class="input-wrap">
            <span class="input-icon">🔒</span>
            <input v-model="form.password" type="password" placeholder="새 비밀번호 (6자 이상)" required />
          </div>
        </template>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button v-if="codeSent" type="submit" class="submit-btn" :disabled="loading">
          비밀번호 재설정
        </button>
        <p class="forgot-link"><a @click="switchMode('login')">← 로그인으로 돌아가기</a></p>
      </form>

      <!-- 로그인/회원가입 폼 -->
      <form v-else @submit.prevent="submit">
        <template v-if="mode === 'register'">
          <div class="input-wrap">
            <span class="input-icon">👤</span>
            <input v-model="form.username" type="text" placeholder="아이디" required />
          </div>
          <div class="input-wrap">
            <span class="input-icon">✏️</span>
            <input v-model="form.nickname" type="text" placeholder="닉네임" required />
          </div>
        </template>
        <div class="input-wrap">
          <span class="input-icon">📧</span>
          <input v-model="form.email" type="email" placeholder="이메일" required />
        </div>

        <!-- 회원가입 이메일 인증 (서버에 메일 발송이 설정된 경우만) -->
        <template v-if="mode === 'register' && emailVerification">
          <div class="code-row">
            <div class="input-wrap code-input">
              <span class="input-icon">🔢</span>
              <input v-model="form.code" type="text" placeholder="이메일 인증 코드" required />
            </div>
            <button type="button" class="code-btn inline" :disabled="codeSending" @click="sendSignupCode">
              {{ codeSending ? '발송 중' : (codeSent ? '재발송' : '코드 발송') }}
            </button>
          </div>
        </template>

        <div class="input-wrap">
          <span class="input-icon">🔒</span>
          <input v-model="form.password" type="password" placeholder="비밀번호" required />
        </div>

        <p v-if="success" class="msg success">✅ {{ success }}</p>
        <p v-if="error" class="msg error">⚠️ {{ error }}</p>

        <button type="submit" class="submit-btn" :disabled="loading">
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
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/userStore'
import api from '@/services/api'

const router = useRouter()
const userStore = useUserStore()

const mode = ref('login')   // login | register | forgot
const loading = ref(false)
const error = ref('')
const success = ref('')
const form = reactive({ username: '', email: '', password: '', nickname: '', code: '' })

const emailVerification = ref(false)   // 서버 메일 설정 여부 — 가입 시 인증 코드 요구
const codeSending = ref(false)
const codeSent = ref(false)

onMounted(async () => {
  try {
    const res = await api.get('/api/auth/email/status')
    emailVerification.value = !!res.data.data?.emailVerification
  } catch { /* 서버 구버전이면 인증 없이 가입 */ }
})

function switchMode(m) {
  mode.value = m
  error.value = ''
  success.value = ''
  codeSent.value = false
  form.code = ''
  form.password = ''
}

async function sendCode(purpose) {
  if (!form.email) {
    error.value = '이메일을 먼저 입력해주세요.'
    return
  }
  codeSending.value = true
  error.value = ''
  try {
    const res = await api.post('/api/auth/email/send-code', { email: form.email, purpose })
    success.value = res.data.message
    codeSent.value = true
  } catch (e) {
    error.value = e.response?.data?.message || '코드 발송에 실패했습니다.'
  } finally {
    codeSending.value = false
  }
}
const sendSignupCode = () => sendCode('SIGNUP')
const sendResetCode = () => sendCode('RESET')

async function resetPassword() {
  loading.value = true
  error.value = ''
  success.value = ''
  try {
    const res = await api.post('/api/auth/password/reset', {
      email: form.email,
      code: form.code,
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
      router.push('/lobby')
    } else {
      await userStore.register(form.username, form.email, form.password, form.nickname, form.code)
      userStore.logout()
      success.value = '회원가입 완료! 로그인해주세요.'
      mode.value = 'login'
      form.username = ''
      form.nickname = ''
      form.password = ''
      form.code = ''
      codeSent.value = false
    }
  } catch (e) {
    error.value = e.response?.data?.message || '오류가 발생했습니다.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
/* ── 배경 ── */
.login-container {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  height: var(--app-vh, 100dvh);
  background: transparent;
  overflow: hidden;
}

/* 배경 글로우 오브 */
.bg-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.16;
  animation: float 8s ease-in-out infinite;
}
.bg-orb--1 {
  width: 400px; height: 400px;
  background: rgba(255, 255, 255, 0.72);
  top: -100px; left: -100px;
  animation-delay: 0s;
}
.bg-orb--2 {
  width: 350px; height: 350px;
  background: rgba(255, 255, 255, 0.44);
  bottom: -80px; right: -80px;
  animation-delay: -3s;
}
.bg-orb--3 {
  width: 280px; height: 280px;
  background: rgba(255, 255, 255, 0.28);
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
  background: var(--glass-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border-strong);
  border-radius: 20px;
  padding: 44px 40px;
  width: min(380px, calc(100vw - 28px));
  color: #fff;
  z-index: 1;
  box-shadow: var(--glass-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

/* 유리 가장자리를 따라 흐르는 무채색 하이라이트 */
.box-glow {
  position: absolute;
  inset: -1px;
  border-radius: 21px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.72), rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.56));
  background-size: 300% 300%;
  animation: glass-border 5s linear infinite;
  z-index: -1;
  opacity: 0.5;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  padding: 1px;
}
@keyframes glass-border {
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
  margin-bottom: 6px;
}
.logo-icon {
  font-size: 1.8rem;
  filter: drop-shadow(0 0 8px var(--glass-text-bright));
}
.logo-text {
  font-size: 2rem;
  font-weight: 800;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.64), #fff, rgba(255, 255, 255, 0.58));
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
  background: var(--glass-action-strong);
  border: 1px solid var(--glass-border-strong);
  border-radius: 7px;
  transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12);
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
.input-wrap input {
  width: 100%;
  padding: 12px 12px 12px 40px;
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 10px;
  background: var(--glass-bg-strong);
  color: #fff;
  font-size: 0.92rem;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.input-wrap input::placeholder { color: rgba(255,255,255,0.3); }
.input-wrap input:focus {
  outline: none;
  border-color: var(--glass-action);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.2), 0 0 16px rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.06);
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
  border: 1px solid var(--glass-border-strong);
  border-radius: 10px;
  background: var(--glass-action-strong);
  background-size: 200% 200%;
  color: #fff;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  margin-top: 4px;
  overflow: hidden;
  transition: transform 0.15s, box-shadow 0.15s;
  letter-spacing: 0.03em;
  box-shadow: var(--glass-shadow-soft), inset 0 1px 0 rgba(255, 255, 255, 0.12);
}
.submit-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 10%, rgba(255, 255, 255, 0.18) 50%, transparent 90%);
  opacity: 0;
  transition: opacity 0.3s;
}
.submit-btn:hover:not(:disabled)::before { opacity: 1; }
.submit-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  background: var(--glass-hover);
  box-shadow: var(--glass-shadow), inset 0 1px 0 rgba(255, 255, 255, 0.18);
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
.forgot-link a { color: var(--glass-text-bright); font-size: 0.82rem; cursor: pointer; }
.forgot-link a:hover { text-decoration: underline; }
.code-row { display: flex; gap: 8px; align-items: stretch; }
.code-row .code-input { flex: 1; }
.code-btn {
  width: 100%;
  background: var(--glass-bg);
  border: 1px solid var(--glass-action);
  border-radius: 10px;
  color: var(--glass-text-bright);
  padding: 10px;
  cursor: pointer;
  font-size: 0.85rem;
  margin-bottom: 12px;
}
.code-btn.inline { width: auto; padding: 0 12px; margin-bottom: 12px; white-space: nowrap; }
.code-btn:disabled { opacity: 0.5; cursor: default; }
.code-btn:hover:not(:disabled) { background: var(--glass-hover); }
</style>
