<template>
  <div class="game-shell">
    <header class="site-header">
      <a class="brand" :href="locale === 'en' ? '/en/' : '/'" :aria-label="t('extras.game.reekloHome')">REEKLO<span class="brand-dot"></span></a>
      <span class="game-label">{{ t('extras.game.typingTerritory') }}</span>
      <LanguageSwitcher class="game-language" />
      <span class="connection" :class="{ connected: online }"><i></i>{{ connectionLabel }}</span>
    </header>

    <main v-if="!state" class="entry-layout">
      <section class="intro">
        <p class="eyebrow">WORDS BECOME YOUR TERRITORY</p>
        <h1>{{ t('extras.game.typeFast') }}<br /><em>{{ t('extras.game.claimMoreGround') }}</em></h1>
        <p class="intro-copy">{{ t('extras.game.oneWordCanChangeWhoOwnsThe') }}<br />{{ t('extras.game.inviteFriendsForA90SecondKorean') }}</p>
        <div class="game-facts"><span>{{ t('extras.game.24Players') }}</span><span>{{ t('extras.game.77Board') }}</span><span>{{ t('extras.game.90SecondRounds') }}</span></div>
        <ol class="rules">
          <li><b>01</b><span>{{ t('extras.game.chooseATileNextToYourLand') }}</span></li>
          <li><b>02</b><span>{{ t('extras.game.typeItsKoreanWordThenPressEnter') }}</span></li>
          <li><b>03</b><span>{{ t('extras.game.ownTheMostLandWhenTimeRuns') }}</span></li>
        </ol>
        <p class="small-note">{{ t('extras.game.youCanCaptureOpponentsLandCornerBases') }}</p>
      </section>

      <section class="entry-card" aria-labelledby="entry-title">
        <template v-if="session">
          <p class="eyebrow">WELCOME BACK</p><h2 id="entry-title">{{ t('extras.game.returningToYourRoom') }}</h2>
          <p class="muted">{{ t('extras.game.roomCode') }} <b class="code-inline">{{ session.roomCode }}</b><br />{{ t('extras.game.disconnectedYouHave30SecondsToRejoin') }}</p>
          <button class="primary" @click="retry" :disabled="status === 'resuming' || status === 'connecting'">{{ t('extras.game.reconnect') }}</button>
          <button class="text-button" @click="leaveRoom" :disabled="pending">{{ t('extras.game.leaveThisRoom') }}</button>
        </template>
        <template v-else>
          <p class="eyebrow">NO SIGN-UP NEEDED</p><h2 id="entry-title">{{ t('extras.game.aNicknameIsAllYouNeed') }}</h2>
          <div class="entry-tabs" role="group" :aria-label="t('extras.game.howToJoin')">
            <button :class="{ active: entryMode === 'create' }" :aria-pressed="entryMode === 'create'" @click="entryMode = 'create'" :disabled="pending">{{ t('extras.game.createRoom') }}</button>
            <button :class="{ active: entryMode === 'join' }" :aria-pressed="entryMode === 'join'" @click="entryMode = 'join'" :disabled="pending">{{ t('extras.game.joinWithCode') }}</button>
          </div>
          <form @submit.prevent="enterRoom">
            <label for="nickname">{{ t('extras.game.nickname') }}</label>
            <input id="nickname" v-model="nickname" autocomplete="nickname" :placeholder="t('extras.game.whatShouldWeCallYou')" minlength="2" maxlength="20" required :disabled="pending" />
            <template v-if="entryMode === 'join'">
              <label for="room-code">{{ t('extras.game.6DigitRoomCode') }}</label>
              <input id="room-code" class="code-input" :value="code" @input="code = roomCode($event.target.value)" placeholder="123456" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" spellcheck="false" required :disabled="pending" />
            </template>
            <button class="primary enter-button" type="submit" :disabled="pending || !online">{{ pending ? t('extras.game.joining') : entryMode === 'create' ? t('extras.game.createANewRoom') : t('extras.game.joinYourFriendSRoom') }}</button>
          </form>
          <p class="small-note">{{ t('extras.game.createARoomThenShareItsLink') }}</p>
        </template>
        <p v-if="notice" class="notice" role="status">{{ notice }}</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button v-if="['offline', 'replaced', 'resume-failed', 'reconnecting'].includes(status)" class="outline full" @click="retry">{{ t('extras.game.retryServerConnection') }}</button>
      </section>
    </main>

    <main v-else class="arena-layout">
      <div class="room-header">
        <div><p class="eyebrow">{{ phaseLabel }} · {{ state.players.length }}{{ t('extras.game.4Players') }}</p><h1>{{ t('extras.game.typingTerritory') }}</h1></div>
        <div class="room-actions"><span class="room-code">{{ state.roomCode }}</span><button class="outline" @click="copyInvite">{{ t('extras.game.copyInviteLink') }}</button><button class="text-button" @click="leaveRoom" :disabled="pending">{{ t('extras.game.leave') }}</button></div>
      </div>
      <p v-if="!online" class="connection-banner" role="status">{{ connectionLabel }} {{ t('extras.game.inputIsPausedWhileReconnecting') }} <button @click="retry">{{ t('extras.game.reconnect') }}</button></p>
      <div class="arena-grid">
        <section class="board-panel" :aria-label="t('extras.game.typingTerritoryGameBoard')">
          <div class="board-toolbar"><span class="phase-pill">{{ phaseLabel }}</span><p v-if="state.phase === 'playing'" class="timer" :class="{ urgent: seconds <= 10 }" :aria-label="t('extras.game.timeRemaining')">{{ seconds }}<small>{{ t('extras.game.s') }}</small></p><p v-else class="board-hint">{{ state.phase === 'lobby' ? t('extras.game.startFromYourCornerBase') : state.phase === 'finished' ? t('extras.game.thisRoundHasEnded') : t('extras.game.startingSoon') }}</p></div>
          <div class="board-wrap">
            <div class="board" role="group" :aria-label="t('extras.game.7By7BoardUseArrowKeys')">
              <button v-for="(cell, index) in cells" :key="cell.id" :ref="element => cellButtons[index] = element" class="cell"
                :class="{ owned: !!cell.ownerId, mine: cell.ownerId === session?.playerId, reachable: eligible(cell), selected: selected?.cellId === cell.id, home: cell.home, 'long-word': cell.word?.length >= 4 }"
                :style="{ '--owner': ownerColor(cell.ownerId) }" :tabindex="focusIndex === index ? 0 : -1"
                :aria-label="cellLabel(cell)" :aria-pressed="selected?.cellId === cell.id" :aria-disabled="!eligible(cell) || !online"
                @focus="focusIndex = index" @keydown="boardKeydown($event, index)" @click="selectCell(cell)">
                <span class="cell-owner">{{ cell.home ? '⌂ ' : '' }}{{ ownerLabel(cell.ownerId) }}</span><strong>{{ cell.word || '·' }}</strong>
                <span class="cell-coordinate">{{ cell.row + 1 }}–{{ cell.col + 1 }}</span>
              </button>
            </div>
            <div v-if="state.phase === 'countdown'" class="countdown-overlay" role="status"><span>{{ t('extras.game.getReady') }}</span><b>{{ seconds || t('extras.game.go') }}</b></div>
          </div>
          <p class="board-help"><span class="legend-outline"></span> {{ t('extras.game.brightOutlineAvailableToCapture') }} <span>{{ t('extras.game.baseProtectedFromCapture') }}</span></p>
          <p class="keyboard-help">{{ t('extras.game.arrowKeysToMoveEnterToSelect') }}</p>
        </section>

        <aside class="game-sidebar">
          <section class="players-panel">
            <h2>{{ state.phase === 'finished' ? t('extras.game.finalRanking') : t('extras.game.players') }}<span>{{ state.players.length }} / 4</span></h2>
            <ol class="player-list">
              <li v-for="(player, index) in players" :key="player.id" :class="{ self: player.id === session?.playerId }">
                <span class="player-mark" :style="{ background: ownerColor(player.id) }">{{ state.phase === 'finished' ? rankFor(index) : playerNumber(player.id) }}</span>
                <div class="player-name"><b>{{ player.nickname }}<small v-if="player.id === session?.playerId">{{ t('extras.game.me') }}</small></b><span>{{ !player.connected ? t('extras.game.waitingToReconnect') : player.id === state.hostId ? t('extras.game.host') : t('extras.game.playing') }}</span></div>
                <strong class="player-score">{{ player.score }}<small>{{ t('extras.game.tiles') }}</small></strong>
              </li>
            </ol>
            <p v-if="state.players.length < 4 && state.phase === 'lobby'" class="empty-seat">{{ t('extras.game.inviteFriendsToFillTheEmptySeats') }}</p>
          </section>

          <section v-if="state.phase === 'lobby' || state.phase === 'finished'" class="play-panel">
            <template v-if="state.phase === 'finished'"><p class="eyebrow">{{ state.winnerIds?.length > 1 ? t('extras.game.jointWinners') : 'WINNER' }}</p><h2 class="winner">{{ winnerNames }}</h2><p class="muted">{{ t('extras.game.youClaimedTheMostLand') }}</p></template>
            <template v-else><h2>{{ t('extras.game.readyWhenYouAre') }}</h2><p class="muted">{{ t('extras.game.theHostCanStartWhenAtLeast') }}</p></template>
            <button v-if="isHost" class="primary full" @click="startRound" :disabled="!online || pending || connectedCount < 2">{{ pending ? t('extras.game.preparing') : state.phase === 'finished' ? t('extras.game.playAgain') : t('extras.game.startMatch') }}</button>
            <p v-else class="waiting-host">{{ t(state.phase === 'finished' ? 'extras.game.waitForNextRound' : 'extras.game.waitForRound') }}</p>
          </section>
          <section v-else class="play-panel typing-panel">
            <p class="eyebrow">{{ selected ? t('extras.game.typeThisKoreanWord') : 'NEXT TERRITORY' }}</p>
            <h2 class="target-word">{{ selected?.word || (state.phase === 'countdown' ? t('extras.game.ready') : t('extras.game.whichTileWillYouClaim')) }}</h2>
            <form @submit.prevent="submitClaim">
              <label class="sr-only" for="answer">{{ t('extras.game.wordOnTheSelectedTile') }}</label>
              <input id="answer" ref="answerInput" v-model="answer" :placeholder="t('extras.game.typeTheWordThenEnter')" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="40" :disabled="!selected || !online || pending || state.phase !== 'playing'" @compositionstart="ime.start()" @compositionend="ime.end()" @keydown="answerKeydown" />
              <button class="primary full" type="submit" :disabled="!selected || !answer.trim() || !online || pending">{{ pending ? t('extras.game.checking') : t('extras.game.submitAndCapture') }}</button>
            </form>
            <p class="small-note">{{ t('extras.game.chooseATileDirectlyAboveBelowLeft') }}</p>
          </section>
          <p v-if="notice" class="notice" role="status">{{ notice }}</p><p v-if="error" class="error" role="alert">{{ error }}</p>
        </aside>
      </div>
    </main>
    <footer>REEKLO PLAY <span>{{ t('extras.game.oneMoreRoundWithFriends') }}</span></footer>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t, te, locale } = useI18n({ useScope: 'global' })
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { io } from 'socket.io-client'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import { translateServerMessage } from '@/i18n'
import { createGameClient } from './client'
import { canClaim, createImeGuard, moveCellFocus, rankedPlayers, remainingSeconds, roomCode } from './gameRules'

