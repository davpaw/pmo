import test from 'node:test'
import assert from 'node:assert/strict'
import { createDegreeAuditRuleset } from './degree-audit-rulesets.js'
import { createAcademicPlan } from './program-requirements.js'
import { applyDegreeAuditRuleProposal, interpretDegreeAuditRuleLanguage } from './rule-authoring-nlp.js'

const ruleset = () => createDegreeAuditRuleset({
  id: 'core', title: 'Core', institutionId: 'northstar', catalogReleaseId: 'fall', catalogReleaseSnapshot: { id: 'fall', status: 'published', courses: [{ id: 'BIO-101', code: 'BIO-101', creditType: 'science' }] },
  academicPlans: [createAcademicPlan({ id: 'core-plan', title: 'Core', type: 'certificate', programId: 'CORE', catalogReleaseId: 'fall', counters: [{ id: 'science', label: 'Science', scope: { creditTypes: ['science'] } }], requirements: [{ id: 'base', label: 'Base', type: 'course', courseIds: ['BIO-101'] }] })],
})

test('plain language produces a reviewable counter proposal or one clarification', () => {
  const proposal = interpretDegreeAuditRuleLanguage({ message: 'Require 2 science classes', ruleset: ruleset() })
  assert.equal(proposal.proposal.requirement.rule.counterId, 'science')
  const applied = applyDegreeAuditRuleProposal(ruleset(), proposal.proposal)
  assert.equal(applied.ruleset.academicPlans[0].requirements.length, 2)
  assert.match(interpretDegreeAuditRuleLanguage({ message: 'Require 2 language classes', ruleset: ruleset() }).clarification, /counter/)
})

test('plain language safely binds scoped GPA, grade, and course rules to known policy context', () => {
  const scopedGpa = interpretDegreeAuditRuleLanguage({ message: 'Require 3.0 GPA in science', ruleset: ruleset() })
  assert.deepEqual(scopedGpa.proposal.requirement.rule, { type: 'gpa_minimum', creditTypes: ['science'], minimum: 3 })

  const grade = interpretDegreeAuditRuleLanguage({ message: 'Require B- or better in BIO-101', ruleset: ruleset() })
  assert.deepEqual(grade.proposal.requirement.rule, { type: 'grade_minimum', courseIds: ['BIO-101'], minimumGrade: 'B-' })

  const course = interpretDegreeAuditRuleLanguage({ message: 'Complete BIO 101', ruleset: ruleset() })
  assert.deepEqual(course.proposal.requirement.rule, { type: 'course_completed', courseId: 'BIO-101' })
  const applied = applyDegreeAuditRuleProposal(ruleset(), course.proposal, { at: '2026-09-14T12:00:00Z' })
  assert.equal(applied.ruleset.audit.at(-1).source, 'Complete BIO 101')
})

test('authoring asks for unknown category context and can continue with a selected program counter', () => {
  const initial = interpretDegreeAuditRuleLanguage({ message: 'Require 2 lab classes', ruleset: ruleset(), academicPlanId: 'core-plan' })
  assert.equal(initial.proposal, null)
  assert.equal(initial.question.key, 'counterId')
  assert.deepEqual(initial.question.options, [{ value: 'science', label: 'Science' }])

  const continued = interpretDegreeAuditRuleLanguage({
    message: 'Require 2 lab classes', ruleset: ruleset(), academicPlanId: 'core-plan', answers: { counterId: 'science' },
  })
  assert.equal(continued.proposal.academicPlanId, 'core-plan')
  assert.equal(continued.proposal.requirement.rule.counterId, 'science')
})

test('cumulative credit language creates a program-owned credit minimum', () => {
  const proposal = interpretDegreeAuditRuleLanguage({ message: 'Set the cumulative minimum to 30 credits', ruleset: ruleset(), academicPlanId: 'core-plan' })
  assert.equal(proposal.proposal.target, 'plan_requirement')
  assert.equal(proposal.proposal.requirement.type, 'credit_minimum')
  assert.equal(proposal.proposal.requirement.label, '30 cumulative program credits')
  assert.equal(proposal.proposal.requirement.minimumCredits, 30)
  const applied = applyDegreeAuditRuleProposal(ruleset(), proposal.proposal)
  assert.equal(applied.ruleset.academicPlans[0].requirements.at(-1).minimumCredits, 30)
})
