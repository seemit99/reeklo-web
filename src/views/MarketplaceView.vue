<template>
  <div class="market">
    <header class="header">
      <button @click="$router.back()">← 뒤로</button>
      <h2>🛍️ 마켓플레이스</h2>
      <span class="coin">🪙 {{ coin }}</span>
    </header>

    <div class="tabs">
      <button
        v-for="t in TYPE_TABS"
        :key="t.key"
        :class="{ active: activeType === t.key }"
        @click="activeType = t.key"
      >{{ t.label }}</button>
    </div>

    <p v-if="message" class="message">{{ message }}</p>

    <div v-if="loading" class="empty">불러오는 중...</div>
    <div v-else-if="!filtered.length" class="empty">표시할 파츠가 없어요</div>
    <div v-else class="grid">
      <div v-for="p in filtered" :key="p.id" class="card">
        <div class="thumb">
          <img :src="p.imageUrl" :alt="p.name" loading="lazy" />
          <span class="type-tag">{{ typeLabel(p.partType) }}</span>
        </div>
        <div class="info">
          <div class="name">{{ p.name }}</div>
          <div class="meta">⬇ {{ p.downloadCount ?? 0 }}</div>
        </div>
        <button v-if="owned.has(p.id)" class="buy owned" disabled>보유 중</button>
        <button
          v-else
          class="buy"
          :disabled="busy === p.id || coin < (p.price || 0)"
          @click="buy(p)"
        >
          {{ busy === p.id ? '구매 중...' : ((p.price || 0) === 0 ? '무료 받기' : `🪙 ${p.price}`) }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import api from '@/services/api'
import { useUserStore } from '@/stores/userStore'

const userStore = useUserStore()

const TYPE_TABS = [
  { key: 'ALL', label: '전체' },
  { key: 'HEAD', label: '머리' },
  { key: 'BODY', label: '몸통' },
  { key: 'ARM_L', label: '왼팔' },
  { key: 'ARM_R', label: '오른팔' },
  { key: 'LEG_L', label: '왼다리' },
  { key: 'LEG_R', label: '오른다리' },
  { key: 'ACCESSORY', label: '악세서리' },
]
const TYPE_LABEL = Object.fromEntries(TYPE_TABS.map((t) => [t.key, t.label]))
function typeLabel(t) { return TYPE_LABEL[t] || t }

const parts = ref([])
const owned = ref(new Set())
const coin = ref(0)
const activeType = ref('ALL')
const loading = ref(true)
const busy = ref(null)
const message = ref('')

const filtered = computed(() =>
  activeType.value === 'ALL' ? parts.value : parts.value.filter((p) => p.partType === activeType.value))

onMounted(async () => {
  try {
    const [partsRes, itemsRes] = await Promise.all([
      api.get('/api/parts'),
      api.get('/api/users/me/items'),
    ])
    parts.value = partsRes.data ?? []
    owned.value = new Set((itemsRes.data ?? []).map((it) => it.part?.id).filter(Boolean))
    if (!userStore.user) await userStore.fetchMe().catch(() => {})
    coin.value = userStore.user?.coin ?? 0
  } catch (e) {
    message.value = '마켓을 불러오지 못했습니다.'
  } finally {
    loading.value = false
  }
})

async function buy(p) {
  busy.value = p.id
  message.value = ''
  try {
    const res = await api.post(`/api/items/${p.id}/purchase`)
    owned.value = new Set([...owned.value, p.id])
    coin.value = res.data?.remainingCoin ?? coin.value
    if (userStore.user) userStore.user.coin = coin.value
    message.value = `'${p.name}' 구매 완료! 캐릭터 꾸미기에서 장착하세요.`
  } catch (e) {
    message.value = e.response?.data?.message ?? '구매에 실패했습니다.'
  } finally {
    busy.value = null
  }
}
</script>

<style scoped>
.market {
  min-height: var(--app-vh, 100dvh);
  background: transparent;
  color: #fff;
  padding: 20px;
}
.header {
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 900px;
  margin: 0 auto 16px;
}
.header button {
  background: var(--glass-bg); border: 1px solid var(--glass-border-strong); border-radius: 8px;
  color: #ccc; padding: 7px 14px; cursor: pointer;
}
.header h2 { font-size: 1.2rem; flex: 1; }
.coin {
  background: var(--glass-bg-strong); border: 1px solid var(--glass-action); border-radius: 8px;
  padding: 6px 14px; color: #ffd76a; font-weight: bold;
}
.tabs {
  max-width: 900px; margin: 0 auto 16px;
  display: flex; flex-wrap: wrap; gap: 6px;
}
.tabs button {
  background: var(--glass-bg); border: 1px solid var(--glass-border); border-radius: 16px;
  color: #999; padding: 6px 14px; cursor: pointer; font-size: 0.85rem;
}
.tabs button.active { background: var(--glass-action); border-color: var(--glass-action); color: #fff; }
.message {
  max-width: 900px; margin: 0 auto 12px;
  color: var(--glass-text-bright); font-size: 0.88rem; text-align: center;
}
.grid {
  max-width: 900px; margin: 0 auto;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px;
}
.card {
  background: var(--glass-bg); border: 1px solid var(--glass-border); border-radius: 12px;
  padding: 10px; display: flex; flex-direction: column; gap: 8px;
}
.thumb {
  position: relative;
  background: repeating-conic-gradient(#222 0% 25%, #2a2a3e 0% 50%) 50% / 16px 16px;
  border-radius: 8px; aspect-ratio: 3/4; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.thumb img { width: 100%; height: 100%; object-fit: contain; }
.type-tag {
  position: absolute; top: 6px; left: 6px;
  background: rgba(0,0,0,0.6); color: var(--glass-text-bright);
  font-size: 0.7rem; padding: 2px 7px; border-radius: 8px;
}
.info { display: flex; justify-content: space-between; align-items: center; }
.name { font-size: 0.88rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { color: #777; font-size: 0.72rem; flex-shrink: 0; }
.buy {
  background: var(--glass-action); border: none; border-radius: 8px;
  color: #fff; padding: 9px; cursor: pointer; font-size: 0.85rem; font-weight: 600;
}
.buy:hover:not(:disabled) { background: var(--glass-hover); }
.buy:disabled { background: var(--glass-border); color: #777; cursor: default; }
.buy.owned { background: var(--glass-bg-strong); color: #22c55e; }
.empty { text-align: center; color: #555; margin-top: 60px; }
</style>
