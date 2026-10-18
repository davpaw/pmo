import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SCENARIO, FORECAST_BASE, GENESIS_HASH, appendEntry, assessPolicyChange, filterLedger, forecast, isValidValue, normaliseScenario,
  policyById, reviewersRequired, seedLedger, serviceHealth, simulatePolicy, tamperLedger, verifyLedger,
} from './governance.js'

const clock = () => new Date('2026-10-18T14:00:00Z')

test('a seeded ledger verifies, and editing any entry breaks the chain at that entry', () => {
  const ledger = seedLedger(clock)
  const ok = verifyLedger(ledger)
  assert.equal(ok.ok, true)
  assert.equal(ok.length, ledger.length)
  assert.equal(ledger[0].prevHash, GENESIS_HASH)
  const broken = verifyLedger(tamperLedger(ledger, 2))
  assert.equal(broken.ok, false)
  assert.equal(broken.brokenAt, ledger[2].seq)
})

test('appending keeps the chain valid and links to the previous entry', () => {
  const ledger = seedLedger(clock)
  const next = appendEntry(ledger, { at: clock().toISOString(), actor: 'Test', action: 'policy.draft', subject: 'pol-overload', summary: 'x' })
  assert.equal(next.length, ledger.length + 1)
  assert.equal(next.at(-1).prevHash, ledger.at(-1).hash)
  assert.equal(verifyLedger(next).ok, true)
})

test('filtering the ledger groups by action family', () => {
  const ledger = seedLedger(clock)
  assert.equal(filterLedger(ledger, 'all').length, ledger.length)
  assert.ok(filterLedger(ledger, 'access').every((entry) => entry.action.startsWith('access.')))
})

test('simulation reports direction and how many past cases change', () => {
  const policy = policyById('pol-overload')
  const looser = simulatePolicy(policy, 18, 21)
  assert.equal(looser.direction, 'looser')
  assert.ok(looser.changed >= 0 && looser.total > 0)
  assert.ok(looser.after <= looser.before, 'fewer cases are flagged when the limit rises')
  assert.equal(simulatePolicy(policy, 18, 16).direction, 'stricter')
  assert.equal(simulatePolicy(policy, 18, 18).direction, 'same')
})

test('two reviewers are needed for guard policies and looser changes only', () => {
  const overload = policyById('pol-overload')
  const transfer = policyById('pol-transfer')
  assert.equal(reviewersRequired(overload, simulatePolicy(overload, 18, 21)), 2)
  assert.equal(reviewersRequired(overload, simulatePolicy(overload, 18, 16)), 1)
  assert.equal(reviewersRequired(transfer, simulatePolicy(transfer, 12, 9)), 2, 'guard policies always need two')
})

test('policy values must be whole numbers inside the allowed range', () => {
  const policy = policyById('pol-overload')
  assert.equal(isValidValue(policy, 20), true)
  assert.equal(isValidValue(policy, 99), false)
  assert.equal(isValidValue(policy, 18.5), false)
  assert.equal(isValidValue(policy, Number.NaN), false)
})

test('forecast clamps inputs and caps enrollment at the seats available', () => {
  assert.equal(normaliseScenario({ aidPct: 999, outreach: -4, sections: 'x' }).outreach, 0)
  assert.equal(normaliseScenario({ aidPct: 999 }).aidPct, 50)
  assert.equal(normaliseScenario({ sections: Number.NaN }).sections, 0)
  const base = forecast(DEFAULT_SCENARIO)
  assert.equal(base.seats, FORECAST_BASE.seats)
  assert.ok(base.expected <= base.seats)
  const aggressive = forecast({ aidPct: 50, outreach: 3, sections: 0 })
  assert.ok(aggressive.demand > aggressive.seats)
  assert.equal(aggressive.expected, aggressive.seats)
  assert.ok(aggressive.unmet > 0)
  assert.ok(aggressive.notes.length > 0)
  assert.ok(forecast({ ...DEFAULT_SCENARIO, sections: 6 }).seats > base.seats)
})

test('service health shows the ledger failed and writers read-only when degraded', () => {
  const normal = serviceHealth('normal')
  const down = serviceHealth('degraded')
  assert.equal(normal.length, down.length)
  assert.notDeepEqual(normal, down)
})

test('a value that breaks a hard limit is caught over every value, not just past cases', () => {
  const overload = policyById('pol-overload')
  const ok = assessPolicyChange(overload, 18, 21)
  assert.equal(ok.blocking, false)
  assert.equal(ok.results.find((item) => item.id === 'guardrail').status, 'pass')
  const bad = assessPolicyChange(overload, 18, 23)
  assert.equal(bad.blocking, true)
  assert.match(bad.results.find((item) => item.id === 'guardrail').detail, /Broken for 2 values/)
  const waitlist = policyById('pol-waitlist')
  assert.equal(assessPolicyChange(waitlist, 24, 12).blocking, false)
  assert.equal(assessPolicyChange(waitlist, 24, 10).blocking, true)
  assert.equal(assessPolicyChange(policyById('pol-transfer'), 12, 20).blocking, false, 'a policy without a guardrail has nothing to break')
})

test('the dependents list counts open cases whose outcome would change', () => {
  const overload = policyById('pol-overload')
  assert.equal(assessPolicyChange(overload, 18, 20).requalification.reopen, 1, 'the open 19-credit request stops being held')
  assert.equal(assessPolicyChange(overload, 18, 19).requalification.reopen, 1)
  assert.equal(assessPolicyChange(overload, 18, 17).requalification.reopen, 0)
  const steps = assessPolicyChange(policyById('pol-transfer'), 12, 20).requalification.steps
  assert.ok(steps.some((step) => /related polic/.test(step)))
})

test('a statute-level rule needs two reviewers even for a stricter change', () => {
  const law = { ...policyById('pol-overload'), authority: 'statute' }
  assert.equal(reviewersRequired(law, simulatePolicy(law, 18, 16)), 2)
})
