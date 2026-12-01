<template>
  <header class="app-header">
    <span class="brand">REEKLO</span>
    <button class="plaza-switch" @click="toggleExplorer">
      {{ roomStore.currentPlaza?.name || t('core.ui.findPlaza') }}
      ▾
    </button>
    <div class="header-right">
      <LanguageSwitcher />
      <a class="ai-entry" href="/ai/" target="_blank" rel="noopener" :title="t('core.ui.aiTitle')" @click="openAi">{{ t('core.ui.aiLink') }}</a>
      <span class="presence">
        <i :class="{ connected: socketStore.connected }" />
        {{ t('core.presence', { count: displayedCurrentUsers, status: socketStore.connected ? t('core.ui.connected') : t('core.ui.connecting') }) }}
      </span>
      <button class="gear" :title="t('core.ui.menu')" @click="toggleMenu">⚙</button>
    </div>

    <section v-if="showMenu" class="settings-menu">
      <div class="menu-wallet">{{ userStore.isGuest ? t('core.guestName', { name: userStore.user?.nickname ?? '' }) : t('core.wallet', { count: Number(userStore.user?.coin ?? 0).toLocaleString(localeTag()) }) }}</div>
      <button v-if="userStore.isGuest" @click="requestMembership(t('core.ui.memberFeatures'))">{{ t('core.ui.registerMore') }}</button>
      <button :disabled="claiming || checkInStatus?.canClaim === false" @click="claimCheckIn">
        {{ claiming ? t('core.ui.checkInProgress') : checkInStatus?.canClaim === false ? t('core.ui.checkedIn') : t('core.ui.claimCheckIn') }}
      </button>
      <button :disabled="movingHome" @click="goToMyPlaza">{{ movingHome ? t('core.ui.moving') : t('core.ui.myPlaza') }}</button>
      <button @click="openPanel('character')">{{ t('core.ui.character') }}</button>
      <button @click="openPanel('marketplace')">{{ t('core.ui.market') }}</button>
      <button @click="openPanel('guilds')">{{ t('core.ui.guilds') }}</button>
      <button @click="openPanel('settings')">{{ t('core.ui.settings') }}</button>
      <button v-if="userStore.user?.role === 'ADMIN'" @click="openAdmin">{{ t('core.ui.admin') }}</button>
      <button class="power" @click="confirmLogout = true">{{ t('core.ui.logoutIcon') }}</button>
      <p v-if="menuNotice" class="menu-notice" role="status">{{ menuNotice }}</p>
    </section>

    <section v-if="showExplorer" class="plaza-explorer">
      <div class="explorer-head">
        <strong>{{ t('core.ui.findPlaza') }}</strong>
        <div>
          <button class="refresh" :disabled="refreshing" @click="loadPlazas">
            {{ refreshing ? t('core.ui.refreshing') : t('core.ui.refresh') }}
          </button>
          <button @click="closeExplorer">✕</button>
        </div>
      </div>
      <div class="filters">
        <input v-model.trim="filters.keyword" :placeholder="t('core.ui.plazaSearch')" @keyup.enter="loadPlazas" />
        <select v-model="filters.category" @change="loadPlazas">
          <option value="">{{ t('core.ui.allCategories') }}</option>
          <option v-for="category in roomStore.categories" :key="category.code" :value="category.code">
            {{ categoryLabel(category.code, category.name) }}
          </option>
        </select>
        <input v-model.trim="filters.tag" :placeholder="t('core.ui.tag')" @keyup.enter="loadPlazas" />
        <button class="primary" @click="loadPlazas">{{ t('core.ui.search') }}</button>
      </div>
      <div class="plaza-list">
        <p v-if="explorerError" class="access-error" role="alert">{{ explorerError }}</p>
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
          <small>{{ t('core.capacity', { current: plaza.currentUsers, max: plaza.maxUsers }) }}</small>
        </button>
        <p v-if="!roomStore.plazas.length">{{ t('core.ui.noPlazas') }}</p>
      </div>
      <button class="create-toggle" @click="openCreateModal">{{ t('core.ui.createPlazaPlus') }}</button>
    </section>

    <Teleport to="body">
      <div v-if="showCreate" class="create-backdrop" @click.self="showCreate = false">
        <form class="create-modal" @submit.prevent="createPlaza">
          <div class="create-head">
            <strong>{{ t('core.ui.createPlaza') }}</strong>
            <button type="button" @click="showCreate = false">✕</button>
          </div>
          <input v-model.trim="form.name" maxlength="100" :placeholder="t('core.ui.plazaName')" required />
          <select v-model="form.categoryCode" required>
            <option v-for="category in roomStore.categories" :key="category.code" :value="category.code">
              {{ categoryLabel(category.code, category.name) }}
            </option>
          </select>
          <input v-model.trim="form.description" maxlength="300" :placeholder="t('core.ui.plazaDescription')" />
          <input v-model.trim="form.tagInput" :placeholder="t('core.ui.tagsHint')" />
          <label>{{ t('core.ui.maxPeople') }} <input v-model.number="form.maxUsers" type="number" min="2" max="100" /></label>
          <label class="secret-toggle">
            <input v-model="form.isPrivate" type="checkbox" />
            {{ t('core.ui.privatePlaza') }}
          </label>
          <input
            v-if="form.isPrivate"
            v-model="form.password"
            type="password"
            minlength="4"
            maxlength="30"
            autocomplete="new-password"
            :placeholder="t('core.ui.entryPassword')"
            required
          />
          <div class="create-actions">
            <button type="button" @click="showCreate = false">{{ t('core.ui.cancel') }}</button>
            <button class="primary" type="submit">{{ t('core.ui.createAndEnter') }}</button>
          </div>
        </form>
      </div>

      <div v-if="accessPlaza" class="confirm-backdrop" @click.self="closeAccessModal">
        <form class="access-modal" @submit.prevent="enterPrivatePlaza">
          <div class="create-head">
            <strong>🔒 {{ accessPlaza.name }}</strong>
            <button type="button" @click="closeAccessModal">✕</button>
          </div>
          <p>{{ t('core.ui.enterPassword') }}</p>
          <input
            v-model="accessPassword"
            type="password"
            maxlength="30"
            autocomplete="current-password"
            :placeholder="t('core.ui.password')"
            required
            autofocus
          />
          <small v-if="accessError" class="access-error">{{ accessError }}</small>
          <div class="create-actions">
            <button type="button" @click="closeAccessModal">{{ t('core.ui.cancel') }}</button>
            <button class="primary" type="submit">{{ t('core.ui.enter') }}</button>
          </div>
        </form>
      </div>

      <div v-if="confirmLogout" class="confirm-backdrop" @click.self="confirmLogout = false">
        <div class="logout-confirm">
          <strong>{{ t('core.ui.logoutConfirm') }}</strong>
          <div>
            <button class="danger" @click="logout">{{ t('core.ui.logout') }}</button>
            <button @click="confirmLogout = false">{{ t('core.ui.cancel') }}</button>
          </div>
        </div>
      </div>
    </Teleport>
  </header>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n({ useScope: 'global' })
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useRoomStore } from '@/stores/roomStore'
import { useUserStore } from '@/stores/userStore'
import { useSocketStore } from '@/stores/socketStore'
import api from '@/services/api'
import { requestMembership } from '@/services/authSession'
import { categoryLabel, localeTag, translateServerMessage } from '@/i18n'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'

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
const movingHome = ref(false)
const claiming = ref(false)
const checkInStatus = ref(null)
const menuNotice = ref('')
const explorerError = ref('')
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
    await Promise.all([roomStore.fetchCategories().catch(() => {
      explorerError.value = t('core.ui.categoriesFailed')
    }), loadPlazas()])
    if (showExplorer.value) refreshTimer = setInterval(loadPlazas, 10000)
  } else {
    stopRefresh()
  }
}

