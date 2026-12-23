import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_BROWSE_UNAVAILABLE_FACETS, describeCatalogBrowseReadiness } from './catalog-browse-readiness.js'
import { UNSUPPORTED_CONSTRAINTS } from '../../../src/contracts/catalog-browse.js'
import { CATALOG_IMPORT_FIELDS } from './catalog-import.js'

test('readiness names the next missing step and what to do, and never claims ready without a verifying binding', () => {
  const none = describeCatalogBrowseReadiness({})
  assert.equal(none.ready, false)
  assert.equal(none.nextStep, 'courses_published')
  assert.match(none.steps[0].missing, /second person publish/)
  const bound = describeCatalogBrowseReadiness({ coursesPublished: true, termsPublished: true, sectionsPublished: true, releaseApproved: true, bound: true, verification: { ok: false, reason: 'snapshot_changed' } })
  assert.equal(bound.ready, false, 'a binding that no longer verifies is not ready')
  assert.deepEqual(bound.verification, { ok: false, reason: 'snapshot_changed' })
  assert.equal(bound.nextStep, 'verify')
  const ready = describeCatalogBrowseReadiness({ coursesPublished: true, termsPublished: true, sectionsPublished: true, releaseApproved: true, bound: true, verification: { ok: true } })
  assert.equal(ready.ready, true)
  assert.equal(ready.steps.find((step) => step.id === 'campus_time_zone').done, false, 'a missing time zone does not block browse; it limits time filters')
  assert.match(ready.steps.find((step) => step.id === 'campus_time_zone').missing, /time-window and date filters are refused/)
})

test('setup holds no secret for browse, names the same unavailable facets as the contract, and lists the optional description fields', () => {
  assert.match(describeCatalogBrowseReadiness({}).secrets, /^none/)
  assert.deepEqual(CATALOG_BROWSE_UNAVAILABLE_FACETS.map((item) => item.field).sort(), Object.keys(UNSUPPORTED_CONSTRAINTS).sort())
  for (const id of ['description', 'description_format', 'description_language']) assert.equal(CATALOG_IMPORT_FIELDS.find((field) => field.id === id)?.required, false, id)
})
