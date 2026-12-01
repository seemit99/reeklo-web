<template>
  <section class="pilot-admin" aria-labelledby="pilot-admin-title">
    <header>
      <div>
        <h2 id="pilot-admin-title">{{ t('extras.requests.firstGuildMeetupConsultation') }}</h2>
        <p>{{ t('extras.requests.consultationRequestsOnlyTheseDoNotCount') }}</p>
      </div>
      <RouterLink :to="{ name: 'Welcome' }">{{ t('extras.requests.viewRequestForm') }}</RouterLink>
    </header>
    <div class="pilot-tools">
      <label>{{ t('extras.requests.requestStatus') }} <select v-model="filter" :disabled="saving" @change="load(1)">
          <option value="">{{ t('extras.requests.all') }}</option>
          <option v-for="item in statuses" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>
      <span>{{ t('extras.requests.requestCount', { count: pagination.total }) }}</span>
      <button type="button" :disabled="loading || saving" @click="load(pagination.page)">{{ t('extras.requests.refreshRequests') }}</button>
    </div>
    <p v-if="error" class="pilot-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="pilot-notice" role="status">{{ notice }}</p>
    <p v-if="loading" role="status">{{ t('extras.requests.loadingRequests') }}</p>
    <p v-else-if="!rows.length && !error" class="pilot-empty">{{ t('extras.requests.noMatchingRequestsContactInformationAndRequest') }}</p>
    <div v-else class="pilot-rows">
      <article v-for="row in rows" :key="row.id" class="pilot-row">
        <div class="pilot-row-head">
          <div><h3>{{ row.groupName }}</h3><span>{{ groupLabel(row.groupType) }} · {{ t('extras.requests.memberCount', { count: row.memberCount }) }} · {{ formatDate(row.createdAt) }}</span></div>
          <strong class="pilot-badge">{{ statusLabel(row.status) }}</strong>
        </div>
        <dl>
          <div><dt>{{ t('extras.requests.contactEmail') }}</dt><dd class="pilot-email">{{ row.contactEmail }}</dd></div>
          <div><dt>{{ t('extras.requests.requestDetails') }}</dt><dd class="pilot-message">{{ row.message || t('extras.requests.noMessageProvided') }}</dd></div>
          <div><dt>{{ t('extras.requests.quotedAmount') }}</dt><dd>{{ t('extras.requests.setupAmount', { amount: Number(row.amount).toLocaleString(locale === 'en' ? 'en-US' : 'ko-KR') }) }}</dd></div>
          <div><dt>{{ t('extras.requests.receiptId') }}</dt><dd class="pilot-receipt">{{ row.receiptId }}</dd></div>
          <div><dt>{{ t('extras.requests.scheduledPersonalDataDeletion') }}</dt><dd>{{ formatDate(row.expiresAt) }}</dd></div>
        </dl>
        <div class="pilot-state">
          <label :for="`pilot-state-${row.id}`">{{ t('extras.requests.progress') }}</label>
          <select :id="`pilot-state-${row.id}`" v-model="drafts[row.id]" :disabled="!!saving">
            <option v-for="item in statuses" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
          <button type="button" :disabled="!!saving || loading || drafts[row.id] === row.status" @click="save(row)">{{ saving === row.id ? t('extras.requests.saving') : t('extras.requests.saveStatus') }}</button>
        </div>
      </article>
    </div>
    <footer class="pilot-pages">
      <button type="button" :disabled="loading || saving || pagination.page <= 1" @click="load(pagination.page - 1)">{{ t('extras.requests.previousRequests') }}</button>
      <span>{{ pagination.page }} / {{ pagination.totalPages }}</span>
      <button type="button" :disabled="loading || saving || pagination.page >= pagination.totalPages" @click="load(pagination.page + 1)">{{ t('extras.requests.nextRequests') }}</button>
    </footer>
  </section>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import api from '@/services/api'

const statuses = computed(() => [
  { value: 'new', label: t('extras.requests.new') }, { value: 'contacted', label: t('extras.requests.inConsultation') },
  { value: 'scheduled', label: t('extras.requests.scheduled') }, { value: 'completed', label: t('extras.requests.setupComplete') },
  { value: 'closed', label: t('extras.requests.closed') },
])
const rows = ref([])
const drafts = reactive({})
const filter = ref('new')
const pagination = ref({ page: 1, pageSize: 25, total: 0, totalPages: 1 })
const loading = ref(false)
const saving = ref('')
const error = ref('')
const notice = ref('')
let request = 0
let disposed = false

