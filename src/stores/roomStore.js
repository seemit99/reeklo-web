import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'

export const useRoomStore = defineStore('room', () => {
  const plazas = ref([])
  const currentPlaza = ref(null)
  const rooms = ref([])
  const currentRoom = ref(null)

  // ─── 광장 ───────────────────────────────────────────────────

  async function fetchPlazas() {
    const res = await api.get('/api/plazas')
    plazas.value = res.data.data
  }

  async function fetchPlaza(id) {
    const res = await api.get(`/api/plazas/${id}`)
    currentPlaza.value = res.data.data
  }

  async function joinPlaza(id) {
    await api.post(`/api/plazas/${id}/join`)
  }

  async function leavePlaza(id) {
    await api.post(`/api/plazas/${id}/leave`)
    currentPlaza.value = null
  }

  // ─── 방 ─────────────────────────────────────────────────────

  async function fetchRooms(plazaId) {
    const res = await api.get('/api/rooms', { params: { plazaId } })
    rooms.value = res.data.data
  }

  async function fetchRoom(id) {
    const res = await api.get(`/api/rooms/${id}`)
    currentRoom.value = res.data.data
  }

  async function createRoom(plazaId, payload) {
    const res = await api.post('/api/rooms', payload, { params: { plazaId } })
    return res.data.data
  }

  async function joinRoom(id, password = null) {
    await api.post(`/api/rooms/${id}/join`, { password })
    currentRoom.value = rooms.value.find(r => r.id === id) || currentRoom.value
  }

  async function leaveRoom(id) {
    await api.post(`/api/rooms/${id}/leave`)
    currentRoom.value = null
  }

  async function deleteRoom(id) {
    await api.delete(`/api/rooms/${id}`)
    rooms.value = rooms.value.filter(r => r.id !== id)
    currentRoom.value = null
  }

  return {
    plazas, currentPlaza,
    rooms, currentRoom,
    fetchPlazas, fetchPlaza, joinPlaza, leavePlaza,
    fetchRooms, fetchRoom, createRoom, joinRoom, leaveRoom, deleteRoom
  }
})
