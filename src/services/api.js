import axios from 'axios'
import { readToken, clearToken } from './authSession'

const PUBLIC_AUTH_PATHS = new Set(['/api/auth/guest', '/api/auth/login', '/api/auth/register', '/api/auth/email/status', '/api/auth/email/send-code', '/api/auth/email/verify', '/api/auth/password/reset', '/api/auth/password/reset-by-question'])

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 10000
})

api.interceptors.request.use((config) => {
  const token = PUBLIC_AUTH_PATHS.has(String(config.url ?? '').split('?')[0]) ? null : readToken()
  config.sessionToken = token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 인증 실패는 어떤 경로든 토큰 정리 후 로그인으로 (만료 토큰으로 떠도는 유저 차단)
    if (error.response?.status === 401 && error.config?.sessionToken && clearToken(error.config.sessionToken)) {
      window.location.href = `${window.location.pathname}#/login`
    }
    return Promise.reject(error)
  }
)

export default api
