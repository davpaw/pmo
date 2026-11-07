import test from 'node:test'
import assert from 'node:assert/strict'
import { createStateSync, SYNC_META_KEY } from './state-sync.js'

const PREF = 'highered-student-portal-theme-v1'
const OTHER = 'highered-student-portal-branding-v1'
const HANDOFF = 'campus-life-messages-v1'
const SYSTEM = 'highered-audit-log-v1'
const memory = () => {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) }
}
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const response = (payload, status = 200) => ({ ok: status < 400, status, json: async () => payload })

// Delay fetch or JSON independently: cancellation must protect both awaits,
// even when a transport ignores AbortSignal or a write already reached server.
const fixture = ({ delay = 'GET', outcome = 'success', generation = false } = {}) => {
  const local = memory()
  local.setItem(HANDOFF, '"Alice private"')
  local.setItem(PREF, '"Alice theme"')
  local.setItem(OTHER, '"Alice brand"')
  local.setItem(SYSTEM, '"local audit"')
  let current = { token: 'Alice', generation: 1 }
  const entered = deferred()
  const gate = deferred()
  const calls = []
  const changes = []
  const fetchImpl = async (url, init) => {
    const row = { ...init, path: new URL(url).pathname }
    calls.push(row)
    const actorId = init.headers.authorization.includes('Bob') ? 'Bob' : 'Alice'
    const payload = init.method === 'GET' ? { actorId, entries: {} }
      : outcome === 'success' ? { entry: { value: '"written"', version: 2 } }
        : { error: { code: outcome, details: { current: { value: '"Alice remote private"', version: 3 } } } }
    const result = response(payload, init.method === 'GET' || outcome === 'success' ? 200 : 409)
    if (calls.filter((call) => call.method === init.method).length === 1 && delay.startsWith(init.method)) {
      if (delay.endsWith('json')) {
        result.json = async () => { entered.resolve(); await gate.promise; return payload }
      } else {
        entered.resolve()
        await gate.promise
        if (outcome === 'network') throw new Error('network')
      }
    }
    return result
  }
  const sync = createStateSync({ baseUrl: 'https://platform.test', getToken: () => current.token,
    ...(generation ? { getSession: () => ({ ...current }) } : {}), backends: { local }, fetchImpl,
    onRemoteChange: (keys, result) => changes.push({ keys, result }) })
  return { local, calls, changes, sync, entered: entered.promise, release: gate.resolve,
    change: (token, nextGeneration = current.generation) => { current = { token, generation: nextGeneration } } }
}

for (const delay of ['GET', 'GET-json', 'PUT', 'PUT-json']) {
  for (const token of ['Bob', null]) {
    test(`${token ? 'switch' : 'logout'} during delayed ${delay} discards stale values, metadata and callbacks`, async () => {
      const f = fixture({ delay })
      const pending = f.sync.sync()
      await f.entered
      f.change(token)
      f.release()
      assert.equal((await pending).code, 'SESSION_CHANGED')
      assert.equal(f.calls.filter((row) => row.method === 'PUT').length, delay.startsWith('PUT') ? 1 : 0)
      assert.ok(f.calls.every((row) => row.headers.authorization === 'Bearer Alice'))
      assert.ok(f.calls.every((row) => row.signal.aborted))
      for (const key of [PREF, OTHER, HANDOFF, SYNC_META_KEY]) assert.equal(f.local.getItem(key), null, key)
      assert.equal(f.local.getItem(SYSTEM), '"local audit"', 'non-sync system data remains outside this contract')
      assert.deepEqual(f.changes, [])
      if (token) {
        const fresh = await f.sync.sync()
        assert.equal(fresh.actorId, 'Bob')
        assert.deepEqual(fresh.pushed, [])
      } else assert.equal((await f.sync.sync()).code, 'NO_TOKEN')
    })
  }
}

for (const outcome of ['STATE_CONFLICT', 'STATE_DELETE_NOT_ALLOWED', 'STATE_TOO_LARGE', 'ERROR', 'network']) {
  test(`a delayed PUT ${outcome} cannot apply an old account's remote record or failure metadata`, async () => {
    const f = fixture({ delay: 'PUT', outcome })
    const pending = f.sync.sync()
    await f.entered
    f.change('Bob')
    f.release()
    assert.equal((await pending).code, 'SESSION_CHANGED')
    assert.equal(f.local.getItem(SYNC_META_KEY), null)
    assert.equal(f.local.getItem(HANDOFF), null)
    assert.deepEqual(f.changes, [])
  })
}

