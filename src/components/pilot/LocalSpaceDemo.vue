<template>
  <section class="demo" aria-labelledby="demo-title">
    <div class="demo-heading">
      <div><span class="demo-kicker">PLAY A LITTLE</span><h2 id="demo-title">{{ t('extras.demo.aSampleSpaceToExploreOnYour') }}</h2></div>
      <span class="local-label"><span aria-hidden="true">◇</span> {{ t('extras.demo.tryWithoutLoggingIn') }}</span>
    </div>
    <div ref="space" class="space" :class="theme" tabindex="0" role="group" :aria-label="t('extras.demo.sampleSpaceUseTheArrowKeysOr')"
      aria-describedby="demo-help" @keydown="onKey" @click="moveTo">
      <svg class="room-art" viewBox="0 0 800 460" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="pilot-floor-grid" width="80" height="64" patternUnits="userSpaceOnUse"><path d="M0 0H80V64" fill="none" stroke="currentColor" stroke-width="1" /></pattern>
        </defs>
        <rect width="800" height="460" class="room-back" />
        <path d="M30 65h740v359H30z" class="wall" />
        <path d="M30 160h740v264H30z" class="floor" />
        <path d="M30 160h740v264H30z" fill="url(#pilot-floor-grid)" class="floor-lines" />
        <path d="M30 157h740v8H30zM22 57h756v10H22zM22 57h10v373H22zM768 57h10v373h-10z" class="wood" />
        <path d="M30 422h740v9H30z" fill="#102629" />
        <g class="window"><path d="M76 83h122v66H76z" fill="#284b52" /><path d="M83 89h108v52H83z" fill="#7bb7bc" /><path d="M89 129l31-24 22 15 20-21 26 27v14H89z" fill="#527e75" /><path d="M133 85h7v60H133zM78 142h119v7H78z" class="wood" /></g>
        <path d="M307 94h177v45H307z" fill="#304848" /><text x="395" y="123" fill="#d8e7cc" text-anchor="middle" font-size="18" font-family="monospace" letter-spacing="4">OUR HIDEOUT</text>
        <g class="sofa"><path d="M291 165h213v60H291z" fill="#223f3e" /><path d="M300 168h195v36H300z" class="cushion" /><path d="M300 205h195v28H300z" class="sofa-seat" /><path d="M281 185h20v49h-20zM494 185h20v49h-20z" class="cushion" /><path d="M292 234h11v8h-11zM491 234h11v8h-11z" class="wood" /><path d="M323 178h36v23h-36zM438 178h35v23h-35z" fill="#ddcd9f" /></g>
        <g><path d="M606 91h98v96h-98z" class="wood" /><path d="M614 99h82v32h-82zM614 139h82v37h-82z" fill="#243e40" /><path d="M621 105h11v26h-11zM635 102h10v29h-10zM650 110h13v21h-13z" fill="#bdb382" /><path d="M666 105h13v26h-13z" fill="#bf8876" /><path d="M623 156h61v7h-61zM638 149h46v7h-46z" fill="#91b1a5" /></g>
        <g><path d="M94 187h41v43H94z" fill="#bf9674" /><path d="M98 179h33v10H98z" fill="#d8af85" /><path d="M109 119h12v64h-12z" fill="#577c60" /><path d="M79 137h31v20H79zM89 153h30v18H89zM120 124h25v20h-25zM120 150h31v19h-31z" fill="#75a477" /></g>
        <path d="M256 274h288v113H256z" class="rug-edge" /><path d="M266 283h268v95H266z" class="rug" /><path d="M281 290h238M281 371h238" class="rug-stripe" fill="none" stroke-width="3" />
        <g><path d="M648 285h56v14h-56zM654 299h7v43h-7zM691 299h7v43h-7z" class="wood" /><path d="M657 273h36v13h-36z" fill="#b5b17e" /><path d="M671 254h11v20h-11z" fill="#759b7d" /><path d="M661 252h26v10h-26z" fill="#99bd8e" /></g>
      </svg>
      <div class="demo-avatar" :style="{left:position.x+'%',top:position.y+'%'}">
        <span v-if="greeting" class="demo-bubble">{{ t('extras.demo.niceToMeetYou') }}</span>
        <PixelAvatar :variant="avatar" />
        <span class="avatar-label">{{ t('extras.demo.meDemo') }}</span>
      </div>
      <span class="space-caption">{{ theme === 'forest' ? t('extras.demo.forestLounge') : t('extras.demo.sunsetLounge') }}</span>
    </div>
    <div class="demo-controls">
      <fieldset class="choices"><legend>{{ t('extras.demo.spaceTheme') }}</legend><button type="button" :aria-pressed="theme==='forest'" @click="theme='forest'">{{ t('extras.demo.forest') }}</button><button type="button" :aria-pressed="theme==='sunset'" @click="theme='sunset'">{{ t('extras.demo.sunset') }}</button></fieldset>
      <fieldset class="choices avatar-choices"><legend>{{ t('extras.demo.myAvatar') }}</legend><button v-for="item in avatars" :key="item.id" type="button" :aria-label="t('extras.demo.avatarLabel', { name: item.name })" :aria-pressed="avatar===item.id" @click="avatar=item.id"><PixelAvatar :variant="item.id" /></button></fieldset>
      <button type="button" class="greet" :aria-pressed="greeting" @click="greeting=!greeting">{{ greeting ? t('extras.demo.hideGreeting') : t('extras.demo.sayHello') }}</button>
    </div>
    <div class="demo-bottom"><p id="demo-help">{{ t('extras.demo.tapTheSpaceOrFocusItAnd') }}<br><span>{{ t('extras.demo.demoChoicesAndMovementsAreNotSaved') }}</span></p><div class="direction-pad" role="group" :aria-label="t('extras.demo.moveAvatar')"><button v-for="move in directions" :key="move.label" type="button" :aria-label="move.label" @click="moveBy(move.x,move.y)">{{ move.icon }}</button></div></div>
  </section>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })
