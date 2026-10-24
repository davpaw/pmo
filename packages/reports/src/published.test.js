import assert from 'node:assert/strict'
import test from 'node:test'
import { createReportsReadHandlersFromPublished, metricNeeds, getMetric, reportTablesFromPublished, termSummariesFromPublished } from './index.js'

const rows = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const TERMS = [{ term_code: 'F26', start_date: '2026-08-24' }, { term_code: 'F25', start_date: '2025-08-25' }, { term_code: 'S27', start_date: '2027-01-11' }]
const seats = (term, count, status = 'Enrolled') => Array.from({ length: count }, (_, i) => ({ term_code: term, student_id: `${term}-S${i}`, status }))
const DATA = rows({ terms: TERMS, enrollments: [...seats('F25', 6), ...seats('F26', 8), ...seats('F26', 3, 'Waitlisted'), { term_code: 'F26', student_id: 'F26-S0', status: 'Enrolled' }] })
const NOW = '2026-10-24T12:00:00.000Z'

test('headcount per term counts distinct enrolled students, in term order, and skips terms nobody enrolled in', () => {
  assert.deepEqual(termSummariesFromPublished(DATA), [
    { term: 'F25', headcount: 6, basis: 'current enrollments' },
    { term: 'F26', headcount: 8, basis: 'current enrollments' },
  ])
  assert.deepEqual(termSummariesFromPublished(rows({})), [])
})

test('a metric names the tables it reads', () => {
  assert.deepEqual(metricNeeds(getMetric('housing.occupancy')).sort(), ['housingBuildings', 'housingRooms'])
  assert.deepEqual(metricNeeds(getMetric('enrollment.headcount')), ['termSummaries'])
})

test('the headcount dashboard is read from published enrollments, with no demonstration data in it', () => {
  const handlers = createReportsReadHandlersFromPublished(DATA, { demonstration: false, now: () => NOW })
  const result = handlers['highered.reports.dashboard']({ query: { name: 'enrollment' } })
  assert.equal(result.found, true)
  assert.equal(result.asOf, NOW)
  assert.equal(result.dataset, 'published-by-the-college')
  assert.match(JSON.stringify(result.rows), /F25/)
  assert.doesNotMatch(JSON.stringify(result.rows), /F23|F24|"S26"/)
})

test('a metric whose records were not published is "not loaded", never zero', () => {
  const handlers = createReportsReadHandlersFromPublished(DATA, { demonstration: false, now: () => NOW })
  for (const [unit, query] of [['highered.reports.dashboard', { name: 'housing' }], ['highered.reports.metric', { metric: 'registration.enrolled_seats' }], ['highered.reports.metric', { metric: 'compliance.attestation_rate' }]]) {
    const answer = handlers[unit]({ query })
    assert.equal(answer.found, false, `${unit} ${JSON.stringify(query)}`)
    assert.equal(answer.notLoaded, true)
    assert.match(answer.message, /not loaded yet/)
  }
})

test('tables composed from the other readers make their metrics available, and empty ones do not', () => {
  const composed = { enrollments: seats('F26', 8).map((row) => ({ term: row.term_code, status: 'enrolled' })), holds: [] }
  assert.deepEqual(Object.keys(reportTablesFromPublished(DATA, composed)).sort(), ['enrollments', 'termSummaries'])
  const handlers = createReportsReadHandlersFromPublished(DATA, { tables: composed, demonstration: false, now: () => NOW })
  const seatsAnswer = handlers['highered.reports.metric']({ query: { metric: 'registration.enrolled_seats', by: 'term' } })
  assert.equal(seatsAnswer.found, true)
  assert.match(JSON.stringify(seatsAnswer.rows), /F26/)
  assert.equal(handlers['highered.reports.metric']({ query: { metric: 'registration.open_holds' } }).notLoaded, true)
})

test('with nothing published the reads are the demonstration data, or "not loaded" when it is off', () => {
  const demo = createReportsReadHandlersFromPublished(rows({}))
  assert.equal(demo['highered.reports.dashboard']({ query: { name: 'enrollment' } }).found, true)
  const off = createReportsReadHandlersFromPublished(rows({}), { demonstration: false })
  assert.equal(off['highered.reports.dashboard']({ query: { name: 'enrollment' } }).notLoaded, true)
  assert.equal(off['highered.reports.metric']({ query: { metric: 'enrollment.headcount' } }).notLoaded, true)
})

test('with demonstration on, a table nothing was published for falls back and a published one wins', () => {
  const handlers = createReportsReadHandlersFromPublished(DATA, { now: () => NOW })
  assert.equal(handlers['highered.reports.dashboard']({ query: { name: 'housing' } }).found, true)
  const headcount = handlers['highered.reports.metric']({ query: { metric: 'enrollment.headcount', by: 'term' } })
  assert.doesNotMatch(JSON.stringify(headcount.rows), /F23/)
})