test('new-account concurrent calls cancel old-account work and do not inherit its queued retry or result', async () => {
  const f = fixture()
  const alice = f.sync.sync()
  const aliceQueued = f.sync.sync()
  await f.entered
  f.change('Bob')
  const bob = f.sync.sync()
  const bobConcurrent = f.sync.sync()
  assert.equal(f.calls[0].signal.aborted, true, 'cancellation is immediate when another sync observes change')
  f.release()
  const results = await Promise.all([alice, aliceQueued, bob, bobConcurrent])
  assert.equal(results[0].code, 'SESSION_CHANGED')
  assert.equal(results[1].code, 'SESSION_CHANGED')
  for (const result of results.slice(2)) {
    assert.equal(result.actorId, 'Bob')
    assert.deepEqual(result.pushed, [])
    assert.deepEqual(result.pulled, [])
  }
  assert.equal(f.calls.filter((row) => row.headers.authorization === 'Bearer Alice').length, 1)
  assert.equal(JSON.parse(f.local.getItem(SYNC_META_KEY)).owner, 'Bob')
})

test('legacy same-person token renewal cancels the pass but restores local changes only after server identity verification', async () => {
  const f = fixture()
  const pending = f.sync.sync()
  await f.entered
  f.change('Alice-renewed')
  f.release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.equal(f.local.getItem(HANDOFF), null)
  const fresh = await f.sync.sync()
  assert.equal(fresh.actorId, 'Alice')
  assert.deepEqual(fresh.pushed.sort(), [PREF, OTHER, HANDOFF].sort())
  assert.equal(f.local.getItem(HANDOFF), '"Alice private"')
  assert.ok(f.calls.slice(1).every((row) => row.headers.authorization === 'Bearer Alice-renewed'))
})

test('an atomic login generation detects same-token logout/relogin during GET without re-adopting prior data', async () => {
  const f = fixture({ generation: true })
  const pending = f.sync.sync()
  await f.entered
  f.change(null, 2)
  f.change('Alice', 3)
  f.release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  const fresh = await f.sync.sync()
  assert.equal(fresh.actorId, 'Alice')
  assert.deepEqual(fresh.pushed, [])
  assert.equal(f.local.getItem(HANDOFF), null)
})

test('observed legacy logout followed by same-token login does not restore quarantined protected data', async () => {
  const f = fixture()
  const pending = f.sync.sync()
  await f.entered
  f.change(null)
  const signedOut = f.sync.sync()
  f.change('Alice')
  f.release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  await signedOut
  assert.equal(f.local.getItem(HANDOFF), null)
})

test('stop cancels a delayed pass, suppresses first-sync callback and permits a later manual sync', async () => {
  const f = fixture()
  let first = 0
  const stop = f.sync.start({ intervalMs: 3600000, onFirstSync: () => { first += 1 } })
  await f.entered
  const pending = f.sync.sync()
  stop()
  f.release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.equal(first, 0)
  assert.equal(f.calls.length, 1)
  assert.equal((await f.sync.sync()).ok, true)
})

test('a missing authenticated owner fails closed before local reads or writes', async () => {
  const local = memory()
  local.setItem(HANDOFF, '"private"')
  const sync = createStateSync({ baseUrl: 'https://platform.test', getToken: () => 'token', backends: { local }, fetchImpl: async () => response({ entries: {} }) })
  assert.equal((await sync.sync()).code, 'STATE_IDENTITY_INVALID')
  assert.equal(local.getItem(SYNC_META_KEY), null)
  assert.equal(local.getItem(HANDOFF), '"private"')
})

test('a new login generation between successful passes clears same-person local state before syncing', async () => {
  const f = fixture({ generation: true })
  const first = f.sync.sync()
  await f.entered
  f.release()
  assert.equal((await first).ok, true)
  f.local.setItem(HANDOFF, '"old-login unsaved private"')
  f.change('Alice', 2)
  const next = await f.sync.sync()
  assert.equal(next.switchedPerson, true)
  assert.deepEqual(next.pushed, [])
  assert.equal(f.local.getItem(HANDOFF), null)
  assert.equal(JSON.parse(f.local.getItem(SYNC_META_KEY)).generation, 2)
})

test('same-generation credential renewal retains local changes for a verified fresh pass', async () => {
  const f = fixture({ generation: true, delay: 'PUT' })
  const pending = f.sync.sync()
  await f.entered
  f.change('Alice-renewed')
  f.release()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.deepEqual((await f.sync.sync()).pushed.sort(), [PREF, OTHER, HANDOFF].sort())
})

test('account changes from a remote-change callback cannot run an old caller queued retry as the new account', async () => {
  const local = memory()
  let token = 'Alice'
  const entered = deferred()
  const gate = deferred()
  const calls = []
  const sync = createStateSync({ baseUrl: 'https://platform.test', getToken: () => token, backends: { local },
    fetchImpl: async (url, init) => {
      calls.push(init)
      entered.resolve()
      await gate.promise
      return response({ actorId: token, entries: { [HANDOFF]: { value: '"private remote"', version: 1 } } })
    }, onRemoteChange: () => { token = 'Bob' } })
  const pending = sync.sync()
  await entered.promise
  const queued = sync.sync()
  gate.resolve()
  assert.equal((await pending).code, 'SESSION_CHANGED')
  assert.equal((await queued).code, 'SESSION_CHANGED')
  assert.equal(calls.length, 1)
  assert.equal(local.getItem(HANDOFF), null)
  assert.equal(local.getItem(SYNC_META_KEY), null)
})