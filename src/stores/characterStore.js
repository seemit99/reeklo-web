import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'
import { DEFAULT_LAYER_ORDER, parseRigPivots, serializeRigPivots } from '@/game/CharacterRig'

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

  // 부위별 레이어 순서 (뒤 → 앞)
  const layerOrder = ref([...DEFAULT_LAYER_ORDER])

  // 사용자 뼈대(졸라맨) 관절 조정값 {HEAD:{x,y},...} — 비어있으면 rigSpec 기본
  const rigPivots = ref({})

  // CSV → 배열 (유효 슬롯만, 빠진 슬롯은 기본 순서로 보충)
  function parseLayerOrder(csv) {
    if (!csv) return [...DEFAULT_LAYER_ORDER]
    const arr = csv.split(',').map(s => s.trim()).filter(t => DEFAULT_LAYER_ORDER.includes(t))
    return [...arr, ...DEFAULT_LAYER_ORDER.filter(t => !arr.includes(t))]
  }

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
      layerOrder.value = parseLayerOrder(res.data.layerOrder)
      rigPivots.value = parseRigPivots(res.data.rigPivots)
    }
    return preset.value
  }

  async function savePreset(presetData) {
    const res = await api.put('/api/character/preset', {
      ...presetData,
      layerOrder: layerOrder.value.join(','),
      rigPivots: serializeRigPivots(rigPivots.value)
    })
    return res.data
  }

  async function uploadAndCreatePart(file, name, partType, price = 0, pivot = null) {
    // 1) 파일 업로드
    const formData = new FormData()
    formData.append('file', file)
    const uploadRes = await api.post('/api/uploads', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    // 2) 파츠 생성 (pivot = 관절 캔버스 좌표, null이면 rigSpec 기본)
    const partRes = await api.post('/api/parts', {
      name, partType, imageUrl: uploadRes.data.url, price,
      pivotX: pivot ? Math.round(pivot.x) : null,
      pivotY: pivot ? Math.round(pivot.y) : null
    })
    // 3) 로컬 목록에 즉시 추가
    parts.value.unshift(partRes.data)
    return partRes.data
  }

  async function updatePart(id, file, name, partType, price = 0, pivot = null) {
    let imageUrl
    if (file) {
      const formData = new FormData()
      formData.append('file', file)
      const uploadRes = await api.post('/api/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      imageUrl = uploadRes.data.url
    }
    const res = await api.put(`/api/parts/${id}`, {
      name,
      partType,
      price,
      ...(imageUrl ? { imageUrl } : {}),
      pivotX: pivot ? Math.round(pivot.x) : null,
      pivotY: pivot ? Math.round(pivot.y) : null
    })
    const index = parts.value.findIndex(p => p.id === id)
    if (index >= 0) parts.value[index] = res.data
    return res.data
  }

  async function deletePart(id) {
    await api.delete(`/api/parts/${id}`)
    parts.value = parts.value.filter(p => p.id !== id)
    // 장착 중이던 슬롯은 기본 파츠(null)로 되돌림
    for (const key of Object.keys(preset.value)) {
      if (preset.value[key] === id) preset.value[key] = null
    }
  }

  return {
    preset,
    parts,
    layerOrder,
    rigPivots,
    fetchParts,
    fetchPreset,
    savePreset,
    uploadAndCreatePart,
    updatePart,
    deletePart
  }
})
