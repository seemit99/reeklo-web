const { test } = require('node:test')
const localization = require('./i18n-fixture.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const vue = require('vue')
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc')
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const helpers = {}
const plain = value => JSON.parse(JSON.stringify(value))
const attachmentId = '00000000-0000-4000-8000-000000000001'
vm.runInNewContext(read('services/plazaChatBubbles.js').replaceAll('export function', 'function') + '\nthis.create = createPlazaChatBubbleHandler; this.normalize = normalizeBubbleAttachments', helpers)
const event = (channel, extra = {}) => ({ id: `${channel}-1`, channel, plazaId: '10', userId: '7', message: '안녕', timestamp:'2026-09-21T00:00:01.000Z', ...extra })

test('global, friends and plaza live messages show both own and other avatars; numeric IDs normalize', () => {
  const shown = []
  const receive = helpers.create({ plazaId: 10, getMyUserId: () => 7, isBlocked: () => false, isHidden: () => false, show: (...args) => shown.push(args) })
  for (const channel of ['global', 'friends', 'plaza']) {
    receive(event(channel))
    receive(event(channel, { id: `${channel}-2`, userId: 8 }))
  }
  assert.deepEqual(plain(shown), [['__me__','안녕',[]],['8','안녕',[]],['__me__','안녕',[]],['8','안녕',[]],['__me__','안녕',[]],['8','안녕',[]]])
})

test('other plazas, absent live context, private channels, blocked users and hidden bubbles stay invisible', () => {
  const shown = [], state = { hidden: false }
  const receive = helpers.create({ plazaId: '10', getMyUserId: () => '7', isBlocked: id => id === '8', isHidden: () => state.hidden, show: (...args) => shown.push(args) })
  for (const data of [event('global',{plazaId:'11'}),event('global',{plazaId:null}),event('friends',{userId:8}),event('guild'),event('whisper'),event('room')]) receive(data)
  state.hidden = true; receive(event('plaza'))
  assert.deepEqual(shown, [])
})

test('image-only live messages forward safe attachment IDs and repeated delivery does not restart a bubble', () => {
  const shown = []
  const receive = helpers.create({ plazaId: '10', getMyUserId: () => '7', isBlocked: () => false, isHidden: () => false, show: (...args) => shown.push(args) })
  const image = event('plaza', { message: '', attachments: [{ id: attachmentId, url: 'https://untrusted.invalid/image' }] })
  receive(image); receive(image)
  receive(event('global', { message: '  ', attachments: [] }))
  assert.deepEqual(plain(shown), [['__me__','',[{id:attachmentId}]]])
})

test('attachment normalization discards URLs and invalid IDs, deduplicates, and caps the visible images at three', () => {
  const ids = [1,2,3,4].map(i => `00000000-0000-4000-8000-00000000000${i}`)
  assert.deepEqual(plain(helpers.normalize([
    {id:'https://untrusted.invalid/image'}, {url:'data:image/png;base64,abc'}, null,
    ...ids.flatMap(id => [{id,url:'https://untrusted.invalid/image',name:'private.png'},{id}]),
  ])), ids.slice(0,3).map(id => ({id})))
  assert.deepEqual(plain(helpers.normalize(null)), [])
})

function socketMock() {
  const events = new Map(), sends = []
  return { events, sends, connected: true,
    on(name, fn) { if (!events.has(name)) events.set(name,new Set()); events.get(name).add(fn) },
    off(name, fn) { events.get(name)?.delete(fn) },
    timeout() { return this }, emit(...args) { sends.push(args) },
    deliver(name, data) { for (const fn of events.get(name) ?? []) fn(data) },
  }
}
function componentHarness(initialSocket = null, visibility = {}) {
  const source = read('views/PlazaView.vue'), { descriptor, errors } = parse(source)
  assert.deepEqual(errors, [])
  compileScript(descriptor, { id: 'plaza-bubble' })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename:'PlazaView.vue', id:'plaza-bubble' }).errors, [])
  const shown = [], callbacks = new Map(), history = [], life = {}, scope = vue.effectScope()
  const socketStore = vue.shallowReactive({ client:initialSocket, connected:true,
    subscribe(destination, fn) { callbacks.set(destination,fn); return {unsubscribe(){callbacks.delete(destination)}} }, publish(){} })
  const userStore = vue.reactive({user:{id:'7',nickname:'나'}})
  const chatStore = { loadHistory(...args){history.push(args)}, getStream(){return {}},
    beginSpaceSession:()=>Symbol('plaza-session'), confirmSpaceSession:()=>true, endSpaceSession(){},
    isSpaceMessageVisible:visibility.space ?? (()=>true), isGlobalMessageVisible:visibility.global ?? (()=>true) }
  const storage = {getItem(){return null},setItem(){}}
  const sandbox = { ...vue, ...localization, console, setTimeout, clearTimeout, clearInterval,
    onMounted:fn=>life.mount=fn,onUnmounted:fn=>life.unmount=fn,inject:(_key,fallback)=>fallback,
    createPlazaChatBubbleHandler:helpers.create,
    useRoute:()=>({params:{id:'10'}}),useRouter:()=>({push(){}}),useUserStore:()=>userStore,
    useRoomStore:()=>({plazas:[],currentPlaza:{id:'10'}}),useSocketStore:()=>socketStore,
    useChatStore:()=>chatStore,useCharacterStore:()=>({parts:[],getSavedAppearance:()=>({preset:{},layerOrder:[],rigPivots:{}})}),
    useFriendStore:()=>({blockedIds:new Set()}),useSettingsStore:()=>({settings:{hideChatBubbles:false,showNicknames:true}}),
    localStorage:storage,sessionStorage:storage,document:{removeEventListener(){}},webrtcService:{destroy(){}},
    ZOOM_DEFAULT:1,IS_MOBILE:false,ZOOM_MOBILE_MAX:2,serializeRigPivots:()=>({}),
  }
  scope.run(()=>vm.runInNewContext(descriptor.scriptSetup.content.replace(/^import .*$/gm,'')+'\nthis.view={phaserRef,subscribeAll}',sandbox))
  sandbox.view.phaserRef.value={showChatBubble:(...args)=>shown.push(args)}
  return {shown,callbacks,history,socketStore,view:sandbox.view,dispose(){life.unmount?.();scope.stop()}}
}

