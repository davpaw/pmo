import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import {
  MIN_CELL, METRIC_PROPOSAL_SCHEMA, METRIC_SOURCES, REPORT_CATALOG, REPORT_METRICS, createMetricRegistry, createReportLibrary, createReportRunner,
  createReportsService, fingerprint, fingerprintMatches, hmacSha256Hex, normalizeDefinition, runReport, sealDefinition, sha256Hex, validateDefinition, verifySeal,
} from './index.js'

const dataset = defaultDataset()
const NOW = '2026-10-19T14:00:00.000Z'
const define = (overrides = {}) => normalizeDefinition({ title: 'Test', metrics: ['enrollment.headcount'], dimensions: ['term'], ...overrides })

test('SHA-256 and HMAC agree with the platform implementation, including long input and keys', () => {
  const inputs = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'é'.repeat(300), JSON.stringify({ metrics: REPORT_METRICS.map((item) => item.id) })]
  for (const input of inputs) assert.equal(sha256Hex(input), createHash('sha256').update(input).digest('hex'), `${input.length} chars`)
  for (const key of ['k', 'k'.repeat(64), 'k'.repeat(200)]) assert.equal(hmacSha256Hex(key, 'message'), createHmac('sha256', key).update('message').digest('hex'))
})

test('a fingerprint is a SHA-256 digest, and a stored legacy fingerprint still verifies', () => {
  const definition = define()
  assert.match(fingerprint(definition), /^fp2-[0-9a-f]{64}$/)
  assert.ok(fingerprintMatches(definition, fingerprint(definition)))
  assert.equal(fingerprintMatches({ ...definition, title: 'Other' }, fingerprint(definition)), false)
  const library = createReportLibrary({ now: () => NOW })
  const saved = library.saveDraft({ definition, author: 'ir-1' })
  const snapshot = library.snapshot()
  snapshot.reports[0].versions[0].fingerprint = 'fp1-00000000'
  const restored = createReportLibrary({ now: () => NOW, snapshot })
  assert.equal(restored.requestPublish({ id: saved.report.id, version: 1, requester: 'ir-1' }).ok, true)
  assert.equal(restored.approvePublish({ id: saved.report.id, version: 1, approver: 'steward-1' }).ok, false)
})

test('a keyed seal fails an edit even when the editor recomputes the fingerprint', () => {
  const key = 'host-only-secret'
  const library = createReportLibrary({ now: () => NOW, sealKey: key })
  const { report } = library.saveDraft({ definition: define(), author: 'ir-1' })
  library.requestPublish({ id: report.id, version: 1, requester: 'ir-1' })
  const forged = createReportLibrary({ now: () => NOW, sealKey: key, snapshot: (() => {
    const snapshot = library.snapshot()
    const version = snapshot.reports[0].versions[0]
    version.definition.title = 'Changed by hand'
    version.fingerprint = fingerprint(version.definition)
    return snapshot
  })() })
  assert.match(forged.approvePublish({ id: report.id, version: 1, approver: 'steward-1' }).errors[0], /fingerprint/)
  assert.equal(library.approvePublish({ id: report.id, version: 1, approver: 'steward-1' }).ok, true)
  assert.equal(library.published()[0].intact, true)
  assert.equal(verifySeal(define(), sealDefinition(define(), key), key), true)
  assert.equal(verifySeal(define(), sealDefinition(define(), key), 'another-key'), false)
  assert.equal(verifySeal(define(), null, key), false)
})

test('a change condition can compare with a named baseline, and says when there is none', () => {
  const watch = (baselineName) => ({ everyMinutes: 60, cooldownMinutes: 0, conditions: [{ id: 'grew', metric: 'headcount', test: 'change', op: 'gt', threshold: 5, scope: 'any', baseline: 'named', baselineName }] })
  const first = runReport(define(), { dataset, now: NOW })
  const earlier = { rows: first.rows.map((row) => ({ ...row, values: { headcount: row.values.headcount - 10 } })) }
  assert.deepEqual(validateDefinition(define({ watch: watch('fall_census') })), [])
  assert.ok(validateDefinition(define({ watch: watch('Not Snake') })).length > 0)
  const named = runReport(define({ watch: watch('fall_census') }), { dataset, now: NOW, baselines: { fall_census: earlier } })
  assert.equal(named.conditions[0].baseline, 'named')
  assert.equal(named.conditions[0].matching.length, first.rows.length)
  assert.ok(named.conditions[0].matching.every((item) => item.value === 10))
  const missing = runReport(define({ watch: watch('fall_census') }), { dataset, now: NOW })
  assert.equal(missing.conditions[0].met, false)
  assert.match(missing.conditions[0].reason, /no baseline named fall_census/)
})

