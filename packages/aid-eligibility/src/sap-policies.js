import { createPolicy } from '../../../src/contracts/policy.js'

/**
 * Express an institution's SAP policy in the shared policy schema so the
 * policy decision point can evaluate it next to other policies. The SAP
 * evaluator in sap.js stays the source of truth for the SAP result itself;
 * this adapter only routes aid actions for financial-aid review when a
 * requirement is not met, matching SAP's `needs_review` status.
 */

const sourcePath = (source = {}) => {
  if (source.kind === 'tier') return `sap.tier.${source.tier}.${source.metric}`
  if (source.kind === 'counter') return `sap.counter.${source.counterId}.${source.metric}`
  if (source.kind === 'progress') return `sap.progress.${source.metric}`
  return `sap.unknown.${source.kind || 'source'}`
}

/** Facts for the policy engine: nest a SAP academic-progress snapshot under `sap`. */
export const createSapPolicyFacts = (academicProgress = {}) => ({
  sap: {
    tier: academicProgress.tiers || {},
    counter: academicProgress.counters || {},
    progress: academicProgress.progress || {},
  },
})

/**
 * One requirement policy per SAP requirement: the effect applies when the
 * requirement is not met or its metric is unavailable.
 */
export const createSapSharedPolicies = (sapPolicy, {
  appliesTo = { moduleIds: ['student-aid'], effects: ['propose', 'write'] },
  approverRole = 'financial_aid_reviewer',
} = {}) => sapPolicy.requirements.map((requirement) => createPolicy({
  id: `${sapPolicy.id}.${requirement.id}`,
  title: `${sapPolicy.title}: ${requirement.label || requirement.id}`,
  kind: 'eligibility',
  version: 1,
  effectiveFrom: sapPolicy.effectiveFrom,
  appliesTo,
  appliesWhen: 'conditions_unmet',
  conditions: [{ source: { path: sourcePath(requirement.source) }, operator: requirement.operator, value: Number(requirement.value) }],
  effect: 'require_approval',
  approverRole,
  explanation: `Satisfactory Academic Progress measure "${requirement.label || requirement.id}" is not met; financial-aid review is required.`,
}))
