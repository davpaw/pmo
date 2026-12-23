import test from 'node:test'
import assert from 'node:assert/strict'

import { applyCanonicalCatalogImport, createReleaseFromCanonicalImport, stageCanonicalCatalogImport, stagePreprocessedCatalogModel } from './canonical-import.js'
import { publishCatalogRelease, validateCatalogCourse } from './catalog-releases.js'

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

test('8.83.2 a description keeps its line structure and declared format and language through staging, review and publication; nothing is guessed', () => {
  const markdown = '# Limits\r\n\r\nStudy **limits**.\r\n\r\n- continuity'
  const staged = stageCanonicalCatalogImport({
    source: { id: 'registrar-file', name: 'Registrar file', format: 'csv' },
    rows: [
      { course_code: 'MATH 0220', course_title: 'Calculus 1', credits: 4, subject: 'MATH', description: markdown, description_format: 'Markdown', description_language: 'en-US' },
      { course_code: 'ART 100', course_title: 'Studio Art', credits: 3, subject: 'ART', description: '**not declared**' },
      { course_code: 'HIS 100', course_title: 'History', credits: 3, subject: 'HIS', description: '', description_format: 'markdown' },
      { course_code: 'BIO 100', course_title: 'Biology', credits: 3, subject: 'BIO', description: 'Cells.', description_format: 'html', description_language: 'not a tag' },
    ],
  })
  const by = Object.fromEntries(staged.rows.map((row) => [row.courseCode, row]))
  assert.equal(by['MATH 0220'].description, '# Limits\n\nStudy **limits**.\n\n- continuity', 'line breaks survive; only line endings are normalised')
  assert.deepEqual([by['MATH 0220'].descriptionFormat, by['MATH 0220'].descriptionLanguage], ['markdown', 'en-US'])
  assert.deepEqual([by['ART 100'].descriptionFormat, by['ART 100'].descriptionLanguage], ['', ''], 'no format is guessed from asterisks')
  assert.deepEqual([by['HIS 100'].description, by['HIS 100'].descriptionFormat], ['', ''], 'a format with no text is dropped; missing text stays missing')
  assert.deepEqual([by['BIO 100'].descriptionFormat, by['BIO 100'].descriptionLanguage], ['', ''], 'an unknown format or language is not recorded as one')
  assert.equal(by['MATH 0220'].courseExtensions['highered.catalog'].descriptionFormat, 'markdown')
  const created = createReleaseFromCanonicalImport({ stagedImport: staged, id: 'rel-1', title: 'Fall', termId: 'F26', effectiveFrom: '2026-08-24', actor: 'catalog-manager', at: '2026-12-22T00:00:00.000Z' })
  const applied = applyCanonicalCatalogImport(created.release, staged, { review: { mappingApproved: true, duplicateResolutionApproved: true, catalogReleaseApproved: true }, at: '2026-12-22T00:00:00.000Z' })
  assert.deepEqual(applied.errors, [])
  const published = publishCatalogRelease(applied.release, { at: '2026-12-22T00:00:00.000Z' })
  assert.deepEqual(published.errors, [])
  const course = published.release.courses.find((item) => item.code === 'MATH 0220')
  assert.deepEqual([course.description.startsWith('# Limits\n\n'), course.descriptionFormat, course.descriptionLanguage], [true, 'markdown', 'en-US'])
  assert.equal(published.release.courses.find((item) => item.code === 'ART 100').descriptionFormat, undefined)
})

test('8.83.2 rows that differ only in description format or language are a conflict for review, and whitespace alone is not', () => {
  const base = { course_code: 'A 1', course_title: 'A', credits: 1, subject: 'A' }
  const source = { id: 's', name: 'S', format: 'csv' }
  const same = stageCanonicalCatalogImport({ source, rows: [{ ...base, description: 'One  two\nthree' }, { ...base, description: 'One two three' }] })
  assert.equal(same.reviewRequired.length, 0)
  const differs = stageCanonicalCatalogImport({ source, rows: [{ ...base, description: 'Text', description_format: 'markdown' }, { ...base, description: 'Text', description_format: 'plain_text' }] })
  assert.equal(differs.reviewRequired.length, 1)
})

test('8.83.2 a release course validates its description, format and language', () => {
  const course = { id: 'c', code: 'C 1', title: 'C', credits: 1, sections: [] }
  assert.deepEqual(validateCatalogCourse({ ...course, description: 'Text', descriptionFormat: 'markdown', descriptionLanguage: 'es-US' }), [])
  assert.ok(validateCatalogCourse({ ...course, description: 'Text', descriptionFormat: 'html' }).length)
  assert.ok(validateCatalogCourse({ ...course, descriptionFormat: 'markdown' }).length, 'a format needs text')
  assert.ok(validateCatalogCourse({ ...course, description: 'Text', descriptionLanguage: 'English please' }).length)
  assert.ok(validateCatalogCourse({ ...course, description: 5 }).length)
})
