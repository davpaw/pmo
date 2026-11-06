import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import { createEvent } from '../../../src/contracts/event.js'
import {
  createEventBackbone, createEventLog, getEventBackbone, loadScenario, clearState,
  placeAidHold, confirmAid, acceptOfferAndMatriculate, submitRegistration, startTerm,
} from '@highered/demo-state'
import { createMemoryStorage } from '../../demo-state/src/audit-log.js'
import {
  ENTITY_TYPES, RELATIONS, createGraph, createInstitutionTwin, buildTwinSeed, buildDemoTwinSeed, connectTwin,
} from './index.js'

const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

beforeEach(() => {
  globalThis.localStorage = makeStorage()
})

const MATEO = { type: 'student', id: 'enrollee' }
const ev = (type, studentId, statusPatch, at, extra = {}) => createEvent({
  type, at, entityRefs: [{ type: 'student', id: studentId }], payload: { statusPatch, ...extra },
})

/* ------------------------------------------------------------ model */

test('the model names the entities the plan calls for and keeps relations within them', () => {
  for (const type of ['student', 'program', 'requirement', 'course', 'section', 'faculty', 'room', 'aid_award', 'account', 'credential', 'outcome']) {
    assert.ok(ENTITY_TYPES.includes(type), type)
  }
  for (const [name, { from, to }] of Object.entries(RELATIONS)) {
    for (const type of [...from, ...to]) assert.ok(ENTITY_TYPES.includes(type), `${name} uses unknown type ${type}`)
  }
})

test('the graph refuses an unknown relation, a wrong endpoint, or a missing entity', () => {
  const graph = createGraph()
  graph.upsertEntity({ type: 'student', id: 's1' })
  graph.upsertEntity({ type: 'program', id: 'p1' })
  graph.upsertEntity({ type: 'room', id: 'r1' })
  assert.throws(() => graph.link({ type: 'student', id: 's1' }, 'befriends', { type: 'program', id: 'p1' }), /unknown relation/)
  assert.throws(() => graph.link({ type: 'student', id: 's1' }, 'pursues', { type: 'room', id: 'r1' }), /cannot end at a room/)
  assert.throws(() => graph.link({ type: 'student', id: 's1' }, 'pursues', { type: 'program', id: 'nope' }), /must both exist/)
  assert.throws(() => graph.upsertEntity({ type: 'wizard', id: 'w' }), /unknown entity type/)
  graph.link({ type: 'student', id: 's1' }, 'pursues', { type: 'program', id: 'p1' })
  graph.link({ type: 'student', id: 's1' }, 'pursues', { type: 'program', id: 'p1' })
  assert.equal(graph.related({ type: 'student', id: 's1' }, 'pursues').length, 1)
  assert.deepEqual(graph.related({ type: 'program', id: 'p1' }, 'pursues', { direction: 'in' }).map((e) => e.id), ['s1'])
})

/* ------------------------------------------------------------ seed */

test('the seed builds students, accounts, aid and a program graph from the repo fixtures', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  assert.equal(twin.entities('student').length, 4)
  assert.equal(twin.getEntity(MATEO).attributes.name, 'Mateo Brooks')
  assert.equal(twin.related(MATEO, 'owns_account').length, 1)
  assert.equal(twin.related(MATEO, 'holds_award')[0].attributes.status, 'Pending')
  assert.deepEqual(twin.related(MATEO, 'pursues').map((p) => p.id), ['chem-bs'])
  // a guest is not a student, an educator is faculty
  assert.equal(twin.getEntity({ type: 'student', id: 'guest' }), null)
  assert.equal(twin.getEntity({ type: 'faculty', id: 'educator' }).attributes.name, 'Dr. Elena Park')
})

test('a program reaches its courses and sections, and its credential', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  const program = { type: 'program', id: 'chem-bs' }
  const requirements = twin.related(program, 'requires')
  const courses = requirements.flatMap((requirement) => twin.related(requirement, 'satisfied_by'))
  assert.deepEqual(courses.map((course) => course.id).sort(), ['CHEM-201', 'MATH-140'])
  const sections = twin.related({ type: 'course', id: 'CHEM-201' }, 'offered_as')
  assert.deepEqual(sections.map((section) => section.id), ['CHEM-201-01'])
  assert.equal(twin.related(sections[0], 'taught_by')[0].attributes.name, 'Dr. Elena Park')
  assert.equal(twin.related(sections[0], 'meets_in')[0].id, 'sci-101')
  assert.equal(twin.related(program, 'awards').length, 1)
})

