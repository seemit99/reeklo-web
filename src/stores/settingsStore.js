import { defineStore } from 'pinia'
import { ref } from 'vue'
import api from '@/services/api'
import webrtcService from '@/services/webrtc'

// 서버에 저장되는 계정 단위 설정 (기기 단위 설정인 화면 줌은 localStorage 유지)
export const DEFAULT_SETTINGS = {
  // 음성
  voiceEnabled: true,        // 광장 음성 채팅 켜기/끄기 (마스터)
  micMuted: false,           // 내 마이크 음소거
  voiceVolume: 100,          // 상대 음성 출력 볼륨 (0~100)
  // 채팅/표시
  hideChatBubbles: false,    // 머리 위 채팅 말풍선 숨기기
  showNicknames: true,       // 캐릭터 닉네임 표시
  // 소셜
  friendRequests: 'all',     // 친구 요청 받기: all | none
  whisper: 'all',            // 귓속말 허용: all | friends | none
  ignoreInvites: false,      // 방/파티 초대 무시
  // 알림
  notifyFriendOnline: true,  // 친구 접속 알림
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref({ ...DEFAULT_SETTINGS })
  const loaded = ref(false)
  let identityEpoch = 0

  function applyToServices() {
    webrtcService.setVoiceEnabled(settings.value.voiceEnabled)
    webrtcService.setMicMuted(settings.value.micMuted)
    webrtcService.setVolume(settings.value.voiceVolume / 100)
  }

  async function load() {
    const epoch = identityEpoch
    try {
      const res = await api.get('/api/users/me/settings')
      if (epoch !== identityEpoch) return
      settings.value = { ...DEFAULT_SETTINGS, ...(res.data.data ?? {}) }
      loaded.value = true
      applyToServices()
    } catch (e) {
      console.warn('[settings] 로드 실패:', e)
    }
  }

  /** 일부 키만 변경 — 화면에 즉시 반영하고 서버에 저장 */
  async function update(patch) {
    settings.value = { ...settings.value, ...patch }
    applyToServices()
    try {
      await api.put('/api/users/me/settings', patch)
    } catch (e) {
      console.warn('[settings] 저장 실패:', e)
    }
  }

  function reset() {
    identityEpoch++
    settings.value = { ...DEFAULT_SETTINGS }
    loaded.value = false
    applyToServices()
  }

  return { settings, loaded, load, update, reset, applyToServices }
})
