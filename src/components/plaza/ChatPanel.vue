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
        placeholder="메시지 입력 (Enter)"
        maxlength="100"
        autocomplete="off"
        @keydown="onKeydown"
      />
      <button type="submit">전송</button>
    </form>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted, onUnmounted } from 'vue'

const emit = defineEmits(['send'])

const messages  = ref([])
const inputText = ref('')
const logRef    = ref(null)
const inputRef  = ref(null)

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

// 전역 Enter → 채팅 입력 활성화
function onGlobalKeydown(e) {
  if (e.key === 'Enter' && document.activeElement !== inputRef.value) {
    e.preventDefault()
    inputRef.value?.focus()
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKeydown))

function onKeydown(e) {
  if (ARROW_KEYS.has(e.key)) {
    // 방향키: 채팅 종료 + Phaser가 이벤트 받아 캐릭터 이동
    inputRef.value?.blur()
    // stopPropagation 하지 않으므로 Phaser가 이 키 이벤트를 받음
  } else {
    // WASD 포함 나머지 키: 채팅창 유지, Phaser로 전파 차단
    e.stopPropagation()
  }
}

function send() {
  const text = inputText.value.trim()
  if (!text) return
  emit('send', text)
  inputText.value = ''
  // 전송 후 포커스 해제 → 바로 캐릭터 이동 가능
  inputRef.value?.blur()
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
  background: rgba(15, 15, 40, 0.85);
  border: 1px solid #7c3aed44;
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  backdrop-filter: blur(6px);
}

.chat-log {
  height: 180px;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.chat-log::-webkit-scrollbar { width: 4px; }
.chat-log::-webkit-scrollbar-thumb { background: #7c3aed66; border-radius: 2px; }

.chat-msg {
  font-size: 13px;
  line-height: 1.4;
  color: #ccc;
}
.chat-msg.mine .chat-nick { color: #a78bfa; }
.chat-msg .chat-nick {
  color: #e67e22;
  font-weight: bold;
  margin-right: 6px;
}
.chat-msg .chat-text { color: #eee; }

.chat-input {
  display: flex;
  border-top: 1px solid #7c3aed33;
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
  background: #7c3aed;
  border: none;
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}
.chat-input button:hover { background: #6d28d9; }
</style>
