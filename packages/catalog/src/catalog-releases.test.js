import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyReviewedCatalogRows,
  createCatalogRelease,
  publishCatalogRelease,
  upsertCatalogCourse,
  upsertCatalogSection,
} from './catalog-releases.js'
import { CATALOG_ADMIN_ROLE } from './roles.js'

const release = () => createCatalogRelease({
  id: 'fall-2026', title: 'Fall 2026 Catalog', termId: '2026-fall', effectiveFrom: '2026-08-01', createdBy: CATALOG_ADMIN_ROLE, createdAt: '2026-01-01T00:00:00Z',
})

test('an editable release holds standard courses and extensible local fields', () => {
  const course = upsertCatalogCourse(release(), {
    id: 'BIO-220', code: 'BIO-220', title: 'Anatomy', credits: 4, extensions: { 'northstar.clinical': { required: true } },
  }).release
  const next = upsertCatalogSection(course, 'BIO-220', {
    id: 'BIO-220-04', code: '04', capacity: 28, meetings: [{ days: ['Mon'], start: '9:00 AM', end: '10:50 AM' }],
  }).release
  assert.equal(next.courses[0].extensions['northstar.clinical'].required, true)
  assert.equal(next.courses[0].sections[0].capacity, 28)
  assert.equal(next.audit.at(-1).actor, CATALOG_ADMIN_ROLE)
})

test('reviewed import rows require both approvals and then publish as a frozen snapshot', () => {
  const blocked = applyReviewedCatalogRows(release(), { rows: [{ courseCode: 'NUR-301', courseTitle: 'Foundations', credits: 3 }] })
  assert.match(blocked.errors[0], /review must be approved/)
  const applied = applyReviewedCatalogRows(release(), {
    review: { mappingApproved: true, catalogReleaseApproved: true },
    rows: [{ courseCode: 'NUR-301', courseTitle: 'Foundations', credits: 3, sectionCode: '12', capacity: 24 }],
  })
  const published = publishCatalogRelease(applied.release)
  assert.deepEqual(published.errors, [])
  assert.equal(published.release.status, 'published')
  assert.equal(Object.isFrozen(published.release), true)
  assert.match(upsertCatalogCourse(published.release, { id: 'x', code: 'X', title: 'X', credits: 1 }).errors[0], /may be edited/)
})

test('duplicate course codes are rejected before publication', () => {
  const first = upsertCatalogCourse(release(), { id: 'BIO-101', code: 'BIO-101', title: 'Biology', credits: 3 }).release
  assert.deepEqual(upsertCatalogCourse(first, { id: 'BIO-102', code: 'BIO-101', title: 'Other Biology', credits: 3 }).errors, ['duplicate course.code: BIO-101'])
})
