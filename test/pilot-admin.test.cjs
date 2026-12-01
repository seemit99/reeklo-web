const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const vue = require('vue')
const locale = require('./i18n-fixture.cjs')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const base = path.join(__dirname, '../src')

function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b }); return { promise, resolve, reject } }
function response(rows, page=1) { return { data:{ data:{ rows, pagination:{ page,pageSize:25,total:rows.length,totalPages:1 } } } } }
function harness(api) {
  const filename = 'components/admin/PilotRequests.vue'
  const { descriptor, errors } = parse(fs.readFileSync(path.join(base,filename),'utf8'))
  assert.deepEqual(errors,[])
  compileScript(descriptor,{id:filename})
  assert.deepEqual(compileTemplate({source:descriptor.template.content,filename,id:filename}).errors,[])
  const life = {}, scope=vue.effectScope(), sandbox={...vue,...locale,api,onMounted:fn=>life.mount=fn,onUnmounted:fn=>life.unmount=fn}
  scope.run(()=>vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm,'')+'\nthis.view={rows,drafts,filter,pagination,loading,saving,error,notice,load,save}',sandbox))
  return { ...sandbox.view, dispose(){life.unmount();scope.stop()} }
}
const row = { id:'f963ff53-84d2-48f9-85bc-97f1869b4e38',receiptId:'f963ff53-84d2-48f9-85bc-97f1869b4e38',groupName:'테스트 길드',contactEmail:'test@example.invalid',status:'new',amount:49000 }

test('admin request list discards old filter results and clears previous private rows while loading',async()=>{
  const first=deferred(), second=deferred(), calls=[]
  const h=harness({get:(url,options)=>{calls.push({url,options});return calls.length===1?first.promise:second.promise}})
  h.rows.value=[row]
  const a=h.load(1)
  assert.equal(h.rows.value.length,0)
  h.filter.value='contacted'
  const b=h.load(1)
  second.resolve(response([{...row,status:'contacted'}]));await b
  first.resolve(response([row]));await a
  assert.equal(h.rows.value[0].status,'contacted')
  assert.equal(calls[1].options.params.status,'contacted')
  assert.equal(h.loading.value,false)
  h.dispose()
})
test('failed admin status update does not pretend to save or alter the row',async()=>{
  let called=0
  const h=harness({get:async()=>response([row]),patch:async()=>{called++;throw new Error('failure')}})
  await h.load();h.drafts[row.id]='completed'
  await h.save(row)
  assert.equal(called,1)
  assert.equal(h.rows.value[0].status,'new')
  assert.match(h.error.value,/저장하지 못했습니다/)
  assert.equal(h.notice.value,'')
  h.dispose()
})
test('successful status update is reloaded from server and cannot be sent twice while pending',async()=>{
  const pending=deferred(), calls=[];let count=0
  const h=harness({get:async()=>response([{...row,status:count++?'contacted':'new'}]),patch:(url,data)=>{calls.push({url,data});return pending.promise}})
  await h.load();h.drafts[row.id]='contacted'
  const saving=h.save(row)
  await h.save(row)
  assert.equal(calls.length,1)
  assert.equal(calls[0].data.status,'contacted')
  pending.resolve({data:{data:{id:row.id,status:'contacted'}}});await saving
  assert.equal(h.rows.value[0].status,'contacted')
  assert.equal(h.saving.value,'')
  h.dispose()
})
test('admin leaving the view clears contact rows and ignores a late private response',async()=>{
  const pending=deferred()
  const h=harness({get:()=>pending.promise})
  const loading=h.load();h.dispose()
  pending.resolve(response([row]));await loading
  assert.equal(h.rows.value.length,0)
  assert.equal(Object.keys(h.drafts).length,0)
})
test('original entry redirects through authenticated lobby and preserves admin guards',async()=>{
  const user={isLoggedIn:false,user:null,logout(){this.isLoggedIn=false},async fetchMe(){this.user={role:'USER'}}}
  let assigned=0,guard,options,afterNavigation
  const source=fs.readFileSync(path.join(base,'router/index.js'),'utf8').replace(/^import .*$/gm,'').replace('export default router','')
  const sandbox={...locale,useUserStore:()=>user,useRoomStore:()=>({assignPlaza:async()=>{assigned++;return{id:'7'}}}),createWebHashHistory:()=>({}),createRouter:input=>{options=input;return{beforeEach:fn=>guard=fn,afterEach:fn=>afterNavigation=fn}}}
  vm.runInNewContext(source,sandbox)
  const entry=options.routes.find(route=>route.path==='/')
  assert.equal(entry.redirect,'/lobby')
  assert.equal(options.routes.some(route=>route.name==='Welcome'),false)
  const lobby=options.routes.find(route=>route.name==='Lobby')
  assert.equal((await guard(lobby)).name,'Login');assert.equal(assigned,0)
  const admin=options.routes.find(route=>route.name==='Admin')
  assert.equal((await guard(admin)).name,'Login')
  user.isLoggedIn=true
  assert.equal((await guard(admin)).name,'Lobby')
  assert.equal(assigned,0)
  const destination=await guard(lobby)
  assert.equal(destination.name,'Plaza');assert.equal(destination.params.id,'7');assert.equal(assigned,1)
  assert.equal(afterNavigation,locale.syncLocaleDocument)
})
test('original social session remains connected across app routes and resets on logout',async()=>{
  const route=vue.reactive({name:'Login',meta:{},params:{},query:{}})
  const user=vue.reactive({isLoggedIn:false,token:'test-token',user:{id:'1'}})
  const calls=[]
  const socket=vue.reactive({client:null,connect:()=>calls.push('connect'),disconnect:()=>calls.push('disconnect')})
  const friends={bindSocket(){},fetchAll:()=>calls.push('friends'),reset(){}}
  const settings={settings:{},load:()=>calls.push('settings'),reset(){}}
  const chat={bindSocket(){},reset(){},beginGlobalSession(){return 1},endGlobalSession(){}}
  const {descriptor}=parse(fs.readFileSync(path.join(base,'App.vue'),'utf8'))
  const sandbox={...vue,...locale,onUnmounted(){},window:{addEventListener(){},removeEventListener(){}},useCharacterStore:()=>({reset(){}}),provide(){},useRoute:()=>route,useRouter:()=>({}),useUserStore:()=>user,useSocketStore:()=>socket,
    useFriendStore:()=>friends,useSettingsStore:()=>settings,useChatStore:()=>chat,useRoomStore:()=>({plazas:[],beginPlazaLoading(){},reset(){}})}
  const scope=vue.effectScope()
  scope.run(()=>vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm,''),sandbox))
  assert.equal(calls.includes('connect'),false)
  assert.equal(calls.includes('friends'),false)
  assert.equal(calls.includes('settings'),false)
  user.isLoggedIn=true;await vue.nextTick()
  route.name='Admin';route.meta={requiresAuth:true};await vue.nextTick()
  assert.equal(calls.filter(c=>c==='connect').length,1)
  assert.equal(calls.filter(c=>c==='friends').length,1)
  const disconnects=calls.filter(c=>c==='disconnect').length
  route.name='Guilds';route.meta={requiresAuth:true};await vue.nextTick()
  assert.equal(calls.filter(c=>c==='connect').length,1)
  assert.equal(calls.filter(c=>c==='disconnect').length,disconnects)
  user.isLoggedIn=false;await vue.nextTick()
  assert.equal(calls.at(-1),'disconnect')
  scope.stop()
})
