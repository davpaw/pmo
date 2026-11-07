import test from 'node:test'
import assert from 'node:assert/strict'
import { createEvent } from '../../../src/contracts/event.js'
import { createEventLog, createMemoryStorage, EVENT_LOG_KEY } from './event-backbone.js'

// Literal, reviewed module instances keep browser globals and channels isolated.
const modules = [
  () => import('./event-backbone.js?retention=1'),
  () => import('./event-backbone.js?retention=2'),
  () => import('./event-backbone.js?retention=3'),
  () => import('./event-backbone.js?retention=4'),
  () => import('./event-backbone.js?retention=5'),
  () => import('./event-backbone.js?retention=6'),
  () => import('./event-backbone.js?retention=7'),
  () => import('./event-backbone.js?retention=8'),
  () => import('./event-backbone.js?retention=9'),
  () => import('./event-backbone.js?retention=10'),
  () => import('./event-backbone.js?retention=11'),
  () => import('./event-backbone.js?retention=12'),
  () => import('./event-backbone.js?retention=13'),
  () => import('./event-backbone.js?retention=14'),
  () => import('./event-backbone.js?retention=15'),
  () => import('./event-backbone.js?retention=16'),
]
const fresh = () => modules.shift()()
const preserveGlobals = (t) => {
  const original = { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage, BroadcastChannel: globalThis.BroadcastChannel }
  t.after(() => { for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value } })
}
test('stored entries are read in seq order and the next append uses the maximum sequence', () => {
  const storage = createMemoryStorage()
  const events = [1, 2, 3].map((n) => createEvent({ type: `order.item`, payload: { n } }))
  storage.setItem(EVENT_LOG_KEY, JSON.stringify([{ seq: 3, event: events[2] }, { seq: 1, event: events[0] }, { seq: 2, event: events[1] }]))
  const log = createEventLog({ storage })
  assert.deepEqual(log.all().map((e) => e.payload.n), [1, 2, 3])
  assert.equal(log.append(createEvent({ type: 'order.next' })).seq, 4)
})
test('browser persistence is bounded, full page history is retained and reload continues the sequence', async (t) => {
  preserveGlobals(t)
  globalThis.localStorage = createMemoryStorage()
  globalThis.sessionStorage = createMemoryStorage()
  const { createEventLog } = await fresh()
  const log = createEventLog()
  for (let n = 0; n < 1100; n++) log.append(createEvent({ type: 'bulk.entry', payload: { n } }))
  assert.equal(log.count(), 1100)
  const persisted = JSON.parse(globalThis.localStorage.getItem(EVENT_LOG_KEY))
  assert.ok(persisted.length <= 1000)
  assert.ok(globalThis.localStorage.getItem(EVENT_LOG_KEY).length * 2 <= 256 * 1024)
  const reloaded = (await fresh()).createEventLog()
  assert.ok(reloaded.count() < log.count())
  assert.equal(reloaded.all().at(-1).payload.n, 1099)
  assert.equal(reloaded.append(createEvent({ type: 'bulk.next' })).seq, 1101)
})
test('quota exhaustion shrinks the persisted tail without losing the new event on reload', async (t) => {
  preserveGlobals(t)
  const store = createMemoryStorage()
  let quota = Infinity
  globalThis.localStorage = { getItem: store.getItem, setItem: (key, value) => { if (value.length > quota) throw Error('quota'); store.setItem(key, value) } }
  delete globalThis.sessionStorage
  const log = (await fresh()).createEventLog()
  for (let n = 0; n < 8; n++) log.append(createEvent({ type: 'quota.entry', payload: { n } }))
  quota = store.getItem(EVENT_LOG_KEY).length
  const newest = log.append(createEvent({ type: 'quota.newest' }))
  assert.equal(log.count(), 9)
  const reloaded = (await fresh()).createEventLog()
  assert.equal(reloaded.all().at(-1).id, newest.event.id)
  assert.equal(reloaded.append(createEvent({ type: 'quota.after_reload' })).seq, 10)
})
test('a completely full localStorage falls back to session storage across a reload', async (t) => {
  preserveGlobals(t)
  const local = createMemoryStorage()
  globalThis.localStorage = local
  globalThis.sessionStorage = createMemoryStorage()
  const log = (await fresh()).createEventLog()
  const first = log.append(createEvent({ type: 'quota.before' }))
  globalThis.localStorage.setItem = () => { throw Error('full') }
  const second = log.append(createEvent({ type: 'quota.after' }))
  const reloaded = (await fresh()).createEventLog()
  assert.deepEqual(reloaded.all().map((e) => e.id), [first.event.id, second.event.id])
  assert.equal(reloaded.append(createEvent({ type: 'quota.next' })).seq, 3)
})
test('custom/server stores remain uncapped and returned events cannot mutate stored facts', () => {
  const log = createEventLog({ storage: createMemoryStorage() })
  for (let n = 0; n < 1100; n++) log.append(createEvent({ type: 'server.entry', payload: { n } }))
  const entries = log.all()
  entries[0].payload.n = -1
  assert.equal(log.count(), 1100)
  assert.equal(log.all()[0].payload.n, 0)
})
test('cross-tab callbacks drain out-of-order delivery by seq and ignore duplicate messages', async (t) => {
  preserveGlobals(t)
  let receive
  let sent
  globalThis.BroadcastChannel = class {
    addEventListener(type, fn) { receive = fn }
    postMessage(value) { sent = value }
  }
  const module = await fresh()
  const backbone = module.createEventBackbone({ log: module.createEventLog({ storage: createMemoryStorage() }), crossTab: true })
  const events = [1, 2, 3].map((n) => createEvent({ type: 'remote.entry', payload: { n } }))
  const heard = []
  backbone.subscribe('*', (event) => { heard.push(event.payload.n); assert.ok(backbone.events().some((e) => e.id === event.id)) })
  for (const seq of [3, 1, 2, 3]) receive({ data: { type: 'demo-event', seq, event: events[seq - 1] } })
  assert.deepEqual(heard, [1, 2, 3])
  assert.deepEqual(backbone.events().map((e) => e.payload.n), [1, 2, 3])
  const next = backbone.publish(createEvent({ type: 'remote.entry', payload: { n: 4 } }))
  assert.equal(next.seq, 4)
  assert.equal(sent.seq, 4)
  assert.deepEqual(heard, [1, 2, 3, 4])
})

