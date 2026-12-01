const localization = require('./i18n-fixture.cjs')
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const vue=require('vue')
const {defineStore,createPinia,setActivePinia}=require('pinia')
const {parse,compileScript,compileTemplate}=require('@vue/compiler-sfc')
const read=file=>fs.readFileSync(path.join(__dirname,'../src',file),'utf8')
const START='2026-09-21T10:00:00.000Z',NEXT='2026-09-21T11:00:00.000Z'
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
const flush=()=>new Promise(setImmediate)
const page=(messages,extra={})=>({data:{data:{messages,hasMore:false,nextCursor:null,...extra}}})
const dto=(sequence,extra={})=>({id:randomUUID(),sequence:String(sequence),channel:'global',userId:'2',nickname:'fixture',message:'',timestamp:'2026-09-21T10:00:01.000Z',attachments:[{id:randomUUID()}],...extra})
class Socket extends EventEmitter {
  constructor(connected=true){super();this.connected=connected;this.sent=[]}
  timeout(){return this}
  emit(event,body,callback){this.sent.push({event,body,callback});return this}
  deliver(event,body){return super.emit(event,body)}
  joins(){return this.sent.filter(item=>item.event==='global:join')}
  ackJoin(index=0,timestamp=START){return this.joins()[index].callback(null,{success:true,data:{chatJoinedAt:timestamp}})}
}
function store(get) {
  setActivePinia(createPinia())
  const requests=[]
  const api={get:async(url,options)=>{
    if(url==='/api/guilds/me')return{data:{data:null}}
    if(url==='/api/chat/conversations')return{data:{data:[]}}
    requests.push(options.params)
    return get?get(url,options):page([])
  }}
  const source=read('stores/chatStore.js').replace(/^import .*$/gm,'').replace('export const useChatStore','const useChatStore')
  const chat=new Function('defineStore','ref','api','t','translateServerMessage',source+'\nreturn useChatStore()')(defineStore,vue.ref,api,localization.t,localization.translateServerMessage)
  return {chat,requests}
}
async function joined(h,socket=new Socket(),timestamp=START) {
  const token=h.chat.beginGlobalSession()
  h.chat.bindSocket(socket,()=>1)
  await socket.ackJoin(0,timestamp)
  return {token,socket}
}

test('global history cannot load before a screen session and server ACK; pre-entry image history is hidden',async()=>{
  const old=dto(1,{timestamp:'2026-09-21T09:59:59.999Z'}),fresh=dto(2)
  const h=store((_url,{params})=>page(params.channel==='global'?[old,fresh]:[])),socket=new Socket()
  await h.chat.loadHistory('global');h.chat.receiveChat(old)
  assert.equal(h.requests.length,0);assert.equal(h.chat.getStream('global').messages.length,0)
  h.chat.beginGlobalSession();h.chat.bindSocket(socket,()=>1)
  h.chat.receiveChat(old);h.chat.receiveChat(fresh)
  const loading=h.chat.loadHistory('global')
  assert.equal(socket.joins().length,1);assert.equal(h.requests.filter(item=>item.channel==='global').length,0)
  assert.equal(h.chat.getStream('global').messages.length,0)
  await socket.ackJoin();await loading
  assert.deepEqual(h.chat.getStream('global').messages.map(item=>item.id),[fresh.id])
  assert.deepEqual(h.requests.find(item=>item.channel==='global'),{channel:'global',channelId:null,limit:100})
})

test('global buffering, live delivery and history stay capped at latest100 and older requests never page back',async()=>{
  let persisted=[]
  const h=store((_url,{params})=>page(params.channel==='global'?persisted:[],{hasMore:true,nextCursor:'1'})),socket=new Socket()
  h.chat.beginGlobalSession();h.chat.bindSocket(socket,()=>1)
  for(let i=1;i<=150;i++)h.chat.receiveChat(dto(i))
  assert.equal(h.chat.getStream('global').spaceSession.buffer.length,100)
  await socket.ackJoin()
  const state=h.chat.getStream('global')
  assert.equal(state.messages.length,100);assert.equal(state.messages[0].sequence,'51')
  const newest=dto(151);h.chat.receiveChat(newest);h.chat.receiveChat(newest)
  assert.equal(state.messages.length,100);assert.equal(state.messages[0].sequence,'52')
  persisted=[dto(1),dto(51)]
  await h.chat.loadHistory('global');const requestCount=h.requests.length
  await h.chat.loadHistory('global',null,true)
  assert.equal(h.requests.length,requestCount);assert.equal(state.messages.length,100)
  assert.equal(state.messages[0].sequence,'52');assert.equal(state.hasMore,false);assert.equal(state.nextCursor,null)
})

