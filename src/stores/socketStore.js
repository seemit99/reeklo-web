import { defineStore } from 'pinia'
import { ref } from 'vue'
import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'

export const useSocketStore = defineStore('socket', () => {
  const client = ref(null)
  const connected = ref(false)

  let wasConnected = false
  let reconnectHandlers = []

  function connect(token) {
    client.value = new Client({
      webSocketFactory: () => new SockJS(`${import.meta.env.VITE_WS_URL || 'http://localhost:8080/ws'}`),
      connectHeaders: {
        Authorization: `Bearer ${token}`
      },
      reconnectDelay: 3000,
      onConnect: () => {
        connected.value = true
        console.log('WebSocket 연결됨')
        // 재연결이면 죽은 구독을 살릴 수 없으므로 등록된 핸들러로 재구독/재입장
        if (wasConnected) {
          reconnectHandlers.forEach((fn) => {
            try { fn() } catch (e) { console.error('reconnect handler 실패', e) }
          })
        }
        wasConnected = true
      },
      onDisconnect: () => {
        connected.value = false
        console.log('WebSocket 연결 해제됨')
      },
      onWebSocketClose: () => {
        connected.value = false
      }
    })
    client.value.activate()
  }

  function disconnect() {
    client.value?.deactivate()
    connected.value = false
    wasConnected = false
    reconnectHandlers = []
  }

  // 재연결 시 호출할 핸들러 등록 — 해제 함수를 반환
  function onReconnect(fn) {
    reconnectHandlers.push(fn)
    return () => { reconnectHandlers = reconnectHandlers.filter((f) => f !== fn) }
  }

  // 백그라운드 복귀 등에서 끊겨 있으면 즉시 재연결 시도 (기본 재시도는 3초 주기)
  async function ensureConnected() {
    if (connected.value || !client.value) return
    try { await client.value.deactivate() } catch { /* ignore */ }
    client.value.activate()
  }

  function subscribe(destination, callback) {
    return client.value?.subscribe(destination, callback)
  }

  function publish(destination, body) {
    client.value?.publish({ destination, body: JSON.stringify(body) })
  }

  return { client, connected, connect, disconnect, subscribe, publish, onReconnect, ensureConnected }
})
