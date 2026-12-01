const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const crypto=require('node:crypto')
const vue=require('vue')
const {createI18n}=require('vue-i18n')
const {parse,compileScript,compileTemplate,compileStyle}=require('@vue/compiler-sfc')
const read=file=>fs.readFileSync(path.join(__dirname,'../src',file),'utf8')
const translations=JSON.parse(read('i18n/messages/extras.js').replace(/^export default /,''))
const localeContext=(locale='ko')=>createI18n({legacy:false,locale,fallbackLocale:'ko',messages:translations}).global
const plain=value=>JSON.parse(JSON.stringify(value))
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
const validOffer={version:'pilot-49000-v1',amount:49000,currency:'KRW',paymentRequired:false,retentionDays:90}
const goodForm=()=>({groupName:'달빛 길드',groupType:'guild',memberCount:'10',contactEmail:'guild@example.com',message:'토요일 첫 모임',privacyConsent:true,priceAccepted:true,website:''})

function serviceHarness(handlers={}) {
  const calls=[], configs=[], api={get:async(...args)=>{calls.push(['get',...args]);return handlers.get?handlers.get(...args):{data:{success:true,data:validOffer}}},post:async(...args)=>{calls.push(['post',...args]);return handlers.post?handlers.post(...args):{status:201,data:{success:true,data:{receiptId:args[1].requestId}}}}}
  const i18n=localeContext(handlers.locale)
  const sandbox={t:i18n.t,crypto:crypto.webcrypto,Uint8Array,axios:{create:config=>{configs.push(config);return api}}}
  Object.defineProperty(sandbox,'localStorage',{get(){throw new Error('public request must not access credentials or store personal data')}})
  vm.runInNewContext(read('services/pilot.js').replace(/^import .*$/gm,'').replace('import.meta.env.VITE_API_BASE_URL',"''").replaceAll('export ','')+'\nthis.service={createPilotRequestId,normalizePilotRequest,validatePilotRequest,getPilotOffer,submitPilotRequest}',sandbox)
  return {...sandbox.service,calls,configs}
}

function componentHarness(file,globals={},names=[]) {
  const source=read(file),{descriptor,errors}=parse(source)
  assert.deepEqual(errors,[])
  compileScript(descriptor,{id:file})
  assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:file}).errors,[])
  for(const style of descriptor.styles) assert.deepEqual(compileStyle({source:style.content,filename:file,id:file,scoped:style.scoped}).errors,[])
  const i18n=localeContext(),life={},scope=vue.effectScope(),sandbox={...vue,AbortController,console,useI18n:()=>i18n,
    onMounted:fn=>life.mount=fn,onUnmounted:fn=>life.unmount=fn,defineExpose:exposed=>life.exposed=exposed,
    window:{matchMedia:()=>({matches:true})},...globals}
  scope.run(()=>vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm,'')+`\nthis.view={${names.join(',')}}`,sandbox))
  return {source,view:sandbox.view,life,i18n,dispose(){life.unmount?.();scope.stop()}}
}

function formHarness(handlers={}) {
  const service=serviceHarness(),requests=[],focus=[],offers=[]
  let sequence=0
  const h=componentHarness('components/pilot/PilotRequestForm.vue',{
    ...service,
    createPilotRequestId:()=>`00000000-0000-4000-8000-${String(++sequence).padStart(12,'0')}`,
    getPilotOffer:async signal=>{offers.push(signal);return handlers.offer?handlers.offer(signal):validOffer},
    submitPilotRequest:async(payload,signal)=>{requests.push({payload:plain(payload),signal});return handlers.submit?handlers.submit(payload,signal):{receiptId:payload.requestId}},
  },['form','errors','error','pending','receiptId','offerState','loadOffer','submit','startAnother','formElement','receiptPanel'])
  h.view.formElement.value={querySelector:selector=>({focus:()=>focus.push(selector)})}
  h.view.receiptPanel.value={focus:()=>focus.push('receipt')}
  return {...h,requests,offers,focus,fill(){Object.assign(h.view.form,goodForm())}}
}

test('public pilot service creates an isolated client and only posts to the pilot endpoint without auth storage',async()=>{
  const h=serviceHarness(),id=h.createPilotRequestId(),controller=new AbortController()
  assert.match(id,/^[a-f0-9-]{36}$/i)
  assert.equal(h.configs.length,1);assert.equal(h.configs[0].baseURL,'')
  await h.getPilotOffer(controller.signal)
  const receipt=await h.submitPilotRequest({requestId:id,...h.normalizePilotRequest(goodForm())},controller.signal)
  assert.equal(receipt.receiptId,id)
  assert.equal(h.calls[0][1],'/api/pilot/offer');assert.equal(h.calls[1][1],'/api/pilot/requests')
  assert.equal(h.calls[1][3].signal,controller.signal)
  assert.equal(h.calls[1][2].privacyConsent,true);assert.equal(h.calls[1][2].priceAccepted,true)
})

