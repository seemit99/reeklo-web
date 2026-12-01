<template>
  <div class="character-view">
    <!-- 헤더 -->
    <header class="header">
      <h2 class="title">{{ t('customize.locker') }}</h2>
      <span class="nickname">@{{ userStore.user?.nickname }}</span>
      <button class="btn-bone" @click="openMarket">{{ t('customize.viewMarket') }}</button>
    </header>

    <div class="main-layout">
      <!-- 왼쪽: 카테고리 레일 -->
      <aside class="category-panel">
        <button
          v-for="cat in categories"
          :key="cat.value"
          class="cat-btn"
          :class="{ active: selectedCategory === cat.value }"
          @click="selectedCategory = cat.value"
        >
          <span class="cat-icon">{{ cat.icon }}</span>
          <span class="cat-label">{{ cat.label }}</span>
        </button>
      </aside>

      <!-- 가운데: 무대 미리보기 -->
      <section class="preview-panel">
        <div class="stage">
          <div class="stage-spotlight"></div>
          <div class="stage-floor"></div>
          <div class="preview-box" :class="{ 'no-float': editSkeleton }">
            <!-- 빈 슬롯은 기본 파츠로 채워서 인게임과 동일하게 표시 -->
            <img v-for="(url, idx) in layeredImages" :key="idx"
              :src="url" class="preview-layer" alt="" />
            <!-- 뼈대(졸라맨) 조정 오버레이 -->
            <svg
              v-if="editSkeleton"
              class="rig-edit-svg"
              viewBox="0 0 360 480"
              @pointerdown="onRigDown"
              @pointermove="onRigMove"
              @pointerup="onRigUp"
              @pointercancel="onRigUp"
            >
              <line
                v-for="(bone, slot) in effectiveBones" :key="'b' + slot"
                :x1="bone.from[0]" :y1="bone.from[1]"
                :x2="bone.to[0]"   :y2="bone.to[1]"
                class="rig-bone"
              />
              <circle
                v-for="(bone, slot) in effectiveBones" :key="'j' + slot"
                :cx="bone.from[0]" :cy="bone.from[1]" r="11"
                class="rig-joint"
                :class="{ moved: !!characterStore.rigPivots[slot], hot: rigDragSlot === slot }"
              />
            </svg>
          </div>
        </div>

        <!-- 뼈대 조정 툴바 -->
        <div class="bone-toolbar">
          <button class="btn-bone" :class="{ active: editSkeleton }" @click="editSkeleton = !editSkeleton">
            {{ t('customize.adjustRig') }}
          </button>
          <button v-if="editSkeleton && hasRigChanges" class="btn-bone reset" @click="resetRigPivots">
            {{ t('customize.resetDefaults') }}
          </button>
        </div>
        <p v-if="editSkeleton" class="bone-hint">
          {{ t('customize.rigHint') }}
        </p>

        <!-- 현재 장착 요약 -->
        <div class="equipped-summary">
          <div
            v-for="cat in categories"
            :key="cat.value"
            class="summary-slot"
            :class="{ custom: getEquippedPart(cat.value), active: selectedCategory === cat.value }"
            @click="selectedCategory = cat.value"
          >
            <span class="summary-icon">{{ cat.icon }}</span>
            <span class="summary-label">{{ cat.label }}</span>
            <span class="summary-name">
              {{ getEquippedPart(cat.value)?.name ?? (BASE_PARTS[cat.value] ? t('customize.default') : t('customize.none')) }}
            </span>
          </div>
        </div>

        <!-- 부위별 레이어 순서 -->
        <div class="layer-panel">
          <div class="layer-title">{{ t('customize.layerOrder') }} <span class="layer-hint">{{ t('customize.layerHint') }}</span></div>
          <div v-for="(slot, i) in layersFrontFirst" :key="slot" class="layer-row">
            <span class="layer-name">{{ catMeta(slot).icon }} {{ catMeta(slot).label }}</span>
            <span class="layer-btns">
              <button :disabled="i === 0" @click="moveLayer(slot, 1)">▲</button>
              <button :disabled="i === layersFrontFirst.length - 1" @click="moveLayer(slot, -1)">▼</button>
            </span>
          </div>
        </div>

        <p class="bone-hint">{{ t('customize.previewNote') }}</p>
        <p v-if="unownedPreview" class="bone-hint">{{ t('customize.unownedPreview') }}</p>
        <button class="btn-save" :disabled="saving || loading || !!loadError || unownedPreview" @click="handleSave">
          {{ saving ? t('customize.saving') : t('customize.saveLook') }}
        </button>
        <button class="btn-bone" :disabled="saving || loading" @click="characterStore.discardDraft()">{{ t('customize.revertLook') }}</button>
        <p v-if="saveMessage" class="save-msg" :class="{ error: saveError }">
          {{ saveMessage }}
        </p>
      </section>

      <!-- 오른쪽: 파츠 목록 -->
      <section class="parts-panel">
        <div class="panel-header">
          <h3>{{ t('customize.partsForCategory', { category: currentCategory.label }) }}</h3>
          <button class="btn-upload" @click="showUploadModal = true">{{ t('customize.upload') }}</button>
        </div>
        <p class="publication-note">{{ t('customize.publicationNote') }}</p>

        <div v-if="loading" class="loading-msg">{{ t('customize.loading') }}</div>
        <div v-else-if="loadError" class="loading-msg" role="alert">{{ loadError }} <button class="btn-bone" @click="loadCharacter">{{ t('customize.retry') }}</button></div>
        <div v-else class="parts-grid" :key="selectedCategory">
          <!-- 기본 파츠 카드 (삭제 불가, 장착 해제 = 기본으로 복귀) -->
          <div
            v-if="BASE_PARTS[selectedCategory]"
            class="part-card base-card"
            :class="{ equipped: !getEquippedPart(selectedCategory) }"
            :style="{ '--i': 0 }"
            @click="unequip(selectedCategory)"
          >
            <span class="base-tag">{{ t('customize.default') }}</span>
            <img :src="BASE_PARTS[selectedCategory].url" class="part-img" alt="" />
            <div class="part-name">{{ BASE_PARTS[selectedCategory].name }}</div>
            <div v-if="!getEquippedPart(selectedCategory)" class="equipped-badge">{{ t('customize.preview') }}</div>
          </div>
          <!-- 기본 파츠가 없는 슬롯(악세서리)은 '없음' 카드 -->
          <div
            v-else
            class="part-card unequip-card"
            :class="{ equipped: !getEquippedPart(selectedCategory) }"
            :style="{ '--i': 0 }"
            @click="unequip(selectedCategory)"
          >
            <div class="part-img-placeholder">✕</div>
            <div class="part-name">{{ t('customize.none') }}</div>
            <div v-if="!getEquippedPart(selectedCategory)" class="equipped-badge">{{ t('customize.preview') }}</div>
          </div>

          <div
            v-for="(part, idx) in filteredParts"
            :key="part.id"
            class="part-card"
            :class="{ equipped: isEquipped(part) }"
            :style="{ '--i': idx + 1 }"
            @click="toggleEquip(part)"
            @dblclick.stop.prevent="openPartEditor(part)"
          >
            <img v-if="part.imageUrl" :src="part.imageUrl" class="part-img" alt="" />
            <div v-else class="part-img-placeholder">{{ currentCategory.icon }}</div>
            <div class="part-name">{{ part.name }}</div>
            <small>{{ isMine(part) ? (part.isPublic ? t('customize.myPublic') : t('customize.myPrivate')) : characterStore.canEquip(part, userStore.user?.id) ? (part.price === 0 && part.isPublic ? t('customize.free') : t('customize.owned')) : t('customize.unownedPrice', { price: n(part.price) }) }}</small>
            <div v-if="isEquipped(part)" class="equipped-badge">{{ t('customize.preview') }}</div>
            <button v-if="isMine(part)" class="publish-btn" :disabled="publicationBusy !== null" @click.stop="togglePublication(part)" @dblclick.stop>
              {{ publicationBusy === part.id ? t('customize.changing') : part.isPublic ? t('customize.unpublish') : t('customize.publish') }}
            </button>
            <!-- 내가 만든 파츠만 삭제 가능 (두 번 눌러 확정) -->
            <button
              v-if="isMine(part)"
              class="btn-delete"
              :title="t('customize.deleteTitle')"
              :class="{ confirm: pendingDeleteId === part.id }"
              @click.stop="handleDelete(part)"
              @dblclick.stop
            >
              {{ pendingDeleteId === part.id ? t('customize.confirmDelete') : t('customize.delete') }}
            </button>
          </div>

          <div v-if="filteredParts.length === 0 && !BASE_PARTS[selectedCategory]" class="empty-msg">
            {{ t('customize.emptyCategory') }}<br/>
            <button class="link-btn" @click="showUploadModal = true">{{ t('customize.uploadPrompt') }}</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 업로드 모달 (정렬 에디터 포함) -->
    <div v-if="showUploadModal" class="modal-overlay" @click.self="closeUpload">
      <div class="modal" :class="{ wide: editorImg }">
        <h3>{{ editingPart ? t('customize.editPart') : t('customize.newPart') }}</h3>
        <p class="publication-note">{{ editingPart?.isPublic ? t('customize.publicEditNote') : t('customize.privateEditNote') }}</p>

        <div class="upload-body">
          <!-- 정렬 에디터 — 파일 선택 후 표시 -->
          <div v-if="editorImg" class="align-wrap">
            <div class="align-scaler">
            <div
              class="align-stage"
              :class="{ grabbing: isDragging, pinning: pinMode }"
              @pointerdown="onDragStart"
              @pointermove="onDragMove"
              @pointerup="onDragEnd"
              @pointercancel="onDragEnd"
              @wheel.prevent="onWheelZoom"
            >
              <template v-if="showGhost">
                <img v-for="(url, i) in ghostLayers" :key="i" :src="url" class="ghost-layer" alt="" />
              </template>
              <img
                :src="editorImg.src"
                class="align-img"
                :style="alignImgStyle"
                alt=""
                draggable="false"
              />
              <!-- 졸라맨 뼈대 오버레이 -->
              <svg class="skeleton-svg" viewBox="0 0 360 480">
                <circle
                  :cx="HEAD_CIRCLE.cx" :cy="HEAD_CIRCLE.cy" :r="HEAD_CIRCLE.r"
                  class="bone" :class="{ hot: uploadForm.partType === 'HEAD' }"
                />
                <line
                  v-for="(bone, slot) in effectiveBones" :key="slot"
                  :x1="bone.from[0]" :y1="bone.from[1]"
                  :x2="bone.to[0]"   :y2="bone.to[1]"
                  class="bone" :class="{ hot: uploadForm.partType === slot }"
                />
                <circle
                  v-for="(bone, slot) in effectiveBones" :key="'j' + slot"
                  :cx="bone.from[0]" :cy="bone.from[1]" r="4"
                  class="joint" :class="{ hot: uploadForm.partType === slot }"
                />
                <!-- 선택된 뼈의 관절(시작)/끝 타깃 -->
                <g v-if="activeBone">
                  <circle :cx="activeBone.from[0]" :cy="activeBone.from[1]" r="8" class="bone-end start" />
                  <circle :cx="activeBone.to[0]" :cy="activeBone.to[1]" r="8" class="bone-end tip" />
                </g>
              </svg>
              <!-- 내 그림에 찍은 핀 -->
              <div
                v-for="(p, i) in stagePins" :key="'pin' + i"
                class="pin-dot" :class="i === 0 ? 'start' : 'tip'"
                :style="{ left: p.x + 'px', top: p.y + 'px' }"
              />
            </div>
            </div>
            <p class="align-hint" :class="{ hot: pinMode }">{{ alignHint }}</p>
          </div>

          <div class="upload-fields">
            <div class="form-group">
              <label>{{ t('customize.imageFile') }}</label>
              <input type="file" accept="image/*" @change="onFileChange" />
              <span class="form-hint">{{ editingPart ? t('customize.replaceImageHint') : t('customize.imageHint') }}</span>
            </div>
            <div class="form-group">
              <label>{{ t('customize.partName') }}</label>
              <input v-model="uploadForm.name" type="text" :placeholder="t('customize.namePlaceholder')" />
            </div>
            <div class="form-group">
              <label>{{ t('customize.partType') }}</label>
              <select v-model="uploadForm.partType" :disabled="!!editingPart">
                <option v-for="cat in categories" :key="cat.value" :value="cat.value">
                  {{ cat.icon }} {{ cat.label }}
                </option>
              </select>
            </div>
            <div class="form-group">
              <label>{{ t('customize.marketPrice') }}</label>
              <input v-model.number="uploadForm.price" type="number" min="0" step="1" />
            </div>

            <template v-if="editorImg">
              <button
                v-if="activeBone"
                class="btn-pin"
                :class="{ active: pinMode }"
                @click="togglePinMode"
              >
                {{ pinMode ? t('customize.cancelPins') : t('customize.fitSkeleton') }}
              </button>
              <p v-if="activeBone" class="pin-guide">
                <span class="dot start"></span> {{ activeBone.label[0] }} →
                <span class="dot tip"></span> {{ activeBone.label[1] }}
                {{ t('customize.pinGuide') }}
              </p>
              <div class="form-group">
                <label>{{ t('customize.scale', { value: n(Math.round(editor.scale * 100)) }) }}</label>
                <input type="range" min="0.05" max="3" step="0.01" v-model.number="editor.scale" />
              </div>
              <div class="form-group">
                <label>{{ t('customize.rotation', { value: n(editor.rotation) }) }}</label>
                <input type="range" min="-180" max="180" step="1" v-model.number="editor.rotation" />
              </div>
              <div class="editor-actions">
                <button class="btn-mini" @click="fitImage">{{ t('customize.initialSize') }}</button>
                <button class="btn-mini" @click="fillImage">{{ t('customize.fillCanvas') }}</button>
                <button v-if="boneOverride" class="btn-mini" @click="boneOverride = null">{{ t('customize.resetJoints') }}</button>
              </div>
              <label class="ghost-toggle">
                <input type="checkbox" v-model="showGhost" /> {{ t('customize.ghost') }}
              </label>
            </template>

            <p v-if="uploadError" class="error-msg">{{ uploadError }}</p>
            <div class="modal-actions">
              <button class="btn-cancel" @click="closeUpload">{{ t('customize.cancel') }}</button>
              <button class="btn-confirm" :disabled="uploading" @click="handleUpload">
                {{ uploading ? t('customize.saving') : (editingPart ? t('customize.saveEdits') : t('customize.add')) }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { translateServerMessage } from '@/i18n'
import { useRoute, useRouter } from 'vue-router'
import { useCharacterStore } from '@/stores/characterStore'
import { useUserStore } from '@/stores/userStore'
import { RIG_SPEC } from '@/game/rigSpec'
import { BASE_SLOTS, basePartUrl } from '@/game/baseAppearance'

const { t, n } = useI18n({ useScope: 'global' })
const characterStore = useCharacterStore()
const userStore = useUserStore()
const route = useRoute()
const router = useRouter()
function openMarket() {
  if (route.name === 'Plaza') router.replace({ query: { ...route.query, panel: 'marketplace' } })
  else router.push('/marketplace')
}
const loadError = ref('')

const categories = computed(() => [
  { label: t('customize.head'),     value: 'HEAD',      icon: '🎭' },
  { label: t('customize.body'),     value: 'BODY',      icon: '👕' },
  { label: t('customize.armL'),     value: 'ARM_L',     icon: '💪' },
  { label: t('customize.armR'),   value: 'ARM_R',     icon: '🦾' },
  { label: t('customize.legL'),   value: 'LEG_L',     icon: '👖' },
  { label: t('customize.legR'), value: 'LEG_R',     icon: '🦵' },
  { label: t('customize.accessory'), value: 'ACCESSORY', icon: '✨' }
])

// 기본(베이스) 파츠 — 인게임 리그가 빈 슬롯에 쓰는 그 이미지. 삭제 불가.
const BASE_PARTS = computed(() => Object.fromEntries(Object.entries(BASE_SLOTS).map(([type, slot]) => [type, { name: t('customize.defaultPart', { category: categories.value.find(item => item.value === type)?.label ?? '' }), url: basePartUrl(slot) }])))

const selectedCategory = ref('HEAD')
const loading = ref(false)
const saving = ref(false)
const saveMessage = ref('')
const saveError = ref(false)
const pendingDeleteId = ref(null)
const publicationBusy = ref(null)
let pendingDeleteTimer = null

const showUploadModal = ref(false)
const uploading = ref(false)
const uploadError = ref('')
const editingPart = ref(null)
const uploadForm = ref({ file: null, name: '', partType: 'HEAD', price: 0 })

// ── 정렬 에디터 상태 ──────────────────────────
// 캔버스 좌표계는 표준 규격 360x480. x/y는 업로드 이미지 "중심"의 캔버스 좌표.
const CANVAS_W = RIG_SPEC.canvasWidth
const CANVAS_H = RIG_SPEC.canvasHeight

// 졸라맨 뼈대 — from은 rigSpec 관절 피벗(고정), to는 기본 파츠에서 측정한 끝점.
// 사용자가 그림 위에 [관절, 끝] 핀 2개를 찍으면 이 선분에 자동 정합한다.
const BONES = computed(() => ({
  HEAD:  { from: [182, 229], to: [182, 46],  label: [t('customize.neckUnderChin'), t('customize.crown')] },
  BODY:  { from: [182, 229], to: [179, 318], label: [t('customize.neck'), t('customize.hip')] },
  ARM_L: { from: [150, 219], to: [142, 310], label: [t('customize.shoulder'), t('customize.fingertips')] },
  ARM_R: { from: [214, 215], to: [236, 306], label: [t('customize.shoulder'), t('customize.fingertips')] },
  LEG_L: { from: [148, 309], to: [133, 424], label: [t('customize.hip'), t('customize.toes')] },
  LEG_R: { from: [210, 326], to: [198, 433], label: [t('customize.hip'), t('customize.toes')] }
  // ACCESSORY: 뼈 없음 — 고스트 보고 자유 배치
}))
const HEAD_CIRCLE = { cx: 182, cy: 149, r: 85 }

const editorImg = ref(null)   // HTMLImageElement
const editor = ref({ x: CANVAS_W / 2, y: CANVAS_H / 2, scale: 1, rotation: 0 })
const showGhost = ref(true)
const isDragging = ref(false)
const pinMode = ref(false)
const pins = ref([])          // 그림 로컬 좌표의 [관절, 끝] 핀
const boneOverride = ref(null) // 사용자가 옮긴 관절/끝 좌표 { from, to }
let dragOrigin = null
let editorObjectUrl = null

const ghostLayers = computed(() =>
  LAYER_ORDER.map(slot => BASE_PARTS.value[slot]?.url).filter(Boolean)
)

// 사용자 뼈대 조정값(rigPivots)을 반영한 졸라맨 — 관절을 옮기면 뼈 전체가 평행이동
const effectiveBones = computed(() => {
  const out = {}
  for (const [slot, bone] of Object.entries(BONES.value)) {
    const p = characterStore.rigPivots[slot]
    if (!p) { out[slot] = bone; continue }
    const dx = p.x - bone.from[0]
    const dy = p.y - bone.from[1]
    out[slot] = { ...bone, from: [p.x, p.y], to: [bone.to[0] + dx, bone.to[1] + dy] }
  }
  return out
})

const activeBone = computed(() => {
  const base = effectiveBones.value[uploadForm.value.partType]
  if (!base) return null
  return boneOverride.value ? { ...base, ...boneOverride.value } : base
})

// ── 뼈대(졸라맨) 조정 모드 ────────────────────
const editSkeleton = ref(false)
const rigDragSlot = ref(null)
const hasRigChanges = computed(() => Object.keys(characterStore.rigPivots).length > 0)

function resetRigPivots() {
  characterStore.rigPivots = {}
}

function svgToCanvas(e) {
  const rect = e.currentTarget.getBoundingClientRect()
  return {
    x: (e.clientX - rect.left) * CANVAS_W / rect.width,
    y: (e.clientY - rect.top) * CANVAS_H / rect.height
  }
}
function onRigDown(e) {
  const pt = svgToCanvas(e)
  let best = null
  let bestD = 26
  for (const [slot, bone] of Object.entries(effectiveBones.value)) {
    const d = Math.hypot(pt.x - bone.from[0], pt.y - bone.from[1])
    if (d < bestD) { bestD = d; best = slot }
  }
  if (!best) return
  rigDragSlot.value = best
  e.currentTarget.setPointerCapture(e.pointerId)
}
function onRigMove(e) {
  if (!rigDragSlot.value) return
  const pt = svgToCanvas(e)
  characterStore.rigPivots[rigDragSlot.value] = {
    x: Math.min(CANVAS_W, Math.max(0, Math.round(pt.x))),
    y: Math.min(CANVAS_H, Math.max(0, Math.round(pt.y)))
  }
}
function onRigUp() {
  rigDragSlot.value = null
}

const alignHint = computed(() => {
  if (pinMode.value && activeBone.value) {
    const [a, b] = activeBone.value.label
    if (pins.value.length === 0) return t('customize.firstPin', { point: a })
    return t('customize.secondPin', { point: b })
  }
  if (pins.value.length === 2) return t('customize.aligned')
  return t('customize.alignHint')
})

// 파츠 타입을 바꾸면 핀/관절 조정 초기화
watch(() => uploadForm.value.partType, () => {
  pins.value = []
  pinMode.value = false
  boneOverride.value = null
})

function togglePinMode() {
  pinMode.value = !pinMode.value
  pins.value = []
}

// 스테이지(캔버스) 좌표 ↔ 그림 로컬 좌표 변환
function stageToImageLocal(sx, sy) {
  const { x, y, scale, rotation } = editor.value
  const rad = -rotation * Math.PI / 180
  const dx = sx - x
  const dy = sy - y
  return {
    x: (dx * Math.cos(rad) - dy * Math.sin(rad)) / scale + editorImg.value.naturalWidth / 2,
    y: (dx * Math.sin(rad) + dy * Math.cos(rad)) / scale + editorImg.value.naturalHeight / 2
  }
}
function imageLocalToStage(p) {
  const { x, y, scale, rotation } = editor.value
  const rad = rotation * Math.PI / 180
  const dx = (p.x - editorImg.value.naturalWidth / 2) * scale
  const dy = (p.y - editorImg.value.naturalHeight / 2) * scale
  return {
    x: x + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: y + dx * Math.sin(rad) + dy * Math.cos(rad)
  }
}

const stagePins = computed(() =>
  editorImg.value ? pins.value.map(imageLocalToStage) : []
)

// 스테이지가 CSS transform으로 축소(모바일)돼도 포인터 좌표를 360x480 공간으로 정규화
function stagePoint(e) {
  const rect = e.currentTarget.getBoundingClientRect()
  return {
    x: (e.clientX - rect.left) * CANVAS_W / rect.width,
    y: (e.clientY - rect.top) * CANVAS_H / rect.height,
    k: CANVAS_W / rect.width, // 화면px → 스테이지px 변환 비율 (드래그 delta용)
  }
}

function placePin(e) {
  const pt = stagePoint(e)
  pins.value.push(stageToImageLocal(pt.x, pt.y))
  if (pins.value.length === 2) {
    fitToBone()
    pinMode.value = false
  }
}

// 핀 2개([관절, 끝])를 선택한 뼈 선분에 정합 — 위치/회전/크기 자동 계산
function fitToBone() {
  const bone = activeBone.value
  const img = editorImg.value
  if (!bone || !img || pins.value.length < 2) return
  const [p1, p2] = pins.value
  const vx = p2.x - p1.x
  const vy = p2.y - p1.y
  const vlen = Math.hypot(vx, vy)
  if (vlen < 2) return
  const bx = bone.to[0] - bone.from[0]
  const by = bone.to[1] - bone.from[1]
  const scale = Math.hypot(bx, by) / vlen
  let rotation = (Math.atan2(by, bx) - Math.atan2(vy, vx)) * 180 / Math.PI
  rotation = ((rotation + 180) % 360 + 360) % 360 - 180   // [-180, 180] 정규화
  // 핀 ①(관절)이 뼈 시작점에 오도록 그림 중심 위치 계산
  const rad = rotation * Math.PI / 180
  const dx = p1.x - img.naturalWidth / 2
  const dy = p1.y - img.naturalHeight / 2
  editor.value = {
    x: bone.from[0] - scale * (dx * Math.cos(rad) - dy * Math.sin(rad)),
    y: bone.from[1] - scale * (dx * Math.sin(rad) + dy * Math.cos(rad)),
    scale,
    rotation: Math.round(rotation * 10) / 10
  }
}

const alignImgStyle = computed(() => {
  if (!editorImg.value) return {}
  const { x, y, scale, rotation } = editor.value
  const w = editorImg.value.naturalWidth
  const h = editorImg.value.naturalHeight
  return {
    width: w + 'px',
    height: h + 'px',
    left: (-w / 2) + 'px',
    top: (-h / 2) + 'px',
    transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scale})`
  }
})

function fitImage() {
  const img = editorImg.value
  if (!img) return
  editor.value = {
    x: CANVAS_W / 2,
    y: CANVAS_H / 2,
    scale: Math.min(CANVAS_W / img.naturalWidth, CANVAS_H / img.naturalHeight) * 0.7,
    rotation: 0
  }
}

// 이미 표준 규격(3:4 제자리 배치)으로 만든 이미지용 — 캔버스에 정확히 겹침
function fillImage() {
  const img = editorImg.value
  if (!img) return
  editor.value = {
    x: CANVAS_W / 2,
    y: CANVAS_H / 2,
    scale: Math.min(CANVAS_W / img.naturalWidth, CANVAS_H / img.naturalHeight),
    rotation: 0
  }
}

function onDragStart(e) {
  if (!editorImg.value) return
  if (pinMode.value) { placePin(e); return }
  const pt = stagePoint(e)
  const sx = pt.x
  const sy = pt.y
  // 관절/끝 마커 근처면 마커 드래그 (관절 위치 조정)
  const bone = activeBone.value
  if (bone) {
    for (const end of ['from', 'to']) {
      if (Math.hypot(sx - bone[end][0], sy - bone[end][1]) < 14) {
        if (!boneOverride.value) {
          boneOverride.value = { from: [...bone.from], to: [...bone.to] }
        }
        isDragging.value = true
        dragOrigin = { boneEnd: end }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
    }
  }
  isDragging.value = true
  dragOrigin = { sx: e.clientX, sy: e.clientY, ox: editor.value.x, oy: editor.value.y, k: pt.k }
  e.currentTarget.setPointerCapture(e.pointerId)
}
function onDragMove(e) {
  if (!isDragging.value) return
  if (dragOrigin?.boneEnd) {
    const pt = stagePoint(e)
    const cx = Math.min(CANVAS_W, Math.max(0, Math.round(pt.x)))
    const cy = Math.min(CANVAS_H, Math.max(0, Math.round(pt.y)))
    boneOverride.value = { ...boneOverride.value, [dragOrigin.boneEnd]: [cx, cy] }
    return
  }
  editor.value.x = dragOrigin.ox + (e.clientX - dragOrigin.sx) * (dragOrigin.k ?? 1)
  editor.value.y = dragOrigin.oy + (e.clientY - dragOrigin.sy) * (dragOrigin.k ?? 1)
}
function onDragEnd() {
  isDragging.value = false
  dragOrigin = null
}
function onWheelZoom(e) {
  if (!editorImg.value) return
  const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
  editor.value.scale = Math.min(5, Math.max(0.02, editor.value.scale * factor))
}

// 에디터 변환을 적용해 표준 규격 고해상도(720x960) PNG로 합성
async function exportAlignedFile() {
  const img = editorImg.value
  const { x, y, scale, rotation } = editor.value
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W * 2
  canvas.height = CANVAS_H * 2
  const ctx = canvas.getContext('2d')
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.translate(x, y)
  ctx.rotate(rotation * Math.PI / 180)
  ctx.scale(scale, scale)
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  return new File([blob], 'part.png', { type: 'image/png' })
}

function closeUpload() {
  showUploadModal.value = false
  uploadError.value = ''
  editingPart.value = null
  uploadForm.value = { file: null, name: '', partType: 'HEAD', price: 0 }
  editorImg.value = null
  pins.value = []
  pinMode.value = false
  boneOverride.value = null
  if (editorObjectUrl) { URL.revokeObjectURL(editorObjectUrl); editorObjectUrl = null }
}

async function openPartEditor(part) {
  if (!isMine(part)) return
  editingPart.value = part
  uploadForm.value = {
    file: null,
    name: part.name,
    partType: part.partType,
    price: part.price ?? 0
  }
  showUploadModal.value = true
  await nextTick()

  const img = new Image()
  img.onload = () => {
    editorImg.value = img
    fitImage()
    const base = effectiveBones.value[part.partType]
    if (base && part.pivotX != null && part.pivotY != null) {
      const dx = part.pivotX - base.from[0]
      const dy = part.pivotY - base.from[1]
      boneOverride.value = {
        from: [part.pivotX, part.pivotY],
        to: [base.to[0] + dx, base.to[1] + dy]
      }
    }
  }
  img.onerror = () => { uploadError.value = t('customize.imageLoadError') }
  img.src = part.imageUrl
}

const currentCategory = computed(() =>
  categories.value.find(c => c.value === selectedCategory.value)
)

const filteredParts = computed(() =>
  characterStore.parts.filter(p => p.partType === selectedCategory.value)
)
const unownedPreview = computed(() => Object.values(characterStore.preset).some(id => {
  if (id == null) return false
  const part = characterStore.parts.find(p => String(p.id) === String(id))
  return !part || !characterStore.canEquip(part, userStore.user?.id)
}))

const SLOT_KEY_MAP = {
  HEAD:      'headPartId',
  BODY:      'bodyPartId',
  ARM_L:     'armLPartId',
  ARM_R:     'armRPartId',
  LEG_L:     'legLPartId',
  LEG_R:     'legRPartId',
  ACCESSORY: 'accessoryPartId',
}

function slotKey(partType) {
  return SLOT_KEY_MAP[partType] ?? `${partType.toLowerCase()}PartId`
}

function isEquipped(part) {
  return characterStore.preset[slotKey(part.partType)] === part.id
}

function isMine(part) {
  return String(part.creatorId) === String(userStore.user?.id)
}

function getEquippedPart(partType) {
  const partId = characterStore.preset[slotKey(partType)]
  if (!partId) return null
  return characterStore.parts.find(p => p.id === partId) ?? null
}

function toggleEquip(part) {
  const key = slotKey(part.partType)
  characterStore.preset[key] = characterStore.preset[key] === part.id ? null : part.id
}

function unequip(partType) {
  characterStore.preset[slotKey(partType)] = null
}

async function handleDelete(part) {
  // 1차 클릭: 확인 대기 → 2차 클릭: 삭제 확정
  if (pendingDeleteId.value !== part.id) {
    pendingDeleteId.value = part.id
    clearTimeout(pendingDeleteTimer)
    pendingDeleteTimer = setTimeout(() => { pendingDeleteId.value = null }, 2500)
    return
  }
  clearTimeout(pendingDeleteTimer)
  pendingDeleteId.value = null
  try {
    await characterStore.deletePart(part.id)
  } catch (e) {
    saveError.value = true
    saveMessage.value = t('customize.deleteFailed', { message: translateServerMessage(e.response?.data?.message || e.message, t('customize.deleteFallback')) })
    setTimeout(() => { saveMessage.value = '' }, 3000)
  }
}

async function togglePublication(part) {
  if (publicationBusy.value !== null || !isMine(part)) return
  publicationBusy.value = part.id
  saveMessage.value = ''
  saveError.value = false
  try {
    const updated = await characterStore.setPublication(part.id, !part.isPublic)
    saveMessage.value = updated.isPublic ? t('customize.published') : t('customize.unpublished')
  } catch (e) {
    saveError.value = true
    saveMessage.value = translateServerMessage(e.response?.data?.message, t('customize.publicationError'))
  } finally {
    publicationBusy.value = null
  }
}

// 기본 레이어 순서 (고스트 표시용 — 미리보기는 사용자 순서를 따름)
const LAYER_ORDER = ['ARM_L', 'LEG_R', 'LEG_L', 'BODY', 'ARM_R', 'HEAD', 'ACCESSORY']

// 빈 슬롯은 기본 파츠 이미지로 채워 인게임 모습과 동일하게 합성 (사용자 레이어 순서 반영)
const layeredImages = computed(() => {
  return characterStore.layerOrder
    .map(slot => {
      const partId = characterStore.preset[SLOT_KEY_MAP[slot]]
      if (partId) {
        return characterStore.parts.find(p => p.id === partId)?.imageUrl
          ?? BASE_PARTS.value[slot]?.url ?? null
      }
      return BASE_PARTS.value[slot]?.url ?? null
    })
    .filter(Boolean)
})

// ── 레이어 순서 UI ────────────────────────────
const layersFrontFirst = computed(() => [...characterStore.layerOrder].reverse())

function catMeta(type) {
  return categories.value.find(c => c.value === type)
}

// dir +1 = 앞으로(배열 뒤쪽), -1 = 뒤로
function moveLayer(slot, dir) {
  const arr = [...characterStore.layerOrder]
  const i = arr.indexOf(slot)
  const j = i + dir
  if (i < 0 || j < 0 || j >= arr.length) return
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  characterStore.layerOrder = arr
}

async function handleSave() {
  if (saving.value || loading.value || loadError.value || unownedPreview.value) return
  saving.value = true
  saveMessage.value = ''
  saveError.value = false
  try {
    await characterStore.savePreset({ ...characterStore.preset })
    saveMessage.value = t('customize.saved')
  } catch (e) {
    saveError.value = true
    saveMessage.value = t('customize.saveFailed', { message: translateServerMessage(e.response?.data?.message || e.message, t('customize.saveFallback')) })
  } finally {
    saving.value = false
    setTimeout(() => { saveMessage.value = '' }, 3000)
  }
}

function onFileChange(e) {
  const file = e.target.files[0] || null
  uploadForm.value.file = file
  editorImg.value = null
  pins.value = []
  pinMode.value = false
  if (editorObjectUrl) { URL.revokeObjectURL(editorObjectUrl); editorObjectUrl = null }
  if (!file) return
  const img = new Image()
  img.onload = () => {
    editorImg.value = img
    fitImage()
  }
  editorObjectUrl = URL.createObjectURL(file)
  img.src = editorObjectUrl
}

async function handleUpload() {
  uploadError.value = ''
  if (!editingPart.value && !uploadForm.value.file) { uploadError.value = t('customize.selectFile'); return }
  if (!uploadForm.value.name.trim()) { uploadError.value = t('customize.enterName'); return }
  uploading.value = true
  try {
    // 에디터에서 맞춘 위치/크기/회전을 표준 규격 캔버스에 구워서 업로드
    const file = editorImg.value ? await exportAlignedFile() : uploadForm.value.file
    // 관절(피벗) = 뼈 시작점 — 사용자가 옮겼으면 그 좌표가 게임 회전축이 됨
    const pivot = activeBone.value
      ? { x: activeBone.value.from[0], y: activeBone.value.from[1] }
      : null
    const oldPart = editingPart.value
    const newPart = oldPart
      ? await characterStore.updatePart(
          oldPart.id, file, uploadForm.value.name.trim(), uploadForm.value.partType,
          Math.max(0, Number(uploadForm.value.price) || 0), pivot)
      : await characterStore.uploadAndCreatePart(
          file, uploadForm.value.name.trim(), uploadForm.value.partType,
          Math.max(0, Number(uploadForm.value.price) || 0), pivot)
    if (oldPart && oldPart.partType !== newPart.partType) {
      const oldKey = slotKey(oldPart.partType)
      if (characterStore.preset[oldKey] === oldPart.id) characterStore.preset[oldKey] = null
    }
    // 업로드한 파츠 즉시 장착
    characterStore.preset[slotKey(newPart.partType)] = newPart.id
    selectedCategory.value = newPart.partType
    closeUpload()
  } catch (e) {
    uploadError.value = t('customize.uploadFailed', { message: translateServerMessage(e.response?.data?.message || e.message, t('customize.uploadFallback')) })
  } finally {
    uploading.value = false
  }
}

async function loadCharacter() {
  loading.value = true
  loadError.value = ''
  try {
    await Promise.all([userStore.fetchMe(), characterStore.fetchParts(), characterStore.fetchInventory(), characterStore.fetchPreset()])
  } catch (e) {
    loadError.value = translateServerMessage(e.response?.data?.message, t('customize.loadCharacterError'))
  } finally {
    loading.value = false
  }
}
onMounted(loadCharacter)
onUnmounted(() => {
  clearTimeout(pendingDeleteTimer)
  characterStore.discardDraft()
})
</script>

<style scoped>
.publication-note { font-size: 12px; line-height: 1.6; color: #9db3c5; margin: 10px 0; }
.publish-btn { display: block; width: 100%; margin-top: 7px; padding: 7px; border: 1px solid #3d647a; border-radius: 7px; color: #bcecff; background: #153044; cursor: pointer; font-size: 12px; }
.publish-btn:disabled { opacity: .55; cursor: default; }
.character-view {
  --bg-deep:   #0b1118;
  --bg-panel:  rgba(17, 26, 36, .72);
  --bg-tile:   rgba(255, 255, 255, .07);
  --line:      rgba(255, 255, 255, .15);
  --accent:    #38bdf8;
  --accent-soft: #7dd3fc;
  --cyan:      #22d3ee;
  --amber:     #fbbf24;
  --text-dim:  #94a3b8;

  height: 100vh;
  height: var(--app-vh, 100dvh); /* 모바일: 실제 보이는 높이, Electron: 타이틀바 제외 */
  color: #e5edf3;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(ellipse 80% 50% at 50% -10%, #0c2634 0%, transparent 60%),
    radial-gradient(ellipse 60% 40% at 85% 110%, #042f3c 0%, transparent 55%),
    var(--bg-deep);
  position: relative;
}
/* 스캔라인 오버레이 */
.character-view::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg, rgba(255,255,255,0.018) 0 1px, transparent 1px 3px
  );
  z-index: 1;
}
.character-view > * { position: relative; z-index: 2; }

/* ── 헤더 ─────────────────────────────────── */
.header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  background: rgba(11, 17, 24, 0.68);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
  border-bottom: 1px solid var(--line);
  flex-shrink: 0;
}
.title {
  margin: 0; flex: 1;
  text-align: center;
  font-family: var(--font-pixel);
  font-size: 1.05rem;
  letter-spacing: 0.12em;
  color: #fff;
  text-shadow: 0 0 14px rgba(56, 189, 248, 0.8), 2px 2px 0 #0c2634;
}
.btn-back {
  padding: 7px 14px;
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--text-dim);
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.8rem;
  white-space: nowrap;
  transition: all 0.15s;
}
.btn-back:hover { border-color: var(--accent); color: #fff; }
.nickname {
  font-family: var(--font-pixel);
  font-size: 0.78rem;
  color: var(--cyan);
  background: rgba(34, 211, 238, 0.08);
  border: 1px solid rgba(34, 211, 238, 0.25);
  border-radius: 999px;
  padding: 4px 12px;
  white-space: nowrap;
}

/* ── 3단 레이아웃 ─────────────────────────── */
.main-layout {
  display: grid;
  grid-template-columns: 96px 1fr 300px;
  flex: 1;
  overflow: hidden;
}

/* ── 카테고리 레일 ────────────────────────── */
.category-panel {
  background: rgba(17, 26, 36, 0.58);
  backdrop-filter: blur(18px) saturate(130%);
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  padding: 14px 8px;
  gap: 6px;
  overflow-y: auto;
}
.cat-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 11px 4px 9px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
}
.cat-btn:hover { background: rgba(56, 189, 248, 0.08); color: #d7e3ea; }
.cat-btn.active {
  background: rgba(56, 189, 248, 0.14);
  border-color: rgba(56, 189, 248, 0.5);
  color: var(--accent-soft);
}
.cat-btn.active::before {
  content: '';
  position: absolute;
  left: -8px; top: 50%;
  transform: translateY(-50%);
  width: 3px; height: 60%;
  background: var(--cyan);
  border-radius: 0 2px 2px 0;
  box-shadow: 0 0 8px var(--cyan);
}
.cat-icon { font-size: 1.4rem; }
.cat-label { font-family: var(--font-pixel); font-size: 0.62rem; letter-spacing: 0.05em; }

/* ── 무대(미리보기) ───────────────────────── */
.preview-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 20px 16px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
  gap: 14px;
}
.stage {
  position: relative;
  width: 240px;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding: 10px 0 18px;
}
.stage-spotlight {
  position: absolute;
  top: -10px; left: 50%;
  transform: translateX(-50%);
  width: 220px; height: 110%;
  background: linear-gradient(180deg,
    rgba(125, 211, 252, 0.14) 0%,
    rgba(34, 211, 238, 0.05) 55%,
    transparent 100%);
  clip-path: polygon(32% 0, 68% 0, 100% 100%, 0 100%);
  pointer-events: none;
}
.stage-floor {
  position: absolute;
  bottom: 6px; left: 50%;
  transform: translateX(-50%);
  width: 170px; height: 34px;
  background: radial-gradient(ellipse at center,
    rgba(56, 189, 248, 0.45) 0%,
    rgba(34, 211, 238, 0.12) 55%,
    transparent 72%);
  filter: blur(2px);
}
.preview-box {
  /* 표준 파츠 규격 360x480 = 3:4 */
  width: 195px;
  aspect-ratio: 3 / 4;
  position: relative;
  animation: char-float 3.2s ease-in-out infinite;
}
@keyframes char-float {
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(-7px); }
}
.preview-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 10px 14px rgba(0, 0, 0, 0.55));
}

/* ── 장착 요약 ────────────────────────────── */
.equipped-summary {
  width: 100%;
  max-width: 280px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.summary-slot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--bg-panel);
  border: 1px solid var(--line);
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.15s;
}
.summary-slot:hover { border-color: rgba(56, 189, 248, 0.45); }
.summary-slot.active { border-color: var(--accent); background: rgba(56, 189, 248, 0.1); }
.summary-icon { font-size: 0.85rem; }
.summary-label {
  font-family: var(--font-pixel);
  font-size: 0.66rem;
  color: var(--text-dim);
  width: 52px;
  flex-shrink: 0;
}
.summary-name {
  font-size: 0.72rem;
  color: #94a3b8;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  text-align: right;
}
.summary-slot.custom .summary-name { color: var(--cyan); }

/* ── 뼈대(졸라맨) 조정 ─────────────────────── */
.preview-box.no-float { animation: none; }
.rig-edit-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 5;
  touch-action: none;
}
.rig-bone {
  stroke: rgba(34, 211, 238, 0.55);
  stroke-width: 4;
  stroke-linecap: round;
}
.rig-joint {
  fill: rgba(251, 191, 36, 0.9);
  stroke: #fff;
  stroke-width: 2;
  cursor: grab;
}
.rig-joint.moved { fill: #f472b6; }
.rig-joint.hot { fill: var(--cyan); cursor: grabbing; }

.bone-toolbar {
  display: flex;
  gap: 8px;
  width: 100%;
  max-width: 280px;
}
.btn-bone {
  flex: 1;
  padding: 8px 10px;
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: #d7e3ea;
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.72rem;
}
.btn-bone:hover { border-color: var(--cyan); color: #fff; }
.btn-bone.active {
  background: rgba(34, 211, 238, 0.14);
  border-color: var(--cyan);
  color: var(--cyan);
}
.btn-bone.reset { flex: 0 0 auto; }
.bone-hint {
  margin: -6px 0 0;
  font-size: 0.68rem;
  color: var(--text-dim);
  text-align: center;
  max-width: 280px;
}

/* ── 레이어 순서 패널 ─────────────────────── */
.layer-panel {
  width: 100%;
  max-width: 280px;
  background: var(--bg-panel);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 8px 10px;
}
.layer-title {
  font-family: var(--font-pixel);
  font-size: 0.7rem;
  color: #d7e3ea;
  margin-bottom: 6px;
  letter-spacing: 0.06em;
}
.layer-hint { color: #64748b; font-size: 0.62rem; }
.layer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 2px;
  border-bottom: 1px dashed rgba(255, 255, 255, 0.05);
}
.layer-row:last-child { border-bottom: none; }
.layer-name { font-size: 0.72rem; color: var(--text-dim); }
.layer-btns { display: flex; gap: 4px; }
.layer-btns button {
  width: 22px; height: 18px;
  display: flex; align-items: center; justify-content: center;
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 3px;
  color: #94a3b8;
  cursor: pointer;
  font-size: 0.55rem;
  padding: 0;
}
.layer-btns button:hover:not(:disabled) { border-color: var(--accent); color: #fff; }
.layer-btns button:disabled { opacity: 0.25; cursor: default; }

/* ── 저장 버튼 (픽셀 하드섀도) ─────────────── */
.btn-save {
  width: 100%;
  max-width: 280px;
  padding: 12px;
  background: linear-gradient(135deg, var(--accent) 0%, #0284c7 100%);
  border: none;
  border-radius: 4px;
  color: #fff;
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.92rem;
  letter-spacing: 0.1em;
  box-shadow: 4px 4px 0 #0c2634;
  transition: all 0.1s;
}
.btn-save:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 5px 5px 0 #0c2634; }
.btn-save:active:not(:disabled) { transform: translate(3px, 3px); box-shadow: 1px 1px 0 #0c2634; }
.btn-save:disabled { opacity: 0.5; cursor: not-allowed; }
.save-msg { font-family: var(--font-pixel); font-size: 0.75rem; color: #4ade80; text-align: center; margin: 0; }
.save-msg.error { color: #f87171; }

/* ── 파츠 패널 ────────────────────────────── */
.parts-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 16px 14px;
  gap: 12px;
  background: rgba(13, 17, 36, 0.45);
}
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.panel-header h3 {
  margin: 0;
  font-family: var(--font-pixel);
  font-size: 0.85rem;
  color: #d7e3ea;
  letter-spacing: 0.08em;
}
.btn-upload {
  padding: 6px 12px;
  background: transparent;
  border: 1px dashed rgba(56, 189, 248, 0.6);
  border-radius: 4px;
  color: var(--accent-soft);
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.72rem;
}
.btn-upload:hover { background: rgba(56, 189, 248, 0.12); border-style: solid; }

.loading-msg { color: #64748b; font-size: 0.85rem; text-align: center; padding: 24px; }

.parts-grid {
  flex: 1;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 10px;
  align-content: start;
  padding: 10px 4px 12px 2px;
}

.empty-msg {
  grid-column: 1 / -1;
  color: #64748b;
  font-size: 0.8rem;
  text-align: center;
  padding: 32px 0;
  line-height: 2;
}
.link-btn {
  background: none;
  border: none;
  color: var(--accent-soft);
  cursor: pointer;
  font-size: 0.8rem;
  text-decoration: underline;
}

/* ── 파츠 카드 ────────────────────────────── */
.part-card {
  background: var(--bg-panel);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 8px 6px 7px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
  position: relative;
  animation: card-rise 0.3s both;
  animation-delay: calc(var(--i, 0) * 30ms);
}
@keyframes card-rise {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
.part-card:hover {
  border-color: rgba(56, 189, 248, 0.7);
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}
.part-card.equipped {
  border-color: var(--cyan);
  box-shadow: 0 0 0 1px var(--cyan), 0 0 14px rgba(34, 211, 238, 0.25);
}

.part-img, .part-img-placeholder {
  width: 100%;
  aspect-ratio: 3 / 4;
  object-fit: contain;
  border-radius: 5px;
  display: block;
  margin: 0 auto;
  /* 투명 PNG용 체커보드 */
  background: conic-gradient(
    var(--bg-tile) 25%, #1b2731 0 50%,
    var(--bg-tile) 0 75%, #1b2731 0
  );
  background-size: 14px 14px;
}
.part-img-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  color: #475569;
}

.part-name {
  font-size: 0.66rem;
  color: #94a3b8;
  margin-top: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.part-card.equipped .part-name { color: var(--cyan); }

.equipped-badge {
  position: absolute;
  top: -7px; left: 50%;
  transform: translateX(-50%);
  background: var(--cyan);
  color: #06222b;
  font-family: var(--font-pixel);
  font-size: 0.58rem;
  border-radius: 3px;
  padding: 2px 6px;
  font-weight: bold;
  white-space: nowrap;
}

/* 기본 파츠 카드 */
.base-tag {
  position: absolute;
  top: 4px; left: 4px;
  background: rgba(251, 191, 36, 0.14);
  border: 1px solid rgba(251, 191, 36, 0.55);
  color: var(--amber);
  font-family: var(--font-pixel);
  font-size: 0.56rem;
  border-radius: 3px;
  padding: 1px 5px;
  z-index: 1;
}
.unequip-card { border-style: dashed; }
.unequip-card .part-img-placeholder { font-size: 1.2rem; }

/* 삭제 버튼 (내 파츠에 항상 표시, 두 번 클릭으로 확정) */
.btn-delete {
  position: absolute;
  top: 4px; right: 4px;
  width: 24px; height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(11, 14, 28, 0.9);
  border: 1px solid #3f3f46;
  border-radius: 4px;
  color: #c98b8b;
  cursor: pointer;
  font-size: 0.7rem;
  opacity: 0.85;
  transition: all 0.15s;
  z-index: 1;
}
.part-card:hover .btn-delete { opacity: 1; }
.btn-delete:hover {
  border-color: #ef4444;
  color: #fff;
  background: rgba(239, 68, 68, 0.25);
  transform: scale(1.1);
}
.btn-delete.confirm {
  opacity: 1;
  width: auto;
  padding: 0 6px;
  background: #ef4444;
  border-color: #ef4444;
  color: #fff;
  font-family: var(--font-pixel);
  font-size: 0.62rem;
}

/* ── 모달 ─────────────────────────────────── */
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(4, 6, 16, 0.75);
  backdrop-filter: blur(3px);
  display: flex; align-items: center; justify-content: center;
  z-index: 100;
}
.modal {
  background: var(--bg-panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 28px 32px;
  min-width: 320px;
  max-width: 420px;
  width: 90%;
  box-shadow: 6px 6px 0 rgba(29, 20, 80, 0.6);
  max-height: 94vh;
  overflow-y: auto;
}
.modal.wide { max-width: 780px; }
.upload-body { display: flex; gap: 24px; align-items: flex-start; }
.upload-fields { flex: 1; min-width: 0; }

/* ── 정렬 에디터 ──────────────────────────── */
.align-wrap { flex-shrink: 0; }
.align-stage {
  width: 360px;
  height: 480px;
  position: relative;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 8px;
  cursor: grab;
  touch-action: none;
  /* 투명 영역 체커보드 */
  background: conic-gradient(
    var(--bg-tile) 25%, #1b2731 0 50%,
    var(--bg-tile) 0 75%, #1b2731 0
  );
  background-size: 20px 20px;
}
.align-stage.grabbing { cursor: grabbing; }
.ghost-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.28;
  pointer-events: none;
  filter: grayscale(0.4);
}
.align-img {
  position: absolute;
  transform-origin: center;
  pointer-events: none;
  user-select: none;
  filter: drop-shadow(0 0 1px rgba(34, 211, 238, 0.8));
}
/* 졸라맨 뼈대 */
.skeleton-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 4;
}
.bone {
  stroke: rgba(255, 255, 255, 0.22);
  stroke-width: 3;
  stroke-linecap: round;
  fill: none;
  transition: stroke 0.15s;
}
.bone.hot {
  stroke: var(--cyan);
  stroke-width: 4.5;
  filter: drop-shadow(0 0 5px var(--cyan));
}
.joint { fill: rgba(255, 255, 255, 0.38); }
.joint.hot { fill: var(--cyan); }
.bone-end { fill: none; stroke-width: 2.5; stroke-dasharray: 3 3; animation: bone-end-spin 4s linear infinite; transform-origin: center; transform-box: fill-box; }
.bone-end.start { stroke: var(--amber); }
.bone-end.tip   { stroke: #f472b6; }
@keyframes bone-end-spin { to { transform: rotate(360deg); } }

/* 그림 위에 찍은 핀 */
.pin-dot {
  position: absolute;
  width: 13px; height: 13px;
  border-radius: 50%;
  border: 2px solid #fff;
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: 6;
  box-shadow: 0 0 6px rgba(0,0,0,0.7);
}
.pin-dot.start { background: var(--amber); }
.pin-dot.tip   { background: #f472b6; }

.align-stage.pinning { cursor: crosshair; }
.align-hint.hot { color: var(--cyan); }

/* 핀 모드 버튼/가이드 */
.btn-pin {
  width: 100%;
  padding: 10px;
  margin-bottom: 8px;
  background: rgba(34, 211, 238, 0.08);
  border: 1px solid var(--cyan);
  border-radius: 4px;
  color: var(--cyan);
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.78rem;
}
.btn-pin:hover { background: rgba(34, 211, 238, 0.16); }
.btn-pin.active {
  background: var(--cyan);
  color: #06222b;
  box-shadow: 0 0 12px rgba(34, 211, 238, 0.5);
}
.pin-guide {
  margin: 0 0 12px;
  font-size: 0.72rem;
  color: var(--text-dim);
  line-height: 1.6;
}
.pin-guide .dot {
  display: inline-block;
  width: 9px; height: 9px;
  border-radius: 50%;
  border: 1.5px solid #fff;
  vertical-align: -1px;
}
.pin-guide .dot.start { background: var(--amber); }
.pin-guide .dot.tip   { background: #f472b6; }
.align-hint {
  margin: 8px 0 0;
  font-size: 0.7rem;
  color: #64748b;
  text-align: center;
}

.editor-actions { display: flex; gap: 8px; margin-bottom: 12px; }
.btn-mini {
  flex: 1;
  padding: 7px 10px;
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: #d7e3ea;
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.68rem;
}
.btn-mini:hover { border-color: var(--accent); color: #fff; }
.ghost-toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 0.76rem;
  color: var(--text-dim);
  cursor: pointer;
  margin-bottom: 14px;
}
.form-group input[type="range"] {
  padding: 0;
  accent-color: var(--accent);
  background: transparent;
  border: none;
}
.modal h3 {
  margin: 0 0 20px;
  font-family: var(--font-pixel);
  font-size: 0.95rem;
  letter-spacing: 0.08em;
}
.form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.form-group label { font-family: var(--font-pixel); font-size: 0.72rem; color: var(--text-dim); }
.form-hint { font-size: 0.7rem; color: #64748b; }
.form-group input, .form-group select {
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 5px;
  color: #fff;
  padding: 8px 10px;
  font-size: 0.85rem;
}
.form-group input:focus, .form-group select:focus {
  outline: none;
  border-color: var(--accent);
}
.form-group input[type="file"] { padding: 5px; }
.error-msg { color: #f87171; font-size: 0.8rem; margin-bottom: 10px; }
.modal-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 4px; }
.btn-cancel {
  padding: 8px 18px;
  background: var(--bg-tile);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: #d7e3ea;
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.78rem;
}
.btn-confirm {
  padding: 8px 20px;
  background: var(--accent);
  border: none;
  border-radius: 4px;
  color: #fff;
  cursor: pointer;
  font-family: var(--font-pixel);
  font-size: 0.78rem;
  box-shadow: 3px 3px 0 #0c2634;
}
.btn-confirm:active:not(:disabled) { transform: translate(2px, 2px); box-shadow: 1px 1px 0 #0c2634; }
.btn-confirm:disabled { opacity: 0.5; cursor: not-allowed; }

/* ── 정렬 에디터 축소(모바일) — 내부 좌표계는 360x480 유지, 통째로 scale ── */
.align-wrap { --s: 1; }
.align-scaler {
  width: calc(360px * var(--s));
  height: calc(480px * var(--s));
  overflow: hidden;
}
.align-stage {
  transform: scale(var(--s));
  transform-origin: top left;
}

/* ── 모바일 반응형 ─────────────────────────── */
@media (max-width: 760px) {
  .header { padding: 10px 12px; gap: 8px; }
  .title { font-size: 0.85rem; letter-spacing: 0.05em; }

  /* 3단 그리드 → 세로 스택 (전체 세로 스크롤) */
  .main-layout {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .category-panel {
    flex-direction: row;
    overflow-x: auto;
    overflow-y: hidden;
    flex-shrink: 0;
    border-right: none;
    border-bottom: 1px solid var(--line);
    padding: 8px 10px;
  }
  .cat-btn { flex: 0 0 auto; min-width: 60px; padding: 8px 6px 10px; }
  .cat-btn.active::before {
    left: 50%; top: auto; bottom: 0;
    transform: translateX(-50%);
    width: 60%; height: 3px;
    border-radius: 2px 2px 0 0;
  }
  .preview-panel {
    border-right: none;
    overflow: visible;
    flex-shrink: 0;
    padding: 16px 14px 8px;
  }
  .parts-panel { overflow: visible; padding: 12px; }
  .parts-grid {
    overflow: visible;
    grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  }

  /* 업로드 모달: 세로 배치 + 스테이지 화면 폭에 맞춰 축소 */
  .modal { min-width: 0; width: calc(100vw - 20px); padding: 18px 14px; max-height: 92vh; max-height: 92dvh; }
  .upload-body { flex-direction: column; align-items: stretch; gap: 14px; }
  .align-wrap { --s: min(1, calc((100vw - 52px) / 360)); align-self: center; }
  .upload-fields input,
  .upload-fields select { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 */
}
</style>
