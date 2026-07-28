<template>
  <div class="admin-view">
    <header class="admin-head">
      <div>
        <p class="eyebrow">REEKLO CONTROL CENTER</p>
        <h1>관리자 대시보드</h1>
        <p>민감한 인증정보를 제외한 운영 데이터를 읽기 전용으로 조회합니다.</p>
      </div>
      <button class="refresh" :disabled="loading" @click="refreshAll">새로고침</button>
    </header>

    <section class="stats-grid">
      <article v-for="card in statCards" :key="card.key">
        <span>{{ card.label }}</span>
        <strong>{{ formatNumber(stats[card.key]) }}</strong>
      </article>
    </section>

    <section class="data-panel">
      <nav class="table-tabs" aria-label="관리 데이터 테이블">
        <button
          v-for="table in tables"
          :key="table.key"
          :class="{ active: selectedTable === table.key }"
          @click="selectTable(table.key)"
        >
          {{ table.label }}
        </button>
      </nav>

      <div class="toolbar">
        <div>
          <strong>{{ currentTableLabel }}</strong>
          <small>총 {{ formatNumber(result.pagination.total) }}건</small>
        </div>
        <form @submit.prevent="loadTable(1)">
          <input v-model.trim="search" maxlength="100" placeholder="현재 테이블 검색" />
          <button type="submit">검색</button>
          <button v-if="search" type="button" class="muted" @click="clearSearch">초기화</button>
        </form>
      </div>

      <p v-if="error" class="notice error">{{ error }}</p>
      <p v-else-if="loading" class="notice">데이터를 불러오는 중입니다.</p>

      <div v-else class="table-scroll">
        <table v-if="result.rows.length">
          <thead>
            <tr>
              <th v-for="column in columns" :key="column">{{ column }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in result.rows" :key="row.id ?? rowIndex">
              <td v-for="column in columns" :key="column" :title="formatValue(row[column])">
                {{ formatValue(row[column]) }}
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else class="empty">조회된 데이터가 없습니다.</p>
      </div>

      <footer class="pagination">
        <button
          :disabled="result.pagination.page <= 1 || loading"
          @click="loadTable(result.pagination.page - 1)"
        >
          이전
        </button>
        <span>{{ result.pagination.page }} / {{ result.pagination.totalPages }}</span>
        <button
          :disabled="result.pagination.page >= result.pagination.totalPages || loading"
          @click="loadTable(result.pagination.page + 1)"
        >
          다음
        </button>
      </footer>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import api from '@/services/api'

const stats = ref({})
const tables = ref([])
const selectedTable = ref('users')
const search = ref('')
const loading = ref(false)
const error = ref('')
const result = ref({
  rows: [],
  pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
})

const statCards = [
  { key: 'users', label: '전체 사용자' },
  { key: 'activeUsers', label: '활성 사용자' },
  { key: 'activePlazas', label: '활성 광장' },
  { key: 'rooms', label: '전체 방' },
  { key: 'messages', label: '저장 메시지' },
  { key: 'openReports', label: '미처리 신고' },
  { key: 'guilds', label: '길드' },
]

const columns = computed(() => {
  const keys = new Set()
  result.value.rows.forEach((row) => Object.keys(row).forEach((key) => keys.add(key)))
  return [...keys]
})
const currentTableLabel = computed(
  () => tables.value.find((table) => table.key === selectedTable.value)?.label ?? selectedTable.value,
)

function formatNumber(value) {
  return Number(value ?? 0).toLocaleString('ko-KR')
}

function formatValue(value) {
  if (value == null) return '-'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'Y' : 'N'
  return String(value)
}

async function loadStatsAndTables() {
  const [statsResponse, tablesResponse] = await Promise.all([
    api.get('/api/admin/stats'),
    api.get('/api/admin/tables'),
  ])
  stats.value = statsResponse.data.data
  tables.value = tablesResponse.data.data
}

async function loadTable(page = 1) {
  loading.value = true
  error.value = ''
  try {
    const response = await api.get(`/api/admin/tables/${selectedTable.value}`, {
      params: { page, pageSize: 25, search: search.value || undefined },
    })
    result.value = response.data.data
  } catch (e) {
    error.value = e.response?.data?.message ?? '관리자 데이터를 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
}

async function selectTable(table) {
  selectedTable.value = table
  search.value = ''
  await loadTable(1)
}

async function clearSearch() {
  search.value = ''
  await loadTable(1)
}

async function refreshAll() {
  loading.value = true
  error.value = ''
  try {
    await loadStatsAndTables()
    await loadTable(result.value.pagination.page)
  } catch (e) {
    error.value = e.response?.data?.message ?? '관리자 데이터를 새로고침하지 못했습니다.'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await refreshAll()
})
</script>

<style scoped>
.admin-view {
  min-height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 28px;
  color: #e8f7ff;
  background:
    radial-gradient(circle at 12% 0%, rgba(14, 165, 233, .16), transparent 34%),
    radial-gradient(circle at 92% 95%, rgba(15, 118, 110, .12), transparent 32%),
    #071019;
}
.admin-head {
  max-width: 1500px;
  margin: 0 auto 22px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}
.admin-head h1 { margin: 4px 0 8px; font-size: 1.8rem; }
.admin-head p { color: #8da8b8; }
.eyebrow { color: #38bdf8 !important; font-size: .72rem; letter-spacing: .16em; }
button, input { font: inherit; }
button {
  border: 1px solid rgba(125, 211, 252, .25);
  border-radius: 8px;
  padding: 8px 13px;
  color: #dff6ff;
  background: rgba(17, 38, 54, .88);
  cursor: pointer;
}
button:hover:not(:disabled), button.active { background: #0b7fb2; border-color: #38bdf8; }
button:disabled { opacity: .4; cursor: default; }
.refresh { min-width: 100px; }
.stats-grid {
  max-width: 1500px;
  margin: 0 auto 22px;
  display: grid;
  grid-template-columns: repeat(7, minmax(125px, 1fr));
  gap: 10px;
}
.stats-grid article {
  padding: 16px;
  border: 1px solid rgba(255,255,255,.12);
  border-radius: 12px;
  background: rgba(13, 28, 40, .78);
  box-shadow: inset 0 1px rgba(255,255,255,.05);
}
.stats-grid span { display: block; color: #89a7b8; font-size: .74rem; }
.stats-grid strong { display: block; margin-top: 9px; font-size: 1.35rem; color: #7dd3fc; }
.data-panel {
  max-width: 1500px;
  margin: 0 auto;
  border: 1px solid rgba(255,255,255,.13);
  border-radius: 14px;
  overflow: hidden;
  background: rgba(8, 19, 29, .9);
}
.table-tabs {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 12px;
  border-bottom: 1px solid rgba(255,255,255,.1);
}
.table-tabs button { white-space: nowrap; }
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 14px 16px;
}
.toolbar strong, .toolbar small { display: block; }
.toolbar small { margin-top: 4px; color: #7894a5; }
.toolbar form { display: flex; gap: 7px; }
.toolbar input {
  width: min(290px, 36vw);
  border: 1px solid rgba(255,255,255,.16);
  border-radius: 8px;
  padding: 9px 11px;
  color: #fff;
  background: #102333;
  outline: none;
}
.toolbar input:focus { border-color: #38bdf8; }
button.muted { color: #94a3b8; }
.table-scroll { overflow: auto; max-height: calc(100vh - 365px); min-height: 280px; }
table { width: 100%; border-collapse: collapse; font-size: .76rem; }
th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 11px 12px;
  text-align: left;
  white-space: nowrap;
  color: #7dd3fc;
  background: #102231;
}
td {
  max-width: 380px;
  padding: 10px 12px;
  border-top: 1px solid rgba(255,255,255,.07);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #c7dce7;
}
tbody tr:hover { background: rgba(56,189,248,.06); }
.notice, .empty { padding: 50px 16px; text-align: center; color: #8199a7; }
.notice.error { color: #fca5a5; }
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 12px;
  border-top: 1px solid rgba(255,255,255,.1);
}
@media (max-width: 1000px) {
  .stats-grid { grid-template-columns: repeat(3, 1fr); }
}
@media (max-width: 640px) {
  .admin-view { padding: 16px 10px; }
  .admin-head, .toolbar { align-items: stretch; flex-direction: column; }
  .stats-grid { grid-template-columns: repeat(2, 1fr); }
  .toolbar form { width: 100%; }
  .toolbar input { width: 100%; min-width: 0; }
  .table-scroll { max-height: calc(100vh - 470px); }
}
</style>
