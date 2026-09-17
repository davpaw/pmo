import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRegistrationRequestState, renderRegistrationRequestBoard } from './registration-request-board.js'

test('registration request board starts with search and keeps waitlist separate from a final seat', () => {
  assert.equal(normalizeRegistrationRequestState({}).requestView, 'search')
  const html = renderRegistrationRequestBoard({
    user: { academicProfile: { program: 'Nursing' }, status: { waitlistOffers: 1, waitlistExpiryHours: 2 } },
    courses: [{ code: 'NUR-301', title: 'Foundations', subject: 'Nursing', format: 'In person', credits: 3, seats: 4, status: 'Open', notes: 'Core course', programEligibility: ['Nursing'] }],
    preferences: { registrationRequestView: 'waitlist' }, escapeHtml: String,
  })
  assert.match(html, /Accept offer/)
  assert.match(html, /final assignment/)
})
