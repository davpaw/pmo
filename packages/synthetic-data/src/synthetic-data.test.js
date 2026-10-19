import assert from 'node:assert/strict'
import test from 'node:test'
import { PITT_CATALOG, SERVICE_IDS, createServices, generateDataset } from './index.js'
import { meetingsOverlap } from './time.js'

const dataset = generateDataset()
const tables = dataset.tables
const services = createServices(dataset)
const ids = (rows, key = 'id') => new Set(rows.map((row) => row[key]))

test('the same seed gives the same dataset and a different seed does not', () => {
  const small = { students: 120 }
  assert.deepEqual(generateDataset({ seed: 7, ...small }), generateDataset({ seed: 7, ...small }))
  assert.notDeepEqual(generateDataset({ seed: 7, ...small }).tables.students, generateDataset({ seed: 8, ...small }).tables.students)
})

test('classes, titles and majors come from the Pitt catalog', () => {
  assert.equal(PITT_CATALOG.metadata.institution, 'University of Pittsburgh')
  assert.match(PITT_CATALOG.metadata.source, /Catalog/)
  assert.ok(PITT_CATALOG.courses.length > 2000)
  for (const table of ['transcripts', 'sections', 'enrollments']) {
    for (const row of tables[table]) assert.ok(PITT_CATALOG.course(row.courseId), `${table} ${row.courseId}`)
  }
  for (const student of tables.students) assert.ok(PITT_CATALOG.major(student.major), student.major)
  for (const course of PITT_CATALOG.courses) assert.ok(course.credits >= 0 && course.credits <= 12 && course.title)
})

test('every foreign key resolves', () => {
  const students = ids(tables.students)
  const staff = ids(tables.staff)
  const sections = ids(tables.sections)
  const rooms = ids(tables.rooms)
  const housingRooms = ids(tables.housingRooms)
  const checks = [
    ['transcripts', 'studentId', students], ['enrollments', 'studentId', students], ['enrollments', 'sectionId', sections],
    ['seatRequests', 'studentId', students], ['seatRequests', 'sectionId', sections], ['holds', 'studentId', students],
    ['aidAwards', 'studentId', students], ['accountLedger', 'studentId', students], ['paymentPlans', 'studentId', students],
    ['supportCases', 'studentId', students], ['supportCases', 'ownerId', staff], ['healthIntakes', 'studentId', students],
    ['credentials', 'studentId', students], ['parkingPermits', 'studentId', students], ['housingAssignments', 'studentId', students],
    ['housingAssignments', 'roomId', housingRooms], ['students', 'advisorId', staff], ['sections', 'instructorId', staff],
    ['incidents', 'responderId', staff], ['eventRsvps', 'studentId', students], ['advisorRelationships', 'studentId', students],
    ['transcriptRequests', 'studentId', students], ['releaseConsents', 'studentId', students],
  ]
  for (const [table, field, targets] of checks) {
    for (const row of tables[table]) assert.ok(targets.has(row[field]), `${table}.${field} = ${row[field]}`)
  }
  for (const section of tables.sections) assert.ok(section.roomId === null || rooms.has(section.roomId))
  const applications = ids(tables.applications)
  for (const decision of tables.decisions) assert.ok(applications.has(decision.applicationId))
  for (const offer of tables.offers) assert.ok(applications.has(offer.applicationId))
})

test('sections respect capacity and counts agree with enrollments', () => {
  for (const section of tables.sections) {
    const rows = tables.enrollments.filter((row) => row.sectionId === section.id)
    const enrolled = rows.filter((row) => row.status === 'enrolled').length
    assert.ok(section.enrolled <= section.capacity, section.id)
    assert.equal(section.enrolled, enrolled + section.outsideSample, section.id)
    assert.equal(section.waitlisted, rows.filter((row) => row.status === 'waitlisted').length, section.id)
    if (section.waitlisted) assert.ok(section.enrolled >= section.capacity, `${section.id} has a waitlist but open seats`)
  }
  assert.ok(tables.enrollments.some((row) => row.status === 'waitlisted'))
})

test('no student is enrolled in two classes that overlap', () => {
  const sections = new Map(tables.sections.map((section) => [section.id, section]))
  const byStudent = new Map()
  for (const row of tables.enrollments.filter((item) => item.status === 'enrolled')) byStudent.set(row.studentId, [...(byStudent.get(row.studentId) || []), sections.get(row.sectionId).meeting])
  for (const [studentId, meetings] of byStudent) {
    meetings.forEach((first, i) => meetings.slice(i + 1).forEach((second) => assert.ok(!meetingsOverlap(first, second), studentId)))
  }
})

