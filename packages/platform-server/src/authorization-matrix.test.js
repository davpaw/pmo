import test from 'node:test'
import assert from 'node:assert/strict'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { ACTORS, START, createHarness } from './test-harness.js'
import { SUPPORT_REQUEST_UNITS } from './support-units.js'
import { CAST, FIXED_OUTCOMES, ROW_CASES, UNIT_EXPECTATIONS } from './authorization-matrix-expectations.js'

/**
 * The authorization matrix (step 7.4.3): every work unit in the registry, called as every kind of caller, against the
 * reviewed table in `authorization-matrix-expectations.js`. The cases are generated from the registry; the expected
 * outcomes are not. Read handlers are stubs that answer for anyone, so what is tested is the platform's own gate
 * (workspace scope, whose record, proxy authorization, consent), not a domain service's extra checks.
 */

// Caseload roles with no assignment, and the general staff role. Each test file runs in its own process.
ACTORS.push(
  { id: 'advisor-2', roles: ['advisor'] },
  { id: 'coach-2', roles: ['support-coach'] },
  { id: 'health-2', roles: ['health-staff'] },
  { id: 'staff-1', roles: ['staff'] },
)

const REASON = 'Checking this record for the authorization matrix'
const DAY = 24 * 60 * 60 * 1000

/** Units the registry has and the table lacks, and rows for units the registry no longer has. */
const coverageGaps = (registry, table) => {
  const ids = registry.map((unit) => unit.id)
  return {
    missing: ids.filter((id) => !Object.hasOwn(table, id)),
    stale: Object.keys(table).filter((id) => !ids.includes(id)),
  }
}

const gapMessage = ({ missing, stale }) => [
  missing.length ? `Work units with no row in UNIT_EXPECTATIONS (decide who may reach them): ${missing.join(', ')}` : '',
  stale.length ? `Rows for work units the registry no longer has: ${stale.join(', ')}` : '',
].filter(Boolean).join('\n')

test('every work unit in the registry has exactly one reviewed expectation, and every workspace a cast', () => {
  const gaps = coverageGaps(GW_MCP_WORK_UNIT_REGISTRY, UNIT_EXPECTATIONS)
  assert.deepEqual(gaps, { missing: [], stale: [] }, gapMessage(gaps))
  const workspaces = [...new Set(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => unit.workspaceId))]
  assert.deepEqual(workspaces.filter((id) => !CAST[id]), [], 'Workspaces with no cast in CAST')
  assert.deepEqual(Object.keys(CAST).filter((id) => !workspaces.includes(id)), [], 'CAST names workspaces the registry no longer has')
  const actors = new Set(ACTORS.map((actor) => actor.id))
  for (const [workspaceId, cast] of Object.entries(CAST)) {
    for (const who of [cast.owner, cast.wrongRole, cast.noReach[0], cast.withReach[0]]) assert.ok(actors.has(who), `${workspaceId}: unknown actor ${who}`)
  }
  for (const [id, row] of Object.entries(UNIT_EXPECTATIONS)) {
    assert.equal(row.length, ROW_CASES.length, `${id}: a row has one outcome per case`)
    for (const status of row) assert.ok([200, 202, 401, 403, 404].includes(status), `${id}: unexpected status ${status} in the table`)
  }
})

test('a unit added to the registry without an expectation fails, by name; so does a row left behind', () => {
  const added = { id: 'highered.example.new-unit', workspaceId: 'admissions', effect: 'read', api: { method: 'GET', path: '/v1/admissions/new-unit' } }
  const gaps = coverageGaps([...GW_MCP_WORK_UNIT_REGISTRY, added], UNIT_EXPECTATIONS)
  assert.deepEqual(gaps.missing, [added.id])
  assert.match(gapMessage(gaps), /highered\.example\.new-unit/)
  const removed = coverageGaps(GW_MCP_WORK_UNIT_REGISTRY.slice(1), UNIT_EXPECTATIONS)
  assert.deepEqual(removed.stale, [GW_MCP_WORK_UNIT_REGISTRY[0].id])
})

const readUnits = GW_MCP_WORK_UNIT_REGISTRY.filter((unit) => unit.effect === 'read')

