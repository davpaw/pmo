import test from 'node:test'
import assert from 'node:assert/strict'
import { projectGraduation, upcomingTerms } from './index.js'

test('upcoming terms start after now; a term already under way is not plannable', () => {
  assert.deepEqual(upcomingTerms({ now: '2026-10-17T12:00:00Z', count: 3 }).map((term) => term.id), ['2027-spring', '2027-fall', '2028-spring'])
  assert.deepEqual(upcomingTerms({ now: '2027-02-01', count: 1 }).map((term) => term.id), ['2027-fall'])
  assert.equal(upcomingTerms({ now: '2027-01-12', count: 1 })[0].id, '2027-fall', 'a term that starts today has started')
})

test('graduation is the last term that credits and load require, checked against the deadline', () => {
  const now = '2026-10-17T12:00:00Z'
  const fits = projectGraduation({ now, remainingCredits: 60, creditsPerTerm: 15, deadline: '2029-05-31' })
  assert.equal(fits.termsNeeded, 4)
  assert.equal(fits.graduationTerm.label, 'Fall 2028')
  assert.equal(fits.meetsDeadline, true)
  assert.equal(fits.slackTerms, 1)

  const tight = projectGraduation({ now, remainingCredits: 75, creditsPerTerm: 15, deadline: '2029-05-31' })
  assert.equal(tight.graduationTerm.label, 'Spring 2029')
  assert.equal(tight.meetsDeadline, true)
  assert.equal(tight.slackTerms, 0)

  const late = projectGraduation({ now, remainingCredits: 90, creditsPerTerm: 15, deadline: '2029-05-31' })
  assert.equal(late.meetsDeadline, false)
  assert.equal(late.slackTerms, -1)
})

test('a lighter load takes more terms; without a deadline there is nothing to miss', () => {
  const light = projectGraduation({ now: '2026-10-17', remainingCredits: 60, creditsPerTerm: 12 })
  assert.equal(light.termsNeeded, 5)
  assert.equal(light.meetsDeadline, true)
  assert.equal(light.slackTerms, null)
  assert.equal(projectGraduation({ now: '2026-10-17', remainingCredits: 0, creditsPerTerm: 15 }).graduationTerm, null)
})
