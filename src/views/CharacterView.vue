<template>
  <div class="character-view">
    <!-- 헤더 -->
    <header class="header">
      <button class="btn-back" @click="$router.back()">← 뒤로</button>
      <h2>캐릭터 커스텀</h2>
      <span class="nickname">{{ userStore.user?.nickname }}</span>
    </header>

    <div class="main-layout">
      <!-- 왼쪽: 카테고리 -->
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

      <!-- 가운데: 캐릭터 미리보기 -->
      <section class="preview-panel">
        <div class="preview-box">
          <!-- 레이어 순서: ARM_L → BODY → LEG → ARM_R → HEAD → ACCESSORY -->
          <template v-if="hasEquippedParts">
            <img v-for="(url, idx) in layeredImages" :key="idx"
              :src="url" class="preview-layer" alt="" />
          </template>
          <!-- 미장착 더미 (512:768 = 2:3 비율 치비) -->
          <svg v-else viewBox="0 0 100 150" class="dummy-svg">
            <!-- 머리 -->
            <circle cx="50" cy="38" r="28" fill="#2a3a52"/>
            <!-- 귀 -->
            <circle cx="24" cy="40" r="7" fill="#253348"/>
            <circle cx="76" cy="40" r="7" fill="#253348"/>
            <!-- 눈 -->
            <ellipse cx="42" cy="36" rx="5" ry="5.5" fill="#1a2535"/>
            <ellipse cx="58" cy="36" rx="5" ry="5.5" fill="#1a2535"/>
            <!-- 볼터치 -->
            <ellipse cx="34" cy="44" rx="6" ry="3.5" fill="rgba(255,150,150,0.18)"/>
            <ellipse cx="66" cy="44" rx="6" ry="3.5" fill="rgba(255,150,150,0.18)"/>
            <!-- 몸통 -->
            <rect x="30" y="68" width="40" height="36" rx="8" fill="#253348"/>
            <!-- 왼팔 -->
            <rect x="12" y="70" width="16" height="30" rx="7" fill="#253348"/>
            <!-- 오른팔 -->
            <rect x="72" y="70" width="16" height="30" rx="7" fill="#253348"/>
            <!-- 왼다리 -->
            <rect x="31" y="102" width="16" height="34" rx="7" fill="#1e2d40"/>
            <!-- 오른다리 -->
            <rect x="53" y="102" width="16" height="34" rx="7" fill="#1e2d40"/>
            <!-- 파츠 없음 텍스트 -->
            <text x="50" y="148" text-anchor="middle" font-size="6" fill="#3a5070">파츠를 선택해주세요</text>
          </svg>
        </div>

        <!-- 현재 장착 요약 -->
        <div class="equipped-summary">
          <div
            v-for="cat in categories"
            :key="cat.value"
            class="summary-slot"
            :class="{ filled: getEquippedPart(cat.value) }"
            @click="selectedCategory = cat.value"
          >
            <span class="summary-icon">{{ cat.icon }}</span>
            <span class="summary-name">
              {{ getEquippedPart(cat.value)?.name ?? '없음' }}
            </span>
          </div>
        </div>

        <button class="btn-save" :disabled="saving" @click="handleSave">
          {{ saving ? '저장 중...' : '저장하기' }}
        </button>
        <p v-if="saveMessage" class="save-msg" :class="{ error: saveError }">
          {{ saveMessage }}
        </p>
      </section>

      <!-- 오른쪽: 파츠 목록 -->
      <section class="parts-panel">
        <div class="panel-header">
          <h3>{{ currentCategory.label }} 파츠</h3>
          <button class="btn-upload" @click="showUploadModal = true">+ 업로드</button>
        </div>

        <div v-if="loading" class="loading-msg">불러오는 중...</div>

        <div v-else class="parts-grid">
          <!-- 장착 해제 카드 -->
          <div
            class="part-card unequip-card"
            :class="{ active: !getEquippedPart(selectedCategory) }"
            @click="unequip(selectedCategory)"
          >
            <div class="part-img-placeholder">✕</div>
            <div class="part-name">없음</div>
          </div>

          <div
            v-for="part in filteredParts"
            :key="part.id"
            class="part-card"
            :class="{ equipped: isEquipped(part) }"
            @click="toggleEquip(part)"
          >
            <img v-if="part.imageUrl" :src="part.imageUrl" class="part-img" alt="" />
            <div v-else class="part-img-placeholder">{{ currentCategory.icon }}</div>
            <div class="part-name">{{ part.name }}</div>
            <div v-if="isEquipped(part)" class="equipped-badge">✓ 장착</div>
          </div>

          <div v-if="filteredParts.length === 0" class="empty-msg">
            이 카테고리에 파츠가 없습니다.<br/>
            <button class="link-btn" @click="showUploadModal = true">파츠를 업로드해보세요</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 업로드 모달 -->
    <div v-if="showUploadModal" class="modal-overlay" @click.self="showUploadModal = false">
      <div class="modal">
        <h3>새 파츠 추가</h3>
        <div class="form-group">
          <label>이미지 파일</label>
          <input type="file" accept="image/*" @change="onFileChange" />
          <span class="form-hint">PNG, JPG, SVG 등 (최대 10MB)</span>
        </div>
        <div class="form-group">
          <label>파츠 이름</label>
          <input v-model="uploadForm.name" type="text" placeholder="예: 멋진 헬멧" />
        </div>
        <div class="form-group">
          <label>파츠 타입</label>
          <select v-model="uploadForm.partType">
            <option v-for="cat in categories" :key="cat.value" :value="cat.value">
              {{ cat.icon }} {{ cat.label }}
            </option>
          </select>
        </div>
        <p v-if="uploadError" class="error-msg">{{ uploadError }}</p>
        <div class="modal-actions">
          <button class="btn-cancel" @click="showUploadModal = false">취소</button>
          <button class="btn-confirm" :disabled="uploading" @click="handleUpload">
            {{ uploading ? '업로드 중...' : '추가하기' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useCharacterStore } from '@/stores/characterStore'
import { useUserStore } from '@/stores/userStore'


const characterStore = useCharacterStore()
const userStore = useUserStore()

const categories = [
  { label: '머리',     value: 'HEAD',      icon: '🎭' },
  { label: '몸통',     value: 'BODY',      icon: '👕' },
  { label: '왼팔',     value: 'ARM_L',     icon: '💪' },
  { label: '오른팔',   value: 'ARM_R',     icon: '🦾' },
  { label: '왼다리',   value: 'LEG_L',     icon: '👖' },
  { label: '오른다리', value: 'LEG_R',     icon: '🦵' },
  { label: '악세서리', value: 'ACCESSORY', icon: '✨' }
]

const selectedCategory = ref('HEAD')
const loading = ref(false)
const saving = ref(false)
const saveMessage = ref('')
const saveError = ref(false)

const showUploadModal = ref(false)
const uploading = ref(false)
const uploadError = ref('')
const uploadForm = ref({ file: null, name: '', partType: 'HEAD' })

const currentCategory = computed(() =>
  categories.find(c => c.value === selectedCategory.value)
)

const filteredParts = computed(() =>
  characterStore.parts.filter(p => p.partType === selectedCategory.value)
)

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

// 레이어 순서 (하단 → 상단): 오른팔(뒤) → 몸통 → 오른다리(뒤) → 왼다리(앞) → 왼팔(앞) → 머리 → 악세서리
const LAYER_ORDER = ['ARM_R', 'BODY', 'LEG_R', 'LEG_L', 'ARM_L', 'HEAD', 'ACCESSORY']

const layeredImages = computed(() => {
  return LAYER_ORDER
    .map(slot => {
      const partId = characterStore.preset[SLOT_KEY_MAP[slot]]
      if (!partId) return null
      return characterStore.parts.find(p => p.id === partId)?.imageUrl ?? null
    })
    .filter(Boolean)
})

// 하위 호환용
const equippedImages = computed(() => layeredImages.value)
const hasEquippedParts = computed(() => layeredImages.value.length > 0)

async function handleSave() {
  saving.value = true
  saveMessage.value = ''
  saveError.value = false
  try {
    await characterStore.savePreset({ ...characterStore.preset })
    saveMessage.value = '저장되었습니다!'
  } catch (e) {
    saveError.value = true
    saveMessage.value = '저장 실패: ' + (e.response?.data?.message || e.message)
  } finally {
    saving.value = false
    setTimeout(() => { saveMessage.value = '' }, 3000)
  }
}

function onFileChange(e) {
  uploadForm.value.file = e.target.files[0] || null
}

async function handleUpload() {
  uploadError.value = ''
  if (!uploadForm.value.file) { uploadError.value = '파일을 선택해주세요.'; return }
  if (!uploadForm.value.name.trim()) { uploadError.value = '이름을 입력해주세요.'; return }
  uploading.value = true
  try {
    const newPart = await characterStore.uploadAndCreatePart(
      uploadForm.value.file,
      uploadForm.value.name.trim(),
      uploadForm.value.partType,
      0
    )
    // 업로드한 파츠 즉시 장착
    characterStore.preset[slotKey(newPart.partType)] = newPart.id
    selectedCategory.value = newPart.partType
    showUploadModal.value = false
    uploadForm.value = { file: null, name: '', partType: 'HEAD' }
  } catch (e) {
    uploadError.value = '업로드 실패: ' + (e.response?.data?.message || e.message)
  } finally {
    uploading.value = false
  }
}

onMounted(async () => {
  loading.value = true
  if (!userStore.user) {
    try { await userStore.fetchMe() } catch {}
  }
  await Promise.all([
    characterStore.fetchParts(),
    characterStore.fetchPreset()
  ])
  loading.value = false
})
</script>

<style scoped>
.character-view {
  height: 100vh;
  background: #1a1a2e;
  color: #fff;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 헤더 */
.header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  background: #16213e;
  border-bottom: 1px solid #333;
  flex-shrink: 0;
}
.header h2 { margin: 0; flex: 1; font-size: 1.1rem; text-align: center; }
.btn-back {
  padding: 6px 12px;
  background: #7c3aed;
  border: none;
  border-radius: 6px;
  color: #fff;
  cursor: pointer;
  font-size: 0.85rem;
  white-space: nowrap;
}
.nickname { font-size: 0.85rem; color: #888; white-space: nowrap; }

/* 3단 레이아웃 */
.main-layout {
  display: grid;
  grid-template-columns: 90px 1fr 280px;
  flex: 1;
  overflow: hidden;
}

/* 카테고리 패널 */
.category-panel {
  background: #16213e;
  border-right: 1px solid #333;
  display: flex;
  flex-direction: column;
  padding: 12px 6px;
  gap: 6px;
  overflow-y: auto;
}
.cat-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 4px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  color: #666;
  cursor: pointer;
  transition: all 0.15s;
}
.cat-btn:hover { background: #0f3460; color: #ccc; }
.cat-btn.active { background: #7c3aed22; border-color: #7c3aed; color: #a78bfa; }
.cat-icon { font-size: 1.4rem; }
.cat-label { font-size: 0.65rem; }

/* 미리보기 패널 */
.preview-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px 16px;
  border-right: 1px solid #333;
  overflow-y: auto;
  gap: 12px;
}
.preview-box {
  /* 512:768 = 2:3 비율 */
  width: 160px;
  height: 240px;
  background: #0f3460;
  border-radius: 16px;
  border: 2px solid #333;
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}
.preview-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.dummy-svg { width: 100%; height: 100%; opacity: 0.5; }

/* 장착 요약 */
.equipped-summary {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.summary-slot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: #0f3460;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 0.15s;
}
.summary-slot:hover { border-color: #7c3aed44; }
.summary-slot.filled { border-color: #7c3aed66; }
.summary-icon { font-size: 0.9rem; }
.summary-name { font-size: 0.72rem; color: #aaa; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.summary-slot.filled .summary-name { color: #c4b5fd; }

.btn-save {
  width: 100%;
  padding: 10px;
  background: #7c3aed;
  border: none;
  border-radius: 8px;
  color: #fff;
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: bold;
}
.btn-save:hover { background: #6d28d9; }
.btn-save:disabled { opacity: 0.5; cursor: not-allowed; }
.save-msg { font-size: 0.8rem; color: #4ade80; text-align: center; margin: 0; }
.save-msg.error { color: #f87171; }

/* 파츠 패널 */
.parts-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 14px;
  gap: 12px;
}
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.panel-header h3 { margin: 0; font-size: 0.9rem; color: #ccc; }
.btn-upload {
  padding: 6px 12px;
  background: transparent;
  border: 1px dashed #7c3aed;
  border-radius: 6px;
  color: #a78bfa;
  cursor: pointer;
  font-size: 0.78rem;
}
.btn-upload:hover { background: #7c3aed22; }

.loading-msg { color: #555; font-size: 0.85rem; text-align: center; padding: 24px; }

.parts-grid {
  flex: 1;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
  gap: 10px;
  align-content: start;
  padding-right: 4px;
}

.empty-msg {
  grid-column: 1 / -1;
  color: #555;
  font-size: 0.8rem;
  text-align: center;
  padding: 32px 0;
  line-height: 2;
}
.link-btn {
  background: none;
  border: none;
  color: #a78bfa;
  cursor: pointer;
  font-size: 0.8rem;
  text-decoration: underline;
}

.part-card {
  background: #16213e;
  border: 2px solid #222;
  border-radius: 10px;
  padding: 8px;
  text-align: center;
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
}
.part-card:hover { border-color: #7c3aed88; transform: translateY(-1px); }
.part-card.equipped { border-color: #7c3aed; background: #2d1b69; }
.part-card.unequip-card { border-style: dashed; border-color: #333; color: #555; }
.part-card.unequip-card.active { border-color: #4ade80; background: #052e16; }
.part-card.unequip-card:hover { border-color: #4ade8066; }

.part-img {
  width: 56px; height: 56px;
  object-fit: contain;
  border-radius: 6px;
  background: #0f3460;
  display: block;
  margin: 0 auto;
}
.part-img-placeholder {
  width: 56px; height: 56px;
  background: #0f3460;
  border-radius: 6px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.4rem;
  color: #334155;
}
.unequip-card .part-img-placeholder { font-size: 1.2rem; }

.part-name {
  font-size: 0.68rem;
  color: #999;
  margin-top: 5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.part-card.equipped .part-name { color: #c4b5fd; }
.equipped-badge {
  position: absolute;
  top: 4px; right: 4px;
  background: #7c3aed;
  color: #fff;
  font-size: 0.58rem;
  border-radius: 4px;
  padding: 1px 4px;
}

/* 모달 */
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0,0,0,0.65);
  display: flex; align-items: center; justify-content: center;
  z-index: 100;
}
.modal {
  background: #16213e;
  border: 1px solid #333;
  border-radius: 14px;
  padding: 28px 32px;
  min-width: 320px;
  max-width: 420px;
  width: 90%;
}
.modal h3 { margin: 0 0 20px; font-size: 1rem; }
.form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.form-group label { font-size: 0.78rem; color: #888; }
.form-hint { font-size: 0.7rem; color: #555; }
.form-group input, .form-group select {
  background: #0f3460;
  border: 1px solid #333;
  border-radius: 6px;
  color: #fff;
  padding: 8px 10px;
  font-size: 0.85rem;
}
.form-group input[type="file"] { padding: 4px; }
.error-msg { color: #f87171; font-size: 0.8rem; margin-bottom: 10px; }
.modal-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 4px; }
.btn-cancel { padding: 8px 18px; background: #334155; border: none; border-radius: 6px; color: #fff; cursor: pointer; font-size: 0.85rem; }
.btn-confirm { padding: 8px 20px; background: #7c3aed; border: none; border-radius: 6px; color: #fff; cursor: pointer; font-size: 0.85rem; font-weight: bold; }
.btn-confirm:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
