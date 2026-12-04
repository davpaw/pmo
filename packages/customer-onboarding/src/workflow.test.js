import test from 'node:test'
import assert from 'node:assert/strict'
import { WORKFLOW_DATA } from './workflow.js'
import { WORKFLOW_DICTIONARY, WORKFLOW_LIMITS } from '../../../src/contracts/workflow.js'
test('workflow onboarding owns restricted service data with explicit supply, retention, vocabulary and preference limits', () => {
  assert.equal(WORKFLOW_DATA.dictionary, WORKFLOW_DICTIONARY)
  assert.equal(WORKFLOW_DATA.limits, WORKFLOW_LIMITS)
  assert.equal(WORKFLOW_DATA.classification, 'restricted')
  assert.match(WORKFLOW_DATA.supply, /no import template/)
  assert.match(WORKFLOW_DATA.retention, /no deletion or execution/)
  assert.match(WORKFLOW_DATA.preferences, /not yet wired/)
})