test('a season baseline compares a term with the same season a year earlier, and skips one without', () => {
  const definition = define({ watch: { everyMinutes: 60, cooldownMinutes: 0, conditions: [{ id: 'yoy', metric: 'headcount', test: 'change', op: 'gt', threshold: 8, scope: 'any', baseline: 'season' }] } })
  assert.deepEqual(validateDefinition(definition), [])
  assert.ok(validateDefinition(define({ dimensions: [], watch: definition.watch })).some((error) => /term/.test(error)))
  const result = runReport(definition, { dataset, now: NOW })
  const all = runReport(define(), { dataset, now: NOW }).rows
  const value = (key) => all.find((row) => row.key === key).values.headcount
  assert.equal(result.conditions[0].checked, 7)
  const match = (key) => result.conditions[0].matching.find((item) => item.key === key)
  assert.equal(match('2026-fall').value, value('2026-fall') - value('2025-fall'))
  assert.equal(match('2022-fall'), undefined)
  assert.equal(match('2023-spring'), undefined)
})

test('hiding one small cell also hides the smallest other cell of its split, so the total cannot be subtracted', () => {
  const tables = { incidents: [...Array(7).fill('low'), ...Array(2).fill('mid'), ...Array(9).fill('high')].map((severity, index) => ({ id: `I-${index}`, severity, status: 'open' })) }
  const small = { meta: { id: 'test', asOf: NOW }, tables }
  const definition = define({ metrics: ['safety.open_incidents'], dimensions: ['severity'] })
  const result = runReport(definition, { dataset: small, now: NOW })
  const byKey = Object.fromEntries(result.rows.map((row) => [row.key, row]))
  assert.equal(byKey.mid.values.open_incidents, null)
  assert.equal(byKey.low.values.open_incidents, null)
  assert.equal(byKey.low.secondary?.open_incidents, true)
  assert.equal(byKey.high.values.open_incidents, 9)
  assert.equal(result.suppressedCells, 2)
  assert.equal(result.secondarySuppressedCells, 1)
})

test('a rate is never given a second hidden cell, and a group with no small cell is untouched', () => {
  const tables = { incidents: Array.from({ length: 12 }, (_, index) => ({ id: `I-${index}`, severity: index < 6 ? 'low' : 'high', status: 'open' })) }
  const result = runReport(define({ metrics: ['safety.open_incidents'], dimensions: ['severity'] }), { dataset: { meta: { id: 'test', asOf: NOW }, tables }, now: NOW })
  assert.equal(result.suppressedCells + result.secondarySuppressedCells, 0)
  const occupancy = runReport(define({ metrics: ['housing.occupancy'], dimensions: ['building'] }), { dataset, now: NOW })
  assert.equal(occupancy.secondarySuppressedCells, 0)
})

test('across every count or sum metric and split, a group never has exactly one hidden cell beside visible ones', () => {
  for (const spec of REPORT_METRICS.filter((item) => item.measure.agg !== 'ratio')) {
    const splits = [[], ...spec.dimensions.map((id) => [id]), ...(spec.dimensions.length > 1 ? [spec.dimensions.slice(0, 2)] : [])]
    for (const dimensions of splits) {
      const result = runReport(define({ metrics: [spec.id], dimensions }), { dataset, now: NOW })
      assert.ok(result.ok, `${spec.id} ${dimensions}`)
      const alias = result.columns.find((column) => column.kind === 'metric').id
      for (const dimension of dimensions) {
        const groups = new Map()
        for (const row of result.rows) {
          const key = dimensions.filter((id) => id !== dimension).map((id) => row.dims[id]).join(' | ')
          groups.set(key, [...(groups.get(key) || []), row])
        }
        for (const cells of groups.values()) {
          const hidden = cells.filter((row) => row.suppressed[alias]).length
          const visible = cells.filter((row) => row.values[alias] !== null).length
          assert.ok(hidden !== 1 || visible === 0, `${spec.id} by ${dimensions}: one hidden cell beside ${visible} visible`)
        }
      }
    }
  }
})

