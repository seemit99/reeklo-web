<template>
  <div class="settings-view">
    <div class="header">
      <h2>설정</h2>
    </div>

    <div class="sections">
      <!-- 음성 -->
      <section>
        <h3>🎙️ 음성 채팅</h3>
        <label class="row">
          <span>광장 음성 채팅 <small>끄면 다른 유저와 음성이 연결되지 않아요</small></span>
          <input type="checkbox" :checked="s.voiceEnabled" @change="set('voiceEnabled', $event.target.checked)" />
        </label>
        <label class="row">
          <span>내 마이크 음소거</span>
          <input type="checkbox" :checked="s.micMuted" @change="set('micMuted', $event.target.checked)" />
        </label>
        <label class="row">
          <span>상대 음성 볼륨 <small>{{ s.voiceVolume }}%</small></span>
          <input
            type="range" min="0" max="100" step="5"
            :value="s.voiceVolume"
            @input="set('voiceVolume', Number($event.target.value))"
          />
        </label>
      </section>

      <!-- 채팅/표시 -->
      <section>
        <h3>💬 채팅 · 표시</h3>
        <label class="row">
          <span>머리 위 채팅 말풍선 숨기기</span>
          <input type="checkbox" :checked="s.hideChatBubbles" @change="set('hideChatBubbles', $event.target.checked)" />
        </label>
        <label class="row">
          <span>캐릭터 닉네임 표시</span>
          <input type="checkbox" :checked="s.showNicknames" @change="set('showNicknames', $event.target.checked)" />
        </label>
        <p class="hint">특정 유저의 채팅 무시는 캐릭터 우클릭 → 차단, 또는 친구 패널의 차단 탭에서 관리해요.</p>
      </section>

      <!-- 소셜 -->
      <section>
        <h3>👥 소셜</h3>
        <label class="row">
          <span>친구 요청 받기</span>
          <select :value="s.friendRequests" @change="set('friendRequests', $event.target.value)">
            <option value="all">모두에게</option>
            <option value="none">받지 않음</option>
          </select>
        </label>
        <label class="row">
          <span>귓속말 허용</span>
          <select :value="s.whisper" @change="set('whisper', $event.target.value)">
            <option value="all">모두에게</option>
            <option value="friends">친구만</option>
            <option value="none">받지 않음</option>
          </select>
        </label>
        <label class="row">
          <span>방/파티 초대 무시</span>
          <input type="checkbox" :checked="s.ignoreInvites" @change="set('ignoreInvites', $event.target.checked)" />
        </label>
        <label class="row">
          <span>친구 접속 알림</span>
          <input type="checkbox" :checked="s.notifyFriendOnline" @change="set('notifyFriendOnline', $event.target.checked)" />
        </label>
      </section>

      <!-- 프로필 -->
      <section>
        <h3>🪪 프로필</h3>
        <label class="row col">
          <span>자기소개</span>
          <textarea v-model="profileForm.bio" rows="2" maxlength="200" placeholder="다른 유저에게 보여질 소개" />
        </label>
        <label class="row">
          <span>주력 게임</span>
          <input v-model="profileForm.mainGame" maxlength="50" placeholder="예: 발로란트" />
        </label>
        <button class="btn primary" @click="saveProfile">프로필 저장</button>
        <p v-if="profileMsg" class="hint">{{ profileMsg }}</p>
      </section>

      <!-- 계정 -->
      <section>
        <h3>🔐 계정</h3>
        <div class="row">
          <span>비밀번호 변경</span>
          <button class="btn" @click="showPwChange = !showPwChange">변경</button>
        </div>
        <div v-if="showPwChange" class="pw-form">
          <input v-model="pw.current" type="password" placeholder="현재 비밀번호" />
          <input v-model="pw.next" type="password" placeholder="새 비밀번호 (6자 이상)" />
          <input v-model="pw.confirm" type="password" placeholder="새 비밀번호 확인" />
          <button class="btn primary" @click="changePassword">변경하기</button>
          <p v-if="pwMessage" class="hint">{{ pwMessage }}</p>
        </div>
        <div class="row">
          <span>
            비밀번호 찾기 질문
            <small>{{ recoveryStatus.configured ? recoveryStatus.question : '아직 설정되지 않았습니다.' }}</small>
          </span>
          <button class="btn" @click="showRecoveryForm = !showRecoveryForm">
            {{ recoveryStatus.configured ? '변경' : '설정' }}
          </button>
        </div>
        <div v-if="showRecoveryForm" class="pw-form">
          <input
            v-model="recoveryForm.currentPassword"
            type="password"
            placeholder="현재 비밀번호"
            autocomplete="current-password"
          />
          <select v-model="recoveryForm.question" aria-label="비밀번호 찾기 질문">
            <option v-for="question in RECOVERY_QUESTIONS" :key="question" :value="question">
              {{ question }}
            </option>
          </select>
          <input
            v-model="recoveryForm.answer"
            type="password"
            placeholder="질문의 답변"
            autocomplete="off"
            minlength="2"
            maxlength="100"
          />
          <button class="btn primary" @click="saveRecoveryQuestion">질문 저장</button>
          <p class="hint">답변은 원문이 아닌 해시로 저장되며, 비밀번호를 잊었을 때 사용합니다.</p>
          <p v-if="recoveryMessage" class="hint">{{ recoveryMessage }}</p>
        </div>
      </section>

      <p v-if="saved" class="saved">✓ 저장됨 (모든 설정은 계정에 저장돼요)</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import api from '@/services/api'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUserStore } from '@/stores/userStore'
