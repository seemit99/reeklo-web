/**
 * STOMP destination ↔ Socket.IO 이벤트 변환.
 * 백엔드를 Spring(STOMP)→Node(Socket.IO)로 전환하면서, 호출부(PlazaView/RoomView/webrtc.js)의
 * destination 문자열을 그대로 유지하기 위한 어댑터. (순수 함수 — node로 단독 테스트 가능)
 */

// 구독 destination → 수신 이벤트명
export function toSubscribeEvent(destination) {
  if (/^\/user\/queue\/plaza\/[^/]+\/roster$/.test(destination)) return 'plaza:roster'
  if (destination === '/user/queue/webrtc') return 'webrtc:signal'
  const plaza = destination.match(/^\/topic\/plaza\/[^/]+\/(positions|chat|users|emote)$/)
  if (plaza) return `plaza:${plaza[1]}`
  if (/^\/topic\/room\/[^/]+\/chat$/.test(destination)) return 'room:chat'
  if (/^\/topic\/room\/[^/]+$/.test(destination)) return 'room:event'
  return null
}

// 발행 destination + body → [이벤트명, payload]
export function toEmit(destination, body) {
  let m = destination.match(/^\/app\/plaza\/([^/]+)\/(join|leave|position|chat|emote|appearance)$/)
  if (m) return [`plaza:${m[2]}`, { plazaId: m[1], ...body }]
  m = destination.match(/^\/app\/room\/([^/]+)\/(join|leave|chat)$/)
  if (m) return [`room:${m[2]}`, { roomId: m[1], ...body }]
  m = destination.match(/^\/app\/webrtc\/(offer|answer|ice)$/)
  if (m) return [`webrtc:${m[1]}`, body]
  return null
}