test('buildTwinSeed takes catalog-shaped plans without importing the catalog', () => {
  const seed = buildTwinSeed({
    users: [],
    academicPlans: [{ id: 'cs-major', programId: 'CS', title: 'CS', type: 'major', requirements: [{ id: 'core', label: 'Core', type: 'course', courseIds: ['CS-101'] }] }],
  })
  const twin = createInstitutionTwin({ seed })
  assert.equal(twin.related({ type: 'requirement', id: 'cs-major:core' }, 'satisfied_by')[0].id, 'CS-101')
})

/* ------------------------------------------------------- projections */

test('the lifecycle projection starts where the seed says and derives the stage with the contract', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  assert.equal(twin.getEntity(MATEO).derived.lifecycle.stage, 'prospect')
  assert.equal(twin.getEntity({ type: 'student', id: 'recruit' }).derived.lifecycle.stage, 'prospect')
})

test('replaying the narrative moves a student through the lifecycle and records each transition', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(createEvent({ type: 'scenario.loaded', at: '2026-09-01T00:00:01.000Z', payload: { students: { enrollee: { status: { applicationStatus: 'admitted', activeHolds: 0, holdSeverity: 'none', holds: [] } } } } }))
  assert.equal(twin.getEntity(MATEO).derived.lifecycle.stage, 'admitted')

  twin.apply(ev('enrollment.accepted', 'enrollee', { offerAccepted: true, matriculationComplete: true }, '2026-09-02T00:00:00.000Z'))
  twin.apply(ev('registration.submitted', 'enrollee', { registrationStatus: 'registered' }, '2026-09-03T00:00:00.000Z'))
  twin.apply(ev('term.started', 'enrollee', { activeTerm: true }, '2026-09-04T00:00:00.000Z'))

  const { lifecycle } = twin.getEntity(MATEO).derived
  assert.equal(lifecycle.stage, 'active_student')
  assert.deepEqual(lifecycle.history.map((step) => `${step.from}>${step.to}`), ['admitted>enrolled', 'enrolled>registered', 'registered>active_student'])
  assert.equal(lifecycle.since, '2026-09-04T00:00:00.000Z')
})

test('aid risk explains itself, and clears when the hold clears', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(createEvent({ type: 'scenario.loaded', payload: { students: { enrollee: { status: { applicationStatus: 'admitted', activeHolds: 1, holdSeverity: 'high', financialAid: 'Pending', holds: [] } } } } }))
  const before = twin.getEntity(MATEO).derived.aidRisk
  assert.equal(before.level, 'high')
  assert.equal(before.reasons.length, 2)
  assert.match(before.reasons[0], /high-severity hold/)

  twin.apply(ev('aid.confirmed', 'enrollee', { financialAid: 'Active', activeHolds: 0, holdSeverity: 'none', holds: [] }, '2026-09-02T00:00:00.000Z'))
  const after = twin.getEntity(MATEO).derived.aidRisk
  assert.equal(after.level, 'low')
  assert.deepEqual(after.reasons, [])
})

test('aid risk does not flag people who have no aid, or aid still pending before admission', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  assert.equal(twin.getEntity({ type: 'student', id: 'recruit' }).derived.aidRisk.level, 'low')
})

test('section demand counts distinct students against seats', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  const course = { type: 'course', id: 'MATH-140' }
  assert.deepEqual(
    { seats: twin.getEntity(course).derived.sectionDemand.seats, demand: twin.getEntity(course).derived.sectionDemand.demand },
    { seats: 2, demand: 0 },
  )
  const register = (id, at) => createEvent({
    type: 'registration.submitted', at,
    entityRefs: [{ type: 'student', id }, { type: 'course', id: 'MATH-140' }],
    payload: { statusPatch: {}, courses: ['MATH-140'] },
  })
  twin.apply(register('enrollee', '2026-09-01T00:00:00.000Z'))
  twin.apply(register('enrollee', '2026-09-01T00:00:01.000Z'))
  assert.equal(twin.getEntity(course).derived.sectionDemand.demand, 1)
  assert.equal(twin.getEntity(course).derived.sectionDemand.status, 'open')
  twin.apply(register('student-full', '2026-09-01T00:00:02.000Z'))
  assert.equal(twin.getEntity(course).derived.sectionDemand.status, 'full')
  twin.apply(register('student-part-staff', '2026-09-01T00:00:03.000Z'))
  assert.equal(twin.getEntity(course).derived.sectionDemand.status, 'over')
  assert.equal(twin.getEntity(course).derived.sectionDemand.remaining, -1)
})

