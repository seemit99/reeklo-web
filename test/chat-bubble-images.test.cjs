const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const ids = [1,2,3,4].map(n => `00000000-0000-4000-8000-00000000000${n}`)
const attachments = count => ids.slice(0,count).map(id => ({id}))
const flush = async () => { for(let i=0;i<6;i++) await Promise.resolve() }
const deferred = () => { let resolve, reject; const promise = new Promise((a,b)=>{resolve=a;reject=b}); return {promise,resolve,reject} }

// Browser/HTTP doubles exercise the real loader; they do not contact production.
function loaderHarness(get = async () => ({data:{type:'image/webp',size:1024}})) {
  const calls=[], images=[], canvases=[], activeURLs=new Set(), revoked=[]
  let nextURL=0
  class FakeImage {
    constructor(){images.push(this)}
    decode(width=1024,height=512){this.naturalWidth=width;this.naturalHeight=height;this.onload?.()}
  }
  const sandbox = { AbortController, DOMException, Number, Image:FakeImage,
    api:{get(...args){calls.push(args);return get(...args)}},
    URL:{createObjectURL(){const url=`blob:private-${++nextURL}`;activeURLs.add(url);return url},revokeObjectURL(url){revoked.push(url);activeURLs.delete(url)}},
    document:{createElement(tag){assert.equal(tag,'canvas');const canvas={width:0,height:0,draws:[],getContext(kind){assert.equal(kind,'2d');return {drawImage:(...args)=>canvas.draws.push(args)}}};canvases.push(canvas);return canvas}},
  }
  vm.runInNewContext(read('game/chatBubbleImages.js').replace(/^import .*$/gm,'').replaceAll('export ','')+'\nthis.load=loadChatBubbleThumbnail',sandbox)
  return {load:sandbox.load,calls,images,canvases,activeURLs,revoked}
}

test('authenticated attachment IDs only, bounded canvas before texture upload, and exact object URL disposal', async () => {
  const h=loaderHarness(), controller=new AbortController()
  const promise=h.load(ids[0],controller.signal);await flush()
  assert.equal(h.calls.length,1)
  assert.equal(h.calls[0][0],`/api/chat/attachments/${ids[0]}`)
  assert.equal(h.calls[0][1].responseType,'blob')
  assert.equal(h.calls[0][1].signal,controller.signal)
  assert.equal(h.calls[0][1].timeout,8000)
  h.images[0].decode(4096,2048)
  const result=await promise
  assert.equal(result.width,256);assert.equal(result.height,128)
  assert.equal(result.canvas.draws.length,1)
  assert.equal(h.activeURLs.size,0);assert.equal(h.revoked.length,1)
  assert.equal(h.images[0].src,'');assert.equal(h.images[0].onload,null)
  result.dispose();result.dispose()
  assert.equal(result.canvas.width,1);assert.equal(result.canvas.height,1)
  for(const bad of ['https://example.com/image','data:image/png;base64,abc','../private','not-a-uuid']) await assert.rejects(h.load(bad),/Invalid attachment/)
  assert.equal(h.calls.length,1)
})

test('HTTP errors, wrong MIME, oversized and empty responses create no object URLs', async () => {
  for(const data of [null,{type:'image/svg+xml',size:10},{type:'text/html',size:10},{type:'image/png',size:0},{type:'image/jpeg',size:4*1024*1024+1}]) {
    const h=loaderHarness(async()=>({data}))
    await assert.rejects(h.load(ids[0]),/Invalid image/)
    assert.equal(h.activeURLs.size,0);assert.equal(h.images.length,0)
  }
  for(const status of [401,404]) {
    const h=loaderHarness(async()=>{throw new Error(String(status))})
    await assert.rejects(h.load(ids[0]),new RegExp(String(status)))
    assert.equal(h.images.length,0);assert.equal(h.activeURLs.size,0)
  }
})

test('oversized dimensions, pixel count and failed decodes release every object URL', async () => {
  for(const [width,height] of [[4097,2],[4096,4096],[0,20]]) {
    const h=loaderHarness(), promise=h.load(ids[0]);await flush()
    h.images[0].decode(width,height)
    await assert.rejects(promise,/dimensions/)
    assert.equal(h.activeURLs.size,0);assert.equal(h.revoked.length,1)
    assert.equal(h.canvases.length,0)
  }
  const h=loaderHarness(), promise=h.load(ids[0]);await flush()
  h.images[0].onerror()
  await assert.rejects(promise,/decoded/)
  assert.equal(h.activeURLs.size,0);assert.equal(h.revoked.length,1)
})

