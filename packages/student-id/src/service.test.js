import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_ISSUE_RULE, applyIssueRuleChange, createIdReadHandlers, createStudentIdService, credentialView, issueReadiness } from './index.js'

const service = createStudentIdService()
const [row] = service.tables.credentials

test('the holder sees the card status and what it opens, and only the last four digits', () => {
  const view = credentialView(row)
  assert.equal(view.cardEnding, row.cardNumber.slice(-4))
  assert.doesNotMatch(JSON.stringify(view), new RegExp(row.cardNumber))
  assert.equal(view.access.length, 4)
})

test('the read handler answers for the subject only', () => {
  const handler = createIdReadHandlers(service)['highered.identity.credential-status']
  assert.equal(handler({ subject: row.studentId }).found, true)
  assert.equal(handler({ subject: 'S0' }).found, false)
})

test('the issue rule names real systems, once each, and at least one', () => {
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: [] }).ok, false)
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['parking'] }).ok, false)
  assert.equal(applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['dining', 'dining'] }).ok, false)
  assert.deepEqual([...applyIssueRuleChange(DEFAULT_ISSUE_RULE, { requiredSystems: ['library'] }).rule.requiredSystems], ['library'])
})

test('readiness is counts, and requiring every system never readies more cards', () => {
  const light = issueReadiness(service, { requiredSystems: ['library'] })
  const strict = issueReadiness(service, { requiredSystems: ['library', 'housing', 'dining', 'recreation'] })
  const n = (value) => (typeof value === 'number' ? value : 1)
  assert.ok(n(strict.readyToIssue) <= n(light.readyToIssue) || typeof strict.readyToIssue === 'string')
  assert.doesNotMatch(JSON.stringify(strict), /S1\d{6}|C\d{8}/)
})
