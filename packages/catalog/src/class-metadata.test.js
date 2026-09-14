import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalogRelease, upsertClassMetadataDefinition, validateCatalogRelease } from './catalog-releases.js'

test('a catalog release can configure instructor, learning-support, and cost metadata per class', () => {
  const release = createCatalogRelease({
    id: 'fall-2026', title: 'Fall 2026', termId: 'fall-2026', effectiveFrom: '2026-08-01', createdBy: 'catalog_admin',
    classMetadataDefinitions: [
      { id: 'instructor', label: 'Instructor', valueType: 'reference', appliesTo: 'course', costUsage: 'informational' },
      { id: 'ta_ids', label: 'Teaching assistants', valueType: 'list', appliesTo: 'course', costUsage: 'informational' },
      { id: 'cost_per_credit', label: 'Cost per credit', valueType: 'money_minor', appliesTo: 'course', costUsage: 'per_credit_cost' },
      { id: 'books_cost', label: 'Books', valueType: 'money_minor', appliesTo: 'course', costUsage: 'flat_cost' },
      { id: 'lab_time', label: 'Lab time', valueType: 'text', appliesTo: 'section', costUsage: 'informational' },
      { id: 'lab_fee', label: 'Lab fee', valueType: 'money_minor', appliesTo: 'section', costUsage: 'flat_cost' },
      { id: 'goggles_cost', label: 'Goggles', valueType: 'money_minor', appliesTo: 'section', costUsage: 'flat_cost' },
    ],
  })
  release.courses = [{
    id: 'BIO-220', code: 'BIO-220', title: 'Anatomy', credits: 4,
    metadata: { instructor: 'person-42', ta_ids: ['person-7'], cost_per_credit: 10000, books_cost: 12000 },
    sections: [{ id: 'BIO-220-04', code: '04', metadata: { lab_time: 'Thursday 1 PM', lab_fee: 5000, goggles_cost: 2500 } }],
  }]
  assert.deepEqual(validateCatalogRelease(release), [])
  release.courses[0].metadata.unknown_fee = 100
  assert.ok(validateCatalogRelease(release).some((error) => error.includes('metadata field is not defined')))
})

test('catalog admins can add a class metadata definition only before release publication', () => {
  const release = createCatalogRelease({ id: 'fall-2026', title: 'Fall 2026', termId: 'fall-2026', effectiveFrom: '2026-08-01', createdBy: 'catalog_admin' })
  const result = upsertClassMetadataDefinition(release, { id: 'book_cost', label: 'Book cost', valueType: 'money_minor', appliesTo: 'course', costUsage: 'flat_cost' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.release.classMetadataDefinitions[0].id, 'book_cost')
  assert.match(result.release.audit.at(-1).type, /metadata_definition/)
})
