export {
  evaluateCondition,
  evaluatePolicies,
  explainDecision,
  getFact,
  isPolicyActive,
  policyAppliesToStep,
} from './evaluate.js'

export const policyEnginePackage = {
  name: '@highered/policy-engine',
  scope: 'shared',
  title: 'Policy decision point',
  approach: {
    policies: 'versioned-effective-dated-data',
    posture: 'fail-closed-with-explanation-trace',
  },
}
