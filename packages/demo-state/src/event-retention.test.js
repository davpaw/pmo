import test from 'node:test'
import assert from 'node:assert/strict'
import { createEvent } from '../../../src/contracts/event.js'
import { createEventLog, createMemoryStorage, EVENT_LOG_KEY } from './event-backbone.js'

const fresh = () => import(`./event-backbone.js?retention=${crypto.randomUUID()}`)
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
