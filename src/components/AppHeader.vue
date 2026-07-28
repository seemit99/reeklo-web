<template>
  <header class="app-header">
    <span class="brand">REEKLO</span>
    <button class="plaza-switch" @click="toggleExplorer">
      {{ roomStore.currentPlaza?.name || '광장 찾기' }}
      ▾
    </button>
    <div class="header-right">
      <span class="presence">
        <i :class="{ connected: socketStore.connected }" />
        {{ displayedCurrentUsers }}명 {{ socketStore.connected ? '연결됨' : '연결 중' }}
      </span>
      <button class="gear" title="메뉴" @click="toggleMenu">⚙</button>
    </div>

    <section v-if="showMenu" class="settings-menu">
      <button @click="openPanel('character')">캐릭터</button>
      <button @click="openPanel('marketplace')">마켓</button>
      <button @click="openPanel('guilds')">길드</button>
      <button @click="openPanel('settings')">설정</button>
      <button v-if="userStore.user?.role === 'ADMIN'" @click="openAdmin">관리자</button>
      <button class="power" @click="confirmLogout = true">⏻ 로그아웃</button>
    </section>

    <section v-if="showExplorer" class="plaza-explorer">
      <div class="explorer-head">
        <strong>광장 찾기</strong>
        <div>
          <button class="refresh" :disabled="refreshing" @click="loadPlazas">
            {{ refreshing ? '갱신 중' : '새로고침' }}
          </button>
          <button @click="closeExplorer">✕</button>
        </div>
      </div>
      <div class="filters">
        <input v-model.trim="filters.keyword" placeholder="광장 이름 검색" @keyup.enter="loadPlazas" />
        <select v-model="filters.category" @change="loadPlazas">
          <option value="">전체 카테고리</option>
          <option v-for="category in roomStore.categories" :key="category.code" :value="category.code">
            {{ category.name }}
          </option>
        </select>
        <input v-model.trim="filters.tag" placeholder="#태그" @keyup.enter="loadPlazas" />
        <button class="primary" @click="loadPlazas">검색</button>
      </div>
      <div class="plaza-list">
        <button
          v-for="plaza in roomStore.plazas"
          :key="plaza.id"
          class="plaza-card"
          :disabled="plaza.currentUsers >= plaza.maxUsers"
          @click="moveToPlaza(plaza)"
        >
          <span>
            <b>{{ plaza.isPrivate ? '🔒 ' : '' }}{{ plaza.name }}</b>
            <small>{{ categoryName(plaza.categoryCode) }}</small>
            <em v-for="tag in plaza.tags" :key="tag">#{{ tag }}</em>
          </span>
          <small>{{ plaza.currentUsers }}/{{ plaza.maxUsers }}명</small>
        </button>
        <p v-if="!roomStore.plazas.length">조건에 맞는 광장이 없습니다.</p>
      </div>
      <button class="create-toggle" @click="openCreateModal">+ 새 광장 만들기</button>
    </section>

    <Teleport to="body">
      <div v-if="showCreate" class="create-backdrop" @click.self="showCreate = false">
        <form class="create-modal" @submit.prevent="createPlaza">
          <div class="create-head">
            <strong>새 광장 만들기</strong>
            <button type="button" @click="showCreate = false">✕</button>
          </div>
          <input v-model.trim="form.name" maxlength="100" placeholder="광장 이름" required />
          <select v-model="form.categoryCode" required>
            <option v-for="category in roomStore.categories" :key="category.code" :value="category.code">
              {{ category.name }}
            </option>
          </select>
          <input v-model.trim="form.description" maxlength="300" placeholder="광장 소개 (선택)" />
          <input v-model.trim="form.tagInput" placeholder="#태그 입력 (최대 5개)" />
          <label>최대 인원 <input v-model.number="form.maxUsers" type="number" min="2" max="100" /></label>
          <label class="secret-toggle">
            <input v-model="form.isPrivate" type="checkbox" />
            비밀 광장으로 만들기
          </label>
          <input
            v-if="form.isPrivate"
            v-model="form.password"
            type="password"
            minlength="4"
            maxlength="30"
            autocomplete="new-password"
            placeholder="입장 비밀번호 (4~30자)"
            required
          />
          <div class="create-actions">
            <button type="button" @click="showCreate = false">취소</button>
            <button class="primary" type="submit">만들고 입장</button>
          </div>
        </form>
      </div>

      <div v-if="accessPlaza" class="confirm-backdrop" @click.self="closeAccessModal">
        <form class="access-modal" @submit.prevent="enterPrivatePlaza">
          <div class="create-head">
            <strong>🔒 {{ accessPlaza.name }}</strong>
            <button type="button" @click="closeAccessModal">✕</button>
          </div>
          <p>입장 비밀번호를 입력해 주세요.</p>
          <input
            v-model="accessPassword"
            type="password"
            maxlength="30"
            autocomplete="current-password"
            placeholder="비밀번호"
            required
            autofocus
          />
          <small v-if="accessError" class="access-error">{{ accessError }}</small>
          <div class="create-actions">
            <button type="button" @click="closeAccessModal">취소</button>
            <button class="primary" type="submit">입장</button>
          </div>
        </form>
      </div>

      <div v-if="confirmLogout" class="confirm-backdrop" @click.self="confirmLogout = false">
        <div class="logout-confirm">
          <strong>로그아웃할까요?</strong>
          <div>
            <button class="danger" @click="logout">로그아웃</button>
            <button @click="confirmLogout = false">취소</button>
          </div>
        </div>
      </div>
    </Teleport>
  </header>
