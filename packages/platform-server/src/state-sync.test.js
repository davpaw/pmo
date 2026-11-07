import test from 'node:test'
import assert from 'node:assert/strict'

import { SYNC_META_KEY, createStateSync, getActiveStateSync, startStateSyncIfConfigured } from '@highered/demo-state'
import { MAX_STATE_VALUE_BYTES } from './state-store.js'
import { createHarness } from './test-harness.js'

const PREF = 'highered-student-portal-theme-v1'
const PREF_2 = 'highered-student-portal-branding-v1'
const HANDOFF = 'campus-life-messages-v1'
const SYSTEM_KEY = 'highered-audit-log-v1'
const SESSION_KEY = 'highered-workspace-studio-v2'
const BASE = 'http://platform.test'

const memory = () => {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }
}

/** A device: its own local storage, talking to the real API through a fetch stand-in. */
const device = (h, actor, options = {}) => {
  const local = memory()
  const session = memory()
  const requests = []
  let token = h.tokens[actor]
  let down = false
  const fetchImpl = async (url, init) => {
    if (down) throw new TypeError('network down')
    const target = new URL(url)
    requests.push(`${init.method} ${target.pathname}`)
    const response = await h.api.handle({
      method: init.method, path: target.pathname, headers: init.headers, body: init.body ? JSON.parse(init.body) : null, ip: 'device',
    })
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  }
  const sync = createStateSync({ baseUrl: BASE, getToken: () => token, fetchImpl, backends: { local, session }, ...options })
  return {
    local, session, sync, requests,
    setToken: (next) => { token = next },
    setDown: (value) => { down = value },
    run: () => sync.sync(),
  }
}

test('what one device saves, another gets; local-only keys are uploaded on the first sync', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  const b = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  a.local.setItem(HANDOFF, '[{"id":1}]')

  const first = await a.run()
  assert.equal(first.ok, true)
  assert.deepEqual(first.pushed.sort(), [HANDOFF, PREF].sort())

  const second = await b.run()
  assert.deepEqual(second.pulled.sort(), [HANDOFF, PREF].sort())
  assert.equal(b.local.getItem(PREF), '"dark"')
  assert.equal(b.local.getItem(HANDOFF), '[{"id":1}]')

  // Nothing changed: nothing is sent.
  a.requests.length = 0
  assert.deepEqual((await a.run()).pushed, [])
  assert.deepEqual(a.requests, ['GET /v1/platform/state'])
})

test('preferences: the newest write wins, and if both devices changed one, the local change is kept', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  const b = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  await a.run()
  await b.run()

  a.local.setItem(PREF, '"light"')
  await a.run()
  assert.deepEqual((await b.run()).pulled, [PREF])
  assert.equal(b.local.getItem(PREF), '"light"')

  // Both change before syncing: B syncs last, so B's choice stands everywhere.
  a.local.setItem(PREF, '"blue"')
  b.local.setItem(PREF, '"green"')
  await a.run()
  const merged = await b.run()
  assert.deepEqual(merged.pushed, [PREF])
  assert.deepEqual(merged.conflicts, [])
  assert.equal((await a.run()).pulled[0], PREF)
  assert.equal(a.local.getItem(PREF), '"green"')
})

test('hand-offs: in a conflict the server record wins and the local change is reported, not lost silently', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  const b = device(h, 'student-1')
  a.local.setItem(HANDOFF, '"start"')
  await a.run()
  await b.run()

  a.local.setItem(HANDOFF, '"from A"')
  b.local.setItem(HANDOFF, '"from B"')
  await a.run()
  const result = await b.run()
  assert.deepEqual(result.conflicts, [HANDOFF])
  assert.deepEqual(result.pushed, [])
  assert.equal(b.local.getItem(HANDOFF), '"from A"')
  assert.equal(h.api.audit.query({ type: 'state.handoff_saved' }).length, 2)
})

test('the first time a browser meets an account, what the server holds wins', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  await a.run()

  const fresh = device(h, 'student-1')
  fresh.local.setItem(PREF, '"default-on-this-browser"')
  fresh.local.setItem(PREF_2, '"only-here"')
  const result = await fresh.run()
  assert.deepEqual(result.conflicts, [PREF])
  assert.deepEqual(result.pushed, [PREF_2])
  assert.equal(fresh.local.getItem(PREF), '"dark"')
})

