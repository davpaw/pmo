import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_POLICIES, CAMPUS_RULE_LIMITS, DEFAULT_CAMPUS_RULES, campusRuleErrors, resolveCampusRules } from './campus-policies.js'
import { validatePolicy } from './policy.js'

test('the campus policies validate', () => {
  for (const policy of CAMPUS_POLICIES) assert.deepEqual(validatePolicy(policy), [], policy.id)
})

test('the campus rules have fixed limits and the defaults sit inside them', () => {
  assert.deepEqual(CAMPUS_RULE_LIMITS.roommate.minScore, { min: 40, max: 90 })
  assert.deepEqual(CAMPUS_RULE_LIMITS.fine.lateFeePct, { min: 0, max: 100 })
  assert.deepEqual(CAMPUS_RULE_LIMITS.disclosure.validHours, { min: 1, max: 168 })
  assert.deepEqual(CAMPUS_RULE_LIMITS.moderation.reviewAfterReports, { min: 1, max: 10 })
  for (const name of Object.keys(DEFAULT_CAMPUS_RULES)) assert.deepEqual(campusRuleErrors(name, DEFAULT_CAMPUS_RULES[name]), [], name)
  assert.ok(Object.isFrozen(CAMPUS_RULE_LIMITS) && Object.isFrozen(CAMPUS_RULE_LIMITS.roommate) && Object.isFrozen(CAMPUS_RULE_LIMITS.roommate.minScore))
})

test('a named rule field replaces its default and the rest is kept', () => {
  assert.equal(resolveCampusRules(), DEFAULT_CAMPUS_RULES)
  assert.equal(resolveCampusRules(null), DEFAULT_CAMPUS_RULES)
  const rules = resolveCampusRules({ fine: { lateFeePct: 10 }, disclosure: { validHours: 24 } })
  assert.deepEqual(rules.fine, { lateAfterDays: 30, lateFeePct: 10 })
  assert.deepEqual(rules.disclosure, { validHours: 24 })
  assert.deepEqual(rules.roommate, DEFAULT_CAMPUS_RULES.roommate)
  assert.ok(Object.isFrozen(rules) && Object.isFrozen(rules.fine))
})

test('a rule outside the limits, with unknown names or not an object is refused', () => {
  const bad = [{ fine: { lateAfterDays: 6 } }, { fine: { lateFeePct: 101 } }, { roommate: { minScore: 39 } }, { roommate: { sleepWeight: 0 } },
    { roommate: { guestsWeight: 2.5 } }, { disclosure: { validHours: 169 } }, { moderation: { reviewAfterReports: 0 } }, { moderation: { reviewAfterReports: '3' } },
    { parking: {} }, { fine: { grace: 1 } }, { fine: null }, { fine: [] }, [], 'x']
  for (const input of bad) assert.throws(() => resolveCampusRules(input), TypeError, JSON.stringify(input))
  assert.equal(DEFAULT_CAMPUS_RULES.fine.lateAfterDays, 30, 'the defaults are not changed in place')
})
