import assert from 'node:assert/strict'
import test from 'node:test'

import { createLearningOffering } from '@highered/catalog'
import { confirmContinuingEducationRegistration, requestContinuingEducationRegistration } from './continuing-education-registration.js'

const offering = (overrides = {}) => createLearningOffering({
  id: 'ce-writing-101', courseId: 'CE-WRITING-101', title: 'Weekend Writing', catalogReleaseId: 'catalog-2026-fall',
  status: 'published', scheduleType: 'single_meeting', deliveryMode: 'in_person', timeZone: 'America/New_York',
  occurrences: [{ id: 'first-meeting', startAt: '2026-11-07T09:00:00-05:00', endAt: '2026-11-07T12:00:00-05:00' }],
  price: { currency: 'USD', amountMinor: 12500 }, inventory: { capacity: 10, confirmedEnrollments: 9, activeHolds: 0, waitlistEnabled: true }, ...overrides,
})

test('registration requests an expiring seat hold and confirms it with a payment receipt', () => {
  const requested = requestContinuingEducationRegistration({ offering: offering(), learner: { id: 'casual-1' }, requestedAt: '2026-10-01T12:00:00Z', holdExpiresAt: '2026-10-01T12:30:00Z' })
  assert.equal(requested.registration.state, 'hold_created')
  const confirmed = confirmContinuingEducationRegistration({ registration: requested.registration, paymentReceiptId: 'receipt-100', confirmedAt: '2026-10-01T12:10:00Z' })
  assert.equal(confirmed.registration.state, 'registered')
  assert.equal(confirmed.registration.paymentReceiptId, 'receipt-100')
})

test('a full offering creates a waitlist request only when waitlisting is enabled', () => {
  const requested = requestContinuingEducationRegistration({ offering: offering({ inventory: { capacity: 10, confirmedEnrollments: 10, activeHolds: 0, waitlistEnabled: true } }), learner: { id: 'casual-2' } })
  assert.equal(requested.registration.state, 'waitlisted')
})

