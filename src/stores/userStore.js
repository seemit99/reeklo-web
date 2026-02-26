import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '@/services/api'

export const useUserStore = defineStore('user', () => {
  const user = ref(null)
  const token = ref(localStorage.getItem('token') || null)

  const isLoggedIn = computed(() => !!token.value)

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

  async function register(username, email, password, nickname) {
    const res = await api.post('/api/auth/register', { username, email, password, nickname })
    setToken(res.data.data.accessToken)
    try { await fetchMe() } catch (e) { console.warn('fetchMe 실패 (회원가입은 성공):', e) }
  }

  return { user, token, isLoggedIn, login, register, logout, fetchMe }
})
