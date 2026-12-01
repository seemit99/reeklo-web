import axios from 'axios'
import { t } from '@/i18n'

// Public requests deliberately have no auth-token or login-redirect interceptors.
const pilotApi = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '', timeout: 15000 })
export const PILOT_AMOUNT = 49000
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

export function createPilotRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  if (!globalThis.crypto?.getRandomValues) throw new Error(t('extras.pilotValidation.secureConnection'))
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}

export function normalizePilotRequest(form) {
  return {
    groupName: String(form.groupName ?? '').trim(),
    groupType: form.groupType,
    memberCount: Number(form.memberCount),
    contactEmail: String(form.contactEmail ?? '').trim().toLowerCase(),
    message: String(form.message ?? '').trim(),
    privacyConsent: form.privacyConsent === true,
    priceAccepted: form.priceAccepted === true,
    website: String(form.website ?? ''),
  }
}

export function validatePilotRequest(form) {
  const value = normalizePilotRequest(form), errors = {}
  if (value.groupName.length < 2 || value.groupName.length > 60) errors.groupName = t('extras.pilotValidation.groupName')
  if (!['guild','fan','friends'].includes(value.groupType)) errors.groupType = t('extras.pilotValidation.groupType')
  if (!Number.isInteger(value.memberCount) || value.memberCount < 2 || value.memberCount > 100) errors.memberCount = t('extras.pilotValidation.memberCount')
  if (value.contactEmail.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.contactEmail)) errors.contactEmail = t('extras.pilotValidation.contactEmail')
  if (value.message.length > 1000) errors.message = t('extras.pilotValidation.message')
  if (!value.privacyConsent) errors.privacyConsent = t('extras.pilotValidation.privacyConsent')
  if (!value.priceAccepted) errors.priceAccepted = t('extras.pilotValidation.priceAccepted')
  return errors
}

export async function getPilotOffer(signal) {
  const response = await pilotApi.get('/api/pilot/offer', { signal })
  const offer = response.data?.data
  if (response.data?.success !== true || offer?.version !== 'pilot-49000-v1'
    || offer.amount !== PILOT_AMOUNT || offer.currency !== 'KRW'
    || offer.paymentRequired !== false || offer.retentionDays !== 90) {
    throw new Error(t('extras.pilotValidation.offerUnavailable'))
  }
  return offer
}

export async function submitPilotRequest(payload, signal) {
  const response = await pilotApi.post('/api/pilot/requests', payload, { signal })
  const receiptId = response.data?.data?.receiptId
  if (response.data?.success !== true || !UUID.test(receiptId ?? '') || receiptId !== payload.requestId) {
    throw new Error(t('extras.pilotValidation.receiptUnavailable'))
  }
  return { receiptId }
}
