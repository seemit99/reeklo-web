<template>
  <div class="chat-panel">
    <!-- 메시지 목록 -->
    <div ref="logRef" class="chat-log">
      <div
        v-for="(msg, i) in messages"
        :key="i"
        class="chat-msg"
        :class="{ mine: msg.isMine }"
      >
        <span class="chat-nick">{{ msg.nickname }}</span>
        <span class="chat-text">{{ msg.text }}</span>
      </div>
    </div>

    <!-- 입력창 -->
    <form class="chat-input" @submit.prevent="send">
      <input
        ref="inputRef"
        v-model="inputText"
        :placeholder="t('world.typeAMessageEnter')"
        maxlength="100"
        autocomplete="off"
        @keydown.stop="onKeydown"
        @focus="onFocus"
      />
      <button type="submit" @pointerdown.prevent>{{ t('world.send') }}</button>
    </form>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { translateServerMessage, localeTag } from '@/i18n'
const { t } = useI18n({ useScope: 'global' })

import { ref, nextTick, onMounted, onUnmounted } from 'vue'

const emit = defineEmits(['send'])

const messages  = ref([])
const inputText = ref('')
const logRef    = ref(null)
const inputRef  = ref(null)

// 전역 Enter → 채팅 입력 활성화 (다른 입력창에 포커스가 있을 땐 가로채지 않음)
function onGlobalKeydown(e) {
  if (e.key !== 'Enter' || document.activeElement === inputRef.value) return
  const ae = document.activeElement
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return
  e.preventDefault()
  inputRef.value?.focus()
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeydown))

function onKeydown(e) {
  // 입력 중에는 모든 키가 채팅으로만 — Esc로 게임 조작 복귀
  if (e.key === 'Escape') {
    inputRef.value?.blur()
  }
}

function onFocus() {
  // iOS: 소프트 키보드가 입력창을 가리는 경우 보이는 위치로 스크롤
  setTimeout(() => inputRef.value?.scrollIntoView({ block: 'end' }), 300)
}

function send() {
  const text = inputText.value.trim()
  if (!text) return
  emit('send', text)
  inputText.value = ''
  inputRef.value?.focus({ preventScroll: true })
}

function addMessage(nickname, text, isMine = false) {
  messages.value.push({ nickname, text, isMine })
  if (messages.value.length > 100) messages.value.shift()
  nextTick(() => {
    if (logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight
  })
}

defineExpose({ addMessage })
</script>

<style scoped>
.chat-panel {
  position: absolute;
  bottom: 20px;
  left: 20px;
  width: 300px;
  max-width: calc(100vw - 40px);
  background: rgba(15, 23, 32, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.08), 0 16px 40px rgba(3,10,18,.24);
}

/* 모바일: 화면 하단 안전영역 위에 더 낮은 로그 높이로 */
@media (max-width: 600px) {
  .chat-panel {
    left: 8px;
    bottom: calc(8px + env(safe-area-inset-bottom));
    width: min(300px, calc(100vw - 16px));
  }
  .chat-log { height: 110px; }
  .chat-input input,
  .chat-input button { font-size: 16px; } /* iOS 포커스 시 자동 확대 방지 (16px 미만이면 줌됨) */
}

.chat-log {
  height: 180px;
  overflow-y: auto;
  overflow-anchor: none;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.chat-log::-webkit-scrollbar { width: 4px; }
.chat-log::-webkit-scrollbar-thumb { background: rgba(125, 211, 252, .45); border-radius: 2px; }

.chat-msg {
  font-size: 13px;
  line-height: 1.4;
  color: #ccc;
}
.chat-msg.mine .chat-nick { color: #7dd3fc; }
.chat-msg .chat-nick {
  color: #e67e22;
  font-weight: bold;
  margin-right: 6px;
}
.chat-msg .chat-text { color: #eee; }

.chat-input {
  display: flex;
  border-top: 1px solid rgba(255,255,255,.14);
}
.chat-input input {
  flex: 1;
  padding: 8px 10px;
  background: transparent;
  border: none;
  color: #fff;
  font-size: 13px;
  outline: none;
}
.chat-input button {
  padding: 8px 14px;
  background: rgba(14, 165, 233, .88);
  border: none;
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}
.chat-input button:hover { background: #0284c7; }
</style>
