import test from 'node:test'
import assert from 'node:assert/strict'
import { createPittCatalogStore } from '../server/pitt-catalog-api.js'

let store
test.before(async () => { store = await createPittCatalogStore() })

test('Pitt catalog API returns metadata and canonical import review without exposing all course records', () => {
  const metadata = store.metadata()
  assert.equal(metadata.counts.courses, 5490)
  assert.equal(metadata.counts.subjects, 150)
  assert.equal(metadata.importStaging.snapshot.acceptedRows, 5459)
  assert.equal(metadata.importStaging.snapshot.reviewRequired, 3)
  assert.equal(metadata.facets.campus.available, false)
  assert.equal(metadata.facets.school.available, false)
})

test('Pitt catalog API paginates and lazy-loads a subject slice', () => {
  const page = store.courses(new URLSearchParams({ offset: '20', limit: '7' }))
  assert.equal(page.total, 5490)
  assert.equal(page.courses.length, 7)
  assert.equal(Object.hasOwn(page.courses[0], 'notes'), false)

  const subject = store.subject('CS', new URLSearchParams({ limit: '5' }))
  assert.ok(subject.total > 5)
  assert.equal(subject.courses.length, 5)
  assert.ok(subject.courses.every((course) => course.subject === 'CS'))
})

test('Pitt catalog API ranks natural-language queries, filters programs, and fetches one full record', () => {
  const query = store.courses(new URLSearchParams({ q: 'calculus computer science student', limit: '6' }))
  assert.ok(query.total > 0)
  assert.ok(query.courses.some((course) => course.code === 'MATH 0220'))

  const program = store.courses(new URLSearchParams({ program: 'Computer Science, BS', limit: '10' }))
  assert.ok(program.total > 0)
  const full = store.course('MATH 0220')
  assert.equal(full.title, 'ANALYTIC GEOMETRY AND CALCULUS 1')
  assert.match(full.notes, /first of a sequence/i)
})

test('Pitt catalog API explicitly reports unavailable source facets rather than applying false campus filters', () => {
  const result = store.courses(new URLSearchParams({ campus: 'Oakland', limit: '3' }))
  assert.equal(result.total, 5490)
  assert.deepEqual(result.unavailableFilters, ['campus'])
})