test('deleting a preference reaches other devices; deleting a hand-off is undone unless the server allows it', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  const b = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  a.local.setItem(HANDOFF, '"kept"')
  await a.run()
  await b.run()

  a.local.removeItem(PREF)
  a.local.removeItem(HANDOFF)
  const result = await a.run()
  assert.deepEqual(result.pushed, [PREF])
  assert.deepEqual(result.refused, [HANDOFF])
  assert.equal(a.local.getItem(HANDOFF), '"kept"')
  await b.run()
  assert.equal(b.local.getItem(PREF), null)
  assert.equal(b.local.getItem(HANDOFF), '"kept"')

  const demo = createHarness({ apiOptions: { allowHandoffDelete: true } })
  const c = device(demo, 'student-1')
  const d = device(demo, 'student-1')
  c.local.setItem(HANDOFF, '"kept"')
  await c.run()
  await d.run()
  c.local.removeItem(HANDOFF)
  assert.deepEqual((await c.run()).pushed, [HANDOFF])
  await d.run()
  assert.equal(d.local.getItem(HANDOFF), null)
})

test('only registered per-person keys are sent: system and session keys never leave the device', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  a.local.setItem(SYSTEM_KEY, '[{"secret":"audit"}]')
  a.session.setItem(SESSION_KEY, '"layout"')
  a.local.setItem(PREF, '"dark"')
  await a.run()
  assert.deepEqual(a.requests, ['GET /v1/platform/state', `PUT /v1/platform/state/${PREF}`])
  assert.ok(!JSON.stringify(h.api.state.list('student-1')).includes('secret'))
})

test('a different person signing in on the same browser does not inherit or upload the last person\'s state', async () => {
  const h = createHarness()
  const browser = device(h, 'student-1')
  browser.local.setItem(PREF, '"first person"')
  browser.local.setItem(HANDOFF, '"first person private"')
  await browser.run()

  browser.setToken(h.tokens['student-2'])
  const result = await browser.run()
  assert.equal(result.switchedPerson, true)
  assert.equal(browser.local.getItem(PREF), null)
  assert.equal(browser.local.getItem(HANDOFF), null)
  assert.deepEqual(h.api.state.list('student-2'), {})
  assert.equal(h.api.state.list('student-1')[HANDOFF].value, '"first person private"')
})

test('an unreachable server or a missing token is reported, nothing is lost, and the change is sent at the next sync', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  a.setDown(true)
  const down = await a.run()
  assert.equal(down.ok, false)
  assert.equal(down.code, 'UNREACHABLE')
  assert.equal(a.local.getItem(PREF), '"dark"')
  a.setDown(false)
  assert.deepEqual((await a.run()).pushed, [PREF])

  a.setToken('')
  a.requests.length = 0
  const signedOut = await a.run()
  assert.equal(signedOut.code, 'NO_TOKEN')
  assert.deepEqual(a.requests, [])

  a.setToken('not-a-real-token-but-long-enough-to-be-checked-0000')
  assert.equal((await a.run()).status, 401)
})

test('a value over the limit is skipped and not re-sent until it changes', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  a.local.setItem(PREF, 'x'.repeat(MAX_STATE_VALUE_BYTES + 1))
  const first = await a.run()
  assert.deepEqual(first.skipped, [PREF])
  a.requests.length = 0
  assert.deepEqual((await a.run()).skipped, [PREF])
  assert.deepEqual(a.requests, ['GET /v1/platform/state'])
  a.local.setItem(PREF, '"small"')
  assert.deepEqual((await a.run()).pushed, [PREF])
})

test('overlapping syncs are serialised and still report what the earlier pass applied', async () => {
  const h = createHarness()
  const a = device(h, 'student-1')
  const b = device(h, 'student-1')
  a.local.setItem(PREF, '"dark"')
  await a.run()
  const [first, second] = await Promise.all([b.run(), b.run()])
  assert.equal(first, second)
  assert.deepEqual(second.pulled, [PREF])
})

test('an account switch while GET is delayed never sends the first account local values with the second token', async () => {
  const h = createHarness()
  const local = memory()
  local.setItem(HANDOFF, '"Alice private"')
  let token = h.tokens['student-1']
  let release
  const entered = new Promise((resolve) => { release = resolve })
  let resume
  const gate = new Promise((resolve) => { resume = resolve })
  const requests = []
  const sync = createStateSync({ baseUrl: BASE, getToken: () => token, backends: { local }, fetchImpl: async (url, init) => {
    requests.push(init)
    const response = await h.api.handle({ method: init.method, path: new URL(url).pathname, headers: init.headers, body: init.body ? JSON.parse(init.body) : null, ip: 'race' })
    if (requests.length === 1) { release(); await gate }
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  } })
  const pending = sync.sync()
  await entered
  token = h.tokens['student-2']
  resume()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.equal(requests.length, 1, 'no stale PUT is issued')
  assert.equal(local.getItem(HANDOFF), null)
  assert.equal(local.getItem(SYNC_META_KEY), null)
  assert.deepEqual(h.api.state.list('student-2'), {})
  assert.equal((await sync.sync()).actorId, 'student-2')
  assert.deepEqual(h.api.state.list('student-2'), {})
})