test('a sleeping tab reports an evicted prefix before delivering the retained tail and its own writes', async (t) => {
  preserveGlobals(t)
  let receive
  globalThis.BroadcastChannel = class {
    addEventListener(type, fn) { receive = fn }
    postMessage() {}
  }
  const module = await fresh()
  const storage = createMemoryStorage()
  const backbone = module.createEventBackbone({ log: module.createEventLog({ storage }), crossTab: true })
  const events = [1, 2, 3, 4, 5].map((n) => createEvent({ type: 'remote.entry', payload: { n } }))
  const heard = []
  const notices = []
  backbone.subscribeRecovery((notice) => { notices.push(notice); heard.push('gap') })
  backbone.subscribe('*', (event) => heard.push(event.payload.n))
  receive({ data: { type: 'demo-event', seq: 1, event: events[0] } })
  storage.setItem(EVENT_LOG_KEY, JSON.stringify([{ seq: 4, event: events[3] }, { seq: 5, event: events[4] }]))
  receive({ data: { type: 'demo-event', seq: 5, event: events[4] } })
  assert.deepEqual(heard, [1, 'gap', 4, 5])
  assert.deepEqual(notices[0].missing, { from: 2, to: 3 })
  assert.equal(notices[0].completeHistory, false)
  assert.equal(notices[0].requiresRebuild, true)
  assert.deepEqual(notices[0].events.map((event) => event.payload.n), [1, 4, 5])
  for (const seq of [2, 3, 4, 5]) receive({ data: { type: 'demo-event', seq, event: events[seq - 1] } })
  const own = backbone.publish(createEvent({ type: 'remote.entry', payload: { n: 6 } }))
  assert.equal(own.seq, 6)
  assert.deepEqual(heard, [1, 'gap', 4, 5, 6])
  assert.deepEqual(backbone.events().map((event) => event.payload.n), [1, 4, 5, 6])
  assert.equal(backbone.deliveryStatus().completeHistory, false)
  assert.equal(notices.length, 1)
})

test('an own write also detects a compacted tail, and reentrant listeners cannot reorder delivery', async (t) => {
  const module = await fresh()
  const storage = createMemoryStorage()
  const backbone = module.createEventBackbone({ log: module.createEventLog({ storage }) })
  const heard = []
  backbone.subscribeRecovery(() => { throw Error('isolated recovery listener') })
  backbone.subscribeRecovery(() => { backbone.publish(createEvent({ type: 'order.item', payload: { n: 5 } })) })
  backbone.subscribe('*', (event) => {
    heard.push(event.payload.n)
    if (event.payload.n === 3) backbone.publish(createEvent({ type: 'order.item', payload: { n: 6 } }))
  })
  storage.setItem(EVENT_LOG_KEY, JSON.stringify([3, 4].map((seq) => ({ seq, event: createEvent({ type: 'order.item', payload: { n: seq } }) }))))
  backbone.publish(createEvent({ type: 'order.item', payload: { n: 7 } }))
  assert.deepEqual(heard, [3, 4, 5, 6, 7])
  assert.equal(backbone.deliveryStatus().cursor, 7)
})