test('offer changes, malformed HTML-like responses and non-success receipt bodies never become accepted',async()=>{
  for(const change of [{amount:29000},{version:'unknown'},{currency:'USD'},{paymentRequired:true},{retentionDays:365}]) {
    const h=serviceHarness({get:async()=>({data:{success:true,data:{...validOffer,...change}}})})
    await assert.rejects(h.getPilotOffer(),/조건/)
  }
  const id=crypto.randomUUID()
  for(const body of ['<html>not an API</html>',{success:false,data:{receiptId:id}},{success:true,data:{}},{success:true,data:{receiptId:crypto.randomUUID()}}]) {
    const h=serviceHarness({post:async()=>({data:body})})
    await assert.rejects(h.submitPilotRequest({requestId:id}),/접수 응답/)
  }
})

test('normalization trims fields and member count boundaries reject fractions, NaN and missing values',()=>{
  const h=serviceHarness(),form={...goodForm(),groupName:' 달빛 길드 ',contactEmail:' GUILD@EXAMPLE.COM ',message:' 내용 '}
  assert.equal(h.normalizePilotRequest(form).contactEmail,'guild@example.com')
  assert.equal(h.normalizePilotRequest(form).groupName,'달빛 길드')
  for(const count of [2,'2',100,'100']) assert.equal(h.validatePilotRequest({...form,memberCount:count}).memberCount,undefined)
  for(const count of ['',1,101,2.5,'2.5','two']) assert.ok(h.validatePilotRequest({...form,memberCount:count}).memberCount)
  assert.ok(h.validatePilotRequest({...form,groupName:' 가 '}).groupName)
  assert.ok(h.validatePilotRequest({...form,groupName:'가'.repeat(61)}).groupName)
  assert.ok(h.validatePilotRequest({...form,groupType:'other'}).groupType)
  assert.ok(h.validatePilotRequest({...form,contactEmail:'invalid'}).contactEmail)
  assert.ok(h.validatePilotRequest({...form,message:'가'.repeat(1001)}).message)
})

test('both consent checkboxes start unchecked and validation focuses the first invalid field without submitting',async t=>{
  const h=formHarness();t.after(()=>h.dispose());await h.life.mount()
  assert.equal(h.view.form.privacyConsent,false);assert.equal(h.view.form.priceAccepted,false)
  await h.view.submit();assert.equal(h.requests.length,0)
  assert.equal(h.focus[0],'[name="groupName"]')
  h.fill();h.view.form.privacyConsent=false;await h.view.submit()
  assert.equal(h.requests.length,0);assert.ok(h.view.errors.value.privacyConsent)
  h.view.form.privacyConsent=true;h.view.form.priceAccepted=false;await h.view.submit()
  assert.equal(h.requests.length,0);assert.ok(h.view.errors.value.priceAccepted)
})

test('only the latest successful offer lookup enables submission; unavailable conditions can be retried',async t=>{
  const first=deferred();let count=0
  const h=formHarness({offer:()=>++count===1?first.promise:Promise.resolve(validOffer)});t.after(()=>h.dispose());h.fill()
  const load=h.life.mount();await h.view.submit();assert.equal(h.requests.length,0)
  await h.view.loadOffer();assert.equal(h.offers[0].aborted,true)
  first.reject(new Error('stale response'));await load
  assert.equal(h.view.offerState.value,'ready')
  const failed=formHarness({offer:()=>Promise.reject(new Error('offline'))});t.after(()=>failed.dispose())
  await failed.life.mount();failed.fill();await failed.view.submit()
  assert.equal(failed.view.offerState.value,'error');assert.equal(failed.requests.length,0)
})

test('pending duplicate submissions send once and success requires the server result before clearing form data',async t=>{
  const request=deferred(),h=formHarness({submit:()=>request.promise});t.after(()=>h.dispose())
  await h.life.mount();h.fill()
  const sending=h.view.submit();await h.view.submit()
  assert.equal(h.requests.length,1);assert.equal(h.view.pending.value,true)
  assert.equal(h.view.receiptId.value,'');assert.equal(h.view.form.contactEmail,'guild@example.com')
  request.resolve({receiptId:h.requests[0].payload.requestId});await sending
  assert.equal(h.view.receiptId.value,h.requests[0].payload.requestId)
  assert.equal(h.view.pending.value,false);assert.equal(h.view.form.contactEmail,'')
  assert.equal(h.view.form.privacyConsent,false);assert.equal(h.view.form.priceAccepted,false)
  assert.ok(h.focus.includes('receipt'))
})