test('timeout, denial and malformed server cutoffs stay closed and explicit retry can recover',async()=>{
  const h=store(),socket=new Socket()
  h.chat.beginGlobalSession();h.chat.bindSocket(socket,()=>1)
  socket.joins()[0].callback(new Error('timeout'))
  assert.match(h.chat.getStream('global').error,/다시 시도/)
  assert.equal(h.chat.getStream('global').loading,false)
  const retry=h.chat.loadHistory('global');socket.joins()[1].callback(null,{success:false,message:'not ready'});await retry
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,null)
  const invalid=h.chat.loadHistory('global');await socket.ackJoin(2,'2026-02-30T10:00:00.000Z');await invalid
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,null)
  assert.equal(h.requests.filter(item=>item.channel==='global').length,0)
  const final=h.chat.loadHistory('global');await socket.ackJoin(3);await final
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,START)
  assert.equal(h.chat.getStream('global').error,'')
})

test('a join ACK received while the socket is disconnected cannot open a global window',async()=>{
  const h=store(),socket=new Socket()
  h.chat.beginGlobalSession();h.chat.bindSocket(socket,()=>1)
  socket.connected=false
  await socket.ackJoin()
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,null)
  assert.equal(h.chat.getStream('global').loading,false)
  assert.match(h.chat.getStream('global').error,/연결/)
  assert.equal(h.requests.filter(item=>item.channel==='global').length,0)
  socket.connected=true
  const retry=h.chat.loadHistory('global');await socket.ackJoin(1);await retry
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,START)
})

test('changing screens clears visible messages and ignores a previous screen ACK and history response',async()=>{
  const read=deferred();let delay=true
  const h=store((_url,{params})=>params.channel==='global'&&delay?read.promise:page([])),socket=new Socket()
  const initial=h.chat.beginGlobalSession();h.chat.bindSocket(socket,()=>1)
  const firstAck=socket.ackJoin()
  const next=h.chat.beginGlobalSession()
  assert.notEqual(initial,next);assert.equal(h.chat.getStream('global').messages.length,0)
  assert.equal(h.chat.endGlobalSession(initial),false)
  delay=false;await socket.ackJoin(1,NEXT)
  read.resolve(page([dto(9,{timestamp:'2026-09-21T11:00:01.000Z'})]));await firstAck
  assert.equal(h.chat.getStream('global').messages.length,0)
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,NEXT)
  const again=h.chat.beginGlobalSession(),latest=h.chat.beginGlobalSession()
  await socket.ackJoin(2,START)
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,null)
  assert.equal(h.chat.getStream('global').spaceSession.token,latest)
  await socket.ackJoin(3,NEXT)
  assert.notEqual(again,latest)
  h.chat.receiveChat(dto(10))
  assert.equal(h.chat.getStream('global').messages.length,0)
})

test('disconnect and replacement socket keep one visit cutoff but reject old ACKs, events and history',async()=>{
  const h=store(),first=new Socket();await joined(h,first)
  first.connected=false;first.deliver('disconnect')
  first.connected=true;first.deliver('connect')
  await first.ackJoin(1,NEXT)
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,START)
  const replacement=new Socket();h.chat.bindSocket(replacement,()=>1)
  assert.equal(first.listenerCount('social:chat'),0);assert.equal(first.listenerCount('connect'),0)
  first.deliver('social:chat',dto(1))
  await first.ackJoin(1,NEXT)
  assert.equal(h.chat.getStream('global').messages.length,0)
  await replacement.ackJoin(0,NEXT)
  assert.equal(h.chat.getStream('global').spaceSession.joinedAt,START)
  replacement.deliver('social:chat',dto(2))
  assert.deepEqual(h.chat.getStream('global').messages.map(item=>item.sequence),['2'])
})

test('a saved image send remains idempotent across screen moves without resurfacing its old photo',async()=>{
  const h=store(),{socket}=await joined(h),imageId=randomUUID()
  const first=h.chat.send(socket,'global','',[imageId])
  const sent=socket.sent.find(item=>item.event==='social:chat'),id=sent.body.clientMessageId
  sent.callback(new Error('timeout'));assert.equal(await first,false)
  h.chat.beginGlobalSession();await socket.ackJoin(1,NEXT)
  const retry=h.chat.send(socket,'global','',[imageId])
  const retrySend=socket.sent.filter(item=>item.event==='social:chat').at(-1)
  assert.equal(retrySend.body.clientMessageId,id)
  const saved=dto(1,{id,userId:'1',attachments:[{id:imageId}]})
  socket.deliver('social:chat',saved)
  retrySend.callback(null,{success:true,data:saved})
  assert.equal(await retry,true);assert.equal(h.chat.getStream('global').pending,null)
  assert.equal(h.chat.getStream('global').messages.length,0)
})

test('an in-flight send completing after a route change settles successfully but cannot show before the new cutoff',async()=>{
  const h=store(),{socket}=await joined(h)
  const sending=h.chat.send(socket,'global','hello')
  const sent=socket.sent.find(item=>item.event==='social:chat')
  h.chat.beginGlobalSession();assert.equal(h.chat.getStream('global').sending,true)
  await socket.ackJoin(1,NEXT)
  sent.callback(null,{success:true,data:dto(1,{id:sent.body.clientMessageId,userId:'1',message:'hello'})})
  assert.equal(await sending,true);assert.equal(h.chat.getStream('global').sending,false)
  assert.equal(h.chat.getStream('global').messages.length,0)
})

