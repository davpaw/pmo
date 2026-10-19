import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import {
  MIN_CELL, REPORT_CATALOG, REPORT_METRICS, catalogForDesigner, createReportLibrary, createReportRunner, createReportsReadHandlers, createReportsService,
  designReport, dueOccurrence, fingerprint, inferKind, latestOccurrence, nextOccurrence, normalizeDefinition, runReport, validateDefinition, validateSchedule,
} from './index.js'

const dataset = defaultDataset()
const service = createReportsService(dataset)
const NOW = '2026-10-19T14:00:00.000Z'

const define = (overrides = {}) => normalizeDefinition({ title: 'Test', metrics: ['housing.occupancy'], dimensions: ['building'], ...overrides })

test('every catalog metric runs against the dataset and returns only aggregates', () => {
  for (const spec of REPORT_METRICS) {
    const result = runReport(define({ metrics: [spec.id], dimensions: [], title: spec.label }), { dataset, now: NOW })
    assert.ok(result.ok, `${spec.id}: ${result.errors}`)
    assert.doesNotMatch(JSON.stringify(result), /S1\d{6}|E0\d{4}|APP-\d|P-\d{4}/, spec.id)
  }
})

test('the designer is shown the catalog without rows or code', () => {
  const shown = JSON.stringify(catalogForDesigner())
  assert.doesNotMatch(shown, /=>|function|S1\d{6}/)
  assert.ok(catalogForDesigner().metrics.every((item) => item.dimensions.every((id) => REPORT_CATALOG.dimensions[id])))
})

test('small groups are hidden, and a condition cannot read a hidden value', () => {
  const result = runReport(define({ metrics: ['safety.open_incidents'], dimensions: ['severity', 'status'], watch: { everyMinutes: 60, cooldownMinutes: 0, conditions: [{ id: 'any', metric: 'open_incidents', test: 'value', op: 'gte', threshold: 1, scope: 'any' }] }, delivery: { when: 'condition_met' } }), { dataset, now: NOW })
  const hidden = result.rows.filter((row) => row.suppressed.open_incidents)
  assert.ok(hidden.length > 0 && result.suppressedCells === hidden.length)
  assert.ok(hidden.every((row) => row.values.open_incidents === null))
  const matched = new Set(result.conditions[0].matching.map((item) => item.key))
  assert.ok(hidden.every((row) => !matched.has(row.key)))
  assert.ok(result.rows.filter((row) => row.values.open_incidents !== null).every((row) => row.values.open_incidents >= MIN_CELL))
})

test('headcount is labeled modeled for history and observed for the current term', () => {
  const result = runReport(define({ metrics: ['enrollment.headcount'], dimensions: ['term'] }), { dataset, now: NOW })
  assert.ok(result.rows.some((row) => row.basis.headcount === 'modeled'))
  assert.ok(result.rows.some((row) => row.basis.headcount === 'observed'))
})

test('a run is deterministic and a changed definition changes the fingerprint', () => {
  const definition = define()
  assert.deepEqual(runReport(definition, { dataset, now: NOW }), runReport(definition, { dataset, now: NOW }))
  assert.notEqual(fingerprint(definition), fingerprint(define({ dimensions: ['room_type'] })))
  assert.equal(fingerprint(definition), fingerprint(JSON.parse(JSON.stringify(definition))))
})

