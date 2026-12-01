const MEMBER_KEY = 'token'
const GUEST_KEY = 'guestToken'
export const AUTH_CHANGED = 'reeklo:auth-changed'

export function readToken() {
  return sessionStorage.getItem(GUEST_KEY) || localStorage.getItem(MEMBER_KEY) || null
}
export function isGuestSession() { return !!sessionStorage.getItem(GUEST_KEY) }
export function writeToken(token, guest = false) {
  localStorage.removeItem(MEMBER_KEY)
  sessionStorage.removeItem(GUEST_KEY)
  if (token) (guest ? sessionStorage : localStorage).setItem(guest ? GUEST_KEY : MEMBER_KEY, token)
  window.dispatchEvent(new Event(AUTH_CHANGED))
}
// A late 401 from the previous account must never log out the next account.
export function clearToken(expectedToken = readToken()) {
  if (readToken() !== expectedToken) return false
  writeToken(null)
  return true
}
export function requestMembership(feature = '이 기능') {
  window.dispatchEvent(new CustomEvent('reeklo:membership-required', { detail: { feature } }))
}
export function registrationRoute(gender = 'female', feature = '') {
  return { name: 'Login', query: { mode: 'register', gender: gender === 'male' ? 'male' : 'female', ...(feature ? { feature } : {}) } }
}
