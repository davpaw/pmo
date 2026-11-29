import test from 'node:test'
import assert from 'node:assert/strict'
import { DICTIONARY_GOVERNANCE_POLICIES, evaluateDictionaryChange } from './dictionary-governance.js'

test('dictionary layer policies are versioned, effective-dated, explained and enforce role boundaries', () => {
  assert.ok(DICTIONARY_GOVERNANCE_POLICIES.every((policy) => Number.isInteger(policy.version) && policy.effectiveFrom && policy.explanation))
  assert.equal(evaluateDictionaryChange({ actor: { roles: ['institution-admin'] }, layer: 'delivered' }).allowed, false)
  assert.equal(evaluateDictionaryChange({ actor: { roles: ['student'] }, layer: 'institution' }).allowed, false)
  assert.equal(evaluateDictionaryChange({ actor: { roles: ['data-steward'] }, layer: 'institution' }).allowed, true)
  assert.equal(evaluateDictionaryChange({ actor: { roles: ['institution-admin'] }, layer: 'descendant' }).allowed, true)
  assert.equal(evaluateDictionaryChange({ actor: { roles: ['data-steward'] }, layer: 'institution', now: '2025-12-31T23:59:59Z' }).allowed, false)
})

test('personal-data attributes require independent steward and privacy-officer review', () => {
  const decision = evaluateDictionaryChange({
    actor: { roles: ['data-steward'] }, layer: 'institution', now: '2026-03-01T00:00:00Z',
    definition: { attributes: [
      { name: 'public_code', classification: 'public', personalData: false },
      { name: 'student_email', classification: 'identity', personalData: true },
      { name: 'health_note', classification: 'restricted', personalData: true },
    ] },
  })
  assert.equal(decision.allowed, true)
  assert.deepEqual(decision.requiredReviews.map((item) => item.attribute), ['student_email', 'health_note'])
  assert.ok(decision.requiredReviews.every((item) => item.distinctReviewers && item.roles.includes('privacy-officer') && item.roles.includes('data-steward')))
  assert.ok(decision.policyVersions.some((item) => item.id === 'dictionary.personal-data.review' && item.version === 1))

  const expired = DICTIONARY_GOVERNANCE_POLICIES.map((policy) => policy.id === 'dictionary.personal-data.review'
    ? { ...policy, effectiveUntil: '2026-02-01' }
    : policy)
  const closed = evaluateDictionaryChange({
    actor: { roles: ['data-steward'] }, layer: 'institution', now: '2026-03-01T00:00:00Z', policies: expired,
    definition: { attributes: [{ name: 'health_note', classification: 'restricted', personalData: true }] },
  })
  assert.equal(closed.allowed, false)
  assert.match(closed.explanation, /No active personal-data review policy/)
})