test('abort before fetch, during ignored HTTP cancellation and during decode cannot retain a URL or canvas', async () => {
  const h=loaderHarness(), before=new AbortController();before.abort()
  await assert.rejects(h.load(ids[0],before.signal),{name:'AbortError'})
  assert.equal(h.calls.length,0)
  const response=deferred(), fetching=loaderHarness(()=>response.promise), controller=new AbortController()
  const pending=fetching.load(ids[0],controller.signal);controller.abort()
  response.resolve({data:{type:'image/png',size:10}})
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal(fetching.images.length,0)
  const decoding=loaderHarness(), during=new AbortController()
  const loading=decoding.load(ids[0],during.signal);await flush()
  const lateLoad=decoding.images[0].onload
  during.abort();lateLoad()
  await assert.rejects(loading,{name:'AbortError'})
  assert.equal(decoding.activeURLs.size,0);assert.equal(decoding.revoked.length,1)
  assert.equal(decoding.canvases.length,0)
})

function fakeClock() {
  let now=0, nextId=0
  const pending=new Map()
  return {pending,Date:class extends Date{static now(){return now}},
    setTimeout(fn,delay){const id=++nextId;pending.set(id,{fn,at:now+delay});return id},
    clearTimeout(id){pending.delete(id)},
    advance(ms){const end=now+ms;for(;;){const due=[...pending].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;now=due[1].at;pending.delete(due[0]);due[1].fn()}now=end},
  }
}

function sceneDouble() {
  const textures=new Map(), logs=[], imageObjects=[]
  class Object2D extends EventEmitter {
    constructor(kind){super();this.kind=kind;this.visible=true;this.destroyed=false}
    setOrigin(){return this} setDepth(){return this}
    setVisible(value){this.visible=value;return this}
    setPosition(x,y){this.x=x;this.y=y;return this}
    setAlpha(alpha){this.alpha=alpha;return this}
    setDisplaySize(width,height){this.displayWidth=width;this.displayHeight=height;return this}
    destroy(){if(this.destroyed)return;this.destroyed=true;logs.push(['destroy',this.kind,this.key]);for(const child of [...(this.children||[])])child.destroy();if(this.parent){const index=this.parent.children.indexOf(this);if(index!==-1)this.parent.children.splice(index,1)}this.emit('destroy');this.removeAllListeners()}
  }
  return {events:new EventEmitter(),logs,imageObjects,
    textures:{list:textures,exists:key=>textures.has(key),addCanvas(key,canvas){if(textures.has(key))return null;const entry={key,canvas};textures.set(key,entry);logs.push(['add',key]);return entry},remove(key){assert.ok(!imageObjects.some(obj=>obj.key===key&&!obj.destroyed),'destroy image objects before GPU textures');textures.delete(key);logs.push(['remove',key])}},
    add:{graphics(){const obj=new Object2D('graphics');obj.clear=()=>obj;obj.fillStyle=()=>obj;obj.fillRoundedRect=(...args)=>{obj.rectangle=args;return obj};obj.fillTriangle=(...args)=>{obj.triangle=args;return obj};return obj},
      text(){const obj=new Object2D('text');obj.setText=text=>{obj.value=text;obj.width=Math.min(160,text.length*7);obj.height=text?Math.ceil(text.length*7/160)*16:0;return obj};return obj.setText('')},
      container(x,y,children){const obj=new Object2D('container');obj.children=[];obj.add=child=>{obj.children.push(child);child.parent=obj;return obj};children.forEach(child=>obj.add(child));return obj.setPosition(x,y)},
      image(x,y,key){assert.ok(textures.has(key));const obj=new Object2D('image');obj.key=key;imageObjects.push(obj);return obj.setPosition(x,y)},
    },
  }
}

function bubbleHarness(loader) {
  const requests=[], clock=fakeClock(), scene=sceneDouble()
  const sandbox={AbortController,Date:clock.Date,setTimeout:clock.setTimeout,clearTimeout:clock.clearTimeout,TEXT_RESOLUTION:2,
    loadChatBubbleThumbnail(id,signal){const next=deferred();requests.push({id,signal,...next});return loader?loader(id,signal):next.promise},
  }
  vm.runInNewContext(read('services/plazaChatBubbles.js').replaceAll('export function','function'),sandbox)
  vm.runInNewContext(read('game/ChatBubble.js').replace(/^import .*$/gm,'').replace('export default class','class')+'\nthis.ChatBubble=ChatBubble',sandbox)
  return {scene,requests,clock,create:()=>new sandbox.ChatBubble(scene,20,30,31)}
}
const thumbnail=(width=256,height=128)=>({width,height,canvas:{width,height},disposed:0,dispose(){this.disposed++}})

