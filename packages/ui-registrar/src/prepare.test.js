import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { PHASE_CHECKS, phaseOf, readCalendar } from './prepare-model.js'
import { PREPARE_MESSAGES } from './prepare-copy.js'
import { renderCommandCenter } from './command-center-view.js'

// Step 8.23.18: the phase comes from the recorded calendar only, and says so when there is none.
const CAL = { term: 'S27', termStart: '2027-01-11', addDropEnd: '2027-01-25', census: '2027-02-01', midterm: '2027-03-08', termEnd: '2027-05-07', conferral: '2027-05-22' }
const at = (day) => Date.parse(`${day}T12:00:00Z`)
const state = (over = {}, language = 'en-US') => ({ role: 'registrar', remote: true, scheduleNow: '2026-10-18T14:00:00Z', preferences: { language, locale: language, timeZone: 'America/New_York' }, resources: {}, ...over })
const page = (s) => toHtml(renderCommandCenter(s))

test('the phase follows the recorded dates, from a year out to after the term', () => {
  const phases = [['2025-10-01', 'curriculum'], ['2026-04-01', 'demand'], ['2026-08-01', 'schedule'], ['2026-10-18', 'registration'], ['2026-12-20', 'final'], ['2027-01-12', 'start'], ['2027-02-10', 'census'], ['2027-03-10', 'midterm'], ['2027-04-01', 'endprep'], ['2027-05-10', 'end'], ['2027-06-01', 'post']]
  for (const [day, phase] of phases) assert.equal(phaseOf(CAL, at(day)).phase, phase, day)
  assert.equal(phaseOf(CAL, at('2026-10-18')).next.id, 'termStart')
  assert.equal(phaseOf(CAL, at('2027-06-01')).next, null)
  assert.deepEqual(Object.keys(PHASE_CHECKS).sort(), phases.map(([, phase]) => phase).sort())
})

test('a calendar without a term start and end, or with dates out of order, gives no phase', () => {
  for (const bad of [null, {}, { termStart: '2027-01-11' }, { ...CAL, termEnd: '2026-01-01' }, { ...CAL, census: '2026-12-01' }, { ...CAL, midterm: 'March' }]) assert.equal(phaseOf(bad, at('2027-02-10')), null, JSON.stringify(bad))
  assert.equal(readCalendar({ termStart: '2027-01-11', termEnd: '2027-05-07' }).term, '')
})

test('without a recorded calendar the panel says so and shows no phase; connected has none yet', () => {
  const out = page(state())
  assert.match(out, /data-prepare-state="none"/); assert.match(out, /No calendar recorded/)
  assert.doesNotMatch(out, /data-prepare-phase|data-prepare-checks/)
  assert.match(page(state({ academicCalendar: { termStart: 'soon' } })), /data-prepare-state="unreadable"/)
})

test('with a recorded calendar it names the phase, the next date and that phase\'s checks, and counts only what was read', () => {
  const out = page(state({ academicCalendar: CAL }))
  assert.match(out, /data-prepare-phase="registration"/); assert.match(out, /Now: 1 to 3 months before the term/); assert.match(out, /Next: the term starts, January 11, 2027/)
  assert.deepEqual([...out.matchAll(/data-check="(\w+)"/g)].map((m) => m[1]), PHASE_CHECKS.registration.filter((id) => ['studentHolds', 'unregisteredStudents', 'registrationExceptions', 'petitions'].includes(id)), 'only the checks this screen can count are listed; the rest are explained by About this page')
  assert.match(out, /data-check="studentHolds"[^]*Not loaded/, 'a countable figure that was not read is Not loaded')
  assert.doesNotMatch(out, /data-check="waitlists"|No count is served/)
  assert.doesNotMatch(out, /data-prepare-demo/)
})

test('the demonstration host carries a labelled calendar, and a registration exception count comes from the inbox', () => {
  const demo = page({ ...state(), remote: false, proposals: [], applications: [], scheduleNow: '2027-01-20T14:00:00Z' })
  assert.match(demo, /data-prepare-demo/); assert.match(demo, /Sample dates/); assert.match(demo, /data-prepare-phase="start"/)
  const read = page(state({ academicCalendar: CAL, scheduleNow: '2026-12-20T14:00:00Z', resources: { inbox: { status: 'loaded', data: { queue: [{ id: 'a', workUnitIds: ['x'] }, { id: 'b', workUnitIds: ['y'] }], recent: [] } } } }))
  assert.match(read, /data-prepare-phase="final"/); assert.match(read, /data-check="registrationExceptions"[^]*>2</)
})

test('Spanish shows the panel in Spanish and both catalogs have the same keys', () => {
  const out = page(state({ academicCalendar: CAL }, 'es-US'))
  assert.match(out, /Prepararse/); assert.match(out, /Ahora: 1 a 3 meses antes/); assert.match(out, /Siguiente: comienza el período, 11 de enero de 2027/)
  assert.deepEqual(Object.keys(PREPARE_MESSAGES['es-US']).sort(), Object.keys(PREPARE_MESSAGES['en-US']).sort())
})