</template>

<script setup>
import { computed, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useRoomStore } from '@/stores/roomStore'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'

const router = useRouter()
const roomStore = useRoomStore()
const userStore = useUserStore()
const socketStore = useSocketStore()
const showExplorer = ref(false)
const showCreate = ref(false)
const showMenu = ref(false)
const confirmLogout = ref(false)
const accessPlaza = ref(null)
const accessPassword = ref('')
const accessError = ref('')
const refreshing = ref(false)
let refreshTimer = null
const filters = reactive({ category: '', keyword: '', tag: '', onlyJoinable: true })
const form = reactive({
  name: '', categoryCode: 'GENERAL', description: '', tagInput: '', maxUsers: 20,
  isPrivate: false, password: '',
})
const displayedCurrentUsers = computed(() =>
  roomStore.currentPresenceCount ?? roomStore.currentPlaza?.currentUsers ?? 0)

async function toggleExplorer() {
  showMenu.value = false
  showExplorer.value = !showExplorer.value
  if (showExplorer.value) {
    await Promise.all([roomStore.fetchCategories(), loadPlazas()])
    if (showExplorer.value) refreshTimer = setInterval(loadPlazas, 10000)
  } else {
    stopRefresh()
  }
}

function toggleMenu() {
  closeExplorer()
  showMenu.value = !showMenu.value
}

async function loadPlazas() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await roomStore.fetchPlazas({
      category: filters.category || undefined,
      keyword: filters.keyword || undefined,
      tag: filters.tag || undefined,
      onlyJoinable: true,
    })
  } finally {
    refreshing.value = false
  }
}

function stopRefresh() {
  if (refreshTimer) clearInterval(refreshTimer)
  refreshTimer = null
}

function closeExplorer() {
  showExplorer.value = false
  stopRefresh()
}

function openCreateModal() {
  closeExplorer()
  showMenu.value = false
  showCreate.value = true
}

function categoryName(code) {
  return roomStore.categories.find(category => category.code === code)?.name ?? ''
}

async function completeMoveToPlaza(id) {
  closeExplorer()
  await roomStore.rememberPlaza(id)
  router.push(`/plaza/${id}`)
}