test('text-only lifetime stays four seconds and callbacks from an older message cannot hide a newer bubble', async () => {
  const h=bubbleHarness(), bubble=h.create()
  await bubble.show('first');const oldTimer=[...h.clock.pending.values()][0].fn
  h.clock.advance(3000);await bubble.show('second');oldTimer()
  assert.equal(bubble.text.value,'second');assert.equal(bubble.container.visible,true)
  h.clock.advance(3999);assert.equal(bubble.container.visible,true)
  h.clock.advance(1);assert.equal(bubble.container.visible,false)
  assert.equal(h.clock.pending.size,0)
  bubble.destroy()
})

test('three normalized images retain aspect ratios, keep the tail fixed and release GPU resources on expiry', async () => {
  const h=bubbleHarness(), bubble=h.create(), thumbs=[thumbnail(256,128),thumbnail(80,256),thumbnail(120,120)]
  const done=bubble.show('photos', [...attachments(4),{id:ids[0],url:'https://untrusted.invalid'}])
  assert.equal(h.requests.length,3)
  h.requests.forEach((request,index)=>request.resolve(thumbs[index]));await done
  assert.equal(h.scene.textures.list.size,3)
  assert.equal(bubble.images.length,3)
  for(const entry of bubble.images){assert.ok(entry.image.displayWidth<=54);assert.ok(entry.image.displayHeight<=60);assert.equal(entry.image.displayWidth/entry.image.displayHeight,entry.thumbnail.width/entry.thumbnail.height)}
  const [,,width,height]=bubble.background.rectangle
  assert.ok(width<=192);assert.ok(height>60)
  assert.equal(bubble.background.rectangle[1]+height,14)
  assert.equal(bubble.background.triangle[5],24)
  h.clock.advance(5999);assert.equal(bubble.container.visible,true)
  h.clock.advance(1);assert.equal(bubble.container.visible,false)
  assert.equal(h.scene.textures.list.size,0);assert.ok(thumbs.every(item=>item.disposed===1))
  assert.equal(h.clock.pending.size,0);bubble.destroy()
})

test('replacing a pending image aborts its signal and disposes a late decoded canvas without touching the replacement', async () => {
  const h=bubbleHarness(), bubble=h.create(), late=thumbnail()
  const old=bubble.show('old',attachments(1))
  await bubble.show('latest')
  assert.equal(h.requests[0].signal.aborted,true)
  h.requests[0].resolve(late);await old
  assert.equal(late.disposed,1);assert.equal(h.scene.textures.list.size,0)
  assert.equal(bubble.text.value,'latest');assert.equal(bubble.container.visible,true)
  bubble.destroy();assert.equal(h.clock.pending.size,0)
})

test('image bubbles survive the old four-second timer, then expose a readable bounded failure after timeout', async () => {
  const h=bubbleHarness(), bubble=h.create(), late=thumbnail()
  const done=bubble.show('',attachments(1))
  h.clock.advance(4000);assert.equal(bubble.container.visible,true)
  assert.match(bubble.text.value,/불러오는 중/)
  h.clock.advance(4000);assert.equal(h.requests[0].signal.aborted,true)
  h.requests[0].resolve(late);await done
  assert.equal(late.disposed,1);assert.equal(h.scene.textures.list.size,0)
  assert.match(bubble.text.value,/불러오지 못했어요/)
  h.clock.advance(4000);assert.equal(bubble.container.visible,false)
  bubble.destroy()
})

test('a transport that never settles cannot retain a visible bubble or timers beyond fourteen seconds', async () => {
  const h=bubbleHarness(), bubble=h.create(), late=thumbnail()
  const done=bubble.show('',attachments(1))
  h.clock.advance(14000)
  assert.equal(bubble.container.visible,false);assert.equal(h.requests[0].signal.aborted,true)
  assert.equal(h.clock.pending.size,0)
  h.requests[0].resolve(late);await done
  assert.equal(late.disposed,1);assert.equal(h.scene.textures.list.size,0)
  assert.equal(bubble.container.visible,false);bubble.destroy()
})

