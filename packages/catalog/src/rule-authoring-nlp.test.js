import test from 'node:test'
import assert from 'node:assert/strict'
import { createDegreeAuditRuleset } from './degree-audit-rulesets.js'
import { createAcademicPlan } from './program-requirements.js'
import { applyDegreeAuditRuleProposal, interpretDegreeAuditRuleLanguage } from './rule-authoring-nlp.js'

const ruleset = () => createDegreeAuditRuleset({
  id: 'core', title: 'Core', institutionId: 'northstar', catalogReleaseId: 'fall', catalogReleaseSnapshot: { id: 'fall', status: 'published', courses: [] },
  academicPlans: [createAcademicPlan({ id: 'core-plan', title: 'Core', type: 'certificate', programId: 'CORE', catalogReleaseId: 'fall', counters: [{ id: 'science', label: 'Science', scope: { creditTypes: ['science'] } }], requirements: [{ id: 'base', label: 'Base', type: 'course', courseIds: ['BIO-101'] }] })],
})

test('plain language produces a reviewable counter proposal or one clarification', () => {
  const proposal = interpretDegreeAuditRuleLanguage({ message: 'Require 2 science classes', ruleset: ruleset() })
  assert.equal(proposal.proposal.requirement.rule.counterId, 'science')
  const applied = applyDegreeAuditRuleProposal(ruleset(), proposal.proposal)
  assert.equal(applied.ruleset.academicPlans[0].requirements.length, 2)
  assert.match(interpretDegreeAuditRuleLanguage({ message: 'Require 2 language classes', ruleset: ruleset() }).clarification, /counter/)
})
