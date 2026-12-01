<template>
  <div ref="panelRef" class="global-chat" :class="{ collapsed }">
    <header @click="toggleCollapsed">
      <strong>{{ t('world.chat') }}</strong>
      <span>{{ collapsed ? '▲' : '▼' }}</span>
    </header>
    <div v-show="!collapsed" class="chat-body">
      <p v-if="!socketStore.connected" class="chat-status" role="status">{{ t('world.connectingYourDraftIsSafe') }}</p>
      <div v-if="channel === 'guild'" class="chat-status">
        <span>{{ chatStore.guild ? chatStore.guild.name : t('world.joinAGuildToChatHere') }}</span>
        <p v-if="chatStore.guildError" role="alert">{{ chatStore.guildError }} <button :disabled="chatStore.guildLoading" @click="chatStore.syncGuild()">{{ t('world.tryAgain') }}</button></p>
      </div>
      <div v-if="channel !== 'guild' && (selectedState.loading || selectedState.error)" class="chat-status">
        <span v-if="selectedState.loading" role="status">{{ t('world.loadingMessages') }}</span>
        <p v-if="selectedState.error" role="alert">{{ selectedState.error }} <button :disabled="selectedState.loading" @click="loadSelected">{{ t('world.tryAgain') }}</button></p>
      </div>
      <div ref="log" class="chat-log">
        <button v-if="!windowedChannel && selectedState.hasMore" :disabled="selectedState.loading" @click="loadOlder">{{ t('world.viewOlderMessages') }}</button>
        <div v-for="m in messages" :key="m.id" class="message" :class="[m.channel, { mine: m.mine }]">
          <span class="channel">[{{ labels[m.channel] ?? m.channel }}]</span>
          <b>{{ m.nickname }}</b>
          <span>{{ m.message }}</span>
          <time v-if="m.timestamp" :title="new Date(m.timestamp).toLocaleString(localeTag())">{{ new Date(m.timestamp).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' }) }}</time>
          <ChatImage v-for="attachment in m.attachments ?? []" :key="attachment.id" :attachment="attachment" />
        </div>
      </div>
      <ChatComposer ref="inputRef" :key="`${channel}:${channelId ?? ''}`" :send="sendMessage" :allow-attachments="!userStore.isGuest" @attachment-denied="requestMembership(t('world.attachImage'))" :disabled="!socketStore.connected || (channel === 'guild' && !chatStore.guild) || (windowedChannel && !selectedState.spaceSession?.joinedAt)" :placeholder="t('world.messageOrMsgNicknameMessage')" @sent="scrollToLatest">
        <select :value="channel" @change="selectChannel">
          <option value="global">{{ t('world.everyone') }}</option>
          <option value="friends">{{ t('world.friends') }}</option>
          <option value="guild">{{ t('world.guild') }}</option>
          <option v-if="route.name === 'Plaza'" value="plaza">{{ t('world.thisPlaza') }}</option>
          <option v-if="route.name === 'Room'" value="room">{{ t('world.thisRoom') }}</option>
        </select>
      </ChatComposer>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useChatStore } from '@/stores/chatStore'
import { useSocketStore } from '@/stores/socketStore'
import { useUserStore } from '@/stores/userStore'
import { useRoute } from 'vue-router'
import { requestMembership } from '@/services/authSession'
import ChatComposer from './ChatComposer.vue'
import ChatImage from './ChatImage.vue'

const chatStore = useChatStore()
const socketStore = useSocketStore()
const userStore = useUserStore()
const route = useRoute()
const channel = ref('global')
const collapsed = ref(window.matchMedia?.('(max-width: 600px)').matches ?? false)
const log = ref(null)
const inputRef = ref(null)
const panelRef = ref(null)
const mobileQuery = window.matchMedia?.('(max-width: 600px)')
const spaceChannel = computed(() => ['plaza', 'room'].includes(channel.value))
const windowedChannel = computed(() => channel.value === 'global' || spaceChannel.value)
const channelId = computed(() => ['plaza', 'room'].includes(channel.value) ? route.params.id : null)
const selectedState = computed(() => channel.value === 'guild'
  ? { loading: chatStore.guildLoading, error: chatStore.guildError, hasMore: chatStore.guildHasMore }
  : chatStore.getStream(channel.value, channelId.value))
const messages = computed(() => channel.value === 'guild'
  ? chatStore.guildMessages.map(item => ({ ...item, channel: 'guild', mine: String(item.userId) === String(userStore.user?.id) }))
  : selectedState.value.messages.map(item => ({ ...item, mine: String(item.userId) === String(userStore.user?.id) })))
const labels = computed(() => ({ global: t('world.everyone'), friends: t('world.friends'), guild: t('world.guild'), plaza: t('world.plaza'), room: t('world.room'), whisper: t('world.whisper2'), system: t('world.system') }))

function scrollToLatest() {
  nextTick(() => {
    if (!log.value || collapsed.value) return
    log.value.scrollTop = log.value.scrollHeight
    requestAnimationFrame(() => {
      if (log.value) log.value.scrollTop = log.value.scrollHeight
    })
  })
}

watch(() => messages.value.at(-1)?.id, scrollToLatest, { flush: 'post' })
watch(channel, scrollToLatest)
watch([channel, channelId], loadSelected, { immediate: true })
watch(() => route.name, name => {
  if ((channel.value === 'plaza' && name !== 'Plaza') || (channel.value === 'room' && name !== 'Room')) channel.value = 'global'
})
watch(collapsed, value => {
  if (!value) scrollToLatest()
})

function selectChannel(event) {
  const value = event.target.value
  if (userStore.isGuest && !['global', 'plaza'].includes(value)) {
    event.target.value = channel.value
    requestMembership(t('world.chat2', { value1: labels.value[value] })); return
  }
  channel.value = value
}
function sendMessage(text, attachments) {
  if (userStore.isGuest && (/^\/msg(?:\s|$)/i.test(text.trim()) || attachments?.length)) { requestMembership(t('world.whispersAndImageAttachments')); return false }
  return chatStore.send(socketStore.client, channel.value, text, attachments, channelId.value)
}
function loadSelected() { return channel.value === 'guild' ? chatStore.syncGuild() : chatStore.loadHistory(channel.value, channelId.value) }

async function loadOlder() {
  if (windowedChannel.value) return
  const oldHeight = log.value?.scrollHeight ?? 0
  const oldTop = log.value?.scrollTop ?? 0
  await chatStore.loadHistory(channel.value, channelId.value, true)
  await nextTick()
  if (log.value) log.value.scrollTop = oldTop + log.value.scrollHeight - oldHeight
}

function leaveChat() {
  inputRef.value?.blur()
}

function toggleCollapsed() {
  collapsed.value = !collapsed.value
  if (collapsed.value) inputRef.value?.blur()
}

function closeFromPlaza(event) {
  if (collapsed.value || !mobileQuery?.matches) return
  if (panelRef.value?.contains(event.target)) return
  if (!event.target?.closest?.('.plaza')) return
  collapsed.value = true
  inputRef.value?.blur()
}

function keepLatestVisible() {
  if (!collapsed.value) scrollToLatest()
}

function cycleChannel() {
  const channels = userStore.isGuest ? ['global', ...(route.name === 'Plaza' ? ['plaza'] : [])] : ['global', 'friends', 'guild']
  channel.value = channels[(channels.indexOf(channel.value) + 1) % channels.length]
}

function enterChat(event) {
  if (event.key !== 'Enter' || document.activeElement === inputRef.value) return
  const active = document.activeElement
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)) return
  event.preventDefault()
  collapsed.value = false
  nextTick(() => inputRef.value?.focus())
}

