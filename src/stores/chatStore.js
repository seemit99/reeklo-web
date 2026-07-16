import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useChatStore = defineStore('chat', () => {
  const messages = ref([])
  let boundSocket = null

  function add(channel, nickname, message, mine = false) {
    messages.value.push({ channel, nickname, message, mine, id: `${Date.now()}-${Math.random()}` })
    if (messages.value.length > 200) messages.value.shift()
  }

  function bindSocket(socket, myUserId) {
    if (!socket || boundSocket === socket) return
    boundSocket = socket
    socket.on('social:chat', (d) => {
      add(d.channel, d.nickname, d.message, String(d.userId) === String(myUserId()))
    })
    socket.on('guild:chat', (d) => {
      add('guild', d.nickname, d.message, String(d.userId) === String(myUserId()))
    })
    socket.on('whisper:receive', (d) => add('whisper', d.fromNickname, d.message, false))
    socket.on('whisper:sent', (d) => add('whisper', '나', d.message, true))
    socket.on('whisper:error', (d) => add('system', '안내', d.reason, false))
  }

  function send(socket, channel, text) {
    const message = text.trim()
    const command = message.match(/^\/msg\s+(\S+)\s+(.+)$/i)
    if (command) {
      socket?.emit('whisper:send', { targetNickname: command[1], message: command[2] })
      return true
    }
    if (message.startsWith('/msg')) {
      add('system', '안내', '사용법: /msg 닉네임 메시지')
      return false
    }
    if (channel === 'guild') socket?.emit('guild:chat', { message })
    else socket?.emit('social:chat', { channel, message })
    return true
  }

  function reset() {
    messages.value = []
    boundSocket = null
  }

  return { messages, add, bindSocket, send, reset }
})