const inviteCode = roomCode(new URLSearchParams(window.location.search).get('room'))
const entryMode = ref(inviteCode ? 'join' : 'create'), code = ref(inviteCode), nickname = ref('')
const state = shallowRef(null), session = shallowRef(null), status = ref('connecting')
const error = ref(''), notice = ref(''), pending = ref(false), answer = ref(''), selected = shallowRef(null)
const answerInput = ref(null), cellButtons = [], focusIndex = ref(0), clock = ref(Date.now()), offset = ref(0)
const ime = createImeGuard()
let client, ticker, disposed = false
const online = computed(() => status.value === 'online')
const connectionLabel = computed(() => ({ online: t('extras.game.connected'), connecting: t('extras.game.connecting'), reconnecting: t('extras.game.reconnecting'), resuming: t('extras.game.returningToYourRoom'), 'resume-failed': t('extras.game.reconnectNeedsAttention'), offline: t('extras.game.waitingForConnection'), replaced: t('extras.game.connectedInAnotherTab') })[status.value])
const phaseLabel = computed(() => ({ lobby: t('extras.game.waitingForFriends'), countdown: t('extras.game.startingCountdown'), playing: t('extras.game.expandYourTerritory'), finished: t('extras.game.matchFinished') })[state.value?.phase])
const cells = computed(() => [...(state.value?.cells ?? [])].sort((a, b) => a.row - b.row || a.col - b.col))
const players = computed(() => state.value?.phase === 'finished' ? rankedPlayers(state.value) : state.value?.players ?? [])
const isHost = computed(() => !!session.value && state.value?.hostId === session.value.playerId)
const connectedCount = computed(() => state.value?.players.filter(player => player.connected).length ?? 0)
const seconds = computed(() => remainingSeconds(state.value, clock.value, offset.value))
const winnerNames = computed(() => state.value?.players.filter(player => state.value.winnerIds?.includes(player.id)).map(player => player.nickname).join(' · ') || t('extras.game.matchFinished'))
const palette = ['#38bdf8', '#fb7185', '#fbbf24', '#a78bfa']
function playerNumber(id) { return (state.value?.players.findIndex(player => player.id === id) ?? -1) + 1 }
function ownerColor(id) {
  const player = state.value?.players.find(player => player.id === id)
  return /^#[0-9a-f]{6}$/i.test(player?.color ?? '') ? player.color : palette[Math.max(0, playerNumber(id) - 1) % 4]
}
function ownerLabel(id) { return id ? `${playerNumber(id)}P${id === session.value?.playerId ? ' ' + t('extras.game.me') : ''}` : t('extras.game.unclaimed') }
function rankFor(index) { return players.value.findIndex(player => player.score === players.value[index].score) + 1 }
function eligible(cell) { return canClaim(state.value, session.value?.playerId, cell) }
function cellLabel(cell) {
  const owner = state.value?.players.find(player => player.id === cell.ownerId)?.nickname || t('extras.game.noOwner')
  return t('extras.game.cellDescription', { row: cell.row + 1, column: cell.col + 1, word: cell.word || t('extras.game.emptyTile'), owner }) + (cell.home ? t('extras.game.base') : '') + (eligible(cell) ? t('extras.game.availableToCapture') : '')
}
function selectCell(cell) {
  if (!online.value || state.value?.phase !== 'playing') return
  if (!eligible(cell)) { notice.value = cell.home ? t('extras.game.basesCannotBeCaptured') : cell.ownerId === session.value?.playerId ? t('extras.game.youAlreadyOwnThisTileChooseA') : t('extras.game.chooseATileDirectlyAboveBelowLeft2'); return }
  selected.value = { cellId: cell.id, version: cell.version, roundId: state.value.roundId, word: cell.word }
  answer.value = ''; notice.value = ''; error.value = ''
  nextTick(() => answerInput.value?.focus())
}
function boardKeydown(event, index) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault(); focusIndex.value = moveCellFocus(index, event.key)
  cellButtons[focusIndex.value]?.focus()
}
function answerKeydown(event) {
  if (event.key !== 'Enter' || !ime.canSubmit(event)) return
  event.preventDefault(); submitClaim(event)
}
async function perform(operation) {
  if (pending.value) return
  pending.value = true; error.value = ''; notice.value = ''
  try { await operation() } catch (cause) { if (!disposed) error.value = gameFailure(cause.displayCode || cause.code, cause.message) }
  finally { pending.value = false }
}
async function enterRoom() {
  const cleanName = nickname.value.trim()
  if (cleanName.length < 2 || cleanName.length > 20) { error.value = t('extras.game.enterANicknameWith220Characters'); return }
  if (entryMode.value === 'join' && code.value.length !== 6) { error.value = t('extras.game.enterThe6DigitRoomCode'); return }
  await perform(async () => {
    await client.enter(entryMode.value, entryMode.value === 'create' ? { nickname: cleanName } : { nickname: cleanName, code: code.value })
    await nextTick()
    window.scrollTo({ top: 0, behavior: 'auto' })
  })
}
async function submitClaim(event) {
  if (!ime.canSubmit(event) || !selected.value || !online.value || !answer.value.trim()) return
  const claim = { ...selected.value, word: answer.value.trim().normalize('NFC') }
  await perform(async () => {
    await client.action('claim', claim)
    selected.value = null; answer.value = ''; notice.value = t('extras.game.capturedChooseYourNextTile')
  })
}
async function startRound() { await perform(() => client.action('start')) }
async function leaveRoom() { await perform(() => client.leave()) }
function retry() { error.value = ''; client?.retry() }
async function copyInvite() {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${locale.value === 'en' ? '/en/game/' : '/game/'}?room=${encodeURIComponent(state.value.roomCode)}`)
    notice.value = t('extras.game.inviteLinkCopiedSendItToYour')
  } catch { notice.value = t('extras.game.copyFailed', { code: state.value.roomCode }) }
}
function gameFailure(code, message) {
  const key = `extras.game.errors.${code}`
  return te(key) ? t(key) : translateServerMessage(message, t('extras.game.weCouldnTCompleteYourRequest'))
}
watch(state, (next, previous) => {
  if (!next || next.roundId !== previous?.roundId || next.phase !== 'playing') { selected.value = null; answer.value = ''; return }
  if (!selected.value) return
  const cell = next.cells.find(item => item.id === selected.value.cellId)
  if (!cell || cell.version !== selected.value.version || !eligible(cell)) {
    selected.value = null; answer.value = ''
    if (cell?.ownerId !== session.value?.playerId) notice.value = t('extras.game.thatTileHasChangedChooseAnotherTile')
  }
})
onMounted(() => {
  let storage
  try { storage = window.sessionStorage } catch { storage = { getItem() {}, setItem() {}, removeItem() {} } }
  const socket = io('/typing-game', { path: '/ws', autoConnect: false, reconnection: true, reconnectionDelayMax: 2500 })
  client = createGameClient({ socket, storage, inviteCode,
    onState: (next, serverOffset) => { state.value = next; offset.value = serverOffset; clock.value = Date.now() },
    onStatus: next => { status.value = next }, onSession: next => { session.value = next }, onNotice: (message, code) => { notice.value = gameFailure(code, message) },
  })
  ticker = setInterval(() => { clock.value = Date.now() }, 100)
  client.connect()
})
onUnmounted(() => { disposed = true; clearInterval(ticker); client?.destroy() })
</script>

<style>
:root{font-family:Arial,'Malgun Gothic',sans-serif;color:#e9f3f6;background:#081116;font-synthesis:none;font-weight:400;color-scheme:dark}*{box-sizing:border-box}body{margin:0}button,input{font:inherit}button,a,input{-webkit-tap-highlight-color:transparent}button{cursor:pointer}button:disabled{cursor:not-allowed;opacity:.45}a{color:inherit}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #a5f3fc;outline-offset:4px}button{transition:background .12s,border-color .12s}button,input{border-radius:10px}button{color:inherit}h1,h2,p{margin:0}button{touch-action:manipulation}.game-shell{max-width:1320px;margin:auto;padding:0 40px}.site-header{height:92px;display:flex;align-items:center;gap:22px;border-bottom:1px solid #1d323d}.brand{font-family:'Galmuri11',monospace;text-decoration:none;font-size:23px;font-weight:900;letter-spacing:2px;display:flex;align-items:center;gap:8px}.brand-dot{width:7px;height:7px;background:#40dbe5;box-shadow:3px 3px 0 #21606c}.game-label{color:#9eb5bf;font-size:13px;border-left:1px solid #344b55;padding-left:22px}.connection{margin-left:auto;font-size:12px;color:#9aacb6;display:flex;gap:7px;align-items:center}.connection i{width:6px;height:6px;border-radius:50%;background:#fbbf24}.connection.connected i{background:#57d7bb}.entry-layout{min-height:calc(100dvh - 157px);display:grid;grid-template-columns:1.12fr 1fr;gap:80px;align-items:center;padding:58px 35px 64px}.eyebrow{font-size:11px;letter-spacing:1.6px;font-weight:800;color:#63d4e4}.intro h1{font-size:clamp(34px,3.5vw,50px);line-height:1.3;letter-spacing:-2px;margin:21px 0}.intro h1 em{font-style:normal;color:#66dce4}.intro-copy{font-size:17px;line-height:1.8;color:#a9bdc7}.game-facts{display:flex;gap:9px;margin:26px 0}.game-facts span{border:1px solid #304955;border-radius:6px;padding:8px 12px;font-size:12px;font-weight:700}.rules{padding:0;list-style:none;display:grid;gap:13px;margin:32px 0 22px;font-size:14px;color:#c7d6dc}.rules li{display:flex;align-items:center;gap:15px}.rules b{font-family:monospace;color:#5db7ca;font-size:12px}.small-note{font-size:12px;line-height:1.7;color:#819ba8}.entry-card{background:#101f28;border:1px solid #2a424e;border-radius:18px;padding:34px;box-shadow:0 20px 70px #0003}.entry-card h2{font-size:24px;letter-spacing:-1px;line-height:1.5;margin:12px 0 26px}.entry-tabs{display:flex;gap:4px;background:#09151d;padding:5px;border-radius:10px;margin-bottom:27px}.entry-tabs button{flex:1;border:0;background:transparent;padding:12px 8px;font-weight:700;color:#94aeb9;font-size:14px}.entry-tabs button.active{background:#244452;color:#dffbff;box-shadow:0 2px 6px #0002}form{display:flex;flex-direction:column;gap:10px}form label{font-size:13px;font-weight:700;color:#c8dce4;margin-top:8px}input{background:#08151c;border:1px solid #36505c;padding:15px 14px;color:#f0fbff;width:100%;min-width:0;font-size:16px}input::placeholder{color:#64808e}.code-input{font-family:monospace;letter-spacing:5px;font-weight:700}.primary{border:1px solid #7ae8f0;background:#58d7e5;color:#092b36;padding:14px 16px;font-weight:800;line-height:1.4}.primary:hover:not(:disabled){background:#97ecf4}.enter-button{margin:13px 0 14px}.full{width:100%}.outline{background:#162b36;border:1px solid #395663;padding:10px 12px;font-size:12px;font-weight:700}.outline:hover{border-color:#7dd3df;background:#1c3847}.text-button{background:transparent;border:0;color:#a8bec8;padding:10px;font-size:12px}.notice,.error{font-size:13px;line-height:1.65;border-radius:8px;padding:12px 14px;margin-top:12px;overflow-wrap:anywhere}.notice{color:#b9ebee;background:#173440;border:1px solid #2b515e}.error{color:#ffd1d7;background:#38242f;border:1px solid #674153}.entry-card>.outline{margin-top:15px}.muted{font-size:14px;line-height:1.8;color:#9fb7c2}.code-inline{font-family:monospace;color:#e7f7ff;letter-spacing:2px}.entry-card>.primary{width:100%;margin-top:24px}.room-header{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:32px 0 26px}.room-header h1{font-size:26px;letter-spacing:-1px;margin-top:9px}.room-actions{display:flex;align-items:center;gap:10px}.room-code{font-family:monospace;letter-spacing:3px;font-size:19px;font-weight:700}.arena-grid{display:grid;grid-template-columns:minmax(0,1fr) 310px;align-items:start;gap:24px}.board-panel{min-width:0;border:1px solid #28414e;background:#0d1c24;border-radius:16px;padding:20px}.board-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;margin-bottom:15px}.phase-pill{font-size:12px;padding:7px 10px;border-radius:5px;color:#a8e6eb;background:#193640}.board-hint{font-size:12px;color:#8fa9b5}.timer{font-family:monospace;font-size:34px;font-weight:700;font-variant-numeric:tabular-nums;color:#eafcff;line-height:1}.timer small{font-family:Arial,sans-serif;font-size:13px;color:#8fb2c3;margin-left:7px}.timer.urgent{color:#ff919c}.board-wrap{position:relative}.board{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}.cell{--owner:#4dbbcf;min-width:0;aspect-ratio:1;border:1px solid #294752;border-radius:7px;background:#122631;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;position:relative;padding:5px 2px;isolation:isolate}.cell.owned{border-color:var(--owner);background:color-mix(in srgb,var(--owner) 21%,#0a1820)}.cell.reachable{border:2px solid #a3bfc9;background:#1f3e4a}.cell.reachable.owned{border-color:var(--owner);background:color-mix(in srgb,var(--owner) 26%,#0a1820);border-style:dashed}.cell.selected{outline:3px solid #ecfdff;outline-offset:1px;box-shadow:0 0 0 5px #5dd0df50;z-index:1}.cell.home{box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--owner) 25%,transparent)}.cell strong{font-size:clamp(12px,1.7vw,21px);font-weight:700;line-height:1.25;word-break:keep-all;letter-spacing:-.8px}.cell-owner{font-size:9px;color:#8fa9b7;font-weight:700}.cell.owned .cell-owner{color:var(--owner)}.cell-coordinate{font-size:8px;color:#577583;font-family:monospace}.board-help{display:flex;gap:7px;align-items:center;font-size:10px;color:#9fb7c2;margin-top:17px;flex-wrap:wrap}.board-help>span:last-child{margin-left:auto}.legend-outline{width:11px;height:11px;border:2px solid #a3bfc9;border-radius:2px}.keyboard-help{font-size:10px;color:#708f9f;margin-top:9px}.countdown-overlay{position:absolute;inset:0;background:#071218a8;backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;border-radius:8px;color:#d7f9ff}.countdown-overlay span{font-size:20px;font-weight:700}.countdown-overlay b{font-family:monospace;font-size:90px;line-height:1.1;text-shadow:0 3px 0 #266776}.game-sidebar{display:grid;gap:18px}.players-panel,.play-panel{background:#101f28;border:1px solid #29414e;border-radius:14px;padding:22px}.players-panel h2{display:flex;justify-content:space-between;font-size:15px;margin-bottom:17px}.players-panel h2>span{font-family:monospace;color:#7495a5;font-size:12px}.player-list{list-style:none;padding:0;margin:0;display:grid;gap:10px}.player-list li{display:flex;align-items:center;gap:11px;padding:10px 0}.player-mark{height:29px;width:29px;flex-shrink:0;border-radius:7px;display:grid;place-items:center;font-family:monospace;font-size:13px;font-weight:800;color:#102430}.player-name{min-width:0;flex:1}.player-name b{display:block;overflow-wrap:anywhere;font-size:14px;font-weight:700}.player-name b small{color:#98d9e7;margin-left:6px;font-size:10px}.player-name>span{display:block;color:#7e9aa8;font-size:10px;margin-top:4px}.player-score{font-family:monospace;font-size:21px;color:#d9f7ff}.player-score small{font-family:Arial,sans-serif;font-size:10px;color:#7799a8;margin-left:3px}.empty-seat{font-size:11px;line-height:1.6;margin-top:8px;padding-top:14px;border-top:1px dashed #2b4856;color:#71919f}.play-panel h2{font-size:19px;letter-spacing:-.5px;line-height:1.5}.play-panel>.muted{margin:10px 0 20px;font-size:13px}.play-panel .winner{font-size:23px;color:#d9fbff;margin-top:10px;overflow-wrap:anywhere}.waiting-host{font-size:13px;background:#19313e;padding:13px;border-radius:8px;color:#a9c5d2;line-height:1.7}.typing-panel .target-word{margin:13px 0 19px;color:#dcfaff;font-size:27px;min-height:41px}.typing-panel input{text-align:center;font-size:18px}.typing-panel .small-note{margin-top:12px;font-size:11px}.game-sidebar>.notice,.game-sidebar>.error{margin-top:0}.connection-banner{padding:14px 17px;border:1px solid #806132;background:#302b1e;color:#f2d49d;border-radius:9px;font-size:13px;margin-bottom:18px;line-height:1.8}.connection-banner button{border:0;background:none;color:#fff1c6;text-decoration:underline;margin-left:8px}footer{display:flex;gap:17px;border-top:1px solid #19303b;margin-top:40px;padding:22px 0;color:#597b8c;font-family:monospace;font-size:10px;letter-spacing:1px}footer span{font-family:Arial,sans-serif;letter-spacing:0;color:#6e8895}.entry-layout+footer{margin-top:0}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(min-width:1400px){.cell strong{font-size:22px}}@media(max-width:1000px){.game-shell{padding:0 24px}.entry-layout{gap:34px;padding:40px 0}.intro h1{font-size:35px}.entry-card{padding:25px}.arena-grid{grid-template-columns:minmax(0,1fr) 260px;gap:16px}.players-panel,.play-panel{padding:17px}.board-panel{padding:15px}.cell{gap:3px}.cell strong{font-size:15px}.board{gap:4px}.cell-coordinate{display:none}}
@media(max-width:760px){.game-shell{padding:0 18px}.site-header{height:72px;gap:14px}.brand{font-size:19px}.game-label{padding-left:14px;font-size:11px}.connection{font-size:10px}.entry-layout{grid-template-columns:1fr;gap:30px;min-height:0;padding:34px 0}.intro h1{font-size:36px;margin:14px 0}.intro-copy{font-size:14px}.game-facts{margin:18px 0}.rules{margin:22px 0 15px;gap:11px;font-size:13px}.entry-card{max-width:520px;width:100%;justify-self:center}.entry-card h2{font-size:23px}.arena-grid{grid-template-columns:1fr}.room-header{padding:24px 0 20px;align-items:flex-start}.room-header h1{font-size:21px}.room-actions{gap:5px;flex-wrap:wrap;justify-content:flex-end;max-width:190px}.room-code{font-size:16px;letter-spacing:2px;width:100%;text-align:right}.outline,.text-button{font-size:11px;padding:8px}.board-panel{padding:13px}.cell strong{font-size:clamp(12px,3vw,20px)}.cell{gap:5px}.cell-owner{font-size:9px}.game-sidebar{grid-template-columns:1fr 1fr;gap:13px}.game-sidebar>.notice,.game-sidebar>.error{grid-column:1/-1}.typing-panel .target-word{font-size:23px}.players-panel,.play-panel{padding:17px}.player-list{gap:3px}.player-list li{gap:8px;padding:8px 0}.player-mark{width:23px;height:23px;font-size:11px}.player-name b{font-size:12px}.player-score{font-size:18px}.play-panel .primary{font-size:12px;padding:13px 8px}.board-toolbar{margin-bottom:12px}.board-help>span:last-child{margin-left:9px}}
@media(max-width:430px){.game-shell{padding:0 12px}.site-header{gap:10px}.game-label{font-size:10px;padding-left:10px}.connection{font-size:0}.connection i{width:7px;height:7px}.game-sidebar{grid-template-columns:1fr}.typing-panel{grid-row:1}.play-panel .target-word{font-size:28px}.player-list{grid-template-columns:1fr 1fr;gap:4px 13px}.players-panel h2{margin-bottom:8px}.player-name b{font-size:11px}.player-mark{width:20px;height:20px}.cell{gap:3px;border-radius:5px}.cell-owner{font-size:8px}.cell{min-height:52px}.cell strong{font-size:12px;letter-spacing:-.7px}.cell.long-word strong{font-size:11px;line-height:1.15;word-break:break-all;max-width:28px}.board-help{font-size:9px}.board-hint{font-size:10px}.room-header .eyebrow{font-size:9px;letter-spacing:.5px}.room-header h1{font-size:18px}.room-actions{max-width:175px}.entry-card{padding:23px}.intro h1{font-size:33px}.entry-card h2{font-size:22px}}
@media(min-width:761px){.arena-grid{max-width:1000px;margin-inline:auto}.board-wrap{max-width:min(100%,max(320px,calc(100dvh - 340px)));margin-inline:auto}.cell{gap:3px}.cell strong{font-size:clamp(11px,calc((100dvh - 340px)/34),18px)}.cell.long-word strong{font-size:clamp(9px,calc((100dvh - 340px)/36),16px)}.cell-coordinate{display:none}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
.game-language{margin-left:auto}.game-language+.connection{margin-left:0}
@media(max-width:760px){.site-header{height:auto;min-height:72px;padding:14px 0;gap:10px;flex-wrap:wrap}.game-label{max-width:150px}.game-language{margin-left:auto}.connection{white-space:nowrap}}
@media(max-width:430px){.game-label{display:none}}
</style>