test('sections opened for a term add seats for that term only, and a reset removes them', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  const course = { type: 'course', id: 'CS-250' }
  const opened = (at, id = 'CS-250-2027-spring-N1') => createEvent({
    type: 'scheduling.sections_opened', at, entityRefs: [course],
    payload: { courseId: 'CS-250', termId: '2027-spring', sections: [{ id, capacity: 20 }] },
  })
  assert.deepEqual(twin.getEntity(course).derived.sectionDemand.addedSeatsByTerm, {})

  twin.apply(opened('2026-10-18T00:00:00.000Z'))
  const view = twin.getEntity(course).derived.sectionDemand
  assert.deepEqual(view.addedSeatsByTerm, { '2027-spring': 20 })
  assert.equal(view.seats, 20, 'the catalog seats are unchanged')

  // the same section id is not counted twice
  twin.apply(opened('2026-10-18T00:00:01.000Z'))
  assert.equal(twin.getEntity(course).derived.sectionDemand.addedSeatsByTerm['2027-spring'], 20)

  twin.apply(createEvent({ type: 'scenario.reset', at: '2026-10-19T00:00:00.000Z' }))
  assert.deepEqual(twin.getEntity(course).derived.sectionDemand.addedSeatsByTerm, {})
})

test('sections opened for a course the catalog does not know are ignored', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(createEvent({
    type: 'scheduling.sections_opened', entityRefs: [{ type: 'course', id: 'ART-100' }],
    payload: { courseId: 'ART-100', termId: '2027-spring', sections: [{ id: 'ART-100-N1', capacity: 10 }] },
  }))
  assert.equal(twin.projection('sectionDemand').courses['ART-100'], undefined)
})

test('demand for a course the catalog does not know is still counted, with unknown supply', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(createEvent({ type: 'registration.submitted', entityRefs: [{ type: 'student', id: 'enrollee' }], payload: { courses: ['ART-100'] } }))
  const demand = twin.projection('sectionDemand').courses['ART-100']
  assert.equal(demand.demand, 1)
  assert.equal(demand.status, 'unknown')
})

/* --------------------------------------------------- program */

const programChanged = (studentId, to, at, extra = {}) => createEvent({
  type: 'academics.program_changed', at, entityRefs: [{ type: 'student', id: studentId }, { type: 'program', id: to }], payload: { programChange: { to, ...extra } },
})

test('a program change moves the student and keeps the history; a repeat to the same program does not', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  const student = { type: 'student', id: 'student-full' }
  assert.equal(twin.getEntity(student).derived.program.programId, 'bio-bs')
  twin.apply(programChanged('student-full', 'cs-bs', '2026-10-17T12:00:00.000Z'))
  twin.apply(programChanged('student-full', 'cs-bs', '2026-10-18T12:00:00.000Z'))
  const { program } = twin.getEntity(student).derived
  assert.equal(program.programId, 'cs-bs')
  assert.equal(program.since, '2026-10-17T12:00:00.000Z')
  assert.deepEqual(program.history.map(({ from, to }) => [from, to]), [['bio-bs', 'cs-bs']])
  assert.equal(twin.getEntity({ type: 'student', id: 'enrollee' }).derived.program.programId, 'chem-bs', 'others are untouched')
})

test('a scenario reset puts every student back on the seeded program', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(programChanged('student-full', 'cs-bs', '2026-10-17T12:00:00.000Z'))
  twin.apply(createEvent({ type: 'scenario.reset', at: '2026-10-18T00:00:00.000Z' }))
  assert.equal(twin.getEntity({ type: 'student', id: 'student-full' }).derived.program.programId, 'bio-bs')
})

test('program changes survive a rebuild', () => {
  const live = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  live.apply(programChanged('student-full', 'cs-bs', '2026-10-17T12:00:00.000Z'))
  assert.deepEqual(live.rebuild().projection('program'), live.projection('program'))
})

/* --------------------------------------------------- finance */

const money = (type, studentId, at, payload) => createEvent({ type, at, entityRefs: [{ type: 'student', id: studentId }], payload })

