<template>
  <form class="chat-composer" @submit.prevent="submit" @keydown.stop>
    <div v-if="attachments.length" class="attachment-drafts">
      <div v-for="attachment in attachments" :key="attachment.id" class="attachment-draft">
        <ChatImage :attachment="attachment" />
        <button type="button" :disabled="sending" @click="remove(attachment.id)" :aria-label="t('world.removeAttachedImage')">✕</button>
      </div>
    </div>
    <p v-if="error || uploadBusy" class="composer-notice" role="status">{{ uploadBusy ? t('world.uploadingImage') : error }}</p>
    <div class="composer-row">
      <slot />
      <button type="button" class="attach-button" :disabled="disabled || uploadBusy || sending || attachments.length >= 3" :title="t('world.attachImagesUpToMbEach')" :aria-label="t('world.attachImage')" @click="chooseImage">📷</button>
      <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" multiple class="file-picker" @change="upload" />
      <input ref="input" v-model="text" :placeholder="placeholder || t('world.typeAMessage')" maxlength="500" :disabled="sending" @keydown.enter="guardComposition" @keydown.esc="input?.blur()" />
      <button type="submit" class="send-button" :disabled="disabled || sending || uploadBusy || (!text.trim() && !attachments.length)">{{ sending ? t('world.sending') : t('world.send') }}</button>
    </div>
  </form>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { onUnmounted, ref } from 'vue'
import api from '@/services/api'
import ChatImage from './ChatImage.vue'
const props = defineProps({
  send: { type: Function, required: true },
  disabled: Boolean,
  allowAttachments: { type: Boolean, default: true },
  placeholder: { type: String, default: '' },
})
const emit = defineEmits(['sent', 'attachmentDenied'])
const text = ref(''), attachments = ref([]), error = ref('')
const sending = ref(false), uploadBusy = ref(false), input = ref(null), fileInput = ref(null)
let disposed = false
function chooseImage() { if (!props.allowAttachments) { emit('attachmentDenied'); return }; fileInput.value?.click() }
async function upload(event) {
  if (!props.allowAttachments) { event.target.value = ''; emit('attachmentDenied'); return }
  const files = Array.from(event.target.files ?? [])
  event.target.value = ''
  if (!files.length || uploadBusy.value || sending.value) return
  if (attachments.value.length + files.length > 3) { error.value = t('world.youCanSendUpToImagesAt'); return }
  if (files.some(file => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024)) {
    error.value = t('world.choosePngJpegOrWebpImagesUp'); return
  }
  uploadBusy.value = true
  error.value = ''
  try {
    for (const file of files) {
      const form = new FormData()
      form.append('file', file)
      const response = await api.post('/api/chat/attachments', form, { timeout: 30000 })
      if (disposed) { api.delete(`/api/chat/attachments/${response.data.data.id}`).catch(() => {}); return }
      attachments.value.push(response.data.data)
    }
  } catch (cause) { error.value = translateServerMessage(cause.response?.data?.message, t('world.couldNotUploadTheImagePleaseTry')) }
  finally { uploadBusy.value = false }
}
function remove(id) {
  attachments.value = attachments.value.filter(item => item.id !== id)
  api.delete(`/api/chat/attachments/${id}`).catch(() => {})
}
function guardComposition(event) { if (event.isComposing || event.keyCode === 229) event.preventDefault() }
async function submit() {
  if (props.disabled || uploadBusy.value || sending.value || (!text.value.trim() && !attachments.value.length)) return
  const draft = text.value, ids = attachments.value.map(item => item.id)
  sending.value = true
  error.value = ''
  try {
    if (await props.send(draft, ids)) {
      if (disposed) return
      text.value = ''
      attachments.value = []
      emit('sent')
      input.value?.focus({ preventScroll: true })
    } else { error.value = t('world.couldNotCompleteSendingYourTextAnd') }
  } catch { error.value = t('world.couldNotSendPleaseCheckYourConnection') }
  finally { sending.value = false }
}
onUnmounted(() => {
  disposed = true
  // An acknowledgement may be delayed after the server has committed the send.
  // Leave in-flight drafts to server retention instead of racing attachment binding.
  if (sending.value) return
  for (const attachment of attachments.value) api.delete(`/api/chat/attachments/${attachment.id}`).catch(() => {})
})
defineExpose({ focus: () => input.value?.focus(), blur: () => input.value?.blur(), submit })
</script>

<style scoped>
.chat-composer { border-top: 1px solid #ffffff25; min-width: 0; }
.composer-row { display: flex; min-width: 0; align-items: stretch; }
.composer-row > input:not(.file-picker) { min-width: 0; flex: 1; }
.file-picker { display: none; }
input, button { font: inherit; border: 0; color: #f1f5f9; background: #152332; padding: 9px 7px; border-radius: 0; }
button { cursor: pointer; flex-shrink: 0; }
button:disabled { opacity: .5; cursor: default; }
.send-button { background: #0284c7; }
.attach-button { font-size: 16px; }
.composer-notice { color: #fcdba5; padding: 6px 9px; margin: 0; font-size: 12px; }
.attachment-drafts { display: flex; gap: 6px; padding: 8px; max-height: 110px; overflow-y: auto; }
.attachment-draft { position: relative; max-width: 30%; }
.attachment-draft > button { position: absolute; right: 0; top: 0; border-radius: 50%; padding: 2px 6px; background: #111c; }
.attachment-draft :deep(img) { max-height: 85px; }
@media (max-width: 600px) { input { font-size: 16px; } }
</style>