test('a switch after PUT reaches the server cancels remaining writes and ignores the old response and queued retry', async () => {
  const h = createHarness()
  const local = memory()
  local.setItem(PREF, '"Alice theme"')
  local.setItem(HANDOFF, '"Alice private"')
  let token = h.tokens['student-1']
  let enter
  const entered = new Promise((resolve) => { enter = resolve })
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const requests = []
  const changes = []
  const sync = createStateSync({ baseUrl: BASE, getToken: () => token, backends: { local }, onRemoteChange: (...args) => changes.push(args), fetchImpl: async (url, init) => {
    requests.push(init)
    const response = await h.api.handle({ method: init.method, path: new URL(url).pathname, headers: init.headers, body: init.body ? JSON.parse(init.body) : null, ip: 'put-race' })
    if (init.method === 'PUT' && requests.length === 2) { enter(); await gate }
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  } })
  const alice = sync.sync()
  const queued = sync.sync()
  await entered
  token = h.tokens['student-2']
  const bob = sync.sync()
  assert.equal(requests[1].signal.aborted, true)
  release()
  assert.equal((await alice).code, 'SESSION_CHANGED')
  assert.equal((await queued).code, 'SESSION_CHANGED')
  assert.equal((await bob).actorId, 'student-2')
  assert.equal(requests.filter((row) => row.method === 'PUT').length, 1)
  assert.equal(h.api.state.list('student-1')[PREF].value, '"Alice theme"', 'a sent write can commit only to its original account')
  assert.deepEqual(h.api.state.list('student-2'), {})
  assert.equal(local.getItem(HANDOFF), null)
  assert.equal(JSON.parse(local.getItem(SYNC_META_KEY)).owner, 'student-2')
  assert.ok(changes.every(([, result]) => result.actorId === 'student-2'))
})

test('real same-person token renewal during GET preserves unsent changes for the next verified pass', async () => {
  const h = createHarness()
  const local = memory()
  local.setItem(HANDOFF, '"Alice unsent private"')
  let token = h.tokens['student-1']
  let enter
  const entered = new Promise((resolve) => { enter = resolve })
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let first = true
  const sync = createStateSync({ baseUrl: BASE, getToken: () => token, backends: { local }, fetchImpl: async (url, init) => {
    const response = await h.api.handle({ method: init.method, path: new URL(url).pathname, headers: init.headers, body: init.body ? JSON.parse(init.body) : null, ip: 'renewal-race' })
    if (first) { first = false; enter(); await gate }
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  } })
  const pending = sync.sync()
  await entered
  h.advance(1000)
  h.renewTokens()
  token = h.tokens['student-1']
  release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.equal(local.getItem(HANDOFF), null)
  assert.deepEqual(h.api.state.list('student-1'), {})
  assert.deepEqual((await sync.sync()).pushed, [HANDOFF])
  assert.equal(h.api.state.list('student-1')[HANDOFF].value, '"Alice unsent private"')
})

test('sync is off unless configured, and when on it reloads once if the first sync changed local state', async () => {
  assert.equal(startStateSyncIfConfigured({ globalRef: {} }), null)
  assert.equal(startStateSyncIfConfigured({ baseUrl: BASE, globalRef: {} }), null, 'an address without a token does nothing')
  assert.equal(getActiveStateSync(), null)

  const h = createHarness()
  const seeded = device(h, 'student-1')
  seeded.local.setItem(PREF, '"dark"')
  await seeded.run()

  const local = memory()
  globalThis.localStorage = local
  globalThis.sessionStorage = memory()
  let reloads = 0
  const reloaded = new Promise((resolve) => {
    const instance = startStateSyncIfConfigured({
      globalRef: { HIGHERED_PLATFORM: { baseUrl: BASE, getToken: () => h.tokens['student-1'] } },
      intervalMs: 3_600_000,
      fetchImpl: async (url, init) => {
        const target = new URL(url)
        const response = await h.api.handle({ method: init.method, path: target.pathname, headers: init.headers, body: init.body ? JSON.parse(init.body) : null, ip: 'boot' })
        return { ok: response.status < 400, status: response.status, json: async () => response.body }
      },
      reload: () => { reloads += 1; resolve() },
    })
    assert.ok(instance)
  })
  await reloaded
  assert.equal(reloads, 1)
  assert.equal(local.getItem(PREF), '"dark"')
  assert.ok(local.getItem(SYNC_META_KEY))
  getActiveStateSync().stop()
})