onMounted(() => {
  window.addEventListener('keydown', enterChat)
  document.addEventListener('pointerdown', closeFromPlaza, true)
  window.visualViewport?.addEventListener('resize', keepLatestVisible)
})
onUnmounted(() => {
  window.removeEventListener('keydown', enterChat)
  document.removeEventListener('pointerdown', closeFromPlaza, true)
  window.visualViewport?.removeEventListener('resize', keepLatestVisible)
})
</script>

<style scoped>
.global-chat { position: fixed; left: 18px; bottom: 18px; width: min(390px, calc(100vw - 36px)); z-index: 220; color: #eee; background: rgba(15,23,32,.68); border: 1px solid rgba(255,255,255,.2); border-radius: 16px; overflow: hidden; box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 18px 44px rgba(3,10,18,.3); backdrop-filter:blur(18px) saturate(135%); -webkit-backdrop-filter:blur(18px) saturate(135%); }
header { display:flex; justify-content:space-between; padding:9px 12px; background:rgba(255,255,255,.07); cursor:pointer; }
.chat-body { display:flex; flex-direction:column; min-height:0; }
.chat-log { height: 190px; min-height:60px; flex:1 1 auto; overflow-y:auto; overflow-anchor:none; padding:9px; font-size:13px; }
.global-chat { display:flex; flex-direction:column; }
.chat-body > :deep(.chat-composer),header,.chat-status { flex-shrink:0; }
.message { margin:3px 0; overflow-wrap:anywhere; }
.message b { margin-right:6px; color:#f0a35e; }
.message.mine b { color:#7dd3fc; }
.channel { margin-right:5px; color:#94a3b8; font-size:11px; }
.whisper .channel { color:#f472b6; }.guild .channel { color:#facc15; }.friends .channel { color:#34d399; }.system { color:#fca5a5; }
time { margin-left:5px; color:#9ca3af; font-size:10px; }
select,input,button { border:0; color:#fff; background:rgba(17,26,36,.7); padding:9px; outline:none; }
select { width:72px; } input { min-width:0; flex:1; } button { background:rgba(14,165,233,.88); cursor:pointer; }
.collapsed { width:150px; }
.chat-status { padding:6px 10px; margin:0; color:#b8ccda; font-size:12px; }
.chat-status button { padding:4px 7px; margin-left:8px; border-radius:5px; }
.chat-status p { margin:6px 0 0; color:#fca5a5; }
button:disabled { opacity:.5; cursor:default; }
@media (max-width:600px) {
  .global-chat { left:8px; right:8px; bottom:calc(72px + env(safe-area-inset-bottom)); width:auto; max-height:min(52vh, 420px); z-index:240; }
  .global-chat.collapsed { left:12px; right:auto; bottom:calc(12px + env(safe-area-inset-bottom)); width:104px; height:48px; border-radius:24px; }
  .collapsed header { height:48px; align-items:center; padding:0 16px; }
  .chat-log { height:min(27vh, 215px); }
  input,select,button { font-size:16px; }
}
</style>
