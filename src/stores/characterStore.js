import { t } from '@/i18n'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'
import { DEFAULT_LAYER_ORDER, parseRigPivots, serializeRigPivots } from '@/game/rigAppearance'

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
  const ownedIds = ref(new Set())
  const savedVersion = ref(0)
  let savedDraft = null
  let identityEpoch = 0
  function requireIdentity(epoch) { if (epoch !== identityEpoch) throw new Error(t('customize.identityChanged')) }
  const avatarGender = ref('female')
  const resolvedParts = ref([])
  function getSavedAppearance() {
    return JSON.parse(JSON.stringify(savedDraft ?? {
      preset: { headPartId: null, bodyPartId: null, armLPartId: null, armRPartId: null, legLPartId: null, legRPartId: null, accessoryPartId: null },
      layerOrder: [...DEFAULT_LAYER_ORDER], rigPivots: {},
    }))
  }
  function captureSaved() {
    savedDraft = JSON.parse(JSON.stringify({ preset: preset.value, layerOrder: layerOrder.value, rigPivots: rigPivots.value }))
  }
  function discardDraft() {
    if (!savedDraft) return
    const copy = JSON.parse(JSON.stringify(savedDraft))
    preset.value = copy.preset
    layerOrder.value = copy.layerOrder
    rigPivots.value = copy.rigPivots
  }
  function canEquip(part, userId) {
    return String(part.creatorId) === String(userId) || ownedIds.value.has(String(part.id)) || (part.isPublic === true && part.price === 0)
  }
  async function fetchInventory() {
    const epoch = identityEpoch
    const res = await api.get('/api/users/me/items')
    if (epoch !== identityEpoch) return new Set()
    ownedIds.value = new Set((res.data ?? []).map(item => String(item.part?.id)).filter(id => id !== 'undefined'))
    return ownedIds.value
  }

  // CSV → 배열 (유효 슬롯만, 빠진 슬롯은 기본 순서로 보충)
  function parseLayerOrder(csv) {
    if (!csv) return [...DEFAULT_LAYER_ORDER]
    const arr = csv.split(',').map(s => s.trim()).filter(t => DEFAULT_LAYER_ORDER.includes(t))
    return [...arr, ...DEFAULT_LAYER_ORDER.filter(t => !arr.includes(t))]
  }

  // 서버에서 가져온 전체 파츠 목록
  const parts = ref([])
  const marketParts = ref([])

  async function fetchParts(type = null) {
    const epoch = identityEpoch
    const params = type ? { type } : {}
    const res = await api.get('/api/character/parts', { params })
    if (epoch !== identityEpoch) return []
    parts.value = res.data
    return parts.value
  }

  async function fetchMarketParts() {
    const epoch = identityEpoch
    const res = await api.get('/api/parts')
    if (epoch !== identityEpoch) return []
    marketParts.value = (res.data ?? []).filter(part => part.isPublic === true)
    return marketParts.value
  }

  async function setPublication(id, isPublic) {
    const epoch = identityEpoch
    const res = await api.put(`/api/parts/${id}/publication`, { isPublic })
    requireIdentity(epoch)
    const index = parts.value.findIndex(part => String(part.id) === String(id))
    if (index >= 0) parts.value[index] = res.data
    marketParts.value = marketParts.value.filter(part => String(part.id) !== String(id))
    if (res.data.isPublic) marketParts.value.unshift(res.data)
    return res.data
  }

  async function fetchPreset() {
    const epoch = identityEpoch
    const res = await api.get('/api/character/preset')
    if (epoch !== identityEpoch) return null
    const data = res.data ?? {}
    avatarGender.value = data.avatarGender === 'male' ? 'male' : 'female'
    resolvedParts.value = Array.isArray(data.resolvedParts) ? data.resolvedParts : []
      preset.value = {
        headPartId:      data.headPartId      ?? null,
        bodyPartId:      data.bodyPartId      ?? null,
        armLPartId:      data.armLPartId      ?? null,
        armRPartId:      data.armRPartId      ?? null,
        legLPartId:      data.legLPartId      ?? null,
        legRPartId:      data.legRPartId      ?? null,
        accessoryPartId: data.accessoryPartId ?? null
      }
      layerOrder.value = parseLayerOrder(data.layerOrder)
      rigPivots.value = parseRigPivots(data.rigPivots)
      captureSaved()
    return preset.value
  }

  async function savePreset(presetData) {
    const epoch = identityEpoch
    const submitted = JSON.parse(JSON.stringify({ preset: presetData, layerOrder: layerOrder.value, rigPivots: rigPivots.value }))
    const res = await api.put('/api/character/preset', {
      ...submitted.preset,
      layerOrder: submitted.layerOrder.join(','),
      rigPivots: serializeRigPivots(submitted.rigPivots)
    })
    if (epoch !== identityEpoch) return res.data
    savedDraft = submitted
    savedVersion.value++
    // Free public parts become owned when saved; refresh without turning a successful save into an error.
    await fetchInventory().catch(() => {})
    return res.data
  }

  async function uploadAndCreatePart(file, name, partType, price = 0, pivot = null) {
    const epoch = identityEpoch
    // 1) 파일 업로드
    const formData = new FormData()
    formData.append('file', file)
    const uploadRes = await api.post('/api/uploads', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    requireIdentity(epoch)
    // 2) 파츠 생성 (pivot = 관절 캔버스 좌표, null이면 rigSpec 기본)
    const partRes = await api.post('/api/parts', {
      name, partType, imageUrl: uploadRes.data.url, price,
      pivotX: pivot ? Math.round(pivot.x) : null,
      pivotY: pivot ? Math.round(pivot.y) : null
    })
    requireIdentity(epoch)
    // 3) 로컬 목록에 즉시 추가
    parts.value.unshift(partRes.data)
    return partRes.data
  }

  async function updatePart(id, file, name, partType, price = 0, pivot = null) {
    const epoch = identityEpoch
    let imageUrl
    if (file) {
      const formData = new FormData()
      formData.append('file', file)
      const uploadRes = await api.post('/api/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      requireIdentity(epoch)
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
    const epoch = identityEpoch
    await api.delete(`/api/parts/${id}`)
    requireIdentity(epoch)
    parts.value = parts.value.filter(p => p.id !== id)
    marketParts.value = marketParts.value.filter(p => p.id !== id)
    // 장착 중이던 슬롯은 기본 파츠(null)로 되돌림
    for (const key of Object.keys(preset.value)) {
      if (preset.value[key] === id) preset.value[key] = null
    }
    if (savedDraft) for (const key of Object.keys(savedDraft.preset)) {
      if (String(savedDraft.preset[key]) === String(id)) savedDraft.preset[key] = null
    }
    savedVersion.value++
  }

  function reset() {
    identityEpoch++
    preset.value = { headPartId: null, bodyPartId: null, armLPartId: null, armRPartId: null, legLPartId: null, legRPartId: null, accessoryPartId: null }
    parts.value = []; marketParts.value = []; ownedIds.value = new Set()
    layerOrder.value = [...DEFAULT_LAYER_ORDER]; rigPivots.value = {}
    avatarGender.value = 'female'; resolvedParts.value = []; savedDraft = null; savedVersion.value++
  }
  return {
    reset, avatarGender, resolvedParts,
    preset,
    parts,
    marketParts,
    layerOrder,
    rigPivots,
    ownedIds,
    savedVersion,
    getSavedAppearance,
    canEquip,
    fetchInventory,
    discardDraft,
    fetchParts,
    fetchMarketParts,
    setPublication,
    fetchPreset,
    savePreset,
    uploadAndCreatePart,
    updatePart,
    deletePart
  }
})