function statusLabel(status) { return statuses.value.find(item => item.value === status)?.label ?? status }
function groupLabel(type) { return { guild: t('extras.requests.gamingGuild'), fan: t('extras.requests.fanGroup'), friends: t('extras.requests.friends') }[type] ?? t('extras.requests.group') }
function formatDate(date) { return date ? new Date(date).toLocaleString(locale.value === 'en' ? 'en-US' : 'ko-KR') : '-' }

async function load(page = 1) {
  const current = ++request
  loading.value = true
  error.value = ''
  rows.value = []
  try {
    const response = await api.get('/api/admin/pilot/requests', { params: { page, status: filter.value || undefined } })
    if (disposed || current !== request) return
    const data = response.data.data
    rows.value = data.rows
    pagination.value = data.pagination
    for (const key of Object.keys(drafts)) delete drafts[key]
    for (const row of data.rows) drafts[row.id] = row.status
  } catch {
    if (!disposed && current === request) error.value = t('extras.requests.couldnTLoadRequestsCheckYourAdmin')
  } finally {
    if (!disposed && current === request) loading.value = false
  }
}

async function save(row) {
  if (saving.value || loading.value || disposed) return
  const status = drafts[row.id]
  if (!statuses.value.some(item => item.value === status) || status === row.status) return
  saving.value = row.id
  error.value = ''
  notice.value = ''
  try {
    await api.patch(`/api/admin/pilot/requests/${encodeURIComponent(row.id)}`, { status })
    if (disposed) return
    notice.value = t('extras.requests.requestStatusSaved')
    await load(pagination.value.page)
  } catch {
    if (!disposed) error.value = t('extras.requests.couldnTSaveTheStatusRefreshTo')
  } finally {
    if (!disposed) saving.value = ''
  }
}

onMounted(() => load())
onUnmounted(() => { disposed = true; request += 1; rows.value = []; for (const key of Object.keys(drafts)) delete drafts[key] })
</script>

<style scoped>
.pilot-admin { max-width:1500px; margin:0 auto 28px; padding:24px; border:1px solid #294751; border-radius:14px; background:#0e202a; }
.pilot-admin header,.pilot-tools,.pilot-row-head,.pilot-state,.pilot-pages { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
.pilot-admin header,.pilot-row-head { justify-content:space-between; }
.pilot-admin h2 { font-size:1.2rem; margin:0 0 8px; }
.pilot-admin p,.pilot-row-head span,.pilot-admin dt { color:#9db6c0; font-size:.82rem; line-height:1.7; }
.pilot-admin a { color:#8cddcd; font-size:.82rem; }
.pilot-tools { margin:22px 0; }
.pilot-tools label { display:flex; align-items:center; gap:10px; }
.pilot-tools span { color:#9db6c0; }
.pilot-admin button,.pilot-admin select { border:1px solid #42616d; border-radius:7px; padding:9px 12px; font:inherit; font-size:.8rem; color:#ecf6f5; background:#142d38; }
.pilot-admin button { cursor:pointer; }
.pilot-admin button:disabled { opacity:.45; cursor:default; }
.pilot-admin :is(a,button,select):focus-visible { outline:2px solid #a2ecd5; outline-offset:4px; }
.pilot-row { padding:20px 0; border-top:1px solid #29434d; }
.pilot-row h3 { font-size:1rem; margin-bottom:7px; overflow-wrap:anywhere; }
.pilot-badge { font-size:.76rem; color:#9fe8ce; white-space:nowrap; }
.pilot-row dl { display:grid; gap:9px; margin:20px 0; }
.pilot-row dl>div { display:grid; grid-template-columns:145px 1fr; gap:12px; }
.pilot-row dd { font-size:.82rem; line-height:1.7; overflow-wrap:anywhere; }
.pilot-message { white-space:pre-wrap; }
.pilot-email,.pilot-receipt { user-select:all; }
.pilot-state label,.pilot-pages { font-size:.8rem; }
.pilot-pages { justify-content:flex-end; margin-top:18px; }
.pilot-error { color:#ffb1a6 !important; margin:12px 0; }
.pilot-notice { color:#9fe8ce !important; margin:12px 0; }
.pilot-empty { padding:20px 0; }
@media(max-width:600px) { .pilot-admin { padding:18px; } .pilot-row dl>div { grid-template-columns:1fr; gap:2px; } .pilot-pages { justify-content:space-between; } }
</style>