import { computed, reactive, ref } from 'vue'
import PixelAvatar from './PixelAvatar.vue'
const space = ref(null), theme = ref('forest'), avatar = ref('mint'), greeting = ref(false)
const position = reactive({ x:50, y:76 })
const avatars = computed(() => [{id:'mint',name:t('extras.demo.mint')},{id:'apricot',name:t('extras.demo.apricot')},{id:'lilac',name:t('extras.demo.lilac')}])
const directions = computed(() => [{label:t('extras.demo.moveLeft'),icon:'←',x:-4,y:0},{label:t('extras.demo.moveUp'),icon:'↑',x:0,y:-4},{label:t('extras.demo.moveDown'),icon:'↓',x:0,y:4},{label:t('extras.demo.moveRight'),icon:'→',x:4,y:0}])
function setPosition(x,y) { position.x=Math.max(10,Math.min(90,x));position.y=Math.max(57,Math.min(88,y)) }
function moveBy(x,y) { setPosition(position.x+x,position.y+y) }
function moveTo(event) {
  const box = space.value?.getBoundingClientRect()
  if (!box?.width || !box.height) return
  setPosition((event.clientX-box.left)/box.width*100,(event.clientY-box.top)/box.height*100)
  space.value.focus({preventScroll:true})
}
function onKey(event) {
  const movement = {ArrowLeft:[-4,0],ArrowRight:[4,0],ArrowUp:[0,-4],ArrowDown:[0,4],a:[-4,0],d:[4,0],w:[0,-4],s:[0,4]}[event.key]
  if (!movement || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault();moveBy(...movement)
}
function focus() {
  space.value?.scrollIntoView({block:'center',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
  space.value?.focus({preventScroll:true})
}
defineExpose({focus})
</script>

<style scoped>
.demo{background:#112327;border:1px solid #294448;border-radius:18px;overflow:hidden;box-shadow:0 20px 60px #0003;color:#e0eded}.demo-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:22px 26px}.demo-kicker{font-size:10px;letter-spacing:.2em;color:#8bcab8}h2{font-size:18px;margin:7px 0 0;font-weight:650}.local-label{font-size:11px;color:#bacfc9;white-space:nowrap}.local-label span{color:#8bcab8}.space{position:relative;aspect-ratio:800/460;cursor:crosshair;outline-offset:-4px;--wall:#65847b;--floor:#c1c5a0;--wood:#405c52;--cushion:#386b60;--seat:#548675;--rug:#7faaa0;--edge:#527e74;--stripe:#a1c1ae}.space.sunset{--wall:#9d8076;--floor:#d0b99b;--wood:#775d56;--cushion:#af766b;--seat:#c18f7c;--rug:#b3a288;--edge:#8f836f;--stripe:#d1c4a6}.room-art{display:block;width:100%;height:100%}.room-back{fill:#1b3436}.wall{fill:var(--wall)}.floor{fill:var(--floor)}.floor-lines{color:#304d4220}.wood{fill:var(--wood)}.cushion{fill:var(--cushion)}.sofa-seat{fill:var(--seat)}.rug{fill:var(--rug)}.rug-edge{fill:var(--edge)}.rug-stripe{stroke:var(--stripe)}.demo-avatar{position:absolute;width:48px;height:60px;transform:translate(-50%,-100%);transition:left .12s ease-out,top .12s ease-out;pointer-events:none}.avatar-label{position:absolute;left:50%;bottom:-20px;transform:translateX(-50%);white-space:nowrap;padding:3px 7px;border-radius:4px;background:#152e2ce8;color:#f1f7ee;font-size:10px}.demo-bubble{position:absolute;bottom:calc(100% + 9px);left:50%;transform:translateX(-50%);white-space:nowrap;color:#203c37;background:#f4f6e9;border-radius:8px;padding:8px 12px;font-size:13px;box-shadow:0 2px 0 #183d3320}.demo-bubble:after{content:'';position:absolute;left:calc(50% - 4px);bottom:-4px;width:8px;height:8px;background:inherit;transform:rotate(45deg)}.space-caption{position:absolute;right:22px;bottom:15px;color:#c7dcd0;font-size:10px}.demo-controls{display:flex;align-items:end;gap:20px;padding:19px 26px 12px}.choices{border:0;padding:0;margin:0;display:flex;gap:6px}.choices legend{margin:0 0 9px;padding:0;font-size:11px;color:#bbcec8}.choices button,.greet,.direction-pad button{border:1px solid #3d5758;background:#142b2f;color:#c5d8d3;border-radius:7px;cursor:pointer;min-height:40px;padding:0 12px;font:inherit;font-size:12px}.choices button[aria-pressed=true]{border-color:#8cccc0;background:#284b48;color:#ecfaf4}.avatar-choices button{height:40px;width:39px;padding:4px 8px}.greet{margin-left:auto;white-space:nowrap}.demo-bottom{display:flex;gap:12px;justify-content:space-between;padding:0 26px 20px;align-items:center}.demo-bottom p{color:#b2c7c2;font-size:11px;line-height:1.8;margin:0}.demo-bottom p span{color:#8da9a3}.direction-pad{display:flex;gap:4px}.direction-pad button{min-width:32px;padding:0 8px}.demo :focus-visible{outline:3px solid #a4e8d5;outline-offset:3px}.demo .space:focus-visible{outline-offset:-4px}@media(max-width:650px){.demo-heading{padding:18px}.demo-heading h2{font-size:16px}.local-label{font-size:10px}.demo-controls{padding:16px 18px;gap:12px;flex-wrap:wrap}.demo-bottom{padding:0 18px 18px;flex-direction:column;align-items:start}.demo-avatar{width:36px;height:45px}.avatar-label{font-size:9px;bottom:-16px}.greet{margin-left:0}.direction-pad button{min-width:44px;min-height:44px}.space-caption{right:15px;bottom:10px;font-size:9px}.demo-bottom p{font-size:11px}.choices button{min-height:44px}.avatar-choices button{height:44px}.local-label span{display:none}}@media(prefers-reduced-motion:reduce){.demo-avatar{transition:none}}
</style>
