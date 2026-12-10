import test from 'node:test'
import assert from 'node:assert/strict'
import { OFFER_COMPOSITION_VERSION, OFFER_STATUSES, composeAdmissionsOffer, offerNextStepsForStatus, validateOfferComposition } from './offer-composition.js'

const base = {
  applicationId: 'APP-2000', recipientName: 'Alex Rivera', school: 'Dietrich School of Arts and Sciences', program: 'Biology B.S.', status: 'admitted', term: 'Fall 2027', attendance: 'full-time', deadline: '2027-05-01', depositCents: 50000,
  chancellorText: 'Welcome to Pitt.', deanText: 'We look forward to your work.', officeText: 'Congratulations.', logo: 'pitt-mark', approved: true, nextSteps: { deposit: { applicable: true }, housing: { applicable: true }, 'meal-plan': { applicable: true }, parking: { applicable: true }, 'student-id': { applicable: true }, registration: { applicable: true }, aid: { applicable: true } }, revision: 'rev-12',
}

test('composeAdmissionsOffer builds a versioned, provenance-backed presentation', () => {
  const result = composeAdmissionsOffer(base)
  assert.deepEqual(result.errors, [])
  assert.equal(result.offer.version, OFFER_COMPOSITION_VERSION)
  assert.equal(result.offer.status, 'admitted-full-time')
  assert.equal(result.offer.content.logo.value, 'pitt-mark')
  assert.equal(result.offer.sources.length, 7)
  assert.ok(result.offer.nextStepIds.every((step) => step.applicable))
})

test('status variants and next-step eligibility are deterministic', () => {
  assert.deepEqual(OFFER_STATUSES, ['admitted-full-time', 'admitted-part-time', 'waitlist', 'deferred', 'continuing-education'])
  assert.deepEqual(offerNextStepsForStatus('waitlist'), [])
  assert.deepEqual(offerNextStepsForStatus('deferred'), [])
  assert.deepEqual(offerNextStepsForStatus('continuing-education'), ['registration', 'parking', 'student-id', 'aid'])
  assert.deepEqual(offerNextStepsForStatus('admitted-full-time'), ['deposit', 'housing', 'meal-plan', 'parking', 'student-id', 'registration', 'aid'])
  assert.equal(composeAdmissionsOffer({ ...base, status: 'waitlist' }).offer.status, 'waitlist')
  assert.equal(composeAdmissionsOffer({ ...base, status: 'deferred' }).offer.status, 'deferred')
  assert.equal(composeAdmissionsOffer({ ...base, attendance: 'part-time', status: 'admitted' }).offer.status, 'admitted-part-time')
})

test('composition refuses missing or unsafe source data', () => {
  const result = composeAdmissionsOffer({ ...base, recipientName: '', depositCents: -1, status: 'unknown' })
  assert.ok(result.errors.length >= 3)
  assert.ok(validateOfferComposition(result.offer).length >= 3)
})
