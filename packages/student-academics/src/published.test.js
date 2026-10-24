import assert from 'node:assert/strict'
import test from 'node:test'
import { ACADEMICS_PUBLISHED_ENTITIES, academicsTablesFromPublished, advisorRelationshipsFromPublished, createAcademicsReadHandlersFromPublished, staffFromPublished, studentsFromPublished, transcriptsFromPublished } from './index.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENTS = [
  { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F24', status: 'Active' },
  { student_id: 'S2', first_name: 'Bo', last_name: 'Li', email: 'bo@college.edu', program_code: 'ART', term_code: 'F25', status: 'active' },
]
const GRADES = [
  { student_id: 'S1', term_code: 'F24', course_code: 'CS 101', credits: 3, grade: 'a' },
  { student_id: 'S1', term_code: 'F24', course_code: 'MATH-220', credits: 4, grade: 'B+' },
  { student_id: 'S1', term_code: 'S25', course_code: 'ART 100', credits: 3, grade: 'F' },
  { student_id: 'S2', term_code: 'F25', course_code: 'ART 100', credits: 3, grade: 'A' },
]
const DATA = {
  students: STUDENTS, grades: GRADES, programs: [{ program_code: 'CS', title: 'Computer Science' }, { program_code: 'ART', title: 'Art' }],
  staff: [{ staff_id: 'E2', name: 'Sam Q Advisor', email: 'sam@college.edu', role: 'advisor' }],
  advising_relationships: [{ student_id: 'S1', advisor_id: 'E2', kind: 'interim', status: 'active' }],
}

test('published records are read in the shape the service uses, with course codes written the way a handler asks for them', () => {
  assert.deepEqual(transcriptsFromPublished(source(DATA))[1], { studentId: 'S1', term: 'F24', courseId: 'MATH220', credits: 4, grade: 'B+' })
  assert.equal(transcriptsFromPublished(source(DATA))[0].grade, 'A')
  assert.deepEqual(studentsFromPublished(source(DATA))[0], { id: 'S1', major: 'Computer Science', school: null, cohortYear: null, status: 'active' })
  assert.deepEqual(staffFromPublished(source(DATA))[0], { id: 'E2', name: { first: 'Sam', last: 'Q Advisor' } })
  assert.equal(advisorRelationshipsFromPublished(source(DATA))[0].advisorId, 'E2')
  assert.equal(academicsTablesFromPublished(source({})), null)
  assert.deepEqual(Object.keys(academicsTablesFromPublished(source({ grades: GRADES }))).sort(), ['advisorRelationships', 'staff', 'students', 'transcripts'])
  for (const entity of ['students', 'grades', 'programs', 'staff', 'advising_relationships']) assert.ok(ACADEMICS_PUBLISHED_ENTITIES.includes(entity), entity)
})

test('progress is the credits actually earned, and the requirements and the start year are not guessed', () => {
  const handlers = createAcademicsReadHandlersFromPublished(source(DATA))
  const progress = handlers['highered.academics.degree-progress']({ subject: 'S1' })
  assert.equal(progress.found, true)
  assert.equal(progress.creditsEarned, 7, 'the failed course earns nothing')
  assert.equal(progress.creditsLeft, 113)
  assert.equal(progress.major, 'Computer Science')
  assert.equal(progress.requirements, 'not loaded')
  assert.deepEqual([progress.coreRequired, progress.coreDone, progress.coreRemaining, progress.electiveOptions], [null, null, null, null])
  assert.equal(progress.cohortYear, null)
  assert.equal(progress.projection.onTrack, null, 'unknown is not late')
  assert.equal(progress.projection.termsAvailable, null)
  assert.equal(handlers['highered.academics.degree-progress']({ subject: 'S9' }).found, false)
})

test('a demonstration major’s courses are never shown as a published student’s requirements, even when the names match', () => {
  const fit = createAcademicsReadHandlersFromPublished(source(DATA))['highered.academics.course-fit']({ subject: 'S1', query: { courseId: 'MATH0220' } })
  assert.equal(fit.countsTowardMajor, null)
  assert.equal(fit.requirements, 'not loaded')
  assert.equal(fit.as, null)
  assert.equal(fit.alreadyPassed, false)
  const passed = createAcademicsReadHandlersFromPublished(source(DATA))['highered.academics.course-fit']({ subject: 'S1', query: { courseId: 'MATH-220' } })
  assert.equal(passed.alreadyPassed, true, 'MATH-220 and MATH220 are the same course')
})

test('the advisor is the published one, and a college that published no staff or advising has none, never the demonstration advisors', () => {
  const progress = createAcademicsReadHandlersFromPublished(source(DATA))['highered.academics.degree-progress']({ subject: 'S1' })
  assert.deepEqual(progress.advisor, { id: 'E2', name: 'Sam Q Advisor', interim: true })
  const without = createAcademicsReadHandlersFromPublished(source({ students: STUDENTS, grades: GRADES }))['highered.academics.degree-progress']({ subject: 'S1' })
  assert.equal(without.advisor, null)
  assert.equal(createAcademicsReadHandlersFromPublished(source(DATA))['highered.academics.degree-progress']({ subject: 'S2' }).advisor, null, 'a student with no relationship has no advisor')
})

test('with nothing published the reads are the demonstration data, or "not loaded" when demonstration is off', () => {
  const demo = createAcademicsReadHandlersFromPublished(source({}))['highered.academics.degree-progress']({ subject: 'S1000001' })
  assert.equal(demo.found, true)
  assert.notEqual(demo.requirements, 'not loaded', 'the demonstration data keeps its own plans')
  const off = createAcademicsReadHandlersFromPublished(source({}), { demonstration: false })
  for (const id of ['highered.academics.degree-progress', 'highered.academics.course-fit']) {
    assert.deepEqual(off[id]({ subject: 'S1', query: { courseId: 'CS101' } }), { found: false, notLoaded: true, message: 'Academic records are not loaded yet.' }, id)
  }
  assert.equal(createAcademicsReadHandlersFromPublished(source(DATA), { demonstration: false })['highered.academics.degree-progress']({ subject: 'S1' }).found, true, 'published data is read whatever the mode')
})

test('reading changes nothing', () => {
  const data = structuredClone(DATA)
  const before = JSON.stringify(data)
  const answer = createAcademicsReadHandlersFromPublished(source(data))['highered.academics.degree-progress']({ subject: 'S1' })
  answer.advisor.name = 'forged'
  assert.equal(JSON.stringify(data), before)
})