const proposal = (overrides = {}) => ({
  schema: METRIC_PROPOSAL_SCHEMA,
  id: 'safety.logged_incidents',
  label: 'Logged incidents',
  measure: 'count',
  source: { table: 'incidents', where: [{ field: 'status', op: 'ne', values: ['closed'] }] },
  dimensions: ['severity'],
  synonyms: ['logged incidents'],
  rationale: 'The Safety office wants a count that includes every open status.',
  ...overrides,
})

test('a metric proposal reads only allowlisted tables and fields, and cannot cover excluded topics', () => {
  const registry = createMetricRegistry({ now: () => NOW })
  const refused = (overrides, pattern) => {
    const result = registry.propose({ proposer: 'analyst-1', proposal: proposal(overrides) })
    assert.equal(result.ok, false, JSON.stringify(overrides))
    assert.match(result.errors.join(' '), pattern)
  }
  refused({ source: { table: 'students', where: [] } }, /not one a metric may read/)
  refused({ source: { table: 'incidents', where: [{ field: 'responderId', op: 'eq', values: ['x'] }] } }, /does not offer/)
  refused({ source: { table: 'incidents', where: [{ field: 'status', op: 'gt', values: [3] }] } }, /needs a number field/)
  refused({ source: { table: 'incidents', where: [{ field: 'status', op: 'regex', values: ['.*'] }] } }, /operator regex/)
  refused({ dimensions: ['lot'] }, /cannot be split by lot/)
  refused({ dimensions: ['severity', 'status', 'category'] }, /at most two/)
  refused({ measure: 'sum' }, /needs a number field/)
  refused({ measure: 'ratio' }, /numerator/)
  refused({ id: 'safety.open_incidents' }, /already in the catalog/)
  refused({ id: 'payroll.salaries' }, /known domain/)
  refused({ label: 'Student health visits', rationale: 'Track medical visits.' }, /Health/)
  refused({ rationale: 'List of students with each student name.' }, /never lists a student/)
  assert.equal(registry.list().length, 0)
  assert.ok(Object.values(METRIC_SOURCES).every((source) => [...source.fields, ...source.numeric].every((field) => !/studentId|name|email|ssn|prospectId|readerId|ownerId/i.test(field))))
})

test('an approved proposal becomes a catalog metric; only a steward who is not the proposer can approve', () => {
  const registry = createMetricRegistry({ now: () => NOW })
  const created = registry.propose({ proposer: 'analyst-1', proposal: proposal() })
  assert.equal(created.ok, true)
  const id = created.proposal.id
  assert.equal(registry.propose({ proposer: 'analyst-2', proposal: proposal() }).ok, false)
  assert.match(registry.approve({ id, approver: 'analyst-3', approverRoles: ['analyst'] }).errors[0], /data-steward/)
  assert.match(registry.approve({ id, approver: 'analyst-1', approverRoles: ['data-steward'] }).errors[0], /own metric/)
  assert.equal(registry.catalog(), REPORT_CATALOG)

  const approval = registry.approve({ id, approver: 'steward-1', approverRoles: ['data-steward'], note: 'ok' })
  assert.equal(approval.ok, true)
  assert.equal(registry.approve({ id, approver: 'steward-1', approverRoles: ['data-steward'] }).ok, false)
  const catalog = registry.catalog()
  assert.equal(catalog.version, `${REPORT_CATALOG.version}+m1`)
  const metric = catalog.metrics.find((item) => item.id === 'safety.logged_incidents')
  assert.deepEqual(metric.governed, { proposalId: id, approvedBy: 'steward-1', approvedAt: NOW })
  assert.equal(metric.domain, 'safety')

  const definition = normalizeDefinition({ title: 'Logged', metrics: ['safety.logged_incidents'], dimensions: ['severity'] }, { catalog })
  assert.deepEqual(validateDefinition(definition, { catalog }), [])
  assert.ok(validateDefinition(definition).some((error) => /unknown metric/.test(error)))
  const result = runReport(definition, { dataset, now: NOW, catalog })
  assert.ok(result.ok)
  const expected = dataset.tables.incidents.filter((row) => row.status !== 'closed').length
  const visible = result.rows.filter((row) => row.values.logged_incidents !== null)
  assert.ok(visible.every((row) => row.values.logged_incidents >= MIN_CELL))
  assert.ok(visible.reduce((sum, row) => sum + row.values.logged_incidents, 0) <= expected)
  assert.doesNotMatch(JSON.stringify(result), /I-\d|responder/i)

  const restored = createMetricRegistry({ now: () => NOW, snapshot: registry.snapshot() })
  assert.equal(restored.catalog().metrics.length, REPORT_CATALOG.metrics.length + 1)
})