test('ambiguous network failure preserves payload and UUID across unchanged retries, not across edited requests',async t=>{
  let shouldFail=true
  const h=formHarness({submit:payload=>shouldFail?Promise.reject(new Error('network timeout')):Promise.resolve({receiptId:payload.requestId})});t.after(()=>h.dispose())
  await h.life.mount();h.fill();await h.view.submit()
  assert.match(h.view.error.value,/이미 접수/);assert.equal(h.view.receiptId.value,'')
  await h.view.submit();assert.deepEqual(h.requests[0].payload,h.requests[1].payload)
  h.view.form.message='수정한 모임 계획';await h.view.submit()
  assert.notEqual(h.requests[2].payload.requestId,h.requests[1].payload.requestId)
  shouldFail=false;await h.view.submit();assert.equal(h.requests[3].payload.requestId,h.requests[2].payload.requestId)
  await h.view.startAnother();h.fill();await h.view.submit()
  assert.notEqual(h.requests[4].payload.requestId,h.requests[3].payload.requestId)
})

test('rate limits and validation errors stay on the public form and retain fields for correction',async t=>{
  for(const status of [400,401,409,429,500]) {
    const h=formHarness({submit:()=>Promise.reject({response:{status}})});t.after(()=>h.dispose())
    await h.life.mount();h.fill();await h.view.submit()
    assert.equal(h.view.pending.value,false);assert.equal(h.view.receiptId.value,'')
    assert.equal(h.view.form.contactEmail,'guild@example.com');assert.ok(h.view.error.value)
  }
})

test('an expired receipt ends retry reuse and the next explicit submit receives a new UUID without losing input',async t=>{
  let count=0
  const h=formHarness({submit:payload=>++count===1?Promise.reject({response:{status:410}}):Promise.resolve({receiptId:payload.requestId})});t.after(()=>h.dispose())
  await h.life.mount();h.fill();await h.view.submit()
  assert.equal(h.requests.length,1);assert.equal(h.view.receiptId.value,'')
  assert.equal(h.view.form.contactEmail,'guild@example.com');assert.match(h.view.error.value,/새 신청/)
  await h.view.submit()
  assert.equal(h.requests.length,2);assert.notEqual(h.requests[1].payload.requestId,h.requests[0].payload.requestId)
  assert.equal(h.view.receiptId.value,h.requests[1].payload.requestId)
})

test('leaving the form aborts requests and does not surface a late success or keep contact details in component memory',async()=>{
  const request=deferred(),h=formHarness({submit:()=>request.promise})
  await h.life.mount();h.fill();const sending=h.view.submit();h.dispose()
  assert.equal(h.requests[0].signal.aborted,true);assert.equal(h.offers[0].aborted,true)
  request.resolve({receiptId:h.requests[0].payload.requestId});await sending
  assert.equal(h.view.receiptId.value,'');assert.equal(h.view.form.contactEmail,'');assert.equal(h.view.form.message,'')
})

