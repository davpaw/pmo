import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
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

test('the course data ships with the package and the metadata never shows a path on this machine', (t) => {
  if (process.env.PITT_CATALOG_SOURCE) return t.skip('PITT_CATALOG_SOURCE points elsewhere, so the default data is not in use')
  const reference = store.metadata().source.reference
  assert.equal(reference, 'packages/catalog/data/pitt-catalog-model.json.gz')
  assert.ok(!path.isAbsolute(reference))
  assert.ok(!JSON.stringify(store.metadata()).includes(os.homedir()), 'no home directory in the response')
})

test('the store reads plain and gzipped files, and shows only the name of a file it was pointed at', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-source-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const model = { metadata: { generatedAt: '2026-01-01T00:00:00Z' }, subjects: ['CS'], catalogCourses: [{ id: 'CS 0001', code: 'CS 0001', title: 'Intro', subject: 'CS', credits: 3 }] }
  fs.writeFileSync(path.join(dir, 'small.json'), JSON.stringify(model))
  fs.writeFileSync(path.join(dir, 'small.json.gz'), gzipSync(JSON.stringify(model)))
  for (const name of ['small.json', 'small.json.gz']) {
    const small = await createPittCatalogStore({ sourcePath: path.join(dir, name) })
    assert.equal(small.metadata().counts.courses, 1)
    assert.equal(small.metadata().source.reference, name)
  }
})

test('a missing course data file is an error that names the setting', async () => {
  await assert.rejects(createPittCatalogStore({ sourcePath: path.join(os.tmpdir(), 'catalog-no-such-file.json') }), /PITT_CATALOG_SOURCE.*packages\/catalog\/data\/pitt-catalog-model\.json\.gz|packages\/catalog\/data\/pitt-catalog-model\.json\.gz.*PITT_CATALOG_SOURCE/)
})

test('the shipped data is the same bytes as the PMO fixture it was copied from', () => {
  const shipped = fs.readFileSync(new URL('../data/pitt-catalog-model.json.gz', import.meta.url))
  const fixture = new URL('../../pmo/test-data/pitt-catalog-model.json.gz', import.meta.url)
  if (fs.existsSync(fixture)) assert.deepEqual(shipped, fs.readFileSync(fixture))
})
