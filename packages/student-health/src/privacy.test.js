import test from 'node:test'
import assert from 'node:assert/strict'
import { createHealthPilotDataset, createStudentHealthService, createStudentHealthWorkUnitHandlers, createHealthPilotWorkflow, HEALTH_CONSENT_SCOPE } from './index.js'
import { HEALTH_WORK_UNITS } from '../../../src/contracts/student-health.js'
const dataset=createHealthPilotDataset()
const subject=dataset.tables.healthIntakes[0].studentId
const own={ actor:{ id:subject, roles:['student'] }, subject, consentScopes:[HEALTH_CONSENT_SCOPE] }

test('all five work units fail closed before touching records without consent or identity', () => {
  let reads=0
  const service={ status(){ reads++; throw new Error('must not read') }, appointmentsFor(){ reads++ }, availability(){ reads++ } }
  const handlers=createStudentHealthWorkUnitHandlers(service)
  assert.deepEqual(Object.keys(handlers).sort(),[...HEALTH_WORK_UNITS].sort())
  for (const run of Object.values(handlers)) {
    assert.equal(run({ ...own, consentScopes:[], payload:{ kind:'absence-note' } }).consentRequired,true)
    assert.equal(run({ subject }).denied,true)
    assert.equal(run({ ...own, actor:{ id:'admin', roles:['institution-admin'] } }).denied,true)
    assert.equal(run({ ...own, subject:'other' }).denied,true)
  }
  assert.equal(reads,0)
})
test('staff need both subject consent and purpose; returned records omit poisoned clinical fields', () => {
  dataset.tables.healthAppointments[0].diagnosis='PRIVATE DIAGNOSIS'
  dataset.tables.healthAvailability[0].clinician='PRIVATE CLINICIAN'
  const handlers=createStudentHealthWorkUnitHandlers(createStudentHealthService(dataset))
  const staff={ ...own, actor:{ id:'health-worker', roles:['health-staff'] } }
  assert.equal(handlers[HEALTH_WORK_UNITS[0]](staff).denied,true)
  const answer=handlers[HEALTH_WORK_UNITS[0]]({ ...staff, query:{ accessReason:'student request' } })
  assert.equal(answer.next.id,'demo-visit-1')
  assert.equal(answer.availability.length,2)
  assert.ok(!JSON.stringify(answer).includes('PRIVATE'))
})
test('requests are typed proposals, never bookings or clinical message bodies', () => {
  const handlers=createStudentHealthWorkUnitHandlers(createStudentHealthService(dataset))
  const booking=handlers[HEALTH_WORK_UNITS[2]]({ ...own, payload:{ action:'book', slotId:'demo-slot-1' } })
  assert.equal(booking.ok,true); assert.equal(booking.recorded,false)
  assert.equal(handlers[HEALTH_WORK_UNITS[2]]({ ...own, payload:{ action:'cancel', appointmentId:'not-mine' } }).ok,false)
  assert.equal(handlers[HEALTH_WORK_UNITS[3]]({ ...own, payload:{} }).ok,true)
  assert.equal(handlers[HEALTH_WORK_UNITS[3]]({ ...own, payload:{ body:'PRIVATE' } }).ok,false)
  const note=handlers[HEALTH_WORK_UNITS[4]]({ ...own, payload:{ kind:'absence-note' } })
  assert.equal(note.proposal.requiresApproval,'health-staff')
})
test('the synthetic pilot clears views on withdrawal and only staff can decide another requester’s note', () => {
  const workflow=createHealthPilotWorkflow()
  assert.ok(workflow.view().blocked)
  workflow.setConsent(true)
  assert.ok(workflow.view().appointment.found)
  assert.equal(workflow.request('accommodation-note',{ kind:'absence-note' }).ok,true)
  const id=workflow.view().requests[0].id
  assert.equal(workflow.decide(id,'approved').ok,false)
  workflow.setRole('health-staff')
  assert.ok(workflow.view().blocked)
  assert.equal(workflow.setConsent(true).ok,false)
  workflow.setPurpose('record-review')
  assert.equal(workflow.decide(id,'approved').ok,false, 'a reason is required')
  assert.equal(workflow.decide(id,'approved','requirements-reviewed').ok,true)
  assert.equal(workflow.view().requests[0].decisionReason,'requirements-reviewed')
  assert.equal(workflow.decide(id,'declined').ok,false)
  workflow.setRole('student'); workflow.setConsent(false)
  const denied=workflow.view()
  assert.ok(denied.blocked); assert.deepEqual(denied.requests,[])
  assert.equal(denied.appointment,undefined)
})

test('availability remains usable before the first appointment and requests validate current slots and ownership', () => {
  const fresh = createHealthPilotDataset()
  fresh.tables.healthAppointments = []
  const handlers = createStudentHealthWorkUnitHandlers(createStudentHealthService(fresh))
  const answer = handlers[HEALTH_WORK_UNITS[0]](own)
  assert.equal(answer.found, false)
  assert.equal(answer.availability.length, 2)
  assert.equal(handlers[HEALTH_WORK_UNITS[2]]({ ...own, payload: { action: 'book', slotId: 'demo-slot-1' } }).ok, true)
  assert.equal(handlers[HEALTH_WORK_UNITS[2]]({ ...own, payload: { action: 'book', slotId: 'unavailable' } }).ok, false)
  delete fresh.tables.healthAppointments
  assert.equal(createStudentHealthWorkUnitHandlers(createStudentHealthService(fresh))[HEALTH_WORK_UNITS[0]](own).availability.length, 2)
  const existing = createStudentHealthWorkUnitHandlers(createStudentHealthService(createHealthPilotDataset()))
  for (const payload of [{ action: 'move', slotId: 'demo-slot-1', appointmentId: 'demo-visit-1' }, { action: 'cancel', appointmentId: 'demo-visit-1' }]) {
    assert.equal(existing[HEALTH_WORK_UNITS[2]]({ ...own, payload }).recorded, false)
  }
})
