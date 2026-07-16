import { defineStore } from 'pinia'
import { ref } from 'vue'
import { io } from 'socket.io-client'
import { toSubscribeEvent, toEmit } from '@/services/socketProtocol'

// VITE_WS_URL이 '.../ws' 형태(STOMP 시절)여도 동작하도록 base URL만 추출
function wsBase() {
  const url = import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'
  return url.replace(/\/ws\/?$/, '')
}

export const useSocketStore = defineStore('socket', () => {
  const client = ref(null)       // Socket.IO socket (기존 STOMP client 자리)
  const connected = ref(false)

  let wasConnected = false
  let reconnectHandlers = []

  function connect(token) {
    // 기존 소켓이 있으면 정리 후 새로 연결 (토큰 갱신 대응)
    if (client.value) {
      client.value.removeAllListeners()
      client.value.disconnect()
    }

    const socket = io(wsBase(), {
      path: '/ws',
      auth: { token },
      reconnectionDelay: 2000,
      reconnectionDelayMax: 5000,
    })

    socket.on('connect', () => {
      connected.value = true
      console.log('WebSocket 연결됨')
      // 재연결이면 광장 재입장 등 등록된 복구 핸들러 호출
      if (wasConnected) {
        reconnectHandlers.forEach((fn) => {
          try { fn() } catch (e) { console.error('reconnect handler 실패', e) }
        })
      }
      wasConnected = true
    })

    socket.on('disconnect', () => {
      connected.value = false
      console.log('WebSocket 연결 해제됨')
    })

    socket.on('connect_error', (e) => {
      console.warn('WebSocket 연결 실패:', e.message)
    })

    socket.on('session:replaced', (d) => {
      localStorage.removeItem('token')
      alert(d?.message ?? '다른 기기에서 로그인되어 로그아웃되었습니다.')
      window.location.href = '/#/login'
    })

    client.value = socket
  }

  function disconnect() {
    client.value?.removeAllListeners()
    client.value?.disconnect()
    client.value = null
    connected.value = false
    wasConnected = false
    reconnectHandlers = []
  }

  // 재연결 시 호출할 핸들러 등록 — 해제 함수를 반환
  function onReconnect(fn) {
    reconnectHandlers.push(fn)
    return () => { reconnectHandlers = reconnectHandlers.filter((f) => f !== fn) }
  }

  // 백그라운드 복귀 등에서 끊겨 있으면 즉시 재연결 시도
  function ensureConnected() {
    if (!connected.value) client.value?.connect()
  }

  // 기존 STOMP 인터페이스 유지: 콜백은 { body: JSON문자열 }을 받음
  function subscribe(destination, callback) {
    const socket = client.value
    const event = toSubscribeEvent(destination)
    if (!socket || !event) {
      if (!event) console.warn('알 수 없는 구독 destination:', destination)
      return { unsubscribe() {} }
    }
    const handler = (data) => callback({ body: JSON.stringify(data) })
    socket.on(event, handler)
    return { unsubscribe: () => socket.off(event, handler) }
  }

  function publish(destination, body) {
    const mapped = toEmit(destination, body)
    if (!mapped) {
      console.warn('알 수 없는 발행 destination:', destination)
      return
    }
    client.value?.emit(mapped[0], mapped[1])
  }

  return { client, connected, connect, disconnect, subscribe, publish, onReconnect, ensureConnected }
})