async function moveToPlaza(plaza) {
  if (plaza.isPrivate) {
    if (String(plaza.ownerId) === String(userStore.user?.id)) {
      await roomStore.requestPlazaAccess(plaza.id)
      await completeMoveToPlaza(plaza.id)
      return
    }
    closeExplorer()
    accessPlaza.value = plaza
    accessPassword.value = ''
    accessError.value = ''
    return
  }
  await completeMoveToPlaza(plaza.id)
}

function closeAccessModal() {
  accessPlaza.value = null
  accessPassword.value = ''
  accessError.value = ''
}

async function enterPrivatePlaza() {
  accessError.value = ''
  try {
    const id = accessPlaza.value.id
    await roomStore.requestPlazaAccess(id, accessPassword.value)
    closeAccessModal()
    await completeMoveToPlaza(id)
  } catch (error) {
    accessError.value = error.response?.data?.message ?? '비밀번호를 확인해 주세요.'
  }
}

async function createPlaza() {
  const tags = form.tagInput.split(/[\s,]+/)
    .map(tag => tag.replace(/^#+/, '').trim()).filter(Boolean).slice(0, 5)
  const plaza = await roomStore.createPlaza({ ...form, tags })
  if (plaza.isPrivate) {
    await roomStore.requestPlazaAccess(plaza.id, form.password)
  }
  showCreate.value = false
  await completeMoveToPlaza(plaza.id)
}

async function openPanel(panel) {
  let plazaId = roomStore.currentPlaza?.id
  if (!plazaId) plazaId = (await roomStore.assignPlaza()).id
  closeExplorer()
  showMenu.value = false
  router.push({ name: 'Plaza', params: { id: plazaId }, query: { panel } })
}

function openAdmin() {
  closeExplorer()
  showMenu.value = false
  router.push({ name: 'Admin' })
}

onUnmounted(stopRefresh)

function logout() {
  userStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.app-header {
  position: fixed; inset: 0 0 auto; height: 52px; padding: 0 16px;
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; color: #e7f7ff;
  background: rgba(10,18,27,.92); border-bottom: 1px solid rgba(255,255,255,.18);
  backdrop-filter: blur(16px); z-index: 300;
}
button, input, select { font: inherit; }
button { border: 0; color: #e7f7ff; background: transparent; cursor: pointer; }
.brand { justify-self: start; color: #38bdf8; font-weight: 900; font-size: 18px; }
.plaza-switch {
  justify-self: center; min-width: 0; max-width: 320px; padding: 7px 12px;
  border-radius: 8px; background: rgba(255,255,255,.08);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.header-right { justify-self: end; display: flex; align-items: center; gap: 10px; }
.presence { display: flex; align-items: center; gap: 5px; color: #cbd5e1; font-size: 12px; white-space: nowrap; }
.presence i { width: 7px; height: 7px; border-radius: 50%; background: #f59e0b; }
.presence i.connected { background: #22c55e; }
.gear { padding: 4px 7px; border-radius: 8px; font-size: 25px; line-height: 1; }
.gear:hover { background: rgba(56,189,248,.16); }
.settings-menu {
  position: absolute; top: 58px; right: 12px; width: 190px; padding: 8px;
  display: grid; gap: 3px; background: #111a24; border: 1px solid #334155;
  border-radius: 11px; box-shadow: 0 18px 50px rgba(0,0,0,.45);
}
.settings-menu button { padding: 10px 12px; text-align: left; border-radius: 7px; }
.settings-menu button:hover { background: rgba(56,189,248,.14); }
.settings-menu .power { margin-top: 5px; border-top: 1px solid #334155; color: #fca5a5; }
.plaza-explorer {
  position: absolute; top: 58px; left: 50%; transform: translateX(-50%);
  width: min(420px, calc(100vw - 24px));
  max-height: calc(100vh - 70px); overflow-y: auto; padding: 14px;
  background: #111a24; border: 1px solid #334155; border-radius: 12px;
  box-shadow: 0 18px 50px rgba(0,0,0,.45);
}
.explorer-head { display: flex; justify-content: space-between; margin-bottom: 12px; }
.explorer-head > div { display: flex; align-items: center; gap: 6px; }
.explorer-head .refresh {
  padding: 5px 8px; border-radius: 6px; color: #7dd3fc; background: rgba(56,189,248,.12);
}
.explorer-head .refresh:disabled { opacity: .55; cursor: wait; }
.filters { display: grid; gap: 8px; }
input, select {
  min-width: 0; padding: 9px 10px; color: #fff; background: #172634;
  border: 1px solid #334155; border-radius: 7px;
}
.primary, .create-toggle { padding: 9px; border-radius: 7px; background: #0284c7; }
.plaza-list { display: grid; gap: 7px; margin: 12px 0; }
.plaza-card {
  width: 100%; padding: 10px; display: flex; justify-content: space-between;
  text-align: left; border-radius: 8px; background: rgba(255,255,255,.06);
}
.plaza-card:hover { background: rgba(56,189,248,.14); }
.plaza-card:disabled { opacity: .45; cursor: not-allowed; }
.plaza-card span { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.plaza-card b { width: 100%; }
.plaza-card small { color: #94a3b8; }
.plaza-card em { color: #67e8f9; font-size: 11px; font-style: normal; }
.create-toggle { width: 100%; }
.create-backdrop {
  position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
  padding: 16px; background: rgba(3,10,18,.62); backdrop-filter: blur(5px); z-index: 450;
}
.create-modal {
  width: min(430px, 100%); padding: 20px; display: grid; gap: 10px;
  background: #111a24; border: 1px solid #334155; border-radius: 14px;
  box-shadow: 0 22px 70px rgba(0,0,0,.52);
}
.create-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.create-head button { padding: 5px; font-size: 18px; }
.create-modal label { display: flex; align-items: center; gap: 8px; color: #cbd5e1; font-size: 13px; }
.create-modal label input { width: 90px; }
.create-modal .secret-toggle { justify-content: flex-start; padding: 4px 0; cursor: pointer; }
.create-modal .secret-toggle input { width: 18px; height: 18px; margin: 0; accent-color: #0284c7; }
.create-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.create-actions button { min-width: 90px; padding: 9px; border-radius: 7px; background: #263442; }
.create-actions .primary { background: #0284c7; }
.confirm-backdrop {
  position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(3,10,18,.62); backdrop-filter: blur(5px); z-index: 500;
}
.logout-confirm {
  width: min(320px, calc(100vw - 32px)); padding: 22px; text-align: center;
  background: #111a24; border: 1px solid #334155; border-radius: 13px;
  box-shadow: 0 20px 60px rgba(0,0,0,.5);
}
.access-modal {
  width: min(380px, calc(100vw - 32px)); padding: 20px; display: grid; gap: 12px;
  background: #111a24; border: 1px solid #334155; border-radius: 13px;
  box-shadow: 0 20px 60px rgba(0,0,0,.5);
}
.access-modal p { margin: 0; color: #cbd5e1; font-size: 13px; }
.access-error { color: #fca5a5; }
.logout-confirm > div { display: flex; justify-content: center; gap: 8px; margin-top: 18px; }
.logout-confirm button { min-width: 100px; padding: 9px; border-radius: 7px; background: #263442; }
.logout-confirm .danger { background: #dc2626; }
@media (max-width: 720px) {
  .app-header { padding: 0 8px; grid-template-columns: auto 1fr auto; gap: 5px; }
  .brand { font-size: 13px; }
  .plaza-switch { max-width: 180px; font-size: 11px; padding: 7px 6px; }
  .presence { font-size: 10px; }
  .gear { font-size: 22px; padding: 4px; }
  .plaza-explorer { width: calc(100vw - 16px); }
}
</style>
