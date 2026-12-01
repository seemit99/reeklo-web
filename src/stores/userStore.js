import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '@/services/api'
import { readToken, writeToken, clearToken, isGuestSession, AUTH_CHANGED } from '@/services/authSession'
function isTokenValid(token) {
  if (!token) return false
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() + 5000
  } catch { return false }
}
export const useUserStore = defineStore('user', () => {
  const user = ref(null), token = ref(readToken()), guestSession = ref(isGuestSession())
  const isLoggedIn = computed(() => isTokenValid(token.value))
  const isGuest = computed(() => isLoggedIn.value && (user.value?.isGuest ?? guestSession.value))
  const avatarGender = computed(() => user.value?.avatarGender === 'male' ? 'male' : 'female')
  function refreshSession() {
    const current = readToken()
    if (current !== token.value) user.value = null
    guestSession.value = isGuestSession()
    token.value = current
  }
  window.addEventListener(AUTH_CHANGED, refreshSession)
  window.addEventListener('storage', refreshSession)
  function logout() { clearToken(token.value); refreshSession(); user.value = null }
  async function fetchMe() {
    const expected = token.value
    const response = await api.get('/api/users/me')
    if (token.value === expected) user.value = response.data.data
    return token.value === expected ? user.value : null
  }
  async function establish(accessToken, guest) {
    user.value = null
    writeToken(accessToken, guest)
    refreshSession()
    await fetchMe()
  }
  async function guest(nickname) {
    const response = await api.post('/api/auth/guest', { nickname: nickname.trim() })
    await establish(response.data.data.accessToken, true)
  }
  async function login(email, password) {
    const response = await api.post('/api/auth/login', { email, password })
    await establish(response.data.data.accessToken, false)
  }
  async function register(username, email, password, nickname, privacyConsent = false, recoveryQuestion, recoveryAnswer) {
    const response = await api.post('/api/auth/register', {
      username, email, password, nickname, privacyConsentYn: privacyConsent ? 'Y' : 'N',
      recoveryQuestion, recoveryAnswer,
    })
    await establish(response.data.data.accessToken, false)
  }
  return { user, token, isLoggedIn, isGuest, avatarGender, guest, login, register, logout, fetchMe }
})
