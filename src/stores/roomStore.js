import { t, translateServerMessage } from '@/i18n'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'

export const useRoomStore = defineStore('room', () => {
  const plazas = ref([])
  const currentPlaza = ref(null)
  const rooms = ref([])
  const currentRoom = ref(null)
  const categories = ref([])
  const currentPresenceCount = ref(null)
  const plazaLoading = ref(false)
  const plazaLoadingName = ref('')
  const plazaLoadingMessage = ref(t('world.loadingPlazaDetails'))
  const plazaLoadingProgress = ref(12)
  let loadingSafetyTimer = null
  let roomRequest = 0
  let identityEpoch = 0

  // ─── 광장 ───────────────────────────────────────────────────

  async function fetchPlazas(filters = {}) {
    const epoch = identityEpoch
    const res = await api.get('/api/plazas', { params: filters })
    if (epoch !== identityEpoch) return
    plazas.value = res.data.data
    if (currentPlaza.value && currentPresenceCount.value != null) {
      const current = plazas.value.find(plaza => String(plaza.id) === String(currentPlaza.value.id))
      if (current) current.currentUsers = currentPresenceCount.value
    }
  }

  async function fetchPlaza(id) {
    const epoch = identityEpoch
    const res = await api.get(`/api/plazas/${id}`)
    if (epoch !== identityEpoch) throw new Error(t('world.yourAccountHasChanged'))
    currentPlaza.value = res.data.data
  }

  async function joinPlaza(id) {
    await api.post(`/api/plazas/${id}/join`)
  }

  async function leavePlaza(id) {
    await api.post(`/api/plazas/${id}/leave`)
    currentPlaza.value = null
    currentPresenceCount.value = null
  }

  async function assignPlaza() {
    const epoch = identityEpoch
    const res = await api.post('/api/plazas/assign')
    if (epoch !== identityEpoch) throw new Error(t('world.yourAccountHasChanged'))
    currentPlaza.value = res.data.data
    return currentPlaza.value
  }

  async function rememberPlaza(id) {
    await api.post(`/api/plazas/${id}/remember`)
  }

  async function getMyPlaza() {
    const res = await api.get('/api/plazas/me')
    return res.data.data
  }

  // ─── 방 ─────────────────────────────────────────────────────

  async function fetchCategories() {
    const res = await api.get('/api/plazas/categories/all')
    categories.value = res.data.data
  }

  async function createPlaza(payload) {
    const res = await api.post('/api/plazas', payload)
    return res.data.data
  }

  async function requestPlazaAccess(id, password = undefined) {
    const res = await api.post(`/api/plazas/${id}/access`, { password })
    const accessToken = res.data.data.accessToken
    sessionStorage.setItem(`plazaAccess:${id}`, accessToken)
    return accessToken
  }

  function beginPlazaLoading(name = '') {
    if (loadingSafetyTimer) clearTimeout(loadingSafetyTimer)
    plazaLoadingName.value = name
    plazaLoadingMessage.value = t('world.loadingPlazaDetails')
    plazaLoadingProgress.value = 12
    plazaLoading.value = true
    loadingSafetyTimer = setTimeout(() => {
      plazaLoading.value = false
      loadingSafetyTimer = null
    }, 15000)
  }

  function updatePlazaLoading(message, progress, name = undefined) {
    if (name !== undefined) plazaLoadingName.value = name
    plazaLoadingMessage.value = message
    plazaLoadingProgress.value = Math.max(plazaLoadingProgress.value, progress)
  }

  function finishPlazaLoading() {
    plazaLoadingMessage.value = t('world.ready')
    plazaLoadingProgress.value = 100
    setTimeout(() => {
      plazaLoading.value = false
      if (loadingSafetyTimer) clearTimeout(loadingSafetyTimer)
      loadingSafetyTimer = null
    }, 380)
  }

  async function fetchRooms(plazaId, filters = {}) {
    const res = await api.get('/api/rooms', { params: { plazaId, ...filters } })
    rooms.value = res.data.data
  }

  async function fetchRoom(id) {
    const request = ++roomRequest
    const res = await api.get(`/api/rooms/${id}`)
    if (request === roomRequest) currentRoom.value = res.data.data
    return res.data.data
  }

  async function createRoom(plazaId, payload) {
    const res = await api.post('/api/rooms', payload, { params: { plazaId } })
    return res.data.data
  }

  async function joinRoom(id, password = null) {
    const res = await api.post(`/api/rooms/${id}/join`, { password })
    const accessToken = res.data.data?.accessToken
    if (!accessToken) throw new Error(t('world.couldNotVerifyRoomAccessPleaseTry'))
    sessionStorage.setItem(`roomAccess:${id}`, accessToken)
    return accessToken
  }

  async function leaveRoom(id) {
    await api.post(`/api/rooms/${id}/leave`)
    if (String(currentRoom.value?.id) === String(id)) currentRoom.value = null
  }

  async function deleteRoom(id) {
    await api.delete(`/api/rooms/${id}`)
    sessionStorage.removeItem(`roomAccess:${id}`)
    rooms.value = rooms.value.filter(r => String(r.id) !== String(id))
    if (String(currentRoom.value?.id) === String(id)) currentRoom.value = null
  }

  function reset() {
    identityEpoch++; roomRequest++
    clearTimeout(loadingSafetyTimer); loadingSafetyTimer = null
    plazas.value = []; currentPlaza.value = null; rooms.value = []; currentRoom.value = null
    categories.value = []; currentPresenceCount.value = null; plazaLoading.value = false
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('plazaAccess:') || key.startsWith('roomAccess:')) sessionStorage.removeItem(key)
    }
  }
  return {
    reset, plazas, currentPlaza,
    rooms, currentRoom, categories, currentPresenceCount,
    plazaLoading, plazaLoadingName, plazaLoadingMessage, plazaLoadingProgress,
    fetchPlazas, fetchPlaza, joinPlaza, leavePlaza, assignPlaza, rememberPlaza, createPlaza, getMyPlaza,
    requestPlazaAccess, beginPlazaLoading, updatePlazaLoading, finishPlazaLoading,
    fetchCategories, fetchRooms, fetchRoom, createRoom, joinRoom, leaveRoom, deleteRoom
  }
})