import { RECOVERY_QUESTIONS } from '@/constants/recoveryQuestions'

const settingsStore = useSettingsStore()
const userStore = useUserStore()
const s = computed(() => settingsStore.settings)
const saved = ref(false)

// 프로필 (bio / 주력 게임)
const profileForm = reactive({ bio: '', mainGame: '' })
const profileMsg = ref('')
onMounted(async () => {
  try {
    const res = await api.get('/api/users/me')
    profileForm.bio = res.data.data.bio ?? ''
    profileForm.mainGame = res.data.data.mainGame ?? ''
  } catch { /* 무시 */ }
  try {
    const res = await api.get('/api/auth/password/recovery-question')
    recoveryStatus.value = res.data.data
    if (res.data.data?.question) recoveryForm.question = res.data.data.question
  } catch { /* 이전 서버에서는 설정 상태를 표시하지 않는다. */ }
})
async function saveProfile() {
  try {
    const res = await api.put('/api/users/me/profile', {
      bio: profileForm.bio,
      mainGame: profileForm.mainGame,
    })
    profileMsg.value = res.data.message
    setTimeout(() => { profileMsg.value = '' }, 2000)
  } catch (e) {
    profileMsg.value = e.response?.data?.message ?? '저장 실패'
  }
}

const showPwChange = ref(false)
const pw = ref({ current: '', next: '', confirm: '' })
const pwMessage = ref('')
const showRecoveryForm = ref(false)
const recoveryStatus = ref({ configured: false, question: null })
const recoveryForm = reactive({
  currentPassword: '',
  question: RECOVERY_QUESTIONS[0],
  answer: '',
})
const recoveryMessage = ref('')

async function set(key, value) {
  await settingsStore.update({ [key]: value })
  saved.value = true
  setTimeout(() => { saved.value = false }, 1500)
}

async function changePassword() {
  pwMessage.value = ''
  if (pw.value.next !== pw.value.confirm) {
    pwMessage.value = '새 비밀번호가 일치하지 않습니다.'
    return
  }
  try {
    const res = await api.post('/api/auth/password/change', {
      currentPassword: pw.value.current,
      newPassword: pw.value.next,
    })
    pwMessage.value = res.data.message
    pw.value = { current: '', next: '', confirm: '' }
  } catch (e) {
    pwMessage.value = e.response?.data?.message ?? '변경에 실패했습니다.'
  }
}

