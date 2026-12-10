export {
  evaluateCondition,
  evaluatePolicies,
  explainDecision,
  getFact,
  isPolicyActive,
  policyAppliesToStep,
} from './evaluate.js'
export {
  LMS_ACTIONS,
  LMS_CONSENT_SCOPE,
  LMS_COURSE_SCOPED_ACTIONS,
  LMS_POLICIES,
  evaluateLmsAccess,
} from './lms-policies.js'
export {
  INSTITUTION_ROLES,
  PORTAL_ACCESS_POLICIES,
  ROLE_PROFILES,
  STUDENT_SIDE_ROLES,
  deriveAccessFacts,
  evaluatePortalAction,
  policyExplanations,
  roleProfilesAt,
} from './role-policies.js'
export { DICTIONARY_GOVERNANCE_POLICIES, evaluateDictionaryChange } from './dictionary-governance.js'
export { policyApplicability, policyInventory, policyStateAt } from './policy-inventory.js'
export { policyGovernanceErrors, exceptionApplies, policyDisplayState, policyRelationshipCycles } from './policy-governance.js'
export { CANONICAL_ROLE_DEFINITIONS, ROLE_SOURCE_MAPPINGS, ROLE_VOCABULARY_VERSION, canonicalRoleIdsFor } from '../../../src/contracts/pilot-roles.js'
export { ADMISSIONS_EVALUATION_POLICIES, evaluateAdmissionsPolicies } from './admissions-policies.js'

export const policyEnginePackage = {
  name: '@highered/policy-engine',
  scope: 'shared',
  title: 'Policy decision point',
  summary: 'Versioned, effective-dated policy decision point that fails closed and returns an explanation trace.',
  approach: {
    policies: 'versioned-effective-dated-data',
    posture: 'fail-closed-with-explanation-trace',
  },
}

export default policyEnginePackage
export { POLICY_ANALYSIS_VERSION, prospectivePolicySet, analyzePolicyStructure, generatePolicyScenarios, analyzePolicyScenario } from './policy-analysis.js'
export { requirementAppliesToScenario } from './policy-analysis.js'
export { evaluateAccessPolicy } from './access-policy.js'
