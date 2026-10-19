import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import { createHarness } from './test-harness.js'
import { MAX_STATE_VALUE_BYTES } from './state-store.js'

const STATE = '/v1/platform/state'
const PREF = 'highered-student-portal-theme-v1'
const HANDOFF = 'campus-life-messages-v1'
const put = (h, actor, key, body) => h.call(actor, 'PUT', `${STATE}/${key}`, { body })

test('state is a person\'s own: read and written from the token, never another person\'s', async () => {
  const h = createHarness()
  assert.equal((await h.call(null, 'GET', STATE)).status, 401)
  assert.equal((await put(h, 'student-1', PREF, { value: '"dark"', baseVersion: 0 })).status, 200)

  const mine = await h.call('student-1', 'GET', STATE)
  assert.equal(mine.body.actorId, 'student-1')
  assert.equal(mine.body.entries[PREF].value, '"dark"')
  // Another person, an advisor or an admin, sees only their own (empty) state, whatever they ask for.
  for (const other of ['student-2', 'advisor-1', 'admin-1']) {
    const theirs = await h.call(other, 'GET', STATE, { query: { actorId: 'student-1', subject: 'student-1' } })
    assert.deepEqual(theirs.body.entries, {})
  }
  // A body naming someone else is ignored.
  await put(h, 'student-2', PREF, { value: '"light"', baseVersion: 0, actorId: 'student-1', subject: 'student-1' })
  assert.equal((await h.call('student-1', 'GET', STATE)).body.entries[PREF].value, '"dark"')
})

test('only registered preference and hand-off keys are kept; system, session and shared keys are refused', async () => {
  const h = createHarness()
  for (const key of ['highered-audit-log-v1', 'highered-workspace-studio-v2', 'highered-demo-state-v1', 'highered-state-sync-v1', 'not-a-registered-key']) {
    const response = await put(h, 'student-1', key, { value: 'x', baseVersion: 0 })
    assert.equal(response.status, 404, key)
    assert.equal(response.body.error.code, 'STATE_KEY_UNKNOWN')
  }
  assert.deepEqual((await h.call('student-1', 'GET', STATE)).body.entries, {})
})

test('a value is a string or null, within the size limit, and a body must say what it holds', async () => {
  const h = createHarness()
  assert.equal((await put(h, 'student-1', PREF, {})).body.error.code, 'STATE_VALUE_INVALID')
  assert.equal((await put(h, 'student-1', PREF, { value: { a: 1 } })).body.error.code, 'STATE_VALUE_INVALID')
  assert.equal((await put(h, 'student-1', PREF, { value: 5 })).body.error.code, 'STATE_VALUE_INVALID')
  const big = await put(h, 'student-1', PREF, { value: 'x'.repeat(MAX_STATE_VALUE_BYTES + 1) })
  assert.equal(big.status, 413)
  assert.equal(big.body.error.code, 'STATE_TOO_LARGE')
  assert.equal((await put(h, 'student-1', PREF, { value: 'x'.repeat(MAX_STATE_VALUE_BYTES) })).status, 200)
})

test('preferences keep the newest write; versions rise and an identical write changes nothing', async () => {
  const h = createHarness()
  assert.equal((await put(h, 'student-1', PREF, { value: 'a' })).body.entry.version, 1)
  assert.equal((await put(h, 'student-1', PREF, { value: 'a' })).body.entry.version, 1)
  // A stale base version does not matter for a preference.
  assert.equal((await put(h, 'student-1', PREF, { value: 'b', baseVersion: 0 })).body.entry.version, 2)
  assert.equal((await h.call('student-1', 'GET', STATE)).body.entries[PREF].value, 'b')
  // Deleting a preference is allowed and leaves a marker so other devices learn of it.
  const removed = await put(h, 'student-1', PREF, { value: null })
  assert.equal(removed.body.entry.version, 3)
  assert.equal((await h.call('student-1', 'GET', STATE)).body.entries[PREF].value, null)
})

