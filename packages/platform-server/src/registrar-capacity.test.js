import test from 'node:test'
import assert from 'node:assert/strict'
import { courseCapacity } from './registrar-capacity.js'
import { createHarness } from './test-harness.js'

// Step 8.23.19: seats, forecast demand and graduating need per course, each input stated, nothing invented.
const section = (course, number, capacity, term = 'F26') => ({ term_code: term, course_code: course, section_code: number, capacity })
const enrol = (course, number, student, status = 'enrolled', term = 'F26') => ({ term_code: term, course_code: course, section_code: number, student_id: student, status })
const SECTIONS = [section('BIO 301', '01', 40), section('BIO 301', '02', 40), section('ENG 202', '01', 120), section('CS 310', '01', 90), section('OLD 100', '01', 10, 'F25')]
const FORECAST = { model: { id: 'demand', version: '3' }, dataAsOf: '2026-10-01', featureSources: ['registrations'], predictions: [
  { offeringId: 'BIO301', predictedDemand: 99, lowDemand: 90, highDemand: 110, confidence: 0.8 }, { offeringId: 'ENG202', predictedDemand: 134, lowDemand: 120, highDemand: 150, confidence: 0.8 }, { offeringId: 'CS310', predictedDemand: 84, lowDemand: 80, highDemand: 90, confidence: 0.8 }] }

test('with a forecast and needs it ranks shortages first and labels the forecast', () => {
  const out = courseCapacity({ sectionRows: SECTIONS, enrollmentRows: [enrol('BIO 301', '01', 's1'), enrol('BIO 301', '01', 's2', 'registered'), enrol('BIO 301', '02', 's3', 'waitlisted')], forecast: FORECAST, needs: { BIO301: 19 } })
  assert.deepEqual(out.inputs, { seats: 'available', forecast: 'available', graduating: 'available' })
  assert.deepEqual(out.forecast, { model: { id: 'demand', version: '3' }, dataAsOf: '2026-10-01' })
  assert.equal(out.term, 'F26')
  assert.deepEqual(out.rows.map((row) => [row.courseId, row.seats, row.forecastDemand, row.gap, row.graduatingNeed]), [['BIO301', 80, 99, -19, 19], ['ENG202', 120, 134, -14, 0], ['CS310', 90, 84, 6, 0]])
  assert.equal(out.rows[0].enrolled, 2, 'only enrolled students count; a waitlisted one does not'); assert.equal(out.rows[0].available, 78)
  assert.doesNotMatch(JSON.stringify(out), /s1|s2|s3/, 'students are counted, never named')
})

test('without a forecast or needs those inputs are not available and the figures are null, never zero', () => {
  const out = courseCapacity({ sectionRows: SECTIONS, enrollmentRows: [] })
  assert.deepEqual(out.inputs, { seats: 'available', forecast: 'not_available', graduating: 'not_available' })
  assert.equal(out.forecast, null)
  for (const row of out.rows) assert.deepEqual([row.forecastDemand, row.gap, row.graduatingNeed], [null, null, null])
  assert.deepEqual(out.rows.map((row) => row.courseId), ['BIO301', 'CS310', 'ENG202'], 'fewest seats left first')
})

test('a forecast that breaks the contract is refused and its reasons are returned, and a section with no capacity has no seat count', () => {
  const bad = courseCapacity({ sectionRows: SECTIONS, forecast: { ...FORECAST, featureSources: ['race'] } })
  assert.equal(bad.inputs.forecast, 'refused'); assert.equal(bad.forecast, null); assert.match(bad.forecastErrors.join(' '), /prohibited/)
  assert.ok(bad.rows.every((row) => row.forecastDemand === null))
  const unknown = courseCapacity({ sectionRows: [section('MA 101', '01', ''), section('MA 101', '02', 30)] })
  assert.deepEqual([unknown.rows[0].seats, unknown.rows[0].available, unknown.rows[0].gap], [null, null, null])
})

test('a term is chosen, the list is bounded and says so, and nothing published says seats are not available', () => {
  assert.equal(courseCapacity({ sectionRows: SECTIONS, term: 'F25' }).rows[0].courseId, 'OLD100')
  const many = courseCapacity({ sectionRows: Array.from({ length: 40 }, (_v, index) => section(`C ${100 + index}`, '01', 20)), limit: 25 })
  assert.deepEqual([many.rows.length, many.total, many.truncated], [25, 40, true])
  const none = courseCapacity({})
  assert.deepEqual([none.inputs.seats, none.term, none.rows], ['not_available', null, []])
})

test('the route is for the registrar only and says what was not available', async () => {
  const h = createHarness()
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/registrar/course-capacity')).status, 403)
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/registrar/course-capacity')).status, 403)
  const mine = await h.call('registrar-1', 'GET', '/v1/platform/registrar/course-capacity')
  assert.equal(mine.status, 200)
  assert.deepEqual(mine.body.inputs, { seats: 'not_available', forecast: 'not_available', graduating: 'not_available' })
})

test('a host that supplies a forecast and needs gets them through the route', async () => {
  const h = createHarness({ apiOptions: { capacityInputs: () => ({ forecast: FORECAST, needs: { BIO301: 19 } }) } })
  const mine = await h.call('registrar-1', 'GET', '/v1/platform/registrar/course-capacity')
  assert.deepEqual([mine.body.inputs.forecast, mine.body.inputs.graduating], ['available', 'available'])
})
