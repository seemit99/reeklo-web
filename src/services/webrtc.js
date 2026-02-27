/**
 * WebRTC 근접 음성 연결 서비스 (렌더러 프로세스)
 * - STOMP 시그널링 (offer/answer/ICE)
 * - 근접 감지 시 자동 연결/해제
 */

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }]

class WebRTCService {
  constructor() {
    this.localStream = null
    this.peers = new Map()        // userId → RTCPeerConnection
    this.socketStore = null
    this.myUserId = null
    this.signalSub = null
  }

  /** 초기화: socketStore, myUserId 주입 */
  async init(socketStore, myUserId) {
    this.socketStore = socketStore
    this.myUserId = String(myUserId)

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    } catch (e) {
      console.warn('[WebRTC] 마이크 권한 없음:', e.message)
    }

    // 시그널 수신 구독 (/user/queue/webrtc)
    this.signalSub = socketStore.subscribe('/user/queue/webrtc', (msg) => {
      const signal = JSON.parse(msg.body)
      this._handleSignal(signal)
    })
  }

  /** 근접 진입 → offer 전송 */
  async connect(targetUserId) {
    const uid = String(targetUserId)
    if (this.peers.has(uid)) return

    const pc = this._createPeer(uid)
    this.peers.set(uid, pc)

    if (this.localStream) {
      this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream))
    }

    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.socketStore.publish('/app/webrtc/offer', {
        targetUserId: uid,
        sdp: JSON.stringify(pc.localDescription)
      })
    } catch (e) {
      console.error('[WebRTC] offer 생성 실패:', e)
    }
  }

  /** 근접 이탈 → 연결 해제 */
  disconnect(targetUserId) {
    const uid = String(targetUserId)
    const pc = this.peers.get(uid)
    if (pc) {
      pc.close()
      this.peers.delete(uid)
    }
  }

  /** 마이크 뮤트 토글, 현재 뮤트 상태 반환 (true = 뮤트) */
  toggleMute() {
    const track = this.localStream?.getAudioTracks()[0]
    if (!track) return true
    track.enabled = !track.enabled
    return !track.enabled
  }

  /** 현재 뮤트 여부 */
  isMuted() {
    const track = this.localStream?.getAudioTracks()[0]
    return track ? !track.enabled : true
  }

  /** 모든 연결 해제 */
  destroy() {
    this.signalSub?.unsubscribe()
    this.peers.forEach(pc => pc.close())
    this.peers.clear()
    this.localStream?.getTracks().forEach(t => t.stop())
    this.localStream = null
  }

  // ─── 내부 메서드 ───────────────────────────────────────────

  _createPeer(uid) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.socketStore.publish('/app/webrtc/ice', {
          targetUserId: uid,
          candidate: JSON.stringify(candidate)
        })
      }
    }

    pc.ontrack = (e) => {
      const audio = new Audio()
      audio.srcObject = e.streams[0]
      audio.play().catch(() => {})
    }

    return pc
  }

  async _handleSignal({ type, fromUserId, sdp, candidate }) {
    const uid = String(fromUserId)

    if (type === 'offer') {
      let pc = this.peers.get(uid)
      if (!pc) {
        pc = this._createPeer(uid)
        this.peers.set(uid, pc)
        if (this.localStream) {
          this.localStream.getTracks().forEach(track => pc.addTrack(track, this.localStream))
        }
      }
      await pc.setRemoteDescription(JSON.parse(sdp))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.socketStore.publish('/app/webrtc/answer', {
        targetUserId: uid,
        sdp: JSON.stringify(pc.localDescription)
      })
    } else if (type === 'answer') {
      const pc = this.peers.get(uid)
      if (pc) await pc.setRemoteDescription(JSON.parse(sdp))
    } else if (type === 'ice') {
      const pc = this.peers.get(uid)
      if (pc) await pc.addIceCandidate(JSON.parse(candidate))
    }
  }
}

export default new WebRTCService()
