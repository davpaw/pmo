import { resolveInstitutionPolicyData } from '../../../src/contracts/front-door-policies.js'
import { SAP_TERM_LIMITS } from '../../../src/contracts/money-policies.js'
import { CAMPUS_RULE_LIMITS, resolveCampusRules } from '../../../src/contracts/campus-policies.js'
import { REVIEW_RULE_LIMITS, resolveReviewRule } from '../../../src/contracts/services-policies.js'

// Keep the legacy installation fields, but also include these office-approved rules in the server file.
const split = (json) => {
  const policy = resolveInstitutionPolicyData(JSON.parse(json || '{}'))
  return { policy, reviewCadence: policy.reviewCadence, campusRules: policy.campusRules }
}

export const policyDataSetupAdapter = {
  id: 'institution-policy-data',
  title: 'Institution policy rules',
  getPrompts(run) {
    const answers = run.answers || {}
    if (!answers.institution_policy_file) return [{ id: 'institution_policy_file', kind: 'text', required: true, label: 'Where will the approved institution policy JSON file be installed on the platform server?' }]
    if (!answers.institution_policy_json) return [{ id: 'institution_policy_json', kind: 'text', required: true, label: 'Enter the non-secret policy JSON (version 1: admissions, sap, dutyMatrix, conduct). Optionally add reviewCadence {intervalDays, graceDays} for how often access is reviewed (days between reviews 30 to 365, grace days 0 to 30), and campusRules {roommate: {sleepWeight, cleanlinessWeight, guestsWeight 1 to 5, minScore 40 to 90}, fine: {lateAfterDays 7 to 90, lateFeePct 0 to 100}, disclosure: {validHours 1 to 168}, moderation: {reviewAfterReports 1 to 10}}, each field optional. Under sap, besides minGpa and minPace, a college may set maxAttemptedCredits (the maximum timeframe), requirements (counters or tiers) and renewalTerms (per award). Use {} to review the existing defaults.' }]
    if (!answers.institution_policy_approved) return [{ id: 'institution_policy_approved', kind: 'choice', required: true, label: 'Have admissions, financial aid, access management and student affairs approved these rules?', options: [{ value: 'yes', label: 'Yes, approved by the owning offices' }, { value: 'no', label: 'No, keep activation blocked' }] }]
    return []
  },
  buildConfig(run) {
    const answers = run.answers || {}
    const { policy, reviewCadence, campusRules } = split(answers.institution_policy_json)
    return { reference: answers.institution_policy_file || '', data: resolveInstitutionPolicyData(policy), reviewCadence, campusRules, approved: answers.institution_policy_approved === 'yes' }
  },
  validate(run) {
    try {
      const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
      resolveInstitutionPolicyData(config.data)
      resolveReviewRule(config.reviewCadence)
      resolveCampusRules(config.campusRules)
      const errors = []
      if (typeof config.reference !== 'string' || !config.reference.trim()) errors.push('A platform-server JSON file location is required.')
      if (!config.approved) errors.push('The owning offices must approve the policy data before activation.')
      return errors
    } catch (error) { return [error.message] }
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    const policyData = resolveInstitutionPolicyData({ ...config.data, reviewCadence: config.reviewCadence ?? config.data.reviewCadence, campusRules: config.campusRules ?? config.data.campusRules })
    return { resources: {
      connectionState: 'configured_not_activated',
      env: { HIGHERED_INSTITUTION_POLICY_FILE: config.reference },
      policyData,
      reviewCadence: policyData.reviewCadence,
      campusRules: policyData.campusRules,
      limits: { sap: SAP_TERM_LIMITS, review: REVIEW_RULE_LIMITS, campus: CAMPUS_RULE_LIMITS },
      deployment: 'Install policyData as JSON at the referenced server path, including reviewCadence and campusRules approved by access management, housing, parking, safety and student affairs; set HIGHERED_INSTITUTION_POLICY_FILE, then restart the server. Pilot settings are local demonstrations and do not publish server rules. Use the same environment variable when building or starting the Admissions and Campus Life standalone surfaces; each bundles only its own rules. Setup does not write a server file or activate policy itself.',
      changes: 'SAP bootstrap seeds missing ids only. Existing SAP policies change through the reviewed policy lifecycle; new published thresholds govern eligibility reads. Other rules change through a newly approved setup configuration.',
      credentials: 'No credential is required, so nothing is rotated; the file contains policy rules only.',
    } }
  },
}