const matrixHarness = () => {
  const h = createHarness({
    apiOptions: {
      // The matrix makes many calls per person inside one minute; the limits have their own tests.
      rateLimit: { limit: Number.MAX_SAFE_INTEGER, failedAuthLimit: Number.MAX_SAFE_INTEGER, actorLimit: Number.MAX_SAFE_INTEGER, writeLimit: Number.MAX_SAFE_INTEGER },
      readHandlers: Object.fromEntries(readUnits.map((unit) => [unit.id, () => ({ ok: true })])),
      // The matrix sends an empty payload; the support requests' own checks (a slot id the server issued, confirmation) have their tests in support-units.test.js, so the gate alone is exercised here.
      payloadGuards: Object.fromEntries(SUPPORT_REQUEST_UNITS.map((id) => [id, ({ payload }) => payload])),
    },
  })
  // The student has given the consents the health reads and a records release need, so a refusal is about access, not consent.
  h.api.consent.set('student-1', ['student-health:agent', 'records-release'])
  // And has signed proxy-1 an authorization for every record a proxy can hold (in batches, under the per-authorization cap).
  const coverable = h.api.authorizations.coverable()
  for (let index = 0; index < coverable.length; index += 40) {
    h.api.authorizations.create('student-1', {
      proxyId: 'proxy-1', recipient: { name: 'Pat Parent', relationship: 'parent' }, purpose: 'Helping with college paperwork',
      records: coverable.slice(index, index + 40), expiresAt: new Date(Date.parse(START) + 30 * DAY).toISOString(),
      signature: { agree: true, typedName: 'Sam Student' },
    })
  }
  return h
}

const call = (h, unit, actorId, subject, path = unit.api.path) => {
  const reaching = subject ? { subject, accessReason: REASON } : {}
  return unit.effect === 'read'
    ? h.call(actorId, unit.api.method, path, { query: reaching })
    : h.call(actorId, unit.api.method, path, { body: { ...reaching, payload: {} } })
}

/** The calls for one unit, generated from its registry entry and its workspace's cast. */
const casesFor = (unit) => {
  const cast = CAST[unit.workspaceId]
  const row = UNIT_EXPECTATIONS[unit.id]
  const expected = Object.fromEntries(ROW_CASES.map((name, index) => [name, row[index]]))
  return [
    { name: 'unauthenticated', expected: FIXED_OUTCOMES.unauthenticated, run: (h) => call(h, unit, null) },
    { name: 'wrongRole', expected: FIXED_OUTCOMES.wrongRole, run: (h) => call(h, unit, cast.wrongRole) },
    { name: 'ownRecord', expected: expected.ownRecord, run: (h) => call(h, unit, cast.owner) },
    { name: 'anotherStudent', expected: expected.anotherStudent, run: (h) => call(h, unit, 'student-1', 'student-2') },
    { name: 'noReach', expected: expected.noReach, run: (h) => call(h, unit, ...cast.noReach) },
    { name: 'withReach', expected: expected.withReach, run: (h) => call(h, unit, ...cast.withReach) },
    { name: 'proxy', expected: expected.proxy, run: (h) => call(h, unit, 'proxy-1', 'student-1') },
    { name: 'nonexistent', expected: FIXED_OUTCOMES.nonexistent, run: (h) => call(h, unit, cast.owner, null, `${unit.api.path}/no-such-record`) },
  ]
}

test('authorization matrix: every work unit, every caller', async (t) => {
  const h = matrixHarness()
  let calls = 0
  for (const unit of GW_MCP_WORK_UNIT_REGISTRY) {
    if (!UNIT_EXPECTATIONS[unit.id]) continue // reported by name in the coverage test above
    await t.test(unit.id, async () => {
      const wrong = []
      for (const item of casesFor(unit)) {
        const response = await item.run(h)
        calls++
        if (response.status !== item.expected) wrong.push(`${item.name}: expected ${item.expected}, got ${response.status} ${response.body?.error?.code || ''}`.trim())
      }
      assert.deepEqual(wrong, [], `${unit.id} (${unit.effect} in ${unit.workspaceId})`)
    })
  }
  assert.equal(calls, GW_MCP_WORK_UNIT_REGISTRY.length * 8)
})

test('the matrix\'s refusals are recorded and its allowed cross-subject reads are logged with a reason', async () => {
  const h = matrixHarness()
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find((item) => item.id === 'highered.records.transcript')
  assert.equal((await call(h, unit, ...CAST.records.noReach)).status, 403)
  assert.equal((await call(h, unit, ...CAST.records.withReach)).status, 200)
  const entries = h.api.audit.entries().map((entry) => entry.event)
  assert.ok(entries.some((event) => event.type === 'access.denied' && event.actor.id === 'advisor-2'))
  assert.ok(entries.some((event) => event.type === 'access.cross_subject' && event.actor.id === 'advisor-1' && event.payload.basis === 'assignment'))
})