test('no room or instructor hosts two sections at once', () => {
  for (const key of ['roomId', 'instructorId']) {
    const groups = new Map()
    for (const section of tables.sections.filter((item) => item[key])) groups.set(section[key], [...(groups.get(section[key]) || []), section])
    for (const [owner, list] of groups) {
      list.forEach((first, i) => list.slice(i + 1).forEach((second) => assert.ok(!meetingsOverlap(first.meeting, second.meeting), `${key} ${owner}`)))
    }
  }
})

test('transcripts only include classes whose derived prerequisite was passed in an earlier term', () => {
  const order = tables.terms.map((term) => term.id)
  const passedBefore = (studentId, term, courseId) => tables.transcripts.some((row) => row.studentId === studentId && row.courseId === courseId
    && order.indexOf(row.term) < order.indexOf(term) && row.grade !== 'F' && row.grade !== 'W')
  let checked = 0
  for (const row of tables.transcripts) {
    const prerequisite = PITT_CATALOG.prerequisiteOf(row.courseId)
    if (!prerequisite) continue
    checked += 1
    assert.ok(passedBefore(row.studentId, row.term, prerequisite), `${row.studentId} ${row.courseId}`)
  }
  assert.ok(checked > 0)
})

test('personal data stays synthetic and minimal', () => {
  for (const student of tables.students) {
    assert.match(student.email, /@students\.example\.org$/)
    assert.equal('ability' in student, false)
  }
  for (const member of tables.staff) assert.match(member.email, /@staff\.example\.org$/)
  const allowed = new Set(['studentId', 'intakeStatus', 'immunizationCleared', 'routedTo'])
  for (const intake of tables.healthIntakes) for (const key of Object.keys(intake)) assert.ok(allowed.has(key), key)
  for (const incident of tables.incidents) assert.equal(incident.disclosure, 'restricted')
})

test('every GW MCP workspace has a service with an answer, records and citations', () => {
  assert.equal(SERVICE_IDS.length, 24)
  for (const id of SERVICE_IDS) {
    const reply = services.query(id)
    assert.ok(reply.answer && reply.nextAction, id)
    assert.ok(reply.records.length > 0 && reply.records.every((line) => typeof line === 'string' && line), id)
    assert.ok(reply.citations.length > 0, id)
    assert.doesNotMatch(JSON.stringify(reply), /undefined|NaN|\[object Object\]|null%/, id)
  }
  assert.equal(services.query('not-a-workspace'), null)
})

test('aggregate answers carry no student identifiers, names or restricted detail', () => {
  const names = tables.students.slice(0, 50).map((student) => `${student.name.first} ${student.name.last}`)
  for (const id of SERVICE_IDS) {
    const text = JSON.stringify(services.query(id))
    assert.doesNotMatch(text, /S1\d{6}/, id)
    assert.doesNotMatch(text, /@(students|staff)\.example\.org/, id)
    for (const name of names) assert.ok(!text.includes(name), `${id} leaked ${name}`)
  }
  const safety = JSON.stringify(services.query('safety'))
  for (const incident of tables.incidents) assert.ok(!safety.includes(incident.category), incident.category)
})

test('student-level answers need a studentId and reject an unknown one', () => {
  const student = tables.students[0]
  for (const id of ['registration', 'academics', 'finances', 'dorms', 'food-plans', 'aid-eligibility', 'student-aid', 'parking', 'support', 'student-health', 'student-id']) {
    assert.ok(services.query(id, { studentId: student.id }).answer, id)
  }
  assert.match(services.query('registration', { studentId: 'S0000000' }).answer, /No synthetic student/)
  const academics = services.query('academics', { studentId: student.id })
  assert.ok(academics.citations.some((line) => /derived/.test(line)))
})

test('enrollment scenarios state their assumptions', () => {
  const reply = services.query('enrollment')
  assert.ok(reply.data.assumptions.baseline > 0)
  assert.ok(reply.citations.some((line) => /assumed/.test(line)))
  assert.ok(reply.data.scenarioB >= reply.data.scenarioA)
})

test('workforce candidates are deterministic, hold no protected attributes, and do not disturb other tables', () => {
  const a = generateDataset()
  const candidates = a.tables.candidates
  assert.equal(candidates.length, 160)
  assert.deepEqual(candidates, generateDataset().tables.candidates)
  assert.deepEqual([...new Set(candidates.map((row) => row.track))].sort(), ['faculty', 'staff'])
  assert.deepEqual(Object.keys(candidates[0]).sort(), ['consent', 'createdAt', 'duplicateOf', 'id', 'name', 'roleFamily', 'source', 'stage', 'track'])
  assert.equal(candidates.filter((row) => row.duplicateOf).length, 6)
  assert.equal(a.tables.prospects.length, 520)
})