test('validation rejects invented metrics, unsupported splits, bad schedules and orphan alerts', () => {
  assert.ok(validateDefinition(define({ metrics: ['payroll.salaries'] })).some((error) => /unknown metric/.test(error)))
  assert.ok(validateDefinition(define({ dimensions: ['lot'] })).some((error) => /can be split/.test(error)))
  assert.ok(validateDefinition(define({ schedule: { cadence: 'weekly', at: '8am', timezone: 'Nowhere/Land' } })).length >= 3)
  assert.ok(validateDefinition(define({ delivery: { when: 'condition_met' } })).some((error) => /needs a watch/.test(error)))
  assert.ok(validateDefinition(define({ watch: { conditions: [{ id: 'x', metric: 'missing', test: 'value', op: 'gt', threshold: 1 }] } })).some((error) => /not one of the report's metrics/.test(error)))
  assert.deepEqual(validateDefinition(define()), [])
})

test('the saved definition holds no rows, code or model text', () => {
  const shown = JSON.stringify(define())
  assert.doesNotMatch(shown, /Litchfield|function|=>/)
})

test('schedules find the next and latest occurrence in the stated zone', () => {
  const weekly = { cadence: 'weekly', weekday: 1, at: '09:00', timezone: 'America/New_York' }
  assert.deepEqual(validateSchedule(weekly), [])
  assert.equal(nextOccurrence(weekly, '2026-10-19T14:00:00.000Z').toISOString(), '2026-10-26T13:00:00.000Z')
  assert.equal(latestOccurrence(weekly, '2026-10-21T00:00:00.000Z').toISOString(), '2026-10-19T13:00:00.000Z')
  const monthly = { cadence: 'monthly', dayOfMonth: 1, at: '06:30', timezone: 'America/New_York' }
  assert.equal(nextOccurrence(monthly, '2026-10-19T00:00:00.000Z').toISOString(), '2026-11-01T11:30:00.000Z')
})

test('a schedule that was missed runs once, and not before it was published', () => {
  const daily = { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }
  const due = dueOccurrence(daily, { lastRanFor: '2026-10-10T12:00:00.000Z', now: '2026-10-19T14:00:00.000Z' })
  assert.equal(due.toISOString(), '2026-10-19T12:00:00.000Z')
  assert.equal(dueOccurrence(daily, { publishedAt: '2026-10-19T13:00:00.000Z', now: '2026-10-19T14:00:00.000Z' }), null)
  assert.equal(dueOccurrence(daily, { lastRanFor: due, now: '2026-10-19T14:00:00.000Z' }), null)
})

test('the designer reads a sentence into a validated definition with a model tier', async () => {
  const result = await designReport({ question: 'Email me this report weekly: fill rate by term' })
  assert.equal(result.status, 'ok')
  assert.equal(result.source, 'rules')
  assert.deepEqual(result.definition.metrics.map((item) => item.id), ['registration.section_fill_rate'])
  assert.equal(result.definition.schedule.cadence, 'weekly')
  assert.equal(result.definition.delivery.channel, 'email')
  assert.equal(result.preferredModel, 'balanced')
  assert.equal(inferKind('Alert me when occupancy changes'), 'watch')
  const alert = await designReport({ question: 'Alert me when occupancy changes' })
  assert.equal(alert.definition.watch.conditions[0].test, 'change')
  assert.equal(alert.preferredModel, 'careful')
})

test('the designer refuses requests for people and points at the reason', async () => {
  for (const question of ['List the name of each student on probation', 'Show diagnosis counts by hall', 'Show GPA for every student']) {
    const result = await designReport({ question })
    assert.equal(result.status, 'refused', question)
    assert.ok(result.refusals.length)
  }
})

test('a model draft is validated, sent back with its problems, and repaired', async () => {
  const requests = []
  const propose = async (request) => {
    requests.push(request)
    return request.attempt === 1
      ? '```json\n{"title":"Beds","metrics":[{"id":"housing.vacancy_forecast"}],"sql":"select * from students"}\n```'
      : { title: 'Open beds by hall', metrics: ['housing.open_beds'], dimensions: ['building'], sql: 'select 1' }
  }
  const result = await designReport({ question: 'How many open beds are in each hall', propose })
  assert.equal(result.status, 'ok')
  assert.equal(result.source, 'model')
  assert.equal(result.attempts, 2)
  assert.ok(requests[1].problems.some((problem) => /unknown metric/.test(problem)))
  assert.ok(requests.every((request) => !/Litchfield/.test(JSON.stringify(request))))
  assert.ok(result.warnings.some((warning) => /Ignored fields/.test(warning)))
  assert.equal(result.definition.sql, undefined)
})

test('a model that keeps failing ends in review, not in a saved report', async () => {
  const result = await designReport({ question: 'Show me something clever please', propose: async () => ({ title: 'x', metrics: [] }) })
  assert.equal(result.status, 'needs_review')
  assert.equal(result.attempts, 3)
  const unreachable = await designReport({ question: 'Show me something clever please', propose: async () => { throw new Error('offline') } })
  assert.equal(unreachable.status, 'needs_review')
})

const approved = (library, definition, author = 'ir-1') => {
  const saved = library.saveDraft({ definition, author })
  library.requestPublish({ id: saved.report.id, version: 1, requester: author })
  library.approvePublish({ id: saved.report.id, version: 1, approver: 'steward-1' })
  return saved.report.id
}

test('publishing needs a different person than the author, and an edit is caught', () => {
  const library = createReportLibrary({ now: () => NOW })
  const saved = library.saveDraft({ definition: define(), author: 'ir-1' })
  assert.equal(saved.report.id, 'RPT-0001')
  assert.equal(library.published().length, 0)
  assert.equal(library.requestPublish({ id: 'RPT-0001', version: 1, requester: 'someone-else' }).ok, false)
  assert.equal(library.requestPublish({ id: 'RPT-0001', version: 1, requester: 'ir-1' }).ok, true)
  assert.match(library.approvePublish({ id: 'RPT-0001', version: 1, approver: 'ir-1' }).errors[0], /own report/)
  assert.equal(library.approvePublish({ id: 'RPT-0001', version: 1, approver: 'steward-1' }).ok, true)
  assert.equal(library.published().length, 1)
  assert.equal(library.published()[0].intact, true)
})

test('a new version supersedes the published one only when it is approved', () => {
  const library = createReportLibrary({ now: () => NOW })
  const id = approved(library, define())
  const second = library.saveDraft({ id, definition: define({ dimensions: ['room_type'] }), author: 'ir-1' })
  assert.equal(second.report.version, 2)
  assert.equal(library.published()[0].version, 1)
  library.requestPublish({ id, version: 2, requester: 'ir-1' })
  library.approvePublish({ id, version: 2, approver: 'steward-1' })
  assert.equal(library.published()[0].version, 2)
  assert.equal(library.get(id, 1).state, 'superseded')
  assert.equal(library.saveDraft({ id, definition: define(), author: 'intruder' }).ok, false)
})

test('a bundle moves a definition between environments and catches a changed one', () => {
  const library = createReportLibrary({ now: () => NOW })
  const id = approved(library, define())
  const bundle = library.exportBundle(id)
  assert.doesNotMatch(JSON.stringify(bundle), /Litchfield/)
  const imported = createReportLibrary({ now: () => NOW }).importBundle({ bundle, importer: 'ir-2' })
  assert.equal(imported.ok, true)
  assert.equal(imported.report.state, 'draft')
  const forged = { ...bundle, definition: { ...bundle.definition, title: 'Changed' } }
  assert.match(createReportLibrary().importBundle({ bundle: forged, importer: 'ir-2' }).errors[0], /changed after/)
})

test('the runner runs a schedule once when due, delivers to the owner and subscribers, and sends nothing itself', () => {
  const library = createReportLibrary({ now: () => '2026-10-19T09:00:00.000Z' })
  const id = approved(library, define({ schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email' } }))
  library.subscribe({ id, subscriber: 'exec-1', channel: 'inbox' })
  const sent = []
  const runner = createReportRunner({ library, dataset, deliver: (intent) => sent.push(intent) })
  assert.deepEqual(runner.tick('2026-10-19T11:00:00.000Z'), [])
  const first = runner.tick('2026-10-20T13:00:00.000Z')
  assert.equal(first.length, 1)
  assert.equal(first[0].status, 'delivered')
  assert.deepEqual(sent.map((intent) => intent.to.id), ['ir-1', 'exec-1'])
  assert.ok(sent.every((intent) => intent.via === 'gw-mcp' && intent.kind === 'report-delivery'))
  assert.doesNotMatch(JSON.stringify(sent), /S1\d{6}/)
  assert.deepEqual(runner.tick('2026-10-20T14:00:00.000Z'), [])
  assert.equal(library.runs(id)[0].trigger, 'schedule')
})

test('a watch fires on a condition, respects its cooldown, and catches a change between checks', () => {
  const library = createReportLibrary({ now: () => '2026-10-19T09:00:00.000Z' })
  const watch = { everyMinutes: 60, cooldownMinutes: 1440, conditions: [{ id: 'busy', metric: 'occupancy', test: 'value', op: 'gt', threshold: 50, scope: 'any' }] }
  const id = approved(library, define({ watch, delivery: { when: 'condition_met' } }))
  const runner = createReportRunner({ library, dataset })
  const first = runner.tick('2026-10-19T10:00:00.000Z')
  assert.equal(first[0].status, 'delivered')
  assert.deepEqual(runner.tick('2026-10-19T10:30:00.000Z'), [])
  assert.equal(runner.tick('2026-10-19T12:00:00.000Z')[0].status, 'no_delivery')
  assert.equal(runner.tick('2026-10-20T12:00:00.000Z')[0].status, 'delivered')
  assert.equal(library.runs(id).length, 3)

  const quiet = createReportLibrary({ now: () => '2026-10-19T09:00:00.000Z' })
  approved(quiet, define({ watch: { everyMinutes: 60, cooldownMinutes: 0, conditions: [{ id: 'moved', metric: 'occupancy', test: 'change', op: 'ne', threshold: 0, scope: 'any' }] }, delivery: { when: 'condition_met' } }))
  const checker = createReportRunner({ library: quiet, dataset })
  assert.equal(checker.tick('2026-10-19T10:00:00.000Z')[0].status, 'no_delivery')
  assert.equal(checker.tick('2026-10-19T11:30:00.000Z')[0].met, false)
})

test('stale data is flagged and withheld, and a tampered definition is not run', () => {
  const library = createReportLibrary({ now: () => '2026-10-19T09:00:00.000Z' })
  const id = approved(library, define({ schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, freshness: { maxAgeHours: 24 } }))
  const runner = createReportRunner({ library, dataset })
  const outcome = runner.tick('2026-10-20T13:00:00.000Z')
  assert.equal(outcome[0].status, 'withheld_stale')
  assert.equal(outcome[0].intents.length, 0)
  assert.equal(runner.runNow({ id: 'RPT-0099', now: NOW }).ok, false)
  assert.equal(runner.runNow({ id, now: NOW }).ok, true)
})

test('the read handlers answer a metric and a named dashboard, and say when they cannot', () => {
  const handlers = createReportsReadHandlers(service)
  const metric = handlers['highered.reports.metric']({ query: { metric: 'enrollment.headcount', by: 'term' } })
  assert.equal(metric.found, true)
  assert.equal(handlers['highered.reports.metric']({ query: { metric: 'nope' } }).found, false)
  assert.equal(handlers['highered.reports.dashboard']({ query: { name: 'housing' } }).found, true)
  assert.match(handlers['highered.reports.dashboard']({ query: { name: 'nope' } }).message, /enrollment/)
})