test('finance folds payments, aid and plan decisions per student and shows counts and totals overall', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  assert.equal(twin.projection('finance').students, 0)
  assert.equal(twin.getEntity({ type: 'student', id: 'student-full' }).derived.finance, undefined)
  twin.applyAll([
    money('finances.payment_posted', 'student-full', '2026-10-17T12:00:00.000Z', { amountCents: 40000 }),
    money('finances.payment_posted', 'student-full', '2026-10-18T12:00:00.000Z', { amountCents: 10000 }),
    money('student_aid.aid_disbursed', 'student-full', '2026-10-18T13:00:00.000Z', { amountCents: 250000 }),
    money('finances.payment_plan_proposed', 'enrollee', '2026-10-18T14:00:00.000Z', {}),
    createEvent({ type: 'finances.plan_terms_changed', at: '2026-10-19T00:00:00.000Z', payload: { maxInstallments: 6 } }),
  ])
  const full = twin.getEntity({ type: 'student', id: 'student-full' }).derived.finance
  assert.deepEqual([full.paymentsCents, full.aidDisbursedCents, full.planStatus, full.since], [50000, 250000, null, '2026-10-17T12:00:00.000Z'])
  assert.equal(twin.getEntity({ type: 'student', id: 'enrollee' }).derived.finance.planStatus, 'proposed')
  twin.apply(money('finances.payment_plan_decided', 'enrollee', '2026-10-19T09:00:00.000Z', { decision: 'approved' }))
  const overall = twin.projection('finance')
  assert.deepEqual([overall.basis, overall.students, overall.paymentsCents, overall.aidDisbursedCents, overall.termsChanges], ['events', 2, 50000, 250000, 1])
  assert.deepEqual(overall.plans, { proposed: 0, approved: 1, declined: 0 })
  assert.equal(JSON.stringify(overall).includes('student-full'), false)
})

test('finance ignores an amount that is not a whole number above zero, an unknown decision and a student the twin does not know', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.applyAll([
    money('finances.payment_posted', 'student-full', '2026-10-17T12:00:00.000Z', { amountCents: -500 }),
    money('finances.payment_posted', 'student-full', '2026-10-17T12:01:00.000Z', { amountCents: 12.5 }),
    money('finances.payment_posted', 'student-full', '2026-10-17T12:02:00.000Z', { amountCents: '100' }),
    money('finances.payment_plan_decided', 'student-full', '2026-10-17T12:03:00.000Z', { decision: 'maybe' }),
    money('finances.payment_posted', 'nobody', '2026-10-17T12:04:00.000Z', { amountCents: 100 }),
  ])
  const overall = twin.projection('finance')
  assert.deepEqual([overall.paymentsCents, overall.plans.approved, overall.plans.declined], [0, 0, 0])
  assert.equal(twin.getEntity({ type: 'student', id: 'student-full' }).derived.finance.planStatus, null)
})

test('a scenario reset clears finance activity, and a rebuild gives the same finance state', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(money('student_aid.aid_disbursed', 'student-full', '2026-10-17T12:00:00.000Z', { amountCents: 5000 }))
  assert.deepEqual(twin.rebuild().projection('finance'), twin.projection('finance'))
  twin.apply(createEvent({ type: 'scenario.reset', at: '2026-10-18T00:00:00.000Z' }))
  assert.equal(twin.projection('finance').aidDisbursedCents, 0)
  assert.equal(twin.projection('finance').students, 0)
})

/* --------------------------------------------------- rebuild and asOf */

test('applying the same event twice changes nothing', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  const event = ev('aid.confirmed', 'enrollee', { financialAid: 'Active' }, '2026-09-02T00:00:00.000Z')
  assert.equal(twin.apply(event), true)
  assert.equal(twin.apply(event), false)
  assert.equal(twin.info().eventCount, 1)
})

test('a rebuilt twin has exactly the same projections as the one that applied events live', () => {
  const live = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  live.applyAll([
    createEvent({ type: 'scenario.loaded', at: '2026-09-01T00:00:00.000Z', payload: { students: { enrollee: { status: { applicationStatus: 'admitted' } } } } }),
    ev('enrollment.accepted', 'enrollee', { offerAccepted: true, matriculationComplete: true }, '2026-09-02T00:00:00.000Z'),
    createEvent({ type: 'registration.submitted', at: '2026-09-03T00:00:00.000Z', entityRefs: [{ type: 'student', id: 'enrollee' }], payload: { statusPatch: { registrationStatus: 'registered' }, courses: ['CHEM-201'] } }),
  ])
  const rebuilt = live.rebuild()
  for (const name of live.info().projections) assert.deepEqual(rebuilt.projection(name), live.projection(name), name)
})

