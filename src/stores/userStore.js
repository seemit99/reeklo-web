import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '@/services/api'

// JWT 만료 검증 — 토큰이 있어도 만료됐으면 비로그인 취급
function isTokenValid(t) {
  if (!t) return false
  try {
    const payload = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() + 5000
  } catch {
    return false
  }
}

export const useUserStore = defineStore('user', () => {
  const user = ref(null)
  const token = ref(localStorage.getItem('token') || null)

  const isLoggedIn = computed(() => isTokenValid(token.value))

  function setToken(newToken) {
    token.value = newToken
    localStorage.setItem('token', newToken)
  }

  function logout() {
    user.value = null
    token.value = null
    localStorage.removeItem('token')
  }

  async function fetchMe() {
    const res = await api.get('/api/users/me')
    user.value = res.data.data
  }

  async function login(email, password) {
    const res = await api.post('/api/auth/login', { email, password })
    setToken(res.data.data.accessToken)
    try { await fetchMe() } catch (e) { console.warn('fetchMe 실패 (로그인은 성공):', e) }
  }

  async function register(
    username,
    email,
    password,
    nickname,
    privacyConsent = false,
    recoveryQuestion,
    recoveryAnswer,
  ) {
    const res = await api.post('/api/auth/register', {
      username,
      email,
      password,
      nickname,
      privacyConsentYn: privacyConsent ? 'Y' : 'N',
      recoveryQuestion,
      recoveryAnswer,
    })
    setToken(res.data.data.accessToken)
    try { await fetchMe() } catch (e) { console.warn('fetchMe 실패 (회원가입은 성공):', e) }
  }

  return { user, token, isLoggedIn, login, register, logout, fetchMe }
})