test('a rejected or withdrawn proposal adds nothing, and an edited stored record is not compiled', () => {
  const registry = createMetricRegistry({ now: () => NOW })
  const a = registry.propose({ proposer: 'analyst-1', proposal: proposal() }).proposal.id
  assert.equal(registry.withdraw({ id: a, proposer: 'analyst-2' }).ok, false)
  assert.equal(registry.reject({ id: a, approver: 'steward-1', approverRoles: ['data-steward'], note: 'duplicate' }).ok, true)
  assert.equal(registry.list({ state: 'rejected' }).length, 1)
  const b = registry.propose({ proposer: 'analyst-1', proposal: proposal() }).proposal.id
  assert.equal(registry.withdraw({ id: b, proposer: 'analyst-1' }).ok, true)
  assert.equal(registry.catalog(), REPORT_CATALOG)

  const c = registry.propose({ proposer: 'analyst-1', proposal: proposal() }).proposal.id
  registry.approve({ id: c, approver: 'steward-1', approverRoles: ['data-steward'] })
  const snapshot = registry.snapshot()
  snapshot.proposals.find((record) => record.id === c).proposal.source.table = 'students'
  assert.equal(createMetricRegistry({ snapshot }).catalog().metrics.length, REPORT_CATALOG.metrics.length)
})

test('a proposal on holds never counts an immunization hold, whatever the filter says', () => {
  const registry = createMetricRegistry({ now: () => NOW })
  const id = registry.propose({ proposer: 'analyst-1', proposal: proposal({ id: 'registration.all_holds', label: 'All holds', source: { table: 'holds', where: [] }, dimensions: ['hold_type'], synonyms: [] }) }).proposal.id
  registry.approve({ id, approver: 'steward-1', approverRoles: ['data-steward'] })
  const catalog = registry.catalog()
  const rows = catalog.metrics.find((item) => item.id === 'registration.all_holds').from({ holds: [{ type: 'immunization', owner: 'x' }, { type: 'financial', owner: 'y' }] })
  assert.deepEqual(rows, [{ hold_type: 'financial' }])
})

test('the service and runner use the catalog the host passes, so an approved metric runs on a schedule', () => {
  const registry = createMetricRegistry({ now: () => NOW })
  const service = createReportsService(dataset, { catalog: () => registry.catalog() })
  assert.equal(service.catalog().metrics.some((item) => item.id === 'safety.logged_incidents'), false)
  const id = registry.propose({ proposer: 'analyst-1', proposal: proposal() }).proposal.id
  registry.approve({ id, approver: 'steward-1', approverRoles: ['data-steward'] })
  assert.equal(service.catalog().metrics.some((item) => item.id === 'safety.logged_incidents'), true)
  const library = createReportLibrary({ now: () => NOW, catalog: registry.catalog() })
  const definition = normalizeDefinition({ title: 'Logged', metrics: ['safety.logged_incidents'], dimensions: ['severity'] }, { catalog: registry.catalog() })
  const saved = library.saveDraft({ definition, author: 'ir-1' })
  assert.equal(saved.ok, true)
  library.requestPublish({ id: saved.report.id, version: 1, requester: 'ir-1' })
  library.approvePublish({ id: saved.report.id, version: 1, approver: 'steward-1' })
  const runner = service.runner(library)
  assert.equal(runner.runNow({ id: saved.report.id, now: NOW }).ok, true)
})
