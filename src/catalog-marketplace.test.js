import test from 'node:test'
import assert from 'node:assert/strict'
import { CATALOG_MARKETPLACE_VIEWS, normalizeCatalogMarketplaceState, renderCatalogMarketplace } from './catalog-marketplace.js'

test('catalog marketplace keeps student, operator, and curriculum views distinct', () => {
  assert.deepEqual(CATALOG_MARKETPLACE_VIEWS.map((view) => view.id), ['student', 'operator', 'designer'])
  assert.equal(normalizeCatalogMarketplaceState({}, { roles: ['student-full'] }).catalogView, 'student')
  assert.equal(normalizeCatalogMarketplaceState({}, { roles: ['staff'] }).catalogView, 'operator')
})

test('student virtual catalog explains exclusions instead of silently hiding them', () => {
  const html = renderCatalogMarketplace({
    user: { roles: ['student-full'], academicProfile: { program: 'Engineering', year: 2, completedCourses: [] } },
    courses: [{ code: 'NUR-410', title: 'Clinical', credits: 3, format: 'In person', instructor: 'Dr. Lee', schedule: 'Fri', level: 'Senior', seats: 0, status: 'Full', programEligibility: ['Nursing'], prerequisites: ['NUR-301'] }],
    state: { catalogView: 'student' },
    escapeHtml: (value) => String(value).replace(/</g, '&lt;'),
  })
  assert.match(html, /Nothing is hidden without a reason/)
  assert.match(html, /Not part of your Engineering pathway/)
})
