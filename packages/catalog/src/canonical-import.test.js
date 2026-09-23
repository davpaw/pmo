import test from 'node:test'
import assert from 'node:assert/strict'

import { applyCanonicalCatalogImport, createReleaseFromCanonicalImport, stageCanonicalCatalogImport, stagePreprocessedCatalogModel } from './canonical-import.js'
import { publishCatalogRelease } from './catalog-releases.js'

const source = { id: 'pitt-2026-2027', name: 'Pitt 2026-2027 Undergraduate Catalog', format: 'json', generatedAt: '2026-08-30T03:10:11.313Z', version: 'v2026.08.30' }

test('canonical staging maps common source fields and safely merges exact duplicate course rows', () => {
  const staged = stageCanonicalCatalogImport({ source, rows: [
    { code: 'CS 0445', title: 'INTRODUCTION TO ALGORITHMS', credits: 3, subject: 'CS', notes: 'Algorithms and complexity.', programEligibility: ['Computer Science, BS'], tags: ['catalog-imported'] },
    { code: 'CS 0445', title: 'INTRODUCTION TO ALGORITHMS', credits: 3, subject: 'CS', notes: 'Algorithms and complexity.', programEligibility: ['All students'], tags: ['prerequisite'] },
  ] })
  assert.deepEqual(staged.errors, [])
  assert.equal(staged.rows.length, 1)
  assert.equal(staged.snapshot.deduplicatedRows, 1)
  assert.deepEqual(staged.rows[0].courseExtensions['highered.catalog'].programEligibility, ['Computer Science, BS', 'All students'])
  assert.ok(staged.snapshot.fingerprint.startsWith('fnv1a-'))
})

test('conflicting definitions are held for review and cannot create a release', () => {
  const staged = stageCanonicalCatalogImport({ source, rows: [
    { code: 'PHYS 1687', title: 'RESEARCH WRITING', credits: 1, subject: 'PHYS', notes: 'One credit.' },
    { code: 'PHYS 1687', title: 'RESEARCH WRITING', credits: 3, subject: 'PHYS', notes: 'Three credits.' },
  ] })
  assert.equal(staged.reviewRequired[0].type, 'conflicting_course_definition')
  assert.match(createReleaseFromCanonicalImport({ stagedImport: staged }).errors[0], /unresolved/)
})

test('approved canonical data becomes a versioned draft that can be published immutably', () => {
  const staged = stageCanonicalCatalogImport({ source, rows: [
    { course_code: 'BIO 0110', course_title: 'BIOLOGY', credit_hours: 4, subject_code: 'BIOSC', description: 'Foundations of biology.' },
  ] })
  const draft = createReleaseFromCanonicalImport({ stagedImport: staged, id: 'pitt-2026-2027', title: 'Pitt Undergraduate Catalog 2026-2027', termId: '2026-fall', effectiveFrom: '2026-08-01' }).release
  const blocked = applyCanonicalCatalogImport(draft, staged)
  assert.match(blocked.errors[0], /must be approved/)
  const applied = applyCanonicalCatalogImport(draft, staged, { review: { mappingApproved: true, duplicateResolutionApproved: true, catalogReleaseApproved: true } })
  const published = publishCatalogRelease(applied.release)
  assert.deepEqual(published.errors, [])
  assert.equal(published.release.courses[0].code, 'BIO 0110')
  assert.equal(published.release.extensions['highered.import'].source.version, 'v2026.08.30')
  assert.equal(Object.isFrozen(published.release), true)
})

test('the pre-processed Query catalog profile preserves source catalog metadata', () => {
  const staged = stagePreprocessedCatalogModel({
    metadata: { sourceCatalogId: '241', sourceCatalogName: '2026-2027 Undergraduate Catalog', sourceGeneratedAt: '2026-08-30T03:10:11.313Z' },
    catalogCourses: [{ id: 'CS 0001', code: 'CS 0001', title: 'COMPUTING', credits: 3, subject: 'CS', notes: 'An introduction.', version: 'v2026.08.30' }],
  }, { reference: '/data/pitt-model.json' })
  assert.equal(staged.snapshot.source.name, '2026-2027 Undergraduate Catalog')
  assert.equal(staged.snapshot.source.version, 'v2026.08.30')
  assert.equal(staged.rows[0].courseExtensions['highered.source'].sourceRecordId, 'CS 0001')
})
