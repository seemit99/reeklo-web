import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'

export const useCharacterStore = defineStore('character', () => {
  // 현재 편집 중인 프리셋
  const preset = ref({
    headPartId:      null,
    bodyPartId:      null,
    armLPartId:      null,
    armRPartId:      null,
    legLPartId:      null,
    legRPartId:      null,
    accessoryPartId: null
  })

  // 서버에서 가져온 전체 파츠 목록
  const parts = ref([])

  async function fetchParts(type = null) {
    const params = type ? { type } : {}
    const res = await api.get('/api/parts', { params })
    parts.value = res.data
    return parts.value
  }

  async function fetchPreset() {
    const res = await api.get('/api/character/preset')
    if (res.data) {
      preset.value = {
        headPartId:      res.data.headPartId      ?? null,
        bodyPartId:      res.data.bodyPartId      ?? null,
        armLPartId:      res.data.armLPartId      ?? null,
        armRPartId:      res.data.armRPartId      ?? null,
        legLPartId:      res.data.legLPartId      ?? null,
        legRPartId:      res.data.legRPartId      ?? null,
        accessoryPartId: res.data.accessoryPartId ?? null
      }
    }
    return preset.value
  }

  async function savePreset(presetData) {
    const res = await api.put('/api/character/preset', presetData)
    return res.data
  }

  async function uploadAndCreatePart(file, name, partType, price = 0) {
    // 1) 파일 업로드
    const formData = new FormData()
    formData.append('file', file)
    const uploadRes = await api.post('/api/uploads', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    // 2) 파츠 생성
    const partRes = await api.post('/api/parts', {
      name, partType, imageUrl: uploadRes.data.url, price
    })
    // 3) 로컬 목록에 즉시 추가
    parts.value.unshift(partRes.data)
    return partRes.data
  }

  return {
    preset,
    parts,
    fetchParts,
    fetchPreset,
    savePreset,
    uploadAndCreatePart
  }
})
