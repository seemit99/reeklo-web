<template>
  <div class="request-panel">
    <div v-if="receiptId" ref="receiptPanel" class="receipt" tabindex="-1" role="status" aria-live="polite">
      <span class="receipt-icon" aria-hidden="true">✓</span>
      <h3>{{ t('extras.pilot.yourConsultationRequestWasReceived') }}</h3>
      <p>{{ t('extras.pilot.weLlContactYouByEmailTo') }}<br>{{ t('extras.pilot.noPaymentHasBeenMadeAndNo') }}</p>
      <dl><dt>{{ t('extras.pilot.receiptId') }}</dt><dd>{{ receiptId }}</dd></dl>
      <button class="secondary-button" type="button" @click="startAnother">{{ t('extras.pilot.askAboutAnotherGroup') }}</button>
    </div>
    <form v-else ref="formElement" novalidate :aria-busy="pending" @submit.prevent="submit">
      <div class="form-heading"><span>LET'S SET IT UP</span><h3>{{ t('extras.pilot.whatKindOfMeetupAreYouPlanning') }}</h3><p>{{ t('extras.pilot.leaveYourContactEmailAndTellUs') }}</p></div>
      <div v-if="offerState!=='ready'" class="offer-status" role="status">
        <template v-if="offerState==='loading'">{{ t('extras.pilot.checkingTheConsultationTerms') }}</template>
        <template v-else>{{ offerError }} <button type="button" @click="loadOffer">{{ t('extras.pilot.checkAgain') }}</button></template>
      </div>
      <fieldset :disabled="pending" class="form-fields">
        <div class="field"><label for="pilot-group-name">{{ t('extras.pilot.groupName') }} <span>{{ t('extras.pilot.required') }}</span></label><input id="pilot-group-name" v-model="form.groupName" name="groupName" type="text" minlength="2" maxlength="60" required autocomplete="off" :placeholder="t('extras.pilot.eGMoonlightAdventurers')" :aria-invalid="!!errors.groupName" :aria-describedby="errors.groupName?'pilot-group-name-error':undefined"><p v-if="errors.groupName" id="pilot-group-name-error" class="field-error">{{ errors.groupName }}</p></div>
        <div class="field-row">
          <div class="field"><label for="pilot-group-type">{{ t('extras.pilot.groupType') }} <span>{{ t('extras.pilot.required') }}</span></label><select id="pilot-group-type" v-model="form.groupType" name="groupType" required :aria-invalid="!!errors.groupType" :aria-describedby="errors.groupType?'pilot-group-type-error':undefined"><option value="guild">{{ t('extras.pilot.gamingGuild') }}</option><option value="fan">{{ t('extras.pilot.fanGroup') }}</option><option value="friends">{{ t('extras.pilot.friends') }}</option></select><p v-if="errors.groupType" id="pilot-group-type-error" class="field-error">{{ errors.groupType }}</p></div>
          <div class="field"><label for="pilot-member-count">{{ t('extras.pilot.expectedParticipants') }} <span>{{ t('extras.pilot.required') }}</span></label><div class="number-input"><input id="pilot-member-count" v-model="form.memberCount" name="memberCount" type="number" min="2" max="100" step="1" required inputmode="numeric" :placeholder="t('extras.pilot.eG10')" :aria-invalid="!!errors.memberCount" :aria-describedby="errors.memberCount?'pilot-member-count-error':'pilot-count-hint'"><span aria-hidden="true">{{ t('extras.pilot.people') }}</span></div><p v-if="errors.memberCount" id="pilot-member-count-error" class="field-error">{{ errors.memberCount }}</p><p v-else id="pilot-count-hint" class="field-hint">{{ t('extras.pilot.anEstimateToHelpWithTheConsultation') }}</p></div>
        </div>
        <div class="field"><label for="pilot-email">{{ t('extras.pilot.contactEmail') }} <span>{{ t('extras.pilot.required') }}</span></label><input id="pilot-email" v-model="form.contactEmail" name="contactEmail" type="email" maxlength="100" required autocomplete="email" inputmode="email" placeholder="you@example.com" :aria-invalid="!!errors.contactEmail" :aria-describedby="errors.contactEmail?'pilot-email-error':undefined"><p v-if="errors.contactEmail" id="pilot-email-error" class="field-error">{{ errors.contactEmail }}</p></div>
        <div class="field"><label for="pilot-message">{{ t('extras.pilot.yourPreferredAtmosphereOrMeetupPlan') }} <span>{{ t('extras.pilot.optional') }}</span></label><textarea id="pilot-message" v-model="form.message" name="message" maxlength="1000" rows="4" :placeholder="t('extras.pilot.tellUsWhichGamesYouPlayAnd')" :aria-invalid="!!errors.message" :aria-describedby="errors.message?'pilot-message-error':'pilot-message-hint'"/><p v-if="errors.message" id="pilot-message-error" class="field-error">{{ errors.message }}</p><p v-else id="pilot-message-hint" class="field-hint">{{ t('extras.pilot.pleaseDonTIncludeOtherMembersPersonal') }} <span>{{ form.message.length }} / 1,000</span></p></div>
        <div class="honeypot" aria-hidden="true"><label for="pilot-website">Website</label><input id="pilot-website" v-model="form.website" name="website" tabindex="-1" autocomplete="off" type="text"></div>
        <div class="consents">
          <div class="privacy-details" id="pilot-privacy-details"><strong>{{ t('extras.pilot.collectionAndUseOfPersonalInformationFor') }}</strong><p>{{ t('extras.pilot.collectedInformationGroupNameTypeSizeEmail') }}<br>{{ t('extras.pilot.purposePilotConsultationForYourFirstGuild') }}<br>{{ t('extras.pilot.personalInformationIsDeleted90DaysAfter') }}</p><p>{{ t('extras.pilot.youMayDeclineConsentButWeCannot') }}</p></div>
          <label class="check-label"><input v-model="form.privacyConsent" name="privacyConsent" type="checkbox" required :aria-invalid="!!errors.privacyConsent" :aria-describedby="errors.privacyConsent?'pilot-privacy-details pilot-privacy-error':'pilot-privacy-details'"><span>{{ t('extras.pilot.iAgreeToTheCollectionAndUse') }} <small>{{ t('extras.pilot.required') }}</small></span></label><p v-if="errors.privacyConsent" id="pilot-privacy-error" class="field-error">{{ errors.privacyConsent }}</p>
          <label class="check-label"><input v-model="form.priceAccepted" name="priceAccepted" type="checkbox" required :aria-invalid="!!errors.priceAccepted" :aria-describedby="errors.priceAccepted?'pilot-price-error':undefined"><span><strong>{{ t('extras.pilot.krw49000OneTimeSetupConsultation') }}</strong>{{ t('extras.pilot.iUnderstandThePricePaymentInstructionsFollow') }} <small>{{ t('extras.pilot.required') }}</small></span></label><p v-if="errors.priceAccepted" id="pilot-price-error" class="field-error">{{ errors.priceAccepted }}</p>
        </div>
        <p v-if="error" class="request-error" role="alert">{{ error }}</p>
        <button class="submit-button" type="submit" :disabled="pending || offerState!=='ready'">{{ pending ? t('extras.pilot.confirmingYourRequest') : t('extras.pilot.requestFirstMeetupSetupConsultation') }}<span v-if="!pending" aria-hidden="true">↗</span></button>
        <p class="payment-note">{{ t('extras.pilot.noPaymentNowNoAutomaticRenewal') }}</p>
      </fieldset>
    </form>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })
import { nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { createPilotRequestId, getPilotOffer, normalizePilotRequest, submitPilotRequest, validatePilotRequest } from '@/services/pilot'
const emptyForm = () => ({groupName:'',groupType:'guild',memberCount:'',contactEmail:'',message:'',privacyConsent:false,priceAccepted:false,website:''})
const form = reactive(emptyForm()), errors = ref({}), error = ref(''), pending = ref(false), receiptId = ref('')
const offerState = ref('loading'), offerError = ref(''), formElement = ref(null), receiptPanel = ref(null)
let attempt = null, active = true, offerController = null, submitController = null

async function loadOffer() {
  offerController?.abort()
  const controller = new AbortController()
  offerController = controller
  offerState.value = 'loading'
  offerError.value = ''
  try {
    await getPilotOffer(controller.signal)
    if (active && offerController === controller) offerState.value = 'ready'
  } catch {
    if (active && offerController === controller && !controller.signal.aborted) {
      offerState.value = 'error'
      offerError.value = t('extras.pilot.weCanTCheckTheConsultationTerms')
    }
  }
}

async function submit() {
  if (pending.value || receiptId.value || offerState.value !== 'ready') return
  errors.value = validatePilotRequest(form)
  error.value = ''
  const firstInvalid = Object.keys(errors.value)[0]
  if (firstInvalid) {
    await nextTick()
    formElement.value?.querySelector(`[name="${firstInvalid}"]`)?.focus()
    return
  }
  pending.value = true
  const controller = new AbortController()
  submitController = controller
  try {
    const body = normalizePilotRequest(form), fingerprint = JSON.stringify(body)
    if (!attempt || attempt.fingerprint !== fingerprint) attempt = {fingerprint,payload:{requestId:createPilotRequestId(),...body}}
    const receipt = await submitPilotRequest(attempt.payload,controller.signal)
    if (!active) return
    receiptId.value = receipt.receiptId
    attempt = null
    Object.assign(form,emptyForm())
    await nextTick()
    receiptPanel.value?.focus()
  } catch (failure) {
    if (!active || controller.signal.aborted) return
    if (failure.response?.status === 429) error.value = t('extras.pilot.tooManyRequestsRightNowPleaseResend')
    else if (failure.response?.status === 410) {
      attempt = null
      error.value = t('extras.pilot.yourPreviousReceiptHasExpiredReviewYour')
    }
    else if (failure.response?.status === 400) error.value = t('extras.pilot.checkYourRequestDetailsInputFormatAnd')
    else if (failure.response?.status === 409) error.value = t('extras.pilot.aDifferentRequestAlreadyUsesThisReceipt')
    else error.value = t('extras.pilot.weCouldnTConfirmTheResponseYour')
  } finally {
    if (active) pending.value = false
    if (submitController === controller) submitController = null
  }
}
async function startAnother() {
  receiptId.value = ''
  error.value = ''
  errors.value = {}
  await nextTick()
  formElement.value?.querySelector('[name="groupName"]')?.focus()
}
onMounted(loadOffer)
onUnmounted(() => {active=false;offerController?.abort();submitController?.abort();attempt=null;Object.assign(form,emptyForm())})
</script>

<style scoped>
.request-panel{background:#13282d;border:1px solid #2d484c;border-radius:16px;padding:32px;color:#e6efec}.form-heading>span{font-size:10px;letter-spacing:.2em;color:#9bcec0}.form-heading h3{font-size:22px;line-height:1.4;margin:12px 0 8px}.form-heading p{font-size:13px;line-height:1.7;color:#b7ccc6;margin:0 0 26px}.form-fields{margin:0;padding:0;border:0;min-width:0}.field{margin-bottom:20px;min-width:0}.field label{display:block;font-size:13px;font-weight:600;margin-bottom:9px}.field label span{font-size:10px;color:#9ab8b0;font-weight:400;margin-left:6px}.field input,.field select,.field textarea{display:block;box-sizing:border-box;width:100%;border:1px solid #416065;background:#0e2227;color:#eff5f1;border-radius:8px;padding:12px 13px;font:inherit;font-size:14px;line-height:1.4;min-height:46px}.field input::placeholder,.field textarea::placeholder{color:#87a19d}.field textarea{resize:vertical;min-height:110px}.field select{color-scheme:dark}.field [aria-invalid=true]{border-color:#e9aaa1}.field-row{display:grid;grid-template-columns:1fr 1fr;gap:16px}.number-input{position:relative}.number-input input{padding-right:36px}.number-input>span{position:absolute;right:15px;top:14px;color:#a9c0b9;font-size:12px;pointer-events:none}.field-hint{font-size:10px;line-height:1.6;margin:7px 0 0;color:#a3bcb5}.field-hint span{float:right;margin-left:6px}.field-error{color:#ffbdb3;font-size:12px;line-height:1.6;margin:7px 0 0}.consents{margin:24px 0}.privacy-details{border-top:1px solid #355055;padding:20px 0 2px;color:#bad0c9;font-size:11px;line-height:1.85}.privacy-details strong{color:#d6e5de;font-size:12px}.privacy-details p{margin:8px 0 12px}.check-label{display:flex;align-items:flex-start;gap:11px;font-size:12px;line-height:1.75;margin:14px 0;cursor:pointer}.check-label input{width:17px;height:17px;flex-shrink:0;margin:3px 0 0;accent-color:#9addc5}.check-label small{font-size:10px;color:#9ebeb2;white-space:nowrap}.submit-button{display:flex;align-items:center;justify-content:space-between;width:100%;border:0;background:#afe5cf;color:#102d27;font:inherit;font-size:14px;font-weight:700;padding:15px 17px;min-height:50px;border-radius:8px;cursor:pointer}.submit-button:disabled{background:#46685c;color:#b6cec5;cursor:wait}.submit-button>span{font-size:20px;line-height:1}.payment-note{font-size:11px;text-align:center;color:#b8ccc4;margin:12px 0 0}.request-error,.offer-status{padding:12px;border:1px solid #7e6551;background:#302c27;border-radius:7px;font-size:12px;line-height:1.75;color:#efd2b9;margin:0 0 16px}.offer-status button{background:none;border:0;color:#c5eadb;text-decoration:underline;cursor:pointer;font:inherit}.honeypot{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.receipt{padding:20px 0;outline-offset:8px}.receipt-icon{display:grid;place-items:center;width:48px;height:48px;border:1px solid #7cba9e;color:#b5e3ca;border-radius:50%;font-size:24px}.receipt h3{font-size:23px;margin:24px 0 12px}.receipt p{font-size:13px;line-height:1.8;color:#bdcec7}.receipt dl{border-block:1px solid #36504b;padding:18px 0;margin:28px 0}.receipt dt{font-size:11px;color:#abc2b6}.receipt dd{font-family:monospace;font-size:13px;line-height:1.7;margin:8px 0 0;overflow-wrap:anywhere}.secondary-button{background:transparent;border:1px solid #6c9787;border-radius:7px;min-height:44px;padding:10px 16px;font:inherit;color:#d2eadd;cursor:pointer}.request-panel :focus-visible{outline:3px solid #a4e8d5;outline-offset:3px}@media(max-width:650px){.request-panel{padding:24px 20px}.form-heading h3{font-size:21px}.field input,.field select,.field textarea{font-size:16px}.field-row{gap:12px}.check-label{font-size:12px}.privacy-details{font-size:11px}}@media(max-width:360px){.field-row{grid-template-columns:1fr;gap:0}}
</style>
