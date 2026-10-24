import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { unitServedStatus, workUnitCoverage } from './coverage.js'
import { createHarness } from './test-harness.js'

const read = (id) => ({ id, effect: 'read', moduleId: 'm', workspaceId: 'w', api: { path: `/v1/m/${id}` } })
const propose = (id) => ({ id, effect: 'propose', moduleId: 'm', workspaceId: 'w', api: { path: `/v1/m/${id}` } })

test('a read is served only when a handler answers it; a proposal when an agent owns it', () => {
  const readHandlers = { a: () => ({}), b: { roles: ['x'], run: () => ({}) }, c: { roles: ['x'] } }
  assert.equal(unitServedStatus(read('a'), { readHandlers }), 'served')
  assert.equal(unitServedStatus(read('b'), { readHandlers }), 'served')
  assert.equal(unitServedStatus(read('c'), { readHandlers }), 'mounted')
  assert.equal(unitServedStatus(read('d'), { readHandlers }), 'mounted')
  assert.equal(unitServedStatus(propose('p'), { agentFor: () => ({ id: 'agent' }) }), 'served')
  assert.equal(unitServedStatus(propose('p'), { agentFor: () => null }), 'mounted')
})

test('the report counts served and mounted units and lists reads with no handler', () => {
  const workUnits = [read('a'), read('b'), propose('p')]
  const report = workUnitCoverage({ workUnits, readHandlers: { a: () => ({}), stray: () => ({}) }, agentFor: () => ({}) })
  assert.deepEqual(report.readsWithoutHandler, ['b'])
  assert.deepEqual(report.unknownHandlers, ['stray'])
  assert.deepEqual(report.counts, { total: 3, served: 2, mounted: 1, notLoaded: 0, reads: 2, readsWithoutHandler: 1 })
  assert.deepEqual(report.units.map((unit) => unit.status), ['served', 'mounted', 'served'])
})

test('with no handlers every real read unit is mounted and every real proposal unit is served', () => {
  const report = workUnitCoverage()
  assert.equal(report.counts.total, GW_MCP_WORK_UNIT_REGISTRY.length)
  assert.equal(report.readsWithoutHandler.length, report.counts.reads)
  assert.ok(report.units.filter((unit) => unit.effect === 'propose').every((unit) => unit.status === 'served'))
})

test('the platform lists each unit with its served status, and a read with no handler is mounted', async () => {
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.effect === 'read')
  const h = createHarness({ apiOptions: { readHandlers: { [unit.id]: () => ({}) } } })
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  assert.equal(listing.length, GW_MCP_WORK_UNIT_REGISTRY.length)
  assert.equal(listing.find((item) => item.id === unit.id).status, 'served')
  const other = listing.find((item) => item.effect === 'read' && item.id !== unit.id)
  assert.equal(other.status, 'mounted')
  assert.equal(other.implemented, false)
  assert.ok(listing.every((item) => ['mounted', 'served'].includes(item.status)))
})

test('a handler that says it is not loaded is reported as not-loaded, not served', () => {
  const notLoaded = Object.assign(() => ({}), { loaded: () => false })
  const loaded = Object.assign(() => ({}), { loaded: () => true })
  const readHandlers = { a: notLoaded, b: loaded, c: { roles: ['x'], run: () => ({}), loaded: () => false } }
  assert.deepEqual(['a', 'b', 'c'].map((id) => unitServedStatus(read(id), { readHandlers })), ['not-loaded', 'served', 'not-loaded'])
  const report = workUnitCoverage({ workUnits: [read('a'), read('b')], readHandlers: { a: notLoaded, b: loaded } })
  assert.deepEqual([report.counts.served, report.counts.notLoaded, report.readsWithoutHandler], [1, 1, []])
})
