import { defineStore } from 'pinia'
import { ref } from 'vue'
import { Client } from '@stomp/stompjs'
import SockJS from 'sockjs-client'

export const useSocketStore = defineStore('socket', () => {
  const client = ref(null)
  const connected = ref(false)

  function connect(token) {
    client.value = new Client({
      webSocketFactory: () => new SockJS(`${import.meta.env.VITE_WS_URL || 'http://localhost:8080/ws'}`),
      connectHeaders: {
        Authorization: `Bearer ${token}`
      },
      onConnect: () => {
        connected.value = true
        console.log('WebSocket 연결됨')
      },
      onDisconnect: () => {
        connected.value = false
        console.log('WebSocket 연결 해제됨')
      },
      reconnectDelay: 5000
    })
    client.value.activate()
  }

  function disconnect() {
    client.value?.deactivate()
    connected.value = false
  }

  function subscribe(destination, callback) {
    return client.value?.subscribe(destination, callback)
  }

  function publish(destination, body) {
    client.value?.publish({ destination, body: JSON.stringify(body) })
  }

  return { client, connected, connect, disconnect, subscribe, publish }
})
