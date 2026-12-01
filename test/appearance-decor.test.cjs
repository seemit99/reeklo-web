const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const layers = ['ARM_L', 'LEG_R', 'LEG_L', 'BODY', 'ARM_R', 'HEAD', 'ACCESSORY']
const read = relative => fs.readFileSync(path.join(__dirname, '../src', relative), 'utf8')
function sceneFixture() {
  class Other {
    constructor(_scene, x, y, id, nickname, guildName) {
      Object.assign(this, { x, y, id, nickname, guildName, outfits: [], moves: [] })
      this.rig = { setBaseGender: v => { this.gender = v }, updateLOD() {}, makeInteractive() {}, setPivots: v => { this.pivots = v }, setLayerOrder: v => { this.layers = v } }
      this.nameTag = this.guildTag = { setVisible() {} }
    }
    setParts(parts) { this.outfits.push(parts); this.parts = parts }
    moveTo(x, y) { this.moves.push([x, y]); this.x = x; this.y = y }
    setIdentity(nickname, guildName) { Object.assign(this, { nickname, guildName }) }
  }
  const sandbox = { Phaser: { Scene: class {} }, OtherPlayer: Other, ProximityDetector: class {}, document: { activeElement: null },
    ZOOM_DEFAULT: 1, DPR: 1, DEFAULT_LAYER_ORDER: layers, Map, Set }
  vm.runInNewContext(read('game/GameScene.js').replace(/^import .*$/gm, '').replace('export default class GameScene', 'class GameScene') + '\nthis.Scene = GameScene', sandbox)
  const scene = new sandbox.Scene()
  scene.mapManager = { getSpawnPoint: () => ({ x: 10, y: 20 }) }
  scene.cameras = { main: { midPoint: { x: 50, y: 60 } } }
  scene._makeDecorText = d => ({ x: d.x, y: d.y, decorData: { ...d },
    setInteractive() { this.input = {}; return this }, disableInteractive() {}, setAlpha(v) { this.alpha = v },
    destroy() { this.destroyed = true } })
  scene.input = { setDraggable() {}, on() {} }
  scene.testDocument = sandbox.document
  return scene
}
test('loaded d1 and duplicate IDs survive new additions and save roundtrip', () => {
  const scene = sceneFixture()
  scene.loadDecorations([{ id: 'd1', type: 'chair', x: 1, y: 1 }, { id: 'd1', type: 'sofa', x: 2, y: 2 }, { id: 'd2', type: 'plant', x: 3, y: 3 }, { type: 'bed', x: 4, y: 4 }])
  const originalChair = scene.decorations.get('d1')
  const id = scene.addDecoration('table')
  assert.notEqual(id, 'd1'); assert.notEqual(id, 'd2')
  assert.equal(scene.decorations.size, 5); assert.equal(scene.decorations.get('d1'), originalChair)
  const saved = scene.getDecorations()
  assert.equal(new Set(saved.map(d => d.id)).size, 5)
  scene.loadDecorations(saved)
  assert.equal(scene.getDecorations().length, 5)
  assert.deepEqual(Array.from(scene.getDecorations(), d => d.type).sort(), ['bed', 'chair', 'plant', 'sofa', 'table'])
})
test('existing furniture can be selected by list/tap and removed, then restored from saved data', () => {
  const scene = sceneFixture()
  const saved = [{ id: 'existing', type: 'chair', x: 1, y: 2 }, { id: 'other', type: 'plant', x: 2, y: 3 }]
  const selected = []
  scene.onDecorSelect = id => selected.push(id)
  scene.loadDecorations(saved); scene.setDecorEditMode(true)
  scene.selectDecoration('existing')
  assert.equal(scene.selectedDecorId, 'existing')
  const chair = scene.decorations.get('existing')
  assert.equal(chair.alpha, 0.6)
  scene.removeSelectedDecoration()
  assert.equal(chair.destroyed, true)
  assert.deepEqual(Array.from(scene.getDecorations(), d => d.id), ['other'])
  assert.equal(selected.at(-1), null)
  scene.loadDecorations(saved)
  assert.equal(scene.getDecorations().length, 2)
  scene.selectDecoration('does-not-exist')
  assert.equal(scene.selectedDecorId, null)
})
test('keyboard deletion never removes furniture while typing or while editing is disabled', () => {
  const scene = sceneFixture()
  scene.loadDecorations([{ id: 'existing', type: 'chair', x: 1, y: 2 }])
  scene.setDecorEditMode(true); scene.selectDecoration('existing')
  scene.testDocument.activeElement = { tagName: 'TEXTAREA' }
  scene.handleDecorationDeleteKey()
  assert.equal(scene.decorations.size, 1)
  scene.testDocument.activeElement = null
  scene.setDecorEditMode(false); scene.handleDecorationDeleteKey()
  assert.equal(scene.decorations.size, 1)
  scene.setDecorEditMode(true); scene.selectDecoration('existing')
  let prevented = false
  scene.handleDecorationDeleteKey({ preventDefault() { prevented = true } })
  assert.equal(scene.decorations.size, 0); assert.equal(prevented, true)
})
test('appearance replaces existing outfit, resets empty state, and never changes position', () => {
  const scene = sceneFixture()
  scene.updateOtherPlayer('2', 350, 450, 'down', 'A', [{ type: 'HEAD', url: '/old.png' }], layers, { HEAD: { x: 1, y: 2 } }, 'Old')
  const other = scene.otherPlayers.get('2')
  scene.updateOtherPlayer('2', null, null, 'down', 'A', [], null, null, 'New')
  scene.setOtherPlayerAppearance('2', [{ type: 'BODY', url: '/new.png' }], [...layers].reverse(), {})
  assert.equal(other.parts[0].type, 'BODY'); assert.equal(other.layers[0], 'ACCESSORY')
  scene.setOtherPlayerAppearance('2', [], [], null)
  assert.equal(other.parts.length, 0); assert.equal(Object.keys(other.pivots).length, 0)
  assert.deepEqual(Array.from(other.layers), layers)
  assert.equal(other.x, 350); assert.equal(other.y, 450); assert.equal(other.moves.length, 0)
  assert.equal(other.guildName, 'New')
  const calls = other.outfits.length
  scene.updateOtherPlayer('2', 351, 452, 'left', 'A', [{ type: 'HEAD', url: '/stale.png' }])
  assert.equal(other.outfits.length, calls); assert.equal(other.parts.length, 0)
})
function rigFixture(avatarGender = 'female') {
  const sandbox = { console, Phaser: { BlendModes: { ADD: 'ADD' } } }
  const source = read('game/CharacterRig.js').replace(/^(?:import|export \{).*$/gm, '').replace('export default class CharacterRig', 'class CharacterRig').replace(/^export /gm, '')
  const dependencies = ['game/rigSpec.js', 'game/baseAppearance.js', 'game/rigAppearance.js']
    .map(file => read(file).replace(/^export /gm, '')).join('\n')
  vm.runInNewContext(dependencies + '\n' + source + '\nthis.Rig = CharacterRig; this.parseRig = parseRigPivots; this.spec = RIG_SPEC; this.baseParts = baseAppearanceParts', sandbox)
  const callbacks = [], requested = [], requestedUrls = [], textures = new Set(['speak_glow'])
  // Execute the real constructor and animation against the real rigSpec. Only
  // Phaser rendering/loading is stubbed; this fixture does not assess PNG pixels.
  const scene = { textures: { exists: key => textures.has(key), get: () => ({ getSourceImage: () => ({ width: 360, height: 480 }) }) },
    load: { image: (key, url) => { requested.push(key); requestedUrls.push(url) }, once: (_event, fn) => callbacks.push(fn), start() {} },
    add: {
      container: (x, y) => ({ x, y, scaleX: 1, scaleY: 1, children: [],
        add(child) { this.children.push(child); return this }, setScale(scale) { this.scaleX = this.scaleY = scale; return this },
        setPosition(x, y) { this.x = x; this.y = y; return this }, setDepth() { return this }, destroy() {} }),
      image: (x, y, texture) => ({ x, y, texture, visible: true, rotation: 0,
        setVisible(v) { this.visible = v; return this }, setTexture(v) { this.texture = v; return this },
        setBlendMode() { return this }, setDisplaySize() { return this }, setAlpha(v) { this.alpha = v; return this },
        setOrigin(x, y = x) { this.origin = [x, y]; return this }, setPosition(x, y) { this.x = x; this.y = y; return this } })
    } }
  const rig = new sandbox.Rig(scene, 10, 20, { avatarGender })
  rig.updateLOD = () => {}
  const complete = () => { requested.forEach(key => textures.add(key)); callbacks.splice(0).forEach(fn => fn()) }
  return { rig, complete, parseRig: sandbox.parseRig, spec: sandbox.spec, requestedUrls, preload: () => sandbox.Rig.preload(scene), baseParts: sandbox.baseParts }
}
test('empty outfit invalidates a pending texture load and restores base parts', () => {
  const { rig, complete } = rigFixture()
  rig.applyParts([{ type: 'HEAD', url: '/old.png' }])
  rig.applyParts([]); complete()
  assert.equal(rig.images.head.texture, 'base_head')
  assert.equal(rig.images.accessory.visible, false)
})
test('latest delayed outfit wins, removed slots reset, custom base pivots persist', () => {
  const { rig, complete } = rigFixture()
  rig.setPivots({ HEAD: { x: 100, y: 150 } })
  rig.applyParts([{ type: 'HEAD', url: '/old.png' }])
  rig.applyParts([{ type: 'BODY', url: '/new.png' }]); complete()
  assert.equal(rig.images.head.texture, 'base_head')
  assert.equal(rig.images.body.texture, 'cp__new_png')
  assert.deepEqual(Array.from(rig.images.head.origin), [100 / 360, 150 / 480])
})
test('joined appearance event clears parts, layer and pivot caches without leaving user', () => {
  const source = read('views/PlazaView.vue')
  const start = source.indexOf('  userJoinSub = socketStore.subscribe(')
  const end = source.indexOf('\n  )', start) + '\n  )'.length
  const calls = [], oldParts = [{ type: 'HEAD', url: '/old.png' }]
  const sandbox = { userGenders: new Map(), id: '1', userJoinSub: null, userStore: { user: { id: 1 } },
    onlineUsers: { value: new Map([['2', 'A']]) }, userParts: { value: new Map([['2', oldParts]]) },
    userLayers: { value: new Map([['2', ['HEAD']]]) }, userRigs: { value: new Map([['2', { HEAD: { x: 1, y: 2 } }]]) },
    parseRigPivots: rigFixture().parseRig,
    phaserRef: { value: { updateOtherPlayer: (...args) => calls.push(['position', ...args]), setOtherPlayerAppearance: (...args) => calls.push(['appearance', ...args]) } },
    socketStore: { subscribe: (_destination, callback) => { sandbox.receive = callback; return {} } },
  }
  vm.runInNewContext(source.slice(start, end), sandbox)
  sandbox.receive({ body: JSON.stringify({ type: 'joined', userId: '2', nickname: 'A', parts: [], layerOrder: null, rigPivots: null }) })
  assert.equal(sandbox.userParts.value.get('2').length, 0)
  assert.equal(sandbox.userLayers.value.get('2').length, 0)
  assert.equal(Object.keys(sandbox.userRigs.value.get('2')).length, 0)
  assert.equal(calls[0][2], null); assert.equal(calls[0][3], null)
  assert.equal(calls[1][0], 'appearance'); assert.equal(calls[1][2].length, 0)
  assert.equal(sandbox.onlineUsers.value.has('2'), true)
})
test('late furniture save response cannot replace a different plaza layout', async () => {
  const source = read('views/PlazaView.vue')
  const start = source.indexOf('async function saveDecor()')
  const end = source.indexOf('\n}', start) + 2
  let finish
  const sandbox = { savingDecor: { value: false }, canDecorate: { value: true }, decorNotice: { value: '' }, decorSelected: { value: true },
    disposed: false, plazaId: 'A', roomStore: { currentPlaza: { id: 'A', decorations: [] } },
    phaserRef: { value: { getDecorations: () => [{ id: 'd1' }], setDecorEditMode() {}, loadDecorations() { throw new Error('stale scene update') } } },
    api: { put: () => new Promise(resolve => { finish = resolve }) },
  }
  vm.runInNewContext(source.slice(start, end) + '\nthis.save = saveDecor', sandbox)
  const pending = sandbox.save()
  const nextDecorations = [{ id: 'belongs-to-B' }]
  sandbox.roomStore.currentPlaza = { id: 'B', decorations: nextDecorations }
  finish({ data: { data: [{ id: 'saved-for-A' }] } }); await pending
  assert.equal(sandbox.roomStore.currentPlaza.decorations, nextDecorations)
  assert.equal(sandbox.decorNotice.value, '')
  assert.equal(sandbox.savingDecor.value, false)
})

test('legacy male identity still uses the common base after removing custom parts and late loads', () => {
  const { rig, complete } = rigFixture()
  rig.applyParts([{ type: 'HEAD', url: '/old-female-custom.png' }])
  rig.setBaseGender('male'); rig.applyParts([]); complete()
  assert.equal(rig.images.head.texture, 'base_head')
  assert.equal(rig.images.body.texture, 'base_body')
  assert.equal(rig.images.left_leg.texture, 'base_left_leg')
  rig.setBaseGender('female'); rig.applyParts([])
  assert.equal(rig.images.head.texture, 'base_head')
})
test('canonical male appearance propagates separately from custom parts and position', () => {
  const scene = sceneFixture()
  scene.updateOtherPlayer('2', 10, 20, 'down', 'M', [], null, null, null, 'male')
  const other = scene.otherPlayers.get('2')
  assert.equal(other.gender, 'male')
  scene.updateOtherPlayer('2', 11, 21, 'left', 'M', [])
  assert.equal(other.gender, 'male')
  scene.setOtherPlayerAppearance('2', [], null, null, 'female')
  assert.equal(other.gender, 'female')
})

function assertPivot(rig, slot, x, y) {
  assert.deepEqual(rig.images[slot].origin, [x / 360, y / 480])
  assert.equal(rig.basePos[slot].x, x - 180)
  assert.equal(rig.basePos[slot].y, y - 240)
}

test('common rig ignores legacy gender transitions and preserves part > user > default pivot priority', () => {
  const { rig, complete, spec } = rigFixture('male')
  assertPivot(rig, 'left_leg', 148, 309)
  assertPivot(rig, 'right_leg', 210, 326)
  assert.equal(rig.images.left_leg.texture, 'base_left_leg')
  rig.setPivots({ LEG_L: { x: 170, y: 300 } })
  rig.applyParts([{ type: 'LEG_R', url: '/custom-leg.png', pivotX: 222, pivotY: 333 }]); complete()
  assertPivot(rig, 'left_leg', 170, 300)
  assertPivot(rig, 'right_leg', 222, 333)
  rig.setPivots({ LEG_L: { x: 171, y: 301 }, LEG_R: { x: 199, y: 299 } })
  assertPivot(rig, 'right_leg', 222, 333)
  rig.setBaseGender('female')
  assert.equal(rig.images.head.texture, 'base_head')
  assert.equal(rig.images.right_leg.texture, 'cp__custom_leg_png')
  assertPivot(rig, 'left_leg', 171, 301)
  assertPivot(rig, 'right_leg', 222, 333)
  rig.resetParts()
  assert.equal(rig.images.right_leg.texture, 'base_right_leg')
  assertPivot(rig, 'right_leg', 199, 299)
  rig.setPivots({})
  assertPivot(rig, 'left_leg', 148, 309)
  assertPivot(rig, 'right_leg', 210, 326)
  rig.setBaseGender('male')
  assertPivot(rig, 'left_leg', 148, 309)
  assertPivot(rig, 'right_leg', 210, 326)
  rig.applyParts([{ type: 'LEG_L', url: '/no-pivot.png' }]); complete()
  assertPivot(rig, 'left_leg', 148, 309)
  rig.setBaseGender('female')
  assert.equal(rig.images.left_leg.texture, 'cp__no_pivot_png')
  assertPivot(rig, 'left_leg', 148, 309)
  // Legacy identity values must never rewrite common calibration.
  assert.equal(spec.parts.left_leg.pivot.x, 148); assert.equal(spec.parts.left_leg.pivot.y, 309)
  assert.equal(spec.parts.right_leg.pivot.x, 210); assert.equal(spec.parts.right_leg.pivot.y, 326)
  const female = rigFixture().rig
  assertPivot(female, 'left_leg', 148, 309); assertPivot(female, 'right_leg', 210, 326)
})

test('actual idle frames use original common amplitudes for every legacy identity and keep legs stationary', () => {
  for (const [gender, armLimit, headLimit, bobLimit] of [['male', 3, 2.5, 2.5], ['female', 3, 2.5, 2.5]]) {
    const { rig } = rigFixture(gender)
    const peaks = { arm: 0, head: 0, bob: 0 }
    for (let frame = 0; frame < 600; frame++) {
      rig.update(16, false)
      const arm = Math.abs(rig.images.left_arm.rotation * 180 / Math.PI)
      const head = Math.abs(rig.images.head.rotation * 180 / Math.PI)
      const bob = Math.abs(rig.images.body.y - rig.basePos.body.y)
      peaks.arm = Math.max(peaks.arm, arm); peaks.head = Math.max(peaks.head, head); peaks.bob = Math.max(peaks.bob, bob)
      assert.ok(arm <= armLimit + 1e-12); assert.ok(head <= headLimit + 1e-12); assert.ok(bob <= bobLimit + 1e-12)
      assert.equal(rig.images.accessory.rotation, rig.images.head.rotation)
      assert.equal(Math.abs(rig.images.left_leg.rotation), 0); assert.equal(Math.abs(rig.images.right_leg.rotation), 0)
      assert.equal(rig.images.left_leg.y, rig.basePos.left_leg.y)
      assert.equal(rig.images.right_leg.y, rig.basePos.right_leg.y)
    }
    assert.ok(peaks.arm > armLimit * 0.999); assert.ok(peaks.head > headLimit * 0.999); assert.ok(peaks.bob > bobLimit * 0.999)
  }
})

test('actual walk frames retain equal swings and settle both legs after movement stops', () => {
  const male = rigFixture('male').rig, female = rigFixture().rig
  // A 120ms transition reaches full walk; sample its exact quarter-wave peak.
  for (const rig of [male, female]) {
    rig.update(120, true)
    rig.update(Math.PI / 2 / 7 * 1000 - 120, true)
    assert.ok(Math.abs(rig.images.left_arm.rotation * 180 / Math.PI - 24) < 1e-10)
    assert.ok(Math.abs(rig.images.left_leg.rotation * 180 / Math.PI + 16) < 1e-10)
    assert.ok(Math.abs(rig.images.right_leg.rotation * 180 / Math.PI - 16) < 1e-10)
    assert.ok(Math.abs(rig.images.head.rotation * 180 / Math.PI - 1.2) < 1e-10)
    assert.ok(Math.abs(rig.images.body.y - rig.basePos.body.y + 7) < 1e-10)
    for (let frame = 0; frame < 180; frame++) rig.update(16, false)
    assert.ok(Math.abs(rig.images.left_leg.rotation) < 1e-10)
    assert.ok(Math.abs(rig.images.right_leg.rotation) < 1e-10)
    assert.equal(rig.images.left_leg.y, rig.basePos.left_leg.y)
    assert.equal(rig.images.right_leg.y, rig.basePos.right_leg.y)
  }
})

test('actual local and remote player updates flip rightward male rigs without changing vertical scale', () => {
  const { rig } = rigFixture('male')
  const sandbox = { console }
  for (const name of ['Player', 'OtherPlayer']) {
    vm.runInNewContext(read(`game/${name}.js`).replace(/^import .*$/gm, '').replace(`export default class ${name}`, `class ${name}`) + `\nthis.${name} = ${name}`, sandbox)
  }
  const player = Object.create(sandbox.Player.prototype)
  Object.assign(player, { rig, speed: 180, direction: 'left', sprite: { x: 0, y: 0, body: { setVelocity(x, y) { this.velocity = [x, y] } } } })
  const keys = () => Object.fromEntries(['left', 'right', 'up', 'down'].map(key => [key, { isDown: false }]))
  const cursors = keys(), wasd = keys()
  cursors.right.isDown = true; player.update(cursors, wasd)
  assert.equal(rig.container.scaleX, -0.12); assert.equal(rig.container.scaleY, 0.12)
  assert.equal(player.sprite.body.velocity[0], 180)
  cursors.right.isDown = false; cursors.up.isDown = true; player.update(cursors, wasd)
  assert.equal(rig.container.scaleX, -0.12)
  cursors.up.isDown = false; cursors.left.isDown = true; player.update(cursors, wasd)
  assert.equal(rig.container.scaleX, 0.12)
  const other = Object.create(sandbox.OtherPlayer.prototype)
  Object.assign(other, { rig, direction: 'right', lastMoveAt: 1, scene: { time: { now: 2 } }, _syncDistanceFade() {} })
  other.update(16)
  assert.equal(rig.container.scaleX, -0.12); assert.equal(rig.container.scaleY, 0.12)
  assert.ok(rig.moveAmount > 0)
})

test('common preload and stale male fallback packets never load retired assets while custom parts survive', () => {
  const { rig, complete, preload, requestedUrls, baseParts } = rigFixture('male')
  preload()
  assert.equal(requestedUrls.length, 6)
  assert.ok(requestedUrls.every(url => url.startsWith('/character/base/')))
  assert.ok(baseParts('male').every(part => part.url.startsWith('/character/base/')))
  rig.setPivots({ LEG_L: { x: 170, y: 300 } })
  rig.applyParts([
    { type: 'HEAD', url: '/character/male/head-v2.png' },
    { type: 'BODY', url: '/character/male/body-v3.png' },
    { type: 'ARM_L', url: '/character/male/left_arm.png' },
    { type: 'ARM_R', url: '/character/male/right_arm.png' },
    { type: 'LEG_L', url: '/character/male/left_leg-v2.png' },
    { type: 'LEG_R', url: '/character/male/right_leg-v2.png' },
    { type: 'HEAD', url: '/uploads/my-custom-male-hat.png', pivotX: 150, pivotY: 210 },
  ])
  complete()
  assert.equal(requestedUrls.some(url => url.startsWith('/character/male/')), false)
  assert.equal(rig.images.head.texture, 'cp__uploads_my_custom_male_hat_png')
  assertPivot(rig, 'head', 150, 210)
  assertPivot(rig, 'left_leg', 170, 300)
  assert.equal(rig.images.body.texture, 'base_body')
  assert.equal(rig.images.right_leg.texture, 'base_right_leg')
})
