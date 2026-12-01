const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { ref } = require('vue')

function makeStore(api) {
  const source = fs.readFileSync(path.join(__dirname, '../src/stores/characterStore.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace('export const useCharacterStore', 'const useCharacterStore')
  const sandbox = { ref, api, Set, JSON, FormData, defineStore: (_id, setup) => setup,
    DEFAULT_LAYER_ORDER: ['ARM_L', 'LEG_R', 'LEG_L', 'BODY', 'ARM_R', 'HEAD', 'ACCESSORY'],
    parseRigPivots: () => ({}), serializeRigPivots: () => null }
  vm.runInNewContext(source + '\nthis.store = useCharacterStore()', sandbox)
  return sandbox.store
}
test('inventory ID normalization and own/free/purchased equip eligibility', async () => {
  const store = makeStore({ get: async () => ({ data: [{ part: { id: 3 } }] }) })
  await store.fetchInventory()
  assert.equal(store.canEquip({ id: 3, price: 30, creatorId: 9 }, 1), true)
  assert.equal(store.canEquip({ id: 4, price: 0, creatorId: 9, isPublic: true }, 1), true)
  assert.equal(store.canEquip({ id: 4, price: 0, creatorId: 9, isPublic: false }, 1), false)
  assert.equal(store.canEquip({ id: 5, price: 30, creatorId: 1 }, 1), true)
  assert.equal(store.canEquip({ id: 6, price: 30, creatorId: 9 }, 1), false)
})
test('preview changes revert without changing saved appearance version', async () => {
  const store = makeStore({ get: async () => ({ data: { headPartId: 1 } }) })
  await store.fetchPreset()
  store.preset.value.headPartId = 2
  store.discardDraft()
  assert.equal(store.preset.value.headPartId, 1)
  assert.equal(store.savedVersion.value, 0)
})
test('failed save preserves previous persisted appearance', async () => {
  const store = makeStore({ get: async () => ({ data: { headPartId: 1 } }), put: async () => { throw new Error('offline') } })
  await store.fetchPreset(); store.preset.value.headPartId = 2
  await assert.rejects(store.savePreset(store.preset.value), /offline/)
  store.discardDraft()
  assert.equal(store.preset.value.headPartId, 1)
  assert.equal(store.savedVersion.value, 0)
})
test('saved draft tracks submitted appearance, not edits made during request', async () => {
  let finish
  const store = makeStore({ get: async () => ({ data: { headPartId: 1 } }), put: () => new Promise(resolve => { finish = resolve }) })
  await store.fetchPreset(); store.preset.value.headPartId = 2
  const pending = store.savePreset(store.preset.value)
  store.preset.value.headPartId = 3
  assert.equal(store.getSavedAppearance().preset.headPartId, 1)
  finish({ data: {} }); await pending
  assert.equal(store.savedVersion.value, 1)
  const snapshot = store.getSavedAppearance()
  assert.equal(snapshot.preset.headPartId, 2)
  snapshot.preset.headPartId = 99
  assert.equal(store.getSavedAppearance().preset.headPartId, 2)
  store.discardDraft()
  assert.equal(store.preset.value.headPartId, 2)
})
test('null preset clears previous account appearance', async () => {
  let data = { headPartId: 1 }
  const store = makeStore({ get: async () => ({ data }) })
  await store.fetchPreset(); data = null; await store.fetchPreset()
  assert.equal(store.preset.value.headPartId, null)
  assert.equal(store.getSavedAppearance().preset.headPartId, null)
})
test('private wardrobe and market lists stay separate; upload never populates market', async () => {
  const privatePart = { id: 10, name: '내 머리', partType: 'HEAD', price: 0, creatorId: 1, isPublic: false }
  const publicPart = { id: 11, name: '공개 모자', partType: 'HEAD', price: 10, creatorId: 2, isPublic: true }
  const requests = []
  const store = makeStore({
    get: async url => { requests.push(url); return { data: url === '/api/character/parts' ? [privatePart, publicPart] : [privatePart, publicPart] } },
    post: async url => ({ data: url === '/api/uploads' ? { url: '/uploads/private.png' } : privatePart }),
  })
  await store.fetchParts()
  assert.equal(requests[0], '/api/character/parts')
  await store.fetchMarketParts()
  assert.deepEqual(Array.from(store.marketParts.value, p => p.id), [11])
  await store.uploadAndCreatePart(new Blob(['image']), '내 머리', 'HEAD')
  assert.equal(store.parts.value[0].isPublic, false)
  assert.deepEqual(Array.from(store.marketParts.value, p => p.id), [11])
})
test('explicit publication changes listing only, preserving own saved wardrobe appearance', async () => {
  const own = { id: 10, name: '내 머리', partType: 'HEAD', creatorId: 1, price: 0, isPublic: false }
  const store = makeStore({
    get: async url => ({ data: url === '/api/character/preset' ? { headPartId: 10 } : [own] }),
    put: async (_url, body) => ({ data: { ...own, isPublic: body.isPublic } }),
  })
  await store.fetchParts(); await store.fetchPreset()
  await store.setPublication(10, true)
  assert.equal(store.marketParts.value.length, 1)
  await store.setPublication(10, false)
  assert.equal(store.marketParts.value.length, 0)
  assert.equal(store.parts.value.length, 1)
  assert.equal(store.getSavedAppearance().preset.headPartId, 10)
  assert.equal(store.savedVersion.value, 0)
})
