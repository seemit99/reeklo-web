<template>
  <div class="chat-image">
    <button v-if="src" class="image-button" type="button" @click="expanded = !expanded" :aria-label="expanded ? t('world.collapseImage') : t('world.enlargeImage')">
      <img :src="src" :alt="attachment.name || t('world.chatImage')" :class="{ expanded }" loading="lazy" @load="$emit('loaded')" />
    </button>
    <button v-else-if="error" type="button" class="image-retry" @click="load">{{ t('world.retryLoadingImage') }}</button>
    <span v-else class="image-loading">{{ t('world.loadingImage') }}</span>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { onUnmounted, ref, watch } from 'vue'
import api from '@/services/api'
const props = defineProps({ attachment: { type: Object, required: true } })
defineEmits(['loaded'])
const src = ref(''), error = ref(false), expanded = ref(false)
let request = 0
function release() { if (src.value) URL.revokeObjectURL(src.value); src.value = '' }
async function load() {
  const current = ++request
  release()
  error.value = false
  if (!/^[a-f0-9-]{36}$/i.test(props.attachment.id ?? '')) { error.value = true; return }
  try {
    // URLs supplied in a message are not trusted. Use the authenticated same-origin endpoint.
    const response = await api.get(`/api/chat/attachments/${props.attachment.id}`, { responseType: 'blob' })
    if (current !== request) return
    if (!['image/webp', 'image/png', 'image/jpeg'].includes(response.data.type)) throw new Error('Invalid image')
    src.value = URL.createObjectURL(response.data)
  } catch { if (current === request) error.value = true }
}
watch(() => props.attachment.id, load, { immediate: true })
onUnmounted(() => { request++; release() })
</script>

<style scoped>
.chat-image { margin: 5px 0; }
.image-button { display: block; padding: 0; background: none; border: 0; cursor: zoom-in; max-width: 100%; }
img { display: block; max-width: min(230px, 100%); max-height: 170px; object-fit: contain; border-radius: 8px; }
img.expanded { max-width: 100%; max-height: 70vh; }
.image-loading, .image-retry { color: #a5cfe4; font-size: 12px; }
.image-retry { border: 1px solid #475569; border-radius: 6px; padding: 7px; background: #172634; cursor: pointer; }
</style>
