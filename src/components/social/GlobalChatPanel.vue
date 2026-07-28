<template>
  <div class="global-chat" :class="{ collapsed }">
    <header @click="collapsed = !collapsed">
      <strong>채팅</strong>
      <span>{{ collapsed ? '▲' : '▼' }}</span>
    </header>
    <template v-if="!collapsed">
      <div ref="log" class="chat-log">
        <div v-for="m in messages" :key="m.id" class="message" :class="[m.channel, { mine: m.mine }]">
          <span class="channel">[{{ labels[m.channel] ?? m.channel }}]</span>
          <b>{{ m.nickname }}</b>
          <span>{{ m.message }}</span>
        </div>
      </div>
      <form @submit.prevent="submit">
        <select v-model="channel">
          <option value="global">모두</option>
          <option value="friends">친구</option>
          <option value="guild">길드</option>
        </select>
        <input
          ref="inputRef"
          v-model="text"
          maxlength="500"
          placeholder="메시지 또는 /msg 닉네임 내용"
          @keydown.stop
          @keydown.esc.prevent="leaveChat"
          @keydown.tab.prevent="cycleChannel"
        />
        <button>전송</button>
      </form>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useChatStore } from '@/stores/chatStore'
import { useSocketStore } from '@/stores/socketStore'

const chatStore = useChatStore()
const socketStore = useSocketStore()
const channel = ref('global')
const text = ref('')
const collapsed = ref(window.matchMedia?.('(max-width: 600px)').matches ?? false)
const log = ref(null)
const inputRef = ref(null)
const messages = computed(() => chatStore.messages)
const labels = { global: '모두', friends: '친구', guild: '길드', whisper: '귓속말', system: '시스템' }

watch(() => chatStore.messages.length, () => nextTick(() => {
  if (log.value) log.value.scrollTop = log.value.scrollHeight
}))

function submit() {
  if (!text.value.trim()) {
    inputRef.value?.blur()
    return
  }
  if (chatStore.send(socketStore.client, channel.value, text.value)) {
    text.value = ''
    inputRef.value?.blur()
  }
}

function leaveChat() {
  inputRef.value?.blur()
}

function cycleChannel() {
  const channels = ['global', 'friends', 'guild']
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

onMounted(() => window.addEventListener('keydown', enterChat))
onUnmounted(() => window.removeEventListener('keydown', enterChat))
</script>

<style scoped>
.global-chat { position: fixed; left: 18px; bottom: 18px; width: min(390px, calc(100vw - 36px)); z-index: 220; color: #eee; background: rgba(15,23,32,.68); border: 1px solid rgba(255,255,255,.2); border-radius: 16px; overflow: hidden; box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 18px 44px rgba(3,10,18,.3); backdrop-filter:blur(18px) saturate(135%); -webkit-backdrop-filter:blur(18px) saturate(135%); }
header { display:flex; justify-content:space-between; padding:9px 12px; background:rgba(255,255,255,.07); cursor:pointer; }
.chat-log { height: 190px; overflow-y:auto; padding:9px; font-size:13px; }
.message { margin:3px 0; overflow-wrap:anywhere; }
.message b { margin-right:6px; color:#f0a35e; }
.message.mine b { color:#7dd3fc; }
.channel { margin-right:5px; color:#94a3b8; font-size:11px; }
.whisper .channel { color:#f472b6; }.guild .channel { color:#facc15; }.friends .channel { color:#34d399; }.system { color:#fca5a5; }
form { display:flex; border-top:1px solid rgba(255,255,255,.14); }
select,input,button { border:0; color:#fff; background:rgba(17,26,36,.7); padding:9px; outline:none; }
select { width:72px; } input { min-width:0; flex:1; } button { background:rgba(14,165,233,.88); cursor:pointer; }
.collapsed { width:150px; }
@media (max-width:600px) {
  .global-chat { left:8px; right:8px; bottom:calc(72px + env(safe-area-inset-bottom)); width:auto; max-height:min(52vh, 420px); z-index:240; }
  .global-chat.collapsed { left:12px; right:auto; bottom:calc(12px + env(safe-area-inset-bottom)); width:104px; height:48px; border-radius:24px; }
  .collapsed header { height:48px; align-items:center; padding:0 16px; }
  .chat-log { height:min(34vh, 260px); }
  input,select,button { font-size:16px; }
}
</style>
