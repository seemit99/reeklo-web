export function normalizeBubbleAttachments(value) {
  if (!Array.isArray(value)) return []
  const ids = new Set(), attachments = []
  for (const item of value) {
    const id = typeof item?.id === 'string' ? item.id.toLowerCase() : ''
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id) || ids.has(id)) continue
    ids.add(id)
    attachments.push({ id })
    if (attachments.length === 3) break
  }
  return attachments
}

// Only live socket events enter here. Loading saved chat must never replay bubbles.
export function createPlazaChatBubbleHandler({ plazaId, getMyUserId, isBlocked, isHidden, show }) {
  const displayed = new Set()
  return data => {
    if (!data || !['global', 'friends', 'plaza'].includes(data.channel)) return
    if (String(data.plazaId ?? '') !== String(plazaId) || data.userId == null) return
    const userId = String(data.userId)
    if (!userId || isBlocked(userId) || isHidden()) return
    const message = typeof data.message === 'string' ? data.message.trim() : ''
    const attachments = normalizeBubbleAttachments(data.attachments)
    if (!message && !attachments.length) return
    const key = data.id ? `${data.channel}:${data.id}` : null
    if (key && displayed.has(key)) return
    show(userId === String(getMyUserId()) ? '__me__' : userId, message, attachments)
    if (key) {
      displayed.add(key)
      if (displayed.size > 200) displayed.delete(displayed.values().next().value)
    }
  }
}