function toggleMenu() {
  closeExplorer()
  showMenu.value = !showMenu.value
  if (showMenu.value) refreshCheckIn()
}

async function refreshCheckIn() {
  if (userStore.isGuest) return
  try {
    const res = await api.get('/api/users/me/checkin')
    checkInStatus.value = res.data.data
    if (userStore.user) userStore.user.coin = res.data.data.coin
  } catch { /* The claim action remains available for a retry. */ }
}

async function claimCheckIn() {
  if (userStore.isGuest) { requestMembership(t('core.ui.attendanceReward')); return }
  if (claiming.value) return
  claiming.value = true
  menuNotice.value = ''
  try {
    const res = await api.post('/api/users/me/checkin')
    const result = res.data.data
    checkInStatus.value = { ...checkInStatus.value, canClaim: false, coin: result.coin }
    if (userStore.user) userStore.user.coin = result.coin
    menuNotice.value = translateServerMessage(result.message, t('core.ui.checkedIn'))
  } catch (error) {
    menuNotice.value = translateServerMessage(error.response?.data?.message, t('core.ui.checkInFailed'))
  } finally {
    claiming.value = false
  }
}

async function goToMyPlaza() {
  if (userStore.isGuest) { requestMembership(t('core.ui.myPlazaFeature')); return }
  if (movingHome.value) return
  movingHome.value = true
  menuNotice.value = ''
  try {
    const plaza = await roomStore.getMyPlaza()
    await router.push({ name: 'Plaza', params: { id: plaza.id } })
    showMenu.value = false
  } catch (error) {
    menuNotice.value = translateServerMessage(error.response?.data?.message, t('core.ui.myPlazaFailed'))
  } finally {
    movingHome.value = false
  }
}