test('local demo supports bounded keyboard, pointer and button movement without network or storage',t=>{
  const h=componentHarness('components/pilot/LocalSpaceDemo.vue',{},['position','theme','avatar','greeting','space','moveBy','moveTo','onKey']);t.after(()=>h.dispose())
  let focused=0,prevented=0
  h.view.space.value={getBoundingClientRect:()=>({left:100,top:100,width:800,height:460}),focus(){focused++}}
  h.view.moveBy(-100,-100);assert.deepEqual(plain(h.view.position),{x:10,y:57})
  h.view.moveBy(100,100);assert.deepEqual(plain(h.view.position),{x:90,y:88})
  h.view.onKey({key:'ArrowLeft',preventDefault(){prevented++}});assert.equal(h.view.position.x,86);assert.equal(prevented,1)
  h.view.onKey({key:'ArrowLeft',ctrlKey:true,preventDefault(){prevented++}});assert.equal(h.view.position.x,86)
  h.view.onKey({key:'Tab',preventDefault(){prevented++}});assert.equal(prevented,1)
  h.view.moveTo({clientX:500,clientY:422});assert.equal(h.view.position.x,50);assert.equal(h.view.position.y,70)
  assert.equal(focused,1)
  h.view.theme.value='sunset';h.view.avatar.value='lilac';h.view.greeting.value=true
  assert.equal(h.view.theme.value,'sunset');assert.equal(h.view.avatar.value,'lilac')
  assert.doesNotMatch(h.source,/localStorage|sessionStorage|fetch\(|axios|useSocket|api\./)
  assert.match(h.source,/t\('extras.demo.aSampleSpaceToExploreOnYour'\)/)
  assert.equal(h.i18n.t('extras.demo.aSampleSpaceToExploreOnYour'),'혼자 둘러보는 예시 공간')
})

test('demo focus respects reduced motion and welcome CTA follows login status without making login calls',t=>{
  const h=componentHarness('components/pilot/LocalSpaceDemo.vue',{},['space']);t.after(()=>h.dispose())
  const actions=[];h.view.space.value={scrollIntoView:options=>actions.push(options),focus:()=>actions.push('focus')};h.life.exposed.focus()
  assert.equal(actions[0].behavior,'auto');assert.equal(actions[1],'focus')
  const user=vue.reactive({isLoggedIn:false})
  const welcome=componentHarness('views/WelcomeView.vue',{useUserStore:()=>user},['startTarget','startLabel']);t.after(()=>welcome.dispose())
  assert.equal(welcome.view.startTarget.value.name,'Login');assert.equal(welcome.view.startLabel.value,'무료로 시작하기')
  user.isLoggedIn=true;assert.equal(welcome.view.startTarget.value.name,'Lobby');assert.equal(welcome.view.startLabel.value,'광장으로 가기')
})

test('pixel avatar and all form templates compile with explicit labels, privacy details and honest payment text',()=>{
  const h=componentHarness('components/pilot/PixelAvatar.vue',{defineProps:()=>({variant:'mint'})},['palette'])
  assert.equal(h.view.palette.value.top,'#7ac8b2');h.dispose()
  const source=read('components/pilot/PilotRequestForm.vue')
  for(const [key,meaning]of [
    ['personalInformationIsDeleted90DaysAfter',/접수일로부터 90일 보관 후 삭제/],
    ['youMayDeclineConsentButWeCannot',/동의를 거부할 수/],
    ['noPaymentNowNoAutomaticRenewal',/지금 결제되지 않아요/],
  ]) { assert.ok(source.includes(`t('extras.pilot.${key}')`)); assert.match(translations.ko.extras.pilot[key],meaning) }
  assert.match(source,/aria-invalid/);assert.match(source,/role="alert"/);assert.match(source,/tabindex="-1" autocomplete="off"/)
})

test('English pilot validation and reactive demo labels preserve IDs and form values',t=>{
  const service=serviceHarness({locale:'en'})
  assert.match(service.validatePilotRequest({...goodForm(),memberCount:1}).memberCount,/whole number from 2 to 100/)
  assert.equal(service.normalizePilotRequest(goodForm()).groupType,'guild')
  assert.equal(service.normalizePilotRequest(goodForm()).groupName,'달빛 길드')
  const demo=componentHarness('components/pilot/LocalSpaceDemo.vue',{},['avatars','directions','avatar'])
  t.after(()=>demo.dispose())
  assert.equal(demo.view.avatars.value[0].name,'민트')
  demo.i18n.locale.value='en'
  assert.equal(demo.view.avatars.value[0].name,'Mint')
  assert.equal(demo.view.directions.value[0].label,'Move left')
  assert.equal(demo.view.avatar.value,'mint')
  const welcome=componentHarness('views/WelcomeView.vue',{useUserStore:()=>({isLoggedIn:false})},['startLabel'])
  t.after(()=>welcome.dispose()); welcome.i18n.locale.value='en'
  assert.equal(welcome.view.startLabel.value,'Start for free')
})

test('admin labels follow locale changes while table IDs and operational data stay unchanged',t=>{
  const h=componentHarness('views/AdminView.vue',{api:{},translateServerMessage:(message,fallback)=>fallback},['statCards','tables','selectedTable','currentTableLabel','formatValue'])
  t.after(()=>h.dispose())
  h.view.tables.value=[{key:'chat_messages',label:'채팅 메시지'}]
  h.view.selectedTable.value='chat_messages'
  assert.equal(h.view.currentTableLabel.value,'채팅 메시지')
  h.i18n.locale.value='en'
  assert.equal(h.view.currentTableLabel.value,'Chat messages')
  assert.equal(h.view.statCards.value[0].label,'All users')
  assert.equal(h.view.selectedTable.value,'chat_messages')
  assert.equal(h.view.formatValue('사용자가 남긴 내용'),'사용자가 남긴 내용')
})