test('a hand-off write names its base version and a stale one is refused with the current record', async () => {
  const h = createHarness()
  const noBase = await put(h, 'student-1', HANDOFF, { value: 'one' })
  assert.equal(noBase.status, 400)
  assert.equal(noBase.body.error.code, 'BASE_VERSION_REQUIRED')

  assert.equal((await put(h, 'student-1', HANDOFF, { value: 'one', baseVersion: 0 })).body.entry.version, 1)
  const stale = await put(h, 'student-1', HANDOFF, { value: 'two', baseVersion: 0 })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'STATE_CONFLICT')
  assert.deepEqual(stale.body.error.details.current.value, 'one')
  assert.equal(stale.body.error.details.current.version, 1)
  assert.equal((await put(h, 'student-1', HANDOFF, { value: 'two', baseVersion: 1 })).body.entry.version, 2)
})

test('a hand-off is audited by digest, never by content, and a refused write is not recorded', async () => {
  const h = createHarness()
  const secret = 'a message about a private matter'
  await put(h, 'student-1', HANDOFF, { value: secret, baseVersion: 0 })
  await put(h, 'student-1', HANDOFF, { value: 'stale', baseVersion: 0 })
  const saved = h.api.audit.query({ type: 'state.handoff_saved' })
  assert.equal(saved.length, 1)
  assert.equal(saved[0].event.actor.id, 'student-1')
  assert.match(saved[0].event.payload.digest, /^[0-9a-f]{64}$/)
  assert.equal(saved[0].event.payload.key, HANDOFF)
  assert.ok(!JSON.stringify(h.api.audit.entries()).includes(secret))
  // Preferences are not audited.
  await put(h, 'student-1', PREF, { value: 'dark' })
  assert.equal(h.api.audit.query({ type: 'state.handoff_saved' }).length, 1)
})

test('deleting a hand-off is refused unless the deployment allows it, and is audited when allowed', async () => {
  const strict = createHarness()
  await put(strict, 'student-1', HANDOFF, { value: 'kept', baseVersion: 0 })
  const refused = await put(strict, 'student-1', HANDOFF, { value: null, baseVersion: 1 })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'STATE_DELETE_NOT_ALLOWED')
  assert.equal(refused.body.error.details.current.value, 'kept')
  assert.equal((await strict.call('student-1', 'GET', STATE)).body.entries[HANDOFF].value, 'kept')

  const demo = createHarness({ apiOptions: { allowHandoffDelete: true } })
  await put(demo, 'student-1', HANDOFF, { value: 'kept', baseVersion: 0 })
  assert.equal((await put(demo, 'student-1', HANDOFF, { value: null, baseVersion: 1 })).status, 200)
  assert.equal(demo.api.audit.query({ type: 'state.handoff_saved' }).at(-1).event.payload.deleted, true)
  // Deleting what is already gone is not an error.
  assert.equal((await put(strict, 'student-2', HANDOFF, { value: null, baseVersion: 0 })).status, 200)
})

test('state survives a restart, and a corrupt store stops startup instead of reading as empty', async () => {
  const h = createHarness()
  await put(h, 'student-1', PREF, { value: 'dark' })
  await put(h, 'student-1', HANDOFF, { value: 'kept', baseVersion: 0 })
  h.restart()
  const entries = (await h.call('student-1', 'GET', STATE)).body.entries
  assert.equal(entries[PREF].value, 'dark')
  assert.equal(entries[HANDOFF].version, 1)

  fs.writeFileSync(path.join(h.dir, 'records/state-v1.json'), '{truncated')
  assert.throws(() => h.restart(), /unreadable/i)
})

test('a state write needs a body object', async () => {
  const h = createHarness()
  assert.equal((await h.call('student-1', 'PUT', `${STATE}/${PREF}`, { body: [] })).status, 400)
})