test('real PlazaView follows a late/replacement socket and removes old listeners on disposal', async t => {
  const h = componentHarness(); t.after(()=>h.dispose())
  const first = socketMock(); h.socketStore.client=first; await vue.nextTick()
  first.deliver('social:chat',event('global'))
  const second = socketMock(); h.socketStore.client=second; await vue.nextTick()
  first.deliver('social:chat',event('global',{id:'stale'}))
  second.deliver('social:chat',event('friends'))
  assert.deepEqual(plain(h.shown),[['__me__','안녕',[]],['__me__','안녕',[]]])
  assert.equal(first.events.get('social:chat').size,0)
  h.dispose(); assert.equal(second.events.get('social:chat').size,0)
})

test('real PlazaView shows own confirmed plaza echo once while joining/history alone shows nothing', t => {
  const socket=socketMock(),h=componentHarness(socket);t.after(()=>h.dispose())
  h.view.subscribeAll()
  const join=socket.sends.find(([name])=>name==='plaza:join')
  join[2](null,{success:true,data:{plazaId:'10',chatJoinedAt:'2026-09-21T00:00:00.000Z'}})
  assert.equal(h.history.length,1)
  assert.deepEqual(h.shown,[])
  const receive=h.callbacks.get('/topic/plaza/10/chat')
  receive({body:JSON.stringify(event('plaza'))});receive({body:JSON.stringify(event('plaza'))})
  receive({body:JSON.stringify(event('plaza',{id:'other',userId:'8'}))})
  assert.deepEqual(plain(h.shown),[['__me__','안녕',[]],['8','안녕',[]]])
})

test('social image bubbles require the current plaza cutoff and global messages also require the current screen cutoff',t=>{
  const socket=socketMock(),state={joined:false,globalJoined:false}
  const visible=(data,joined)=>joined && Date.parse(data.timestamp)>=Date.parse('2026-09-21T00:00:00.000Z')
  const h=componentHarness(socket,{space:(_channel,_id,data)=>visible(data,state.joined),global:data=>visible(data,state.globalJoined)})
  t.after(()=>h.dispose())
  socket.deliver('social:chat',event('global',{id:'before-plaza',attachments:[{id:attachmentId}]}))
  state.joined=true
  socket.deliver('social:chat',event('global',{id:'before-global',attachments:[{id:attachmentId}]}))
  state.globalJoined=true
  for(const channel of ['global','friends']) socket.deliver('social:chat',event(channel,{id:`old-${channel}`,timestamp:'2026-09-20T23:59:59.999Z',attachments:[{id:attachmentId}]}))
  assert.deepEqual(h.shown,[])
  socket.deliver('social:chat',event('global',{id:'fresh-global',message:'',attachments:[{id:attachmentId}]}))
  socket.deliver('social:chat',event('friends',{id:'fresh-friends'}))
  assert.deepEqual(plain(h.shown),[['__me__','',[{id:attachmentId}]],['__me__','안녕',[]]])
})
