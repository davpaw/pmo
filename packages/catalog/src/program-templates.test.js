import test from 'node:test'
import assert from 'node:assert/strict'
import { createAcademicPlan } from './program-requirements.js'
import { createAuditRuleTemplate } from './tiered-audit.js'
import { copyProgramTemplate, createProgramTemplate, publishProgramTemplate } from './program-templates.js'

const template = () => createProgramTemplate({
  id: 'weekend-ce', title: 'Weekend Continuing Education',
  academicPlan: createAcademicPlan({
    id: 'weekend-source', title: 'Weekend Certificate', type: 'certificate', programId: 'WCE', catalogReleaseId: 'fall-2026',
    requirements: [{ id: 'total', label: '18 cumulative program credits', type: 'credit_minimum', minimumCredits: 18 }],
    counters: [{ id: 'practice', label: 'Practice', scope: { fulfills: ['practice'] } }],
  }),
  ruleTemplates: [createAuditRuleTemplate({
    id: 'weekend-policy', title: 'Weekend policy', tier: 'academic_plan', scope: { kind: 'academic_plan', academicPlanId: 'weekend-source' },
    rules: [{ type: 'metric_minimum', metricId: 'credits_taken', value: 18 }],
  })],
})

test('a dean copies a published program template with lineage and a rebound plan scope', () => {
  const published = publishProgramTemplate(template())
  assert.deepEqual(published.errors, [])
  const copied = copyProgramTemplate({
    template: published.template, academicPlanId: 'leadership-2027', title: 'Leadership Weekend Certificate', programId: 'LEAD-W', catalogReleaseId: 'fall-2027', copiedBy: 'dean-lee', copiedAt: '2027-02-01T00:00:00Z',
  })
  assert.deepEqual(copied.errors, [])
  assert.equal(copied.draft.academicPlan.programId, 'LEAD-W')
  assert.equal(copied.draft.academicPlan.requirements[0].minimumCredits, 18)
  assert.equal(copied.draft.ruleTemplates[0].scope.academicPlanId, 'leadership-2027')
  assert.deepEqual(copied.draft.lineage, { templateId: 'weekend-ce', templateVersion: 1, copiedAt: '2027-02-01T00:00:00Z', copiedBy: 'dean-lee' })
})

test('a program template cannot be copied before dean publication', () => {
  const copied = copyProgramTemplate({ template: template(), academicPlanId: 'new', programId: 'NEW', catalogReleaseId: 'fall-2027' })
  assert.deepEqual(copied.errors, ['only a published program template may be copied'])
})