test('asOf answers for an earlier moment without disturbing the present', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.applyAll([
    createEvent({ type: 'scenario.loaded', at: '2026-09-01T00:00:00.000Z', payload: { students: { enrollee: { status: { applicationStatus: 'admitted' } } } } }),
    ev('enrollment.accepted', 'enrollee', { offerAccepted: true, matriculationComplete: true }, '2026-09-02T00:00:00.000Z'),
    ev('registration.submitted', 'enrollee', { registrationStatus: 'registered' }, '2026-09-03T00:00:00.000Z'),
  ])
  assert.equal(twin.asOf('2026-09-01T12:00:00.000Z').getEntity(MATEO).derived.lifecycle.stage, 'admitted')
  assert.equal(twin.asOf('2026-09-02T12:00:00.000Z').getEntity(MATEO).derived.lifecycle.stage, 'enrolled')
  assert.equal(twin.asOf('2026-08-01T00:00:00.000Z').getEntity(MATEO).derived.lifecycle.stage, 'prospect')
  assert.equal(twin.getEntity(MATEO).derived.lifecycle.stage, 'registered')
  assert.throws(() => twin.asOf('yesterday-ish'), /ISO timestamp/)
})

test('a reset starts a new timeline instead of carrying the old one over', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.apply(ev('aid.hold_placed', 'enrollee', { activeHolds: 1, holdSeverity: 'high' }, '2026-09-01T00:00:00.000Z'))
  twin.apply(createEvent({ type: 'registration.submitted', at: '2026-09-01T00:00:01.000Z', entityRefs: [{ type: 'student', id: 'enrollee' }], payload: { courses: ['MATH-140'] } }))
  assert.equal(twin.getEntity(MATEO).derived.aidRisk.blockingHold, true)
  twin.apply(createEvent({ type: 'scenario.reset', at: '2026-09-02T00:00:00.000Z' }))
  assert.equal(twin.getEntity(MATEO).derived.aidRisk.blockingHold, true, 'the seeded Mateo has a medium hold of his own')
  assert.equal(twin.getEntity(MATEO).derived.lifecycle.history.length, 0)
  assert.equal(twin.getEntity({ type: 'course', id: 'MATH-140' }).derived.sectionDemand.demand, 0)
})

test('querying an unknown entity or projection is explicit', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  assert.equal(twin.getEntity({ type: 'student', id: 'nobody' }), null)
  assert.deepEqual(twin.related({ type: 'student', id: 'nobody' }, 'pursues'), [])
  assert.throws(() => twin.projection('nope'), /Unknown projection/)
})

test('callers cannot reach into twin state through what the query API returns', () => {
  const twin = createInstitutionTwin({ seed: buildDemoTwinSeed() })
  twin.getEntity(MATEO).attributes.name = 'Tampered'
  twin.projection('lifecycle').students.enrollee.stage = 'registered'
  assert.equal(twin.getEntity(MATEO).attributes.name, 'Mateo Brooks')
  assert.equal(twin.getEntity(MATEO).derived.lifecycle.stage, 'prospect')
})

/* ---------------------------------------------------------- live */

test('a twin connected to a backbone replays the log and then follows it', () => {
  const backbone = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  backbone.publish(ev('aid.hold_placed', 'enrollee', { activeHolds: 1, holdSeverity: 'high' }, '2026-09-01T00:00:00.000Z'))
  const { twin, disconnect } = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone })
  assert.equal(twin.info().eventCount, 1)
  backbone.publish(ev('aid.confirmed', 'enrollee', { activeHolds: 0, holdSeverity: 'none', holds: [] }, '2026-09-02T00:00:00.000Z'))
  assert.equal(twin.info().eventCount, 2)
  assert.equal(twin.getEntity(MATEO).derived.aidRisk.blockingHold, false)
  disconnect()
  backbone.publish(ev('aid.hold_placed', 'enrollee', { activeHolds: 1 }, '2026-09-03T00:00:00.000Z'))
  assert.equal(twin.info().eventCount, 2)
})

// A backbone that, like the platform's event store, hands each reader only the events about students it may see.
const readerBackbone = (inner, calls = []) => {
  const allowed = (options, event) => !options?.actor
    || event.entityRefs.every((ref) => ref.type !== 'student' || options.actor.students.includes(ref.id))
  return {
    filtersByActor: true,
    events: (...args) => { calls.push(['events', ...args]); return inner.events().filter((event) => allowed(args[0], event)) },
    subscribe: (pattern, listener, ...rest) => {
      calls.push(['subscribe', pattern, ...rest])
      return inner.subscribe(pattern, (event) => { if (allowed(rest[0], event)) listener(event) })
    },
  }
}