test('some failed images keep text and successful thumbnails visible; all failed images have a text fallback', async () => {
  const h=bubbleHarness(), bubble=h.create(), good=thumbnail()
  const mixed=bubble.show('caption',attachments(3))
  h.requests[0].reject(new Error('401'));h.requests[1].resolve(good);h.requests[2].reject(new Error('404'));await mixed
  assert.equal(h.scene.textures.list.size,1);assert.equal(bubble.images.filter(Boolean).length,1)
  assert.match(bubble.text.value,/caption/);assert.match(bubble.text.value,/이미지 2개/)
  const all=bubble.show('',attachments(1));h.requests[3].reject(new Error('Invalid image'));await all
  assert.equal(good.disposed,1);assert.equal(h.scene.textures.list.size,0)
  assert.match(bubble.text.value,/이미지 1개/);assert.equal(bubble.text.visible,true)
  bubble.destroy();assert.equal(h.clock.pending.size,0)
})

test('hide and scene/container destruction abort pending work and clean resources exactly once in either order', async () => {
  for(const mode of ['hide','scene-first','container-first']) {
    const h=bubbleHarness(), bubble=h.create(), good=thumbnail(), late=thumbnail()
    const done=bubble.show('caption',attachments(2));h.requests[0].resolve(good);await flush()
    assert.equal(h.scene.textures.list.size,1)
    if(mode==='hide')bubble.hide()
    if(mode==='scene-first')h.scene.events.emit('shutdown')
    if(mode==='container-first')bubble.container.destroy()
    assert.equal(h.requests[1].signal.aborted,true)
    h.requests[1].resolve(late);await done
    bubble.destroy();h.scene.events.emit('destroy');bubble.destroy()
    assert.equal(good.disposed,1);assert.equal(late.disposed,1)
    assert.equal(h.scene.textures.list.size,0);assert.equal(h.clock.pending.size,0)
    assert.equal(h.scene.events.listenerCount('shutdown'),0);assert.equal(h.scene.events.listenerCount('destroy'),0)
    assert.equal(bubble.container.listenerCount('destroy'),0)
    assert.ok(h.scene.imageObjects.every(obj=>obj.destroyed))
  }
})

test('the same attachment in separate avatars has independent texture ownership', async () => {
  const h=bubbleHarness(), a=h.create(), b=h.create(), first=thumbnail(), second=thumbnail()
  const doneA=a.show('',attachments(1)), doneB=b.show('',attachments(1))
  h.requests[0].resolve(first);h.requests[1].resolve(second);await Promise.all([doneA,doneB])
  assert.equal(h.scene.textures.list.size,2);assert.notEqual(a.images[0].key,b.images[0].key)
  const bKey=b.images[0].key;a.destroy()
  assert.equal(first.disposed,1);assert.equal(second.disposed,0);assert.equal(h.scene.textures.exists(bKey),true)
  assert.equal(b.container.visible,true);b.destroy()
  assert.equal(second.disposed,1);assert.equal(h.scene.textures.list.size,0)
})

test('a rejected texture key never removes a pre-existing texture owned elsewhere', async () => {
  const h=bubbleHarness(), bubble=h.create(), item=thumbnail()
  const done=bubble.show('',attachments(1)), collision=`chat-bubble-${bubble.id}-${bubble.generation}-0`
  h.scene.textures.list.set(collision,{external:true})
  h.requests[0].resolve(item);await done
  assert.equal(h.scene.textures.list.get(collision).external,true)
  assert.equal(item.disposed,1);assert.match(bubble.text.value,/불러오지 못했어요/)
  bubble.destroy();assert.equal(h.scene.textures.list.get(collision).external,true)
})

test('hiding the real loader during simulated browser decode revokes the object URL before a late callback', async () => {
  const loader=loaderHarness(), h=bubbleHarness((id,signal)=>loader.load(id,signal)), bubble=h.create()
  const done=bubble.show('',attachments(1));await flush()
  assert.equal(loader.activeURLs.size,1)
  const late=loader.images[0].onload;bubble.hide();late();await done
  assert.equal(loader.activeURLs.size,0);assert.equal(loader.revoked.length,1)
  assert.equal(loader.canvases.length,0);assert.equal(h.scene.textures.list.size,0)
  assert.equal(bubble.container.visible,false);bubble.destroy()
})