test('friend, guild and whisper history remains available while global windows start, end and reset',async()=>{
  const old=dto(1,{timestamp:'2026-09-20T00:00:00.000Z'})
  const h=store((_url,{params})=>page([{...old,channel:params.channel,channelId:params.channelId??null,targetUserId:'1'}]))
  await h.chat.loadHistory('friends');await h.chat.loadHistory('whisper','2')
  h.chat.setGuild({id:'7'});h.chat.receiveChat({...old,channel:'guild',guildId:'7'})
  const token=h.chat.beginGlobalSession();h.chat.endGlobalSession(token)
  assert.equal(h.chat.getStream('friends').messages.length,1)
  assert.equal(h.chat.getStream('whisper','2').messages.length,1);assert.equal(h.chat.guildMessages.length,1)
  h.chat.reset();assert.deepEqual(Object.keys(h.chat.streams),[])
})

function component(file,globals,names=[]) {
  const {descriptor,errors}=parse(read(file));assert.deepEqual(errors,[])
  compileScript(descriptor,{id:file});assert.deepEqual(compileTemplate({source:descriptor.template.content,filename:file,id:file}).errors,[])
  const scope=vue.effectScope(),life={},sandbox={...vue,...localization,onMounted:fn=>life.mount=fn,onUnmounted:fn=>life.unmount=fn,provide(){},...globals}
  scope.run(()=>vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm,'')+`\nthis.view={${names.join(',')}}`,sandbox))
  return {view:sandbox.view,dispose(){life.unmount?.();scope.stop()}}
}

test('App starts global windows on direct settings/admin entry and route id changes, but keeps them for panel changes and reconnect',async t=>{
  const route=vue.reactive({name:'Settings',params:{},query:{}}),user=vue.reactive({isLoggedIn:true,token:'test-token',user:{id:'1'}})
  const calls=[],socket=vue.shallowReactive({client:null,connect(){},disconnect(){}});let next=0
  const h=component('App.vue',{window:{addEventListener(){},removeEventListener(){}},useCharacterStore:()=>({reset(){}}),useRoute:()=>route,useRouter:()=>({}),useUserStore:()=>user,useSocketStore:()=>socket,
    useFriendStore:()=>({bindSocket(){},fetchAll(){},reset(){}}),useSettingsStore:()=>({settings:{},load(){},reset(){}}),
    useChatStore:()=>({beginGlobalSession(){const id=++next;calls.push(['begin',id]);return id},endGlobalSession:id=>calls.push(['end',id]),bindSocket(){},reset(){}}),
    useRoomStore:()=>({plazas:[],beginPlazaLoading(){},reset(){}})});t.after(()=>h.dispose())
  assert.deepEqual(calls,[['begin',1]])
  route.query={panel:'settings'};await vue.nextTick();assert.equal(calls.length,1)
  route.name='Plaza';route.params={id:'1'};await vue.nextTick()
  route.params={id:'2'};await vue.nextTick()
  assert.deepEqual(calls,[['begin',1],['end',1],['begin',2],['end',2],['begin',3]])
  socket.client={};await vue.nextTick();assert.equal(calls.length,5)
  route.name='Admin';route.params={};await vue.nextTick();assert.equal(calls.at(-1)[0],'begin')
  user.isLoggedIn=false;await vue.nextTick();assert.equal(calls.at(-1)[0],'end')
  const previous=calls.length;route.name='Login';user.isLoggedIn=true;await vue.nextTick();assert.equal(calls.length,previous)
})

test('global panel retry reaches session synchronization while older paging is blocked only for windowed channels',async t=>{
  const calls=[],state=vue.reactive({messages:[],loading:false,error:'retry',hasMore:true,spaceSession:null})
  const h=component('components/social/GlobalChatPanel.vue',{
    window:{matchMedia:()=>({matches:false}),addEventListener(){},removeEventListener(){}},document:{removeEventListener(){}},requestAnimationFrame(){},
    useChatStore:()=>({getStream:()=>state,loadHistory:async(...args)=>calls.push(args)}),useSocketStore:()=>({connected:true}),useUserStore:()=>({user:{id:'1'}}),
    useRoute:()=>({name:'Plaza',params:{id:'1'}}),
  },['channel','windowedChannel','loadSelected','loadOlder']);t.after(()=>h.dispose())
  assert.equal(h.view.windowedChannel.value,true)
  const previous=calls.length;await h.view.loadOlder();assert.equal(calls.length,previous)
  await h.view.loadSelected();assert.equal(calls.at(-1)[0],'global')
  h.view.channel.value='friends';await vue.nextTick();await h.view.loadOlder()
  assert.equal(h.view.windowedChannel.value,false);assert.equal(calls.at(-1)[0],'friends');assert.equal(calls.at(-1)[2],true)
})