test('a twin built for an actor passes the actor to the store and holds only what that actor may see', () => {
  const inner = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  inner.publish(ev('aid.hold_placed', 'enrollee', { activeHolds: 1, holdSeverity: 'high' }, '2026-09-01T00:00:00.000Z'))
  const calls = []
  const backbone = readerBackbone(inner, calls)
  const build = (actor) => connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone, actor })

  const everyone = { id: 'registrar-1', students: ['enrollee'] }
  const nobody = { id: 'advisor-2', students: [] }
  const permitted = build(everyone)
  const refused = build(nobody)
  const plain = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: inner })

  // the actor reaches the store on the replay and on the subscription
  assert.deepEqual(calls.filter(([, ...rest]) => rest.some((item) => item?.actor)).map(([kind]) => kind).sort(), ['events', 'events', 'subscribe', 'subscribe'])

  // an authorised actor's twin is the twin it would have been without the filter
  assert.deepEqual(permitted.twin.getEntity(MATEO).derived, plain.twin.getEntity(MATEO).derived)
  assert.equal(permitted.twin.info().eventCount, 1)

  // an actor without access gets no events about the student, replayed or live
  assert.equal(refused.twin.info().eventCount, 0)
  inner.publish(ev('aid.confirmed', 'enrollee', { activeHolds: 0, holdSeverity: 'none', holds: [] }, '2026-09-02T00:00:00.000Z'))
  assert.equal(refused.twin.info().eventCount, 0)
  assert.equal(permitted.twin.info().eventCount, 2)
  assert.equal(permitted.twin.getEntity(MATEO).derived.aidRisk.blockingHold, false)
  for (const connection of [permitted, refused, plain]) connection.disconnect()
})

test('a twin cannot be built for an actor on a backbone that does not filter by actor', () => {
  const inner = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  assert.throws(() => connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: inner, actor: { id: 'advisor-2' } }), /does not filter/)
})

test('a twin built with no actor calls the backbone exactly as before', () => {
  const inner = createEventBackbone({ log: createEventLog({ storage: createMemoryStorage() }) })
  const calls = []
  connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: readerBackbone(inner, calls) }).disconnect()
  assert.deepEqual(calls, [['subscribe', '*'], ['events']])
})

test('exit: a hold placed in one workspace is visible in another through the twin alone', () => {
  // The aid workspace observes the twin. It imports nothing from the workspace
  // that places the hold, and the workspace that places it knows nothing of the twin.
  const aidWorkspace = connectTwin({ twin: createInstitutionTwin({ seed: buildDemoTwinSeed() }), backbone: getEventBackbone() })

  loadScenario('narrative-b')
  assert.equal(aidWorkspace.twin.getEntity(MATEO).derived.lifecycle.stage, 'admitted')
  assert.equal(aidWorkspace.twin.getEntity(MATEO).derived.aidRisk.blockingHold, false)

  // another workspace acts
  placeAidHold('enrollee', { name: 'Mateo', severity: 'high', reason: 'unpaid balance' })
  const risk = aidWorkspace.twin.getEntity(MATEO).derived.aidRisk
  assert.equal(risk.blockingHold, true)
  assert.equal(risk.level, 'high')
  assert.equal(risk.reasons.length, 1)
  assert.match(risk.reasons[0], /high-severity hold/)

  // the rest of the story arrives the same way
  confirmAid('enrollee', { name: 'Mateo' })
  acceptOfferAndMatriculate('enrollee', { name: 'Mateo' })
  submitRegistration('enrollee', { name: 'Mateo', planId: 'plan-b', courses: ['CHEM-201', 'MATH-140'] })
  startTerm('enrollee', { name: 'Mateo' })
  assert.equal(aidWorkspace.twin.getEntity(MATEO).derived.lifecycle.stage, 'active_student')
  assert.equal(aidWorkspace.twin.getEntity({ type: 'course', id: 'MATH-140' }).derived.sectionDemand.demand, 1)

  // it matches what the portal itself would derive, and survives a rebuild from the log
  const rebuilt = createInstitutionTwin({ seed: buildDemoTwinSeed(), events: getEventBackbone().events() })
  assert.deepEqual(rebuilt.projection('lifecycle'), aidWorkspace.twin.projection('lifecycle'))

  clearState()
  assert.equal(aidWorkspace.twin.getEntity(MATEO).derived.lifecycle.history.length, 0)
  aidWorkspace.disconnect()
})
