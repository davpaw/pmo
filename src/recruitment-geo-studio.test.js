import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRecruitmentGeoCohort,
  normalizeRecruitmentGeoState,
  RECRUITMENT_GEO_VIEWS,
  renderRecruitmentGeoStudio,
} from './recruitment-geo-studio.js'

test('global recruiting cohorts preserve a safe set of metadata filter values', () => {
  assert.deepEqual(RECRUITMENT_GEO_VIEWS.map((view) => view.id), ['map', 'trends', 'campaign'])
  const state = normalizeRecruitmentGeoState({ filters: { sex: 'female', pathway: 'transfer', gpa: '3.5', unknown: 'no' } })
  assert.equal(state.filters.sex, 'female')
  assert.equal(state.filters.pathway, 'transfer')
  assert.equal(state.filters.gpa, '3.5')
})

test('a cohort forecast has global distribution and excludes opt-out and unknown consent from handoff', () => {
  const cohort = buildRecruitmentGeoCohort({ filters: { program: 'engineering', firstGen: 'yes' } })
  assert.equal(cohort.regions.length, 7)
  assert.equal(cohort.optedIn + cohort.optedOut + cohort.consentUnknown, cohort.total)
  assert.ok(cohort.optedIn < cohort.total)
})

test('UI makes consent, cohort versioning, and sensitive-metadata guardrails visible', () => {
  const html = renderRecruitmentGeoStudio({ escapeHtml: String })
  assert.match(html, /Create governed cohort/)
  assert.match(html, /opted-in cohort/)
  assert.match(html, /cannot drive eligibility, admission, aid/)
})
