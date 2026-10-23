import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'

/**
 * serve-platform.mjs wires the compliance package's read handlers (tested in packages/compliance). A package may not
 * import another's source, so these stand-ins have the same shape: plain functions of { actor, subject, query } that
 * only read. They check what the platform does with such a handler: serves the unit, answers 200 instead of 501, passes
 * the caller through, and leaves state alone.
 */
const POLICY = 'highered.compliance.policy'
const OBLIGATION = 'highered.compliance.obligation'
const harness = () => {
  const state = { obligations: [{ id: 'o-1', complete: 1, assigned: 2 }], calls: [] }
  const readHandlers = {
    [POLICY]: ({ query = {} }) => { state.calls.push(['policy', query.q]); return { found: false, policies: [], message: 'No policy in effect matches that.' } },
    [OBLIGATION]: ({ actor, query = {} }) => {
      state.calls.push(['obligation', actor.id])
      if (query.view === 'completion' && !actor.roles.includes('institution-admin')) return { found: false, refused: true }
      return { found: true, view: 'completion', obligations: state.obligations.map((item) => ({ ...item })) }
    },
  }
  return { state, h: createHarness({ apiOptions: { readHandlers } }) }
}
const unitPath = async (h, id) => (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits.find((unit) => unit.id === id)

test('with a handler wired, the compliance reads are served and answer instead of returning 501', async () => {
  const { h } = harness()
  for (const id of [POLICY, OBLIGATION]) {
    const unit = await unitPath(h, id)
    assert.equal(unit.status, 'served', id)
    const answer = await h.call('admin-1', 'GET', unit.path, { query: { q: 'x' } })
    assert.equal(answer.status, 200, JSON.stringify(answer.body))
    assert.equal(answer.body.workUnitId, id)
  }
})

test('the handler sees the signed-in caller, so it can refuse organisation-wide completion to everyone else', async () => {
  const { h } = harness()
  const { path } = await unitPath(h, OBLIGATION)
  const admin = await h.call('admin-1', 'GET', path, { query: { view: 'completion' } })
  assert.equal(admin.body.data.found, true)
  const other = await h.call('advisor-1', 'GET', path, { query: { view: 'completion' } })
  assert.ok(other.status === 403 || other.body.data?.refused === true)
})

test('reading changes no state', async () => {
  const { h, state } = harness()
  const before = JSON.stringify(state.obligations)
  for (const id of [POLICY, OBLIGATION]) {
    const { path } = await unitPath(h, id)
    for (const actor of ['admin-1', 'advisor-1']) await h.call(actor, 'GET', path, { query: { view: 'completion' } })
  }
  assert.equal(JSON.stringify(state.obligations), before)
})
