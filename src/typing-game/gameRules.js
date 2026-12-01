export function roomCode(value) {
  return String(value ?? '').trim().replace(/\D/g, '').slice(0, 6)
}

export function canClaim(state, playerId, cell) {
  if (!state || state.phase !== 'playing' || !playerId || !cell || cell.ownerId === playerId || cell.home) return false
  return state.cells.some(owned => owned.ownerId === playerId && Math.abs(owned.row - cell.row) + Math.abs(owned.col - cell.col) === 1)
}

export function rankedPlayers(state) {
  return [...(state?.players ?? [])].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, 'ko'))
}

export function remainingSeconds(state, now, offset = 0) {
  const target = state?.phase === 'countdown' ? state.startAt : state?.phase === 'playing' ? state.endAt : null
  return target == null ? 0 : Math.max(0, Math.ceil((target - now - offset) / 1000))
}

export function moveCellFocus(index, key, size = 7) {
  const row = Math.floor(index / size), col = index % size
  if (key === 'ArrowLeft') return row * size + Math.max(0, col - 1)
  if (key === 'ArrowRight') return row * size + Math.min(size - 1, col + 1)
  if (key === 'ArrowUp') return Math.max(0, row - 1) * size + col
  if (key === 'ArrowDown') return Math.min(size - 1, row + 1) * size + col
  return index
}

// Safari may report compositionend before the Enter key that accepted a Korean
// syllable. Keep that Enter from also claiming the tile or submitting the form.
export function createImeGuard(now = Date.now) {
  let composing = false, endedAt = -Infinity
  return {
    start() { composing = true },
    end() { composing = false; endedAt = now() },
    canSubmit(event) { return !composing && !event?.isComposing && event?.keyCode !== 229 && now() - endedAt > 40 },
  }
}
