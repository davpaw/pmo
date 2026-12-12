import assert from 'node:assert/strict'
import test from 'node:test'
import { PITT_CATALOG, PERSON_PROFILE_RATES, SERVICE_IDS, createServices, defaultDataset, generateDataset, generatePersonProfileFixtures, DEFAULT_POPULATION_TARGETS, createPopulationManifest, adjustPopulationManifest, filterPopulationManifest, populationVariance } from './index.js'
import { validatePersonProfile } from '../../../src/contracts/person-profile.js'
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

test('synthetic people include diverse names and profile metadata', () => {
  const data = generateDataset({ seed: 17, students: 300 })
  const { students, staff } = data.tables
  assert.ok(students.some((student) => student.name.familyNameFirst || student.name.formerNames?.length))
  assert.ok(students.some((student) => student.name.chosenName || student.name.pronouns))
  assert.ok(students.some((student) => student.contact?.preferredLanguage))
  assert.ok(students.some((student) => student.emergencyContact?.relationship))
  assert.ok(staff.some((member) => member.name.familyNameFirst || /[éáñüß]/u.test(member.name.first)))
})

test('person-profile fixtures cover each role and deterministically include name edge cases', () => {
  const fixtures = generatePersonProfileFixtures({ seed: 'profile-fixtures-v1' })
  assert.deepEqual(fixtures, generatePersonProfileFixtures({ seed: 'profile-fixtures-v1' }))
  assert.deepEqual([...new Set(fixtures.map((person) => person.kind))].sort(), ['applicant', 'proxy', 'staff', 'student'])
  assert.ok(fixtures.every((person) => person.synthetic && person.profile.personId.startsWith('SYN-')))
  assert.ok(fixtures.some(({ profile }) => !profile.names.legal.family), 'single-name person')
  assert.ok(fixtures.some(({ profile }) => profile.names.legal.full.length > 40), 'long name')
  assert.ok(fixtures.some(({ familyNameFirst }) => familyNameFirst), 'family-name-first person')
  assert.ok(fixtures.some(({ profile }) => profile.names.former?.length), 'former name')
  assert.ok(fixtures.some(({ profile }) => /[^\u0000-\u007f]/u.test(profile.names.legal.full)), 'non-ASCII name')
  assert.ok(fixtures.some(({ profile }) => profile.names.legal.full.includes('-')), 'hyphenated name')
  assert.ok(fixtures.some(({ profile }) => /['’]/u.test(profile.names.legal.full)), 'apostrophe name')
  assert.ok(fixtures.every(({ profile }) => validatePersonProfile(profile).ok), 'all profiles satisfy the shared contract')
})

test('person-profile fixture rates, reserved contact values and optional states are coherent', () => {
  const fixtures = generatePersonProfileFixtures({ seed: 91, counts: { staff: 400, student: 600, applicant: 300, proxy: 200 } })
  const total = fixtures.length
  const rate = (predicate) => fixtures.filter(predicate).length / total
  const near = (observed, expected, tolerance = 0.06) => assert.ok(Math.abs(observed - expected) <= tolerance, `${observed} should be near ${expected}`)

  near(rate(({ profile }) => profile.names.former?.length), PERSON_PROFILE_RATES.formerName)
  near(rate(({ profile }) => profile.names.chosen.state === 'provided'), PERSON_PROFILE_RATES.chosenName)
  near(rate(({ profile }) => profile.pronouns.state === 'provided'), PERSON_PROFILE_RATES.pronounsProvided)
  near(rate(({ profile }) => profile.contact.preferredLanguage.state === 'provided'), PERSON_PROFILE_RATES.preferredLanguage)
  near(rate(({ profile }) => profile.contact.phones?.length), PERSON_PROFILE_RATES.phone)
  near(rate(({ profile }) => profile.contact.addresses?.length), PERSON_PROFILE_RATES.address)
  near(rate(({ profile }) => profile.emergencyContacts?.length), PERSON_PROFILE_RATES.emergencyContact)
  near(rate(({ profile }) => profile.demographics.races.state === 'provided'), PERSON_PROFILE_RATES.raceProvided)
  near(rate(({ profile }) => profile.demographics.genderIdentity.state === 'provided'), PERSON_PROFILE_RATES.genderIdentityProvided)
  assert.ok(fixtures.some(({ profile }) => profile.pronouns.state === 'provided' && profile.pronouns.value.kind === 'free-text'))
  assert.ok(fixtures.some(({ profile }) => profile.pronouns.state === 'provided' && profile.pronouns.value.kind === 'name-only'))
  assert.ok(fixtures.some(({ profile }) => profile.names.chosen.state === 'declined'))
  assert.ok(fixtures.some(({ profile }) => profile.demographics.races.state === 'unknown' || profile.demographics.races.state === 'declined'))

  for (const { email, profile } of fixtures) {
    assert.match(email, /^[^@]+@(?:staff|students|applicants|proxies)\.example\.org$/)
    for (const contact of profile.contact.addresses || []) assert.equal(contact.country, 'US')
    for (const phone of profile.contact.phones || []) assert.match(phone.number, /^\+1 \(202\) 555-01\d\d$/)
    for (const contact of profile.emergencyContacts || []) {
      assert.match(contact.phone, /^\+1 \(202\) 555-01\d\d$/)
      assert.match(contact.email, /@contacts\.example\.org$/)
    }
    assert.equal('dateOfBirth' in profile, false)
    assert.equal('socialSecurityNumber' in profile, false)
    assert.equal('taxIdentifier' in profile, false)
  }
})

test('person-profile fixture generator validates counts and rejects unknown roles', () => {
  assert.throws(() => generatePersonProfileFixtures({ counts: { alumnus: 2 } }), /Unknown synthetic person kind/)
  assert.throws(() => generatePersonProfileFixtures({ counts: { student: -1 } }), /integer from 0 to 10000/)
  assert.throws(() => generatePersonProfileFixtures({ counts: { student: 1.5 } }), /integer from 0 to 10000/)
  assert.deepEqual(generatePersonProfileFixtures({ counts: { staff: 0, student: 0, applicant: 0, proxy: 0 } }), [])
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

test('demonstration applicants: one per stage, fixed, tied to the dataset and to the lifecycle row shapes', async () => {
  const { demonstrationApplicants, DEMONSTRATION_APPLICANT_STAGES } = await import('./demonstration-applicants.js')
  const first = demonstrationApplicants()
  assert.deepEqual(first, demonstrationApplicants(), 'two reads are identical')
  assert.deepEqual(Object.values(DEMONSTRATION_APPLICANT_STAGES).sort(), ['admitted', 'in-review', 'matriculated', 'submitted'])
  const students = new Set(defaultDataset().tables.students.map((row) => row.id))
  assert.equal(first.applications.length, 4)
  for (const row of first.applications) { assert.ok(students.has(row.prospectId), `${row.prospectId} is a student in the dataset`); assert.ok(DEMONSTRATION_APPLICANT_STAGES[row.prospectId]) }
  const byStudent = Object.fromEntries(first.applications.map((row) => [row.prospectId, row]))
  assert.equal(byStudent.S1000004.decision, null)
  assert.equal(byStudent.S1000004.documents.length, 0)
  assert.equal(byStudent.S1000003.decision, null)
  assert.ok(byStudent.S1000003.documents.length > 0)
  assert.equal(byStudent.S1000002.decision, 'admit')
  assert.equal(first.offers.find((offer) => offer.studentId === 'S1000002').status, 'open')
  const done = first.offers.find((offer) => offer.studentId === 'S1000001')
  assert.equal(done.status, 'accepted')
  assert.equal(done.deposit.status, 'prepared')
  assert.ok(Object.values(done.tasks).every((task) => task.status === 'completed'))
  for (const offer of first.offers) assert.ok(first.applications.some((row) => row.id === offer.applicationId))
})

test('population manifest has overlapping category targets and is deterministic', () => {
  const first = createPopulationManifest({ seed: 2026 })
  const second = createPopulationManifest({ seed: 2026 })
  assert.deepEqual(first, second)
  assert.deepEqual(first.targets, DEFAULT_POPULATION_TARGETS)
  assert.equal(first.rows.length, 38000)
  assert.equal(first.rows.filter((row) => row.primaryRole === 'student').length, 30000)
  assert.equal(first.rows.filter((row) => row.primaryRole === 'staff').length, 1000)
  assert.equal(first.rows.filter((row) => row.primaryRole === 'professor').length, 2000)
  assert.equal(first.rows.filter((row) => row.primaryRole === 'applicant').length, 5000)
  assert.equal(first.rows.filter((row) => row.memberships.includes('workStudy')).length, 500)
  assert.equal(first.rows.filter((row) => row.memberships.includes('continuingEducation')).length, 500)
  assert.equal(first.rows.filter((row) => row.memberships.includes('advancedDegree')).length, 5000)
  assert.equal(first.rows.filter((row) => row.memberships.includes('lgbtqPlusOrNonBinary')).length, 3000)
})

test('population adjustments, filtering and variance are explicit and reversible', () => {
  const first = createPopulationManifest()
  const grown = adjustPopulationManifest(first, { students: 100, workStudy: 10 })
  assert.equal(grown.targets.students, 30100)
  assert.equal(grown.targets.workStudy, 510)
  assert.deepEqual(grown.seed, first.seed)
  const filtered = filterPopulationManifest(grown, { role: 'student', cohort: 'workStudy', threshold: 10 })
  assert.equal(filtered.ok, true)
  assert.equal(filtered.count, 510)
  assert.ok(filtered.rows.every((row) => row.primaryRole === 'student' && row.memberships.includes('workStudy')))
  const suppressed = filterPopulationManifest(first, { role: 'applicant', cohort: 'workStudy', threshold: 1000 })
  assert.equal(suppressed.suppressed, true)
  assert.equal(suppressed.count, 0)
  const variance = populationVariance(grown)
  assert.equal(variance.students.delta, 100)
  assert.equal(variance.staff.delta, 0)
})

test('population manifest rejects invalid targets and adjustments', () => {
  assert.throws(() => createPopulationManifest({ targets: { ...DEFAULT_POPULATION_TARGETS, staff: -1 } }), /staff/)
  assert.throws(() => createPopulationManifest({ targets: { ...DEFAULT_POPULATION_TARGETS, workStudy: 40000 } }), /workStudy/)
  const first = createPopulationManifest()
  assert.throws(() => adjustPopulationManifest(first, { unknownCategory: 1 }), /Unknown population category/)
})
