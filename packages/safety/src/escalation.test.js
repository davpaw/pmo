import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SAFETY_RULE, EMERGENCY_GUIDANCE, applySafetyRuleChange, createSafetyBrief, createSafetyReadHandlers, maskSmallSafety } from './index.js'

const safetyBrief = createSafetyBrief()

test('the brief is counts only: no incident, category, building or person appears', () => {
  const text = JSON.stringify(safetyBrief.brief())
  assert.doesNotMatch(text, /SIM-|E\d{5}|S1\d{6}|Slip|fall|building/i)
  assert.ok(safetyBrief.brief().open > 0)
  assert.equal(maskSmallSafety(4), 'fewer than 5')
  assert.equal(maskSmallSafety(0), 0)
})

test('a shorter escalation window escalates at least as many follow-ups', () => {
  assert.ok(safetyBrief.escalatedCount({ escalateAfterHours: 1 }) >= safetyBrief.escalatedCount({ escalateAfterHours: 72 }))
})

test('the escalation window stays between one and seventy-two whole hours', () => {
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 0 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 73 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 2.5 }).ok, false)
  assert.equal(applySafetyRuleChange(DEFAULT_SAFETY_RULE, { escalateAfterHours: 12 }).rule.escalateAfterHours, 12)
})

test('the brief goes to responders only; guidance is open and says it is illustrative', () => {
  const handlers = createSafetyReadHandlers()
  assert.ok(handlers['highered.safety.incident-status']({ actor: { roles: ['safety-responder'] } }).open > 0)
  const other = handlers['highered.safety.incident-status']({ actor: { roles: ['student'] } })
  assert.equal(other.found, false)
  assert.equal(other.open, undefined)
  assert.equal(handlers['highered.safety.emergency-guidance']({}), EMERGENCY_GUIDANCE)
  assert.match(EMERGENCY_GUIDANCE.notice, /Illustrative/)
})