async function saveRecoveryQuestion() {
  recoveryMessage.value = ''
  if (!recoveryForm.currentPassword || recoveryForm.answer.trim().length < 2) {
    recoveryMessage.value = '현재 비밀번호와 2자 이상의 답변을 입력해주세요.'
    return
  }
  try {
    const res = await api.post('/api/auth/password/recovery-question', {
      currentPassword: recoveryForm.currentPassword,
      recoveryQuestion: recoveryForm.question,
      recoveryAnswer: recoveryForm.answer,
    })
    recoveryMessage.value = res.data.message
    recoveryStatus.value = { configured: true, question: recoveryForm.question }
    recoveryForm.currentPassword = ''
    recoveryForm.answer = ''
  } catch (e) {
    recoveryMessage.value = e.response?.data?.message ?? '질문 저장에 실패했습니다.'
  }
}
</script>

<style scoped>
.settings-view {
  height: var(--app-vh, 100dvh);
  overflow-y: auto;            /* 내용이 길면 내부 스크롤 (프로필/계정 섹션이 잘리던 문제) */
  -webkit-overflow-scrolling: touch;
  background: #0b1118;
  color: #fff;
  padding: 20px;
  padding-bottom: 80px;        /* 친구 FAB·하단 여백 확보 */
  box-sizing: border-box;
}
.header {
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 560px;
  margin: 0 auto 20px;
}
.header button {
  background: #111a24;
  border: 1px solid #444;
  border-radius: 8px;
  color: #ccc;
  padding: 7px 14px;
  cursor: pointer;
}
.header h2 { font-size: 1.2rem; }

.sections {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
section {
  background: #111a24;
  border: 1px solid #24313d;
  border-radius: 12px;
  padding: 16px;
}
section h3 { font-size: 0.95rem; color: #7dd3fc; margin-bottom: 12px; }
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  font-size: 0.9rem;
  cursor: pointer;
}
.row.col { flex-direction: column; align-items: stretch; }
.row.col span { margin-bottom: 6px; }
.row textarea, .row input {
  background: #172634; border: 1px solid #444; border-radius: 6px;
  color: #fff; padding: 8px 10px; outline: none; font-family: inherit; width: 100%;
}
.row input { max-width: 200px; }
.row span { display: flex; flex-direction: column; gap: 2px; }
.row small { color: #777; font-size: 0.75rem; }
.row input[type='checkbox'] { width: 18px; height: 18px; accent-color: #38bdf8; cursor: pointer; }
.row input[type='range'] { width: 160px; accent-color: #38bdf8; }
.row select {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 6px 10px;
  outline: none;
}
.hint { color: #666; font-size: 0.78rem; margin-top: 8px; }
.btn {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 6px 14px;
  cursor: pointer;
}
.btn.primary { background: #38bdf8; border-color: #38bdf8; }
.pw-form { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.pw-form input,
.pw-form select {
  background: #172634;
  border: 1px solid #444;
  border-radius: 6px;
  color: #fff;
  padding: 9px 12px;
  outline: none;
}
.saved { text-align: center; color: #22c55e; font-size: 0.85rem; }

.settings-view {
  background:
    radial-gradient(circle at 12% 5%, rgba(56,189,248,.13), transparent 30%),
    radial-gradient(circle at 90% 90%, rgba(148,163,184,.09), transparent 34%),
    #0b1118;
}
.header button, section {
  background: rgba(17,26,36,.66);
  border-color: rgba(255,255,255,.16);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 14px 38px rgba(0,0,0,.18);
  backdrop-filter: blur(18px) saturate(130%);
  -webkit-backdrop-filter: blur(18px) saturate(130%);
}
.row textarea, .row input, .row select, .pw-form input, .pw-form select, .btn {
  background: rgba(255,255,255,.07);
  border-color: rgba(255,255,255,.14);
}
</style>
