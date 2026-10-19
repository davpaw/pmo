import assert from 'node:assert/strict'
import test from 'node:test'
import { createIntent } from '../../../src/contracts/intent.js'
import { applyReviewRulesChange, DEFAULT_REVIEW_RULES } from '@highered/programs'
import {
  AgentRuntimeError, DEMO_AGENTS, advisingAgent, createAgentRuntime, createDemoServices, validateAgentDefinitions,
} from './index.js'

const intent = () => createIntent({ subject: { id: 'lead-1', roles: ['curriculum-lead'] }, goal: 'Review a curriculum change', targetEntities: [] })
const services = createDemoServices({ twin: null })
const run = (args) => createAgentRuntime({ agents: [advisingAgent], services }).run({ intent: intent(), agentId: 'advising-agent', capability: 'revision-impact', args })
const refused = (promise, code) => assert.rejects(promise, (error) => error instanceof AgentRuntimeError && error.code === code)

test('the advising agent still agrees with the registry', () => {
  assert.deepEqual(validateAgentDefinitions(DEMO_AGENTS), [])
})

test('a small change is routed to the committee with counts, the release and one step', async () => {
  const { fragment } = await run({ revisionId: 'CR-100' })
  assert.deepEqual(fragment.steps.map((step) => step.workUnitId), ['highered.programs.requirement-change'])
  assert.equal(fragment.steps[0].payload.approverRole, 'curriculum-committee')
  assert.equal(fragment.findings.catalogReleaseId, 'v2026.08.30')
  assert.equal(fragment.findings.modeled, true)
  assert.ok(fragment.citations.length >= 1 && fragment.rationale.length > 0)
  assert.ok(!JSON.stringify(fragment).match(/studentId|\bS-\d/))
})

test('a larger change goes to the dean, and a configured point changes who reviews it', async () => {
  assert.equal((await run({ revisionId: 'CR-102' })).fragment.steps[0].payload.approverRole, 'dean')
  assert.equal((await run({ revisionId: 'CR-102', rules: applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 100 }).rules })).fragment.steps[0].payload.approverRole, 'curriculum-committee')
  assert.equal((await run({ revisionId: 'CR-100', rules: applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 0 }).rules })).fragment.steps[0].payload.approverRole, 'dean')
})

test('an approved or unknown revision is refused', async () => {
  await refused(run({ revisionId: 'CR-103' }), 'REVISION_CLOSED')
  await refused(run({ revisionId: 'CR-0' }), 'REVISION_UNKNOWN')
})
