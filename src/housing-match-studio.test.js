import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHousingMatchView, HOUSING_MATCH_VIEWS, normalizeHousingMatchState, renderHousingMatchStudio } from './housing-match-studio.js'

test('housing finder keeps supply, demand, matching, profile, and posting distinct', () => {
  assert.deepEqual(HOUSING_MATCH_VIEWS.map((view) => view.id), ['discover', 'matches', 'profile', 'post'])
  assert.equal(normalizeHousingMatchState({ listingFilter: 'rooms' }).listingFilter, 'rooms')
  assert.equal(buildHousingMatchView({ listingFilter: 'roommates' }).listings.length, 3)
})

test('optional social interest summary stays opt-in and matching remains explainable', () => {
  assert.equal(buildHousingMatchView({}).importedInterests.length, 0)
  assert.equal(buildHousingMatchView({ socialConsent: true }).importedInterests.length, 3)
  const html = renderHousingMatchStudio({ escapeHtml: String })
  assert.match(html, /AI narrows; people choose/)
  assert.match(html, /not a housing assignment/)
})

test('roommate identities start as avatars and profile images require a mutual reveal state', () => {
  const initial = renderHousingMatchStudio({ escapeHtml: String })
  assert.match(initial, /Avatar only/)
  assert.doesNotMatch(initial, /housing-profile-image-2/)
})
