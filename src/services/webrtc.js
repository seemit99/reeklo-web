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
    this.audioEls = new Map()     // userId → HTMLAudioElement (볼륨 제어/정리용)
    this.socketStore = null
    this.myUserId = null
    this.signalSub = null
    // 설정 (settingsStore가 주입)
    this.enabled = true           // 음성 채팅 마스터 토글
    this.micMuted = false
    this.volume = 1
  }

  /** 음성 채팅 켜기/끄기 — 끄면 모든 연결 해제, 이후 근접해도 연결 안 함 */
  setVoiceEnabled(on) {
    this.enabled = on
    if (!on) {
      for (const uid of [...this.peers.keys()]) this.disconnect(uid)
    }
  }

  setMicMuted(muted) {
    this.micMuted = muted
    this.localStream?.getAudioTracks().forEach((t) => { t.enabled = !muted })
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v))
    for (const el of this.audioEls.values()) el.volume = this.volume
  }

  /** 초기화: socketStore, myUserId 주입 */
  async init(socketStore, myUserId) {
    this.socketStore = socketStore
    this.myUserId = String(myUserId)

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      // 설정 반영 (음소거 상태로 시작할 수 있음)
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.micMuted })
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
    if (!this.enabled) return   // 설정에서 음성 채팅 꺼짐
    const uid = String(targetUserId)
    if (this.peers.has(uid)) return
    // 동시 offer 충돌(glare) 방지: userId가 작은 쪽만 발신, 큰 쪽은 offer 수신으로 연결
    if (Number(this.myUserId) > Number(uid)) return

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
    const audio = this.audioEls.get(uid)
    if (audio) {
      audio.pause()
      audio.srcObject = null
      this.audioEls.delete(uid)
    }
  }

  /** 모든 연결 해제 */
  destroy() {
    this.signalSub?.unsubscribe()
    for (const uid of [...this.peers.keys()]) this.disconnect(uid)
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
      audio.volume = this.volume
      audio.play().catch(() => {})
      this.audioEls.set(uid, audio)
    }

    return pc
  }

  async _handleSignal({ type, fromUserId, sdp, candidate }) {
    const uid = String(fromUserId)

    if (type === 'offer') {
      if (!this.enabled) return   // 음성 채팅 꺼짐 — 수신측에서도 거부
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
      // offer를 보낸 상태에서만 answer 적용 (중복/지연 answer 무시)
      if (pc && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(JSON.parse(sdp))
      }
    } else if (type === 'ice') {
      const pc = this.peers.get(uid)
      // remoteDescription 설정 전에 도착한 ICE는 실패할 수 있음 — 연결 자체는 재교환으로 회복되므로 무시
      if (pc) await pc.addIceCandidate(JSON.parse(candidate)).catch(() => {})
    }
  }
}

export default new WebRTCService()
