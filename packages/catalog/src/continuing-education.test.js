import assert from 'node:assert/strict'
import test from 'node:test'

import { createLearningOffering, getOfferingSeatAvailability, getOfferingTimeCommitments, quoteLearningOffering, validateLearningOffering } from './continuing-education.js'

const saturdayWorkshop = () => createLearningOffering({
  id: 'ce-data-101-2026-10-17', courseId: 'CE-DATA-101', title: 'Data Literacy Saturday Workshop', catalogReleaseId: 'catalog-2026-fall',
  scheduleType: 'all_day', deliveryMode: 'in_person', timeZone: 'America/New_York', status: 'published',
  occurrences: [{ id: 'workshop-day', startAt: '2026-10-17T08:30:00-04:00', endAt: '2026-10-17T16:30:00-04:00', breaks: [{ startAt: '2026-10-17T12:00:00-04:00', endAt: '2026-10-17T12:45:00-04:00', label: 'Lunch' }] }],
  price: { currency: 'USD', amountMinor: 32500 }, fees: [{ id: 'materials', label: 'Materials fee', amountMinor: 2500 }],
  inventory: { capacity: 20, confirmedEnrollments: 18, activeHolds: 1, waitlistEnabled: true }, audience: { learnerTypes: ['casual_learner'] },
})

test('continuing-ed offerings preserve all-day commitments, scheduled breaks, inventory, and fees', () => {
  const offering = saturdayWorkshop()
  assert.deepEqual(validateLearningOffering(offering), [])
  assert.equal(getOfferingSeatAvailability(offering).seatsAvailable, 1)
  const quote = quoteLearningOffering(offering)
  assert.equal(quote.quote.totalMinor, 35000)
  assert.equal(getOfferingTimeCommitments(offering).commitments[0].breaks[0].label, 'Lunch')
})

test('fluid schedules remain explicitly unresolved', () => {
  const offering = createLearningOffering({
    id: 'ce-career-coaching', courseId: 'CE-CAREER-110', title: 'Career Coaching', catalogReleaseId: 'catalog-2026-fall',
    scheduleType: 'arranged', deliveryMode: 'online', timeZone: 'America/New_York', scheduleDisclosure: 'Meeting times are arranged with the instructor.',
    price: { currency: 'USD', amountMinor: 10000 }, inventory: { capacity: 10 },
  })
  assert.deepEqual(validateLearningOffering(offering), [])
  assert.equal(getOfferingTimeCommitments(offering).unresolved[0].offeringId, offering.id)
})

test('breaks must stay within the stated class meeting', () => {
  const offering = saturdayWorkshop()
  offering.occurrences[0].breaks[0].endAt = '2026-10-17T17:00:00-04:00'
  assert.match(validateLearningOffering(offering).join(' '), /must fall inside/)
})

