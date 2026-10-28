import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { createStudentHealthReadHandlers, createStudentHealthService } from './index.js'

const service = createStudentHealthService()
const consented = (input) => ({ ...input, actor:{ id:input.subject, roles:['student'] }, consentScopes:['student-health:agent'] })
const rawHandler = createStudentHealthReadHandlers(service)['highered.student-health.immunization']
const handler = (input) => rawHandler(consented(input))

test('the immunization answer is status and wording only', () => {
  const [row] = service.overdue()
  const answer = handler({ subject: row.studentId })
  assert.equal(answer.found, true)
  assert.equal(answer.cleared, false)
  assert.deepEqual(Object.keys(answer).sort(), ['cleared', 'found', 'intakeStatus', 'message', 'routedTo'])
  assert.equal(handler({ subject: 'S0' }).found, false)
})

test('a student whose intake is complete is told they are cleared', () => {
  const done = service.tables.healthIntakes.find((row) => row.intakeStatus === 'complete')
  assert.equal(handler({ subject: done.studentId }).cleared, true)
})

const appointmentHandler = (rows) => (input) => createStudentHealthReadHandlers(createStudentHealthService({ ...dataset, tables: { ...dataset.tables, healthAppointments: rows } }))['highered.student-health.appointment'](consented(input))
const dataset = defaultDataset()
const mine = dataset.tables.healthIntakes[0].studentId
const noIntake = 'S-no-intake'
const asOf = Date.parse(dataset.meta.asOf)
const at = (days) => new Date(asOf + days * 86400000).toISOString()
const SECRET = { reason: 'Anxiety follow-up', clinician: 'Dr. Reyes', note: 'Discussed medication', diagnosis: 'F41.1' }
const ROWS = [
  { id: 'A1', studentId: mine, startsAt: at(5), place: 'Student Health Services, Wellness Hall', kind: 'clinic', status: 'scheduled', ...SECRET },
  { id: 'A2', studentId: mine, startsAt: at(2), place: 'Telehealth', kind: 'telehealth', status: 'scheduled', ...SECRET },
  { id: 'A3', studentId: mine, startsAt: at(-10), place: 'Student Health Services, Wellness Hall', kind: 'immunization', status: 'completed', ...SECRET },
  { id: 'A4', studentId: mine, startsAt: at(8), place: 'Student Health Services', kind: 'clinic', status: 'cancelled', ...SECRET },
  { id: 'A5', studentId: 'someone-else', startsAt: at(1), place: 'Elsewhere', kind: 'clinic', status: 'scheduled' },
]

test('with no appointment data the handler says so and invents nothing', () => {
  const answer = createStudentHealthReadHandlers(service)['highered.student-health.appointment'](consented({ subject: mine }))
  assert.equal(answer.found, false)
  assert.match(answer.message, /not recorded/)
  assert.deepEqual(Object.keys(answer).sort(), ['found', 'message'])
})

test('an appointment answer is time, place, kind and state, soonest first, and never a reason, clinician or note', () => {
  const answer = appointmentHandler(ROWS)({ subject: mine })
  assert.equal(answer.found, true)
  assert.deepEqual(answer.upcoming.map((item) => item.id), ['A2', 'A1'])
  assert.equal(answer.next.id, 'A2')
  assert.deepEqual(answer.past.map((item) => item.id), ['A3', 'A4'].sort((a, b) => Date.parse(ROWS.find((r) => r.id === b).startsAt) - Date.parse(ROWS.find((r) => r.id === a).startsAt)))
  assert.deepEqual(Object.keys(answer.next).sort(), ['id', 'kind', 'place', 'startsAt', 'status'])
  const text = JSON.stringify(answer)
  for (const secret of Object.values(SECRET)) assert.equal(text.includes(secret), false, secret)
  assert.equal(text.includes('Elsewhere'), false, 'another student’s appointment never appears')
})

test('a person with no intake, or no appointments, or an odd row, gets a plain answer', () => {
  const run = appointmentHandler([...ROWS, { id: 'A6', studentId: mine, startsAt: 'soon', place: 'x', kind: 'massage', status: 'weird' }])
  assert.equal(run({ subject: noIntake }).found, false)
  assert.equal(run({ subject: noIntake }).message, 'No health intake is on file for this person.')
  const other = dataset.tables.healthIntakes.find((row) => row.studentId !== mine).studentId
  assert.match(run({ subject: other }).message, /No health appointment is on file/)
  assert.equal(run({ subject: mine }).found, true, 'a row with an unreadable time is ignored, not an error')
  const odd = appointmentHandler([{ id: 'B1', studentId: mine, startsAt: at(3), place: 'P'.repeat(500), kind: 'massage', status: 'weird' }])({ subject: mine }).next
  assert.equal(odd.kind, 'visit')
  assert.equal(odd.status, 'scheduled')
  assert.equal(odd.place.length, 120)
})

test('reading appointments changes nothing', () => {
  const rows = structuredClone(ROWS)
  const before = JSON.stringify(rows)
  const answer = appointmentHandler(rows)({ subject: mine })
  answer.upcoming.length = 0
  answer.past.push({ id: 'forged' })
  assert.equal(JSON.stringify(rows), before)
})