onMounted(() => {
  if (!userStore.user) userStore.fetchMe().catch(() => {})
})

async function loadPlazas() {
  if (refreshing.value) return
  refreshing.value = true
  explorerError.value = ''
  try {
    await roomStore.fetchPlazas({
      category: filters.category || undefined,
      keyword: filters.keyword || undefined,
      tag: filters.tag || undefined,
      onlyJoinable: true,
    })
  } catch (error) {
    explorerError.value = translateServerMessage(error.response?.data?.message, t('core.ui.plazasFailed'))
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
  if (userStore.isGuest) { requestMembership(t('core.ui.createPlazaFeature')); return }
  closeExplorer()
  showMenu.value = false
  showCreate.value = true
}

function categoryName(code) {
  return categoryLabel(code, roomStore.categories.find(category => category.code === code)?.name ?? '')
}

async function completeMoveToPlaza(id) {
  closeExplorer()
  await roomStore.rememberPlaza(id)
  router.push(`/plaza/${id}`)
}

async function moveToPlaza(plaza) {
  if (plaza.isPrivate) {
    if (userStore.isGuest) { requestMembership(t('core.ui.privatePlazaFeature')); return }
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
    accessError.value = translateServerMessage(error.response?.data?.message, t('core.ui.checkPassword'))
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
  if (userStore.isGuest) { requestMembership(({character:t('core.ui.customizeCharacter'), marketplace:t('core.ui.market'), guilds:t('core.ui.guilds'), settings:t('core.ui.settings')})[panel]); return }
  let plazaId = roomStore.currentPlaza?.id
  if (!plazaId) plazaId = (await roomStore.assignPlaza()).id
  closeExplorer()
  showMenu.value = false
  router.push({ name: 'Plaza', params: { id: plazaId }, query: { panel } })
}

function openAi(event) { if (userStore.isGuest) { event.preventDefault(); requestMembership(t('core.ui.aiChat')) } }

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
.ai-entry { display: inline-flex; align-items: center; white-space: nowrap; padding: 7px 11px; border: 1px solid #38bdf870; border-radius: 8px; background: #0c4a6e66; color: #bae6fd; text-decoration: none; font-size: 14px; font-weight: 700; }
.ai-entry:hover { background: #075985; color: white; }
.ai-entry:focus-visible { outline: 2px solid #7dd3fc; outline-offset: 3px; }
@media(max-width:520px){.ai-entry{padding:7px;font-size:13px}.header-right{gap:5px}.header-right .presence{display:none}}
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
.settings-menu button:disabled { opacity: .5; cursor: default; }
.menu-wallet { padding: 9px 12px; color: #fde68a; border-bottom: 1px solid #334155; }
.menu-notice { margin: 4px 8px; color: #bae6fd; font-size: 12px; line-height: 1.5; }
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
  .header-right { gap: 3px; }
  .presence { display: none; }
  .plaza-switch { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .plaza-explorer { width: calc(100vw - 16px); }
}
</style>
