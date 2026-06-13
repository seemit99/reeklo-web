/**
 * WebRTC 근접 음성 연결 서비스 (렌더러 프로세스)
 * - STOMP 시그널링 (offer/answer/ICE)
 * - 근접 감지 시 자동 연결/해제
 */

import api from './api'

// 기본값(STUN) — 서버에서 TURN 포함 ICE 목록을 받아오면 교체된다
const DEFAULT_ICE = [{ urls: 'stun:stun.l.google.com:19302' }]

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
    // 말하는 사람 감지
    this.audioContext = null
    this.analysers = new Map()    // uid → {analyser, data, speaking}
    this.speakingTimer = null
    this.onSpeakingChange = null  // (uid, speaking) => void
    this.mutedUsers = new Set()   // 로컬 음소거한 상대 uid
    this.iceServers = DEFAULT_ICE // 서버에서 TURN 포함 목록을 받아 교체
  }

  /** 특정 유저 음소거(로컬) — 그 사람 음성만 안 들리게 */
  setUserMuted(uid, muted) {
    const id = String(uid)
    if (muted) this.mutedUsers.add(id)
    else this.mutedUsers.delete(id)
    const el = this.audioEls.get(id)
    if (el) el.muted = muted
  }
  isUserMuted(uid) {
    return this.mutedUsers.has(String(uid))
  }

  // ── 말하는 사람 감지 (AudioContext RMS) ──────────────
  _monitorStream(uid, stream) {
    try {
      if (!this.audioContext) this.audioContext = new (window.AudioContext || window.webkitAudioContext)()
      const src = this.audioContext.createMediaStreamSource(stream)
      const analyser = this.audioContext.createAnalyser()
      analyser.fftSize = 512
      src.connect(analyser)
      this.analysers.set(String(uid), { analyser, data: new Uint8Array(analyser.frequencyBinCount), speaking: false })
      this._startSpeakingLoop()
    } catch (e) {
      console.warn('[WebRTC] 오디오 분석 실패:', e.message)
    }
  }

  _startSpeakingLoop() {
    if (this.speakingTimer) return
    this.speakingTimer = setInterval(() => {
      for (const [uid, m] of this.analysers) {
        m.analyser.getByteTimeDomainData(m.data)
        // RMS 편차 계산 (128 중심)
        let sum = 0
        for (let i = 0; i < m.data.length; i++) {
          const v = (m.data[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / m.data.length)
        // 내가 마이크 음소거면 내 말하기 표시 안 함
        const isMe = uid === this.myUserId
        const speaking = rms > 0.04 && !(isMe && this.micMuted)
        if (speaking !== m.speaking) {
          m.speaking = speaking
          this.onSpeakingChange?.(uid, speaking)
        }
      }
    }, 120)
  }

  _stopMonitor(uid) {
    const id = String(uid)
    const m = this.analysers.get(id)
    if (m?.speaking) this.onSpeakingChange?.(id, false)
    this.analysers.delete(id)
    if (this.analysers.size === 0 && this.speakingTimer) {
      clearInterval(this.speakingTimer)
      this.speakingTimer = null
    }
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

    // TURN 포함 ICE 서버 목록 받아오기 (실패 시 STUN만 — 음성 자체는 동작)
    try {
      const res = await api.get('/api/turn-credentials')
      if (res.data?.data?.iceServers?.length) this.iceServers = res.data.data.iceServers
    } catch (e) {
      console.warn('[WebRTC] TURN 자격증명 실패, STUN만 사용:', e.message)
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      // 설정 반영 (음소거 상태로 시작할 수 있음)
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.micMuted })
      // 내 말하기 감지 (마이크는 음소거여도 track.enabled로 송출만 막음 — 분석은 가능)
      this._monitorStream(this.myUserId, this.localStream)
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
    this._stopMonitor(uid)
  }

  /** 모든 연결 해제 */
  destroy() {
    this.signalSub?.unsubscribe()
    for (const uid of [...this.peers.keys()]) this.disconnect(uid)
    this._stopMonitor(this.myUserId)
    if (this.speakingTimer) { clearInterval(this.speakingTimer); this.speakingTimer = null }
    this.analysers.clear()
    this.audioContext?.close().catch(() => {})
    this.audioContext = null
    this.localStream?.getTracks().forEach(t => t.stop())
    this.localStream = null
  }

  // ─── 내부 메서드 ───────────────────────────────────────────

  _createPeer(uid) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers })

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
      audio.muted = this.mutedUsers.has(uid)
      audio.play().catch(() => {})
      this.audioEls.set(uid, audio)
      this._monitorStream(uid, e.streams[0])   // 상대 말하기 감지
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
