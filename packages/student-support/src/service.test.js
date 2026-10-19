import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SUPPORT_RULE, applySupportRuleChange, createSupportReadHandlers, createSupportService, maskSmall } from './index.js'

const service = createSupportService()
const [withCase] = service.tables.supportCases

test('a student sees who owns each case and where it stands, with no intake detail', () => {
  const cases = service.casesFor(withCase.studentId)
  assert.ok(cases.length > 0)
  for (const item of cases) {
    assert.deepEqual(Object.keys(item).sort(), ['category', 'consentToShare', 'daysOpen', 'id', 'openedAt', 'owner', 'status'])
    assert.match(item.owner, /\S+ \S+/)
  }
})

test('a referral may be shared only when every open case has consent', () => {
  const sharing = service.sharing(withCase.studentId)
  assert.equal(sharing.mayShare, sharing.open > 0 && sharing.consentNeeded === 0)
  assert.equal(service.sharing('S0'), null)
})

test('the caseload is counts only, small groups are a floor, and no id appears', () => {
  const load = service.caseload()
  assert.ok(load.open > 0)
  assert.doesNotMatch(JSON.stringify(load), /S1\d{6}|CASE-|E\d{5}/)
  assert.equal(maskSmall(3), 'fewer than 5')
  assert.equal(maskSmall(0), 0)
  assert.equal(maskSmall(9), 9)
})

test('a shorter wait flags more cases', () => {
  assert.ok(service.staleCount({ staleAfterDays: 2 }) >= service.staleCount({ staleAfterDays: 30 }))
})

test('the wait rule stays between two and thirty whole days', () => {
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 1 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 31 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 2.5 }).ok, false)
  assert.equal(applySupportRuleChange(DEFAULT_SUPPORT_RULE, { staleAfterDays: 14 }).rule.staleAfterDays, 14)
})

test('the read handler answers for the subject only', () => {
  const handler = createSupportReadHandlers(service)['highered.support.case-status']
  assert.equal(handler({ subject: withCase.studentId }).found, true)
  assert.equal(handler({ subject: 'S0' }).found, false)
})
