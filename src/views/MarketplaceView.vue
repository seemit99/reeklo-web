<template>
  <div class="market">
    <header class="header">
      <h2>{{ t('customize.marketTitle') }}</h2>
      <span class="coin">🪙 {{ n(coin) }}</span>
      <button @click="openCharacter">{{ t('customize.customize') }}</button>
    </header>
    <p class="market-note">{{ t('customize.marketNote') }}</p>
    <div class="market-tools">
      <input v-model="search" :placeholder="t('customize.searchPlaceholder')" :aria-label="t('customize.searchPlaceholder')" />
      <label><input v-model="onlyUsable" type="checkbox" /> {{ t('customize.usableNow') }}</label>
      <button :disabled="loading || busy !== null" @click="loadMarket">{{ t('customize.refresh') }}</button>
    </div>

    <div class="tabs">
      <button
        v-for="tab in TYPE_TABS"
        :key="tab.key"
        :class="{ active: activeType === tab.key }"
        @click="activeType = tab.key"
      >{{ tab.label }}</button>
    </div>

    <p v-if="message" class="message" role="status">{{ message }}</p>

    <div v-if="loading" class="empty">{{ t('customize.loading') }}</div>
    <div v-else-if="loadError" class="empty" role="alert">{{ loadError }} <button @click="loadMarket">{{ t('customize.retry') }}</button></div>
    <div v-else-if="!filtered.length" class="empty">{{ t('customize.marketEmpty') }}</div>
    <div v-else class="grid">
      <div v-for="p in filtered" :key="p.id" class="card">
        <div class="thumb">
          <img :src="p.imageUrl" :alt="p.name" loading="lazy" />
          <span class="type-tag">{{ typeLabel(p.partType) }}</span>
        </div>
        <div class="info">
          <div class="name">{{ p.name }}</div>
          <div class="meta">⬇ {{ n(p.downloadCount ?? 0) }}</div>
        </div>
        <button v-if="usable(p)" class="buy owned" @click="openCharacter">{{ isMine(p) ? t('customize.myPartCustomize') : p.price === 0 ? t('customize.freeCustomize') : t('customize.ownedCustomize') }}</button>
        <button
          v-else
          class="buy"
          :disabled="busy !== null || coin < p.price"
          @click="buy(p)"
        >
          {{ busy === p.id ? t('customize.buying') : coin < p.price ? t('customize.insufficientCoins', { price: n(p.price) }) : t('customize.buyPrice', { price: n(p.price) }) }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { translateServerMessage } from '@/i18n'
import { useRoute, useRouter } from 'vue-router'
import api from '@/services/api'
import { useUserStore } from '@/stores/userStore'
import { useCharacterStore } from '@/stores/characterStore'

const { t, n } = useI18n({ useScope: 'global' })
const userStore = useUserStore()
const characterStore = useCharacterStore()
const route = useRoute()
const router = useRouter()
function openCharacter() {
  if (route.name === 'Plaza') router.replace({ query: { ...route.query, panel: 'character' } })
  else router.push('/character')
}
function isMine(part) { return String(part.creatorId) === String(userStore.user?.id) }
function usable(part) { return characterStore.canEquip(part, userStore.user?.id) }

const TYPE_TABS = computed(() => [
  { key: 'ALL', label: t('customize.all') },
  { key: 'HEAD', label: t('customize.head') },
  { key: 'BODY', label: t('customize.body') },
  { key: 'ARM_L', label: t('customize.armL') },
  { key: 'ARM_R', label: t('customize.armR') },
  { key: 'LEG_L', label: t('customize.legL') },
  { key: 'LEG_R', label: t('customize.legR') },
  { key: 'ACCESSORY', label: t('customize.accessory') },
])
const TYPE_LABEL = computed(() => Object.fromEntries(TYPE_TABS.value.map((tab) => [tab.key, tab.label])))
function typeLabel(type) { return TYPE_LABEL.value[type] || type }

const parts = computed(() => characterStore.marketParts)
const coin = computed(() => userStore.user?.coin ?? 0)
const search = ref('')
const onlyUsable = ref(false)
const loadError = ref('')
const activeType = ref('ALL')
const loading = ref(true)
const busy = ref(null)
const message = ref('')

const filtered = computed(() => parts.value.filter(p =>
  (activeType.value === 'ALL' || p.partType === activeType.value) &&
  (!onlyUsable.value || usable(p)) && p.name.toLowerCase().includes(search.value.trim().toLowerCase())))

async function loadMarket() {
  loading.value = true
  loadError.value = ''
  try {
    await Promise.all([
      characterStore.fetchMarketParts(), characterStore.fetchInventory(), userStore.fetchMe(),
    ])
  } catch (e) {
    loadError.value = translateServerMessage(e.response?.data?.message, t('customize.loadMarketError'))
  } finally {
    loading.value = false
  }
}
onMounted(loadMarket)

async function buy(p) {
  if (busy.value !== null) return
  busy.value = p.id
  message.value = ''
  try {
    const res = await api.post(`/api/items/${p.id}/purchase`)
    characterStore.ownedIds = new Set([...characterStore.ownedIds, String(p.id)])
    if (userStore.user) userStore.user.coin = res.data.remainingCoin
    message.value = res.data.alreadyOwned ? t('customize.alreadyOwned') : t('customize.purchased', { name: p.name })
    try { await Promise.all([characterStore.fetchInventory(), userStore.fetchMe(), characterStore.fetchMarketParts()]) }
    catch { message.value += t('customize.refreshDelayed') }
  } catch (e) {
    message.value = translateServerMessage(e.response?.data?.message, t('customize.buyFailed'))
    await Promise.allSettled([characterStore.fetchInventory(), userStore.fetchMe()])
  } finally {
    busy.value = null
  }
}
</script>

<style scoped>
.market-note, .market-tools { max-width: 900px; margin: 0 auto 16px; color: #aabccc; font-size: .85rem; }
.market-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.market-tools > input { flex: 1; min-width: 140px; padding: 10px; color: white; background: #111a24; border: 1px solid #445; border-radius: 8px; }
.market-tools button, .empty button { padding: 8px; color: #c9edff; background: #172634; border: 1px solid #465; border-radius: 6px; cursor: pointer; }
.market-tools label { display: flex; align-items: center; gap: 6px; }
.market {
  min-height: var(--app-vh, 100dvh);
  background: #0b1118;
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
  background: #111a24; border: 1px solid #444; border-radius: 8px;
  color: #ccc; padding: 7px 14px; cursor: pointer;
}
.header h2 { font-size: 1.2rem; flex: 1; }
.coin {
  background: #172634; border: 1px solid #38bdf8; border-radius: 8px;
  padding: 6px 14px; color: #ffd76a; font-weight: bold;
}
.tabs {
  max-width: 900px; margin: 0 auto 16px;
  display: flex; flex-wrap: wrap; gap: 6px;
}
.tabs button {
  background: #111a24; border: 1px solid #333; border-radius: 16px;
  color: #999; padding: 6px 14px; cursor: pointer; font-size: 0.85rem;
}
.tabs button.active { background: #38bdf8; border-color: #38bdf8; color: #fff; }
.message {
  max-width: 900px; margin: 0 auto 12px;
  color: #7dd3fc; font-size: 0.88rem; text-align: center;
}
.grid {
  max-width: 900px; margin: 0 auto;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px;
}
.card {
  background: #111a24; border: 1px solid #24313d; border-radius: 12px;
  padding: 10px; display: flex; flex-direction: column; gap: 8px;
}
.thumb {
  position: relative;
  background: repeating-conic-gradient(#202a31 0% 25%, #29343c 0% 50%) 50% / 16px 16px;
  border-radius: 8px; aspect-ratio: 3/4; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.thumb img { width: 100%; height: 100%; object-fit: contain; }
.type-tag {
  position: absolute; top: 6px; left: 6px;
  background: rgba(0,0,0,0.6); color: #7dd3fc;
  font-size: 0.7rem; padding: 2px 7px; border-radius: 8px;
}
.info { display: flex; justify-content: space-between; align-items: center; }
.name { font-size: 0.88rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { color: #777; font-size: 0.72rem; flex-shrink: 0; }
.buy {
  background: #38bdf8; border: none; border-radius: 8px;
  color: #fff; padding: 9px; cursor: pointer; font-size: 0.85rem; font-weight: 600;
}
.buy:hover:not(:disabled) { background: #0284c7; }
.buy:disabled { background: #24313d; color: #777; cursor: default; }
.buy.owned { background: #172634; color: #22c55e; }
.empty { text-align: center; color: #555; margin-top: 60px; }

.market {
  background:
    radial-gradient(circle at 15% 5%, rgba(56,189,248,.13), transparent 30%),
    radial-gradient(circle at 90% 90%, rgba(148,163,184,.09), transparent 32%),
    #0b1118;
}
.header button, .coin, .tabs button, .card {
  background: rgba(17,26,36,.66);
  border-color: rgba(255,255,255,.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 14px 36px rgba(0,0,0,.18);
  backdrop-filter: blur(16px) saturate(130%);
  -webkit-backdrop-filter: blur(16px) saturate(130%);
}
.tabs button.active { background: rgba(14,165,233,.88); border-color: #38bdf8; }
</style>