test('malformed or noncontiguous persisted history never proves a prefix was evicted', async (t) => {
  preserveGlobals(t)
  let receive
  globalThis.BroadcastChannel = class { addEventListener(type, fn) { receive = fn }; postMessage() {} }
  const module = await fresh()
  const event = createEvent({ type: 'order.item' })
  for (const raw of ['{', 'null', JSON.stringify([null, { seq: 3, event }]), JSON.stringify([{ seq: 3, event }, { seq: 5, event: createEvent({ type: 'order.item' }) }]), JSON.stringify([{ seq: 3, event }, { seq: 3, event: createEvent({ type: 'order.item' }) }])]) {
    const storage = createMemoryStorage()
    const backbone = module.createEventBackbone({ log: module.createEventLog({ storage }), crossTab: true })
    let notices = 0
    const heard = []
    backbone.subscribeRecovery(() => notices++)
    backbone.subscribe('*', (event) => heard.push(event.id))
    storage.setItem(EVENT_LOG_KEY, raw)
    receive({ data: { type: 'demo-event', seq: 3, event } })
    assert.equal(notices, 0)
    assert.deepEqual(heard, [])
    assert.equal(backbone.deliveryStatus().cursor, 0)
  }
})

test('real bounded browser tails recover a suspended tab and support explicit partial projection rebuilds', async (t) => {
  preserveGlobals(t)
  globalThis.localStorage = createMemoryStorage()
  delete globalThis.sessionStorage
  const receivers = []
  globalThis.BroadcastChannel = class {
    addEventListener(type, fn) { receivers.push(fn) }
    postMessage() {} // suspended delivery
  }
  const sleeping = (await fresh()).createEventBackbone({ crossTab: true })
  const writer = (await fresh()).createEventBackbone({ crossTab: true })
  const heard = []
  let projection = []
  let incomplete = false
  const disconnect = sleeping.subscribeRecovery((notice) => {
    incomplete = !notice.completeHistory
    projection = notice.events.map((event) => event.id)
    notice.events.length = 0 // detached from both the log and other listeners
  })
  sleeping.subscribe('*', (event) => {
    heard.push(event.id)
    if (!projection.includes(event.id)) projection.push(event.id)
  })
  for (let n = 0; n < 8; n++) writer.publish(createEvent({ type: 'bulk.entry', payload: { n, padding: 'x'.repeat(20000) } }))
  const tail = JSON.parse(globalThis.localStorage.getItem(EVENT_LOG_KEY))
  assert.ok(tail[0].seq > 1)
  const newest = tail.at(-1)
  receivers[0]({ data: { type: 'demo-event', ...newest } })
  assert.equal(incomplete, true)
  assert.deepEqual(heard, tail.map((entry) => entry.event.id))
  assert.deepEqual(projection, heard)
  sleeping.publish(createEvent({ type: 'bulk.next' }))
  assert.deepEqual(projection, sleeping.events().map((event) => event.id))
  let lateNotice
  sleeping.subscribeRecovery((notice) => { lateNotice = notice })
  assert.equal(lateNotice.cursor, 9)
  assert.deepEqual(lateNotice.events.map((event) => event.id), projection)
  disconnect()
})

test('concurrent events sharing a sequence are delivered once each even after the cursor advances', async (t) => {
  preserveGlobals(t)
  let receive
  globalThis.BroadcastChannel = class { addEventListener(type, fn) { receive = fn }; postMessage() {} }
  const module = await fresh()
  const backbone = module.createEventBackbone({ log: module.createEventLog({ storage: createMemoryStorage() }), crossTab: true })
  const a = createEvent({ type: 'order.item' })
  const b = createEvent({ type: 'order.item' })
  const heard = []
  backbone.subscribe('*', (event) => heard.push(event.id))
  backbone.publish(a)
  for (let n = 0; n < 2; n++) receive({ data: { type: 'demo-event', seq: 1, event: b } })
  receive({ data: { type: 'demo-event', seq: 2, event: { ...b, id: 'malformed', entityRefs: {} } } })
  assert.deepEqual(heard, [a.id, b.id])
  assert.equal(backbone.count(), 2)
  assert.equal(backbone.deliveryStatus().completeHistory, true)
})

test('own writes during a temporary broadcast gap do not manufacture eviction evidence', async (t) => {
  preserveGlobals(t)
  let receive
  globalThis.BroadcastChannel = class { addEventListener(type, fn) { receive = fn }; postMessage() {} }
  const module = await fresh()
  const backbone = module.createEventBackbone({ log: module.createEventLog({ storage: createMemoryStorage() }), crossTab: true })
  const heard = []
  let recoveries = 0
  backbone.subscribe('*', (event) => heard.push(event.payload.n))
  backbone.subscribeRecovery(() => recoveries++)
  receive({ data: { type: 'demo-event', seq: 3, event: createEvent({ type: 'order.item', payload: { n: 3 } }) } })
  backbone.publish(createEvent({ type: 'order.item', payload: { n: 4 } }))
  backbone.publish(createEvent({ type: 'order.item', payload: { n: 5 } }))
  assert.deepEqual(heard, [])
  assert.equal(recoveries, 0)
  for (const n of [2, 1]) receive({ data: { type: 'demo-event', seq: n, event: createEvent({ type: 'order.item', payload: { n } }) } })
  assert.deepEqual(heard, [1, 2, 3, 4, 5])
  assert.equal(recoveries, 0)
})
