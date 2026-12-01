import api from '../services/api'

export const BUBBLE_IMAGE_BYTES = 4 * 1024 * 1024
export const BUBBLE_IMAGE_PIXELS = 16_000_000
export const BUBBLE_THUMBNAIL_SIZE = 256
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const abortError = () => new DOMException('Image loading cancelled', 'AbortError')

/** Fetch only the authenticated attachment endpoint; never use a message's URL. */
export async function loadChatBubbleThumbnail(id, signal) {
  if (!UUID.test(id)) throw new Error('Invalid attachment')
  if (signal?.aborted) throw abortError()
  const response = await api.get(`/api/chat/attachments/${id}`, { responseType: 'blob', signal, timeout: 8000 })
  if (signal?.aborted) throw abortError()
  const blob = response.data
  if (!blob || !['image/webp', 'image/png', 'image/jpeg'].includes(blob.type)
    || !Number.isFinite(blob.size) || blob.size <= 0 || blob.size > BUBBLE_IMAGE_BYTES) throw new Error('Invalid image')

  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(blob)
    let settled = false
    const cleanup = () => {
      image.onload = null
      image.onerror = null
      signal?.removeEventListener('abort', onAbort)
      URL.revokeObjectURL(url)
      image.src = ''
    }
    const fail = error => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const onAbort = () => fail(abortError())
    image.onload = () => {
      if (settled) return
      if (signal?.aborted) { onAbort(); return }
      let canvas
      try {
        const width = image.naturalWidth, height = image.naturalHeight
        if (!width || !height || width > 4096 || height > 4096 || width * height > BUBBLE_IMAGE_PIXELS) throw new Error('Image dimensions exceed limit')
        const scale = Math.min(1, BUBBLE_THUMBNAIL_SIZE / width, BUBBLE_THUMBNAIL_SIZE / height)
        canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(width * scale))
        canvas.height = Math.max(1, Math.round(height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas unavailable')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        settled = true
        let disposed = false
        resolve({ canvas, width: canvas.width, height: canvas.height, dispose() {
          if (disposed) return
          disposed = true
          canvas.width = 1
          canvas.height = 1
        } })
        cleanup()
      } catch (error) {
        if (canvas) { canvas.width = 1; canvas.height = 1 }
        fail(error)
      }
    }
    image.onerror = () => fail(new Error('Image could not be decoded'))
    signal?.addEventListener('abort', onAbort, { once: true })
    image.decoding = 'async'
    image.src = url
  })
}
