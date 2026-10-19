import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogFromPublished, createCatalogReadHandlersFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const DATA = {
  courses: [{ course_code: 'CS 101', title: 'Intro to Computing', credits: 3, subject: 'cs' }, { course_code: 'MA 120', title: 'Calculus I', credits: 4, subject: 'MA' }],
  programs: [{ program_code: 'CS', title: 'Computer Science' }],
  terms: [{ term_code: 'F25', start_date: '2025-08-25' }, { term_code: 'F26', start_date: '2026-08-24' }],
  sections: [
    { term_code: 'F26', course_code: 'CS 101', section_code: '01', capacity: 2 },
    { term_code: 'F26', course_code: 'CS 101', section_code: '02' },
    { term_code: 'F25', course_code: 'CS 101', section_code: '01', capacity: 50 },
  ],
  enrollments: [{ student_id: 'S1', term_code: 'F26', course_code: 'CS 101', section_code: '01', status: 'enrolled' }, { student_id: 'S2', term_code: 'F26', course_code: 'CS 101', section_code: '01', status: 'waitlisted' }],
}
const run = (data, name, query) => createCatalogReadHandlersFromPublished(source(data))[name]({ query })

test('nothing published means the demonstration catalog stays', () => {
  assert.equal(catalogFromPublished(source({ programs: DATA.programs })), null)
  const demo = run({}, 'highered.catalog.course-search', {})
  assert.ok(demo.total > 5)
})

test('search finds published courses by words in the code or title and by subject', () => {
  assert.deepEqual(run(DATA, 'highered.catalog.course-search', { q: 'intro cs101' }).rows.map((item) => item.code), ['CS 101'])
  assert.deepEqual(run(DATA, 'highered.catalog.course-search', { q: 'intro' }).rows.map((item) => [item.id, item.credits, item.level]), [['CS101', 3, null]])
  assert.deepEqual(run(DATA, 'highered.catalog.course-search', { subject: 'ma' }).rows.map((item) => item.id), ['MA120'])
  assert.equal(run(DATA, 'highered.catalog.course-search', {}).total, 2)
})

test('a course shows this term’s sections and the seats known to be open, and leaves seats empty when no capacity was given', () => {
  const detail = run(DATA, 'highered.catalog.course-detail', { courseId: 'cs 101' })
  assert.deepEqual([detail.found, detail.sectionsThisTerm, detail.seatsOpen, detail.programs], [true, 2, 1, []])
  assert.equal(run(DATA, 'highered.catalog.course-detail', { courseId: 'MA120' }).seatsOpen, null)
  assert.equal(run(DATA, 'highered.catalog.course-detail', { courseId: 'XX999' }).found, false)
})

test('a program is listed by title with its requirements marked as not published', () => {
  const result = run(DATA, 'highered.catalog.program-catalog', { major: 'computer' })
  assert.deepEqual(result.programs, [{ major: 'Computer Science', core: [], electives: 0, coreCredits: 0, requirementsPublished: false }])
  assert.deepEqual(run(DATA, 'highered.catalog.program-catalog', {}).programs, ['Computer Science'])
})
