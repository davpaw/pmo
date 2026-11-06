import { resolveInstitutionPolicyData } from '../../../src/contracts/front-door-policies.js'
import { SAP_TERM_LIMITS } from '../../../src/contracts/money-policies.js'

export const policyDataSetupAdapter = {
  id: 'institution-policy-data',
  title: 'Institution policy rules',
  getPrompts(run) {
    const answers = run.answers || {}
    if (!answers.institution_policy_file) return [{ id: 'institution_policy_file', kind: 'text', required: true, label: 'Where will the approved institution policy JSON file be installed on the platform server?' }]
    if (!answers.institution_policy_json) return [{ id: 'institution_policy_json', kind: 'text', required: true, label: 'Enter the non-secret policy JSON (version 1: admissions, sap, dutyMatrix, conduct). Under sap, besides minGpa and minPace, a college may set maxAttemptedCredits (the maximum timeframe), requirements (counters or tiers) and renewalTerms (per award). Use {} to review the existing defaults.' }]
    if (!answers.institution_policy_approved) return [{ id: 'institution_policy_approved', kind: 'choice', required: true, label: 'Have admissions, financial aid, access management and student affairs approved these rules?', options: [{ value: 'yes', label: 'Yes, approved by the owning offices' }, { value: 'no', label: 'No, keep activation blocked' }] }]
    return []
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return { reference: answers.institution_policy_file || '', data: resolveInstitutionPolicyData(JSON.parse(answers.institution_policy_json || '{}')), approved: answers.institution_policy_approved === 'yes' }
  },
  validate(run) {
    try {
      const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
      resolveInstitutionPolicyData(config.data)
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
    return { resources: {
      connectionState: 'configured_not_activated',
      env: { HIGHERED_INSTITUTION_POLICY_FILE: config.reference },
      policyData: config.data,
      limits: { sap: SAP_TERM_LIMITS },
      deployment: 'Install policyData as JSON at the referenced server path, set HIGHERED_INSTITUTION_POLICY_FILE, then restart the server. Use the same environment variable when building or starting the Admissions and Campus Life standalone surfaces; each bundles only its own rules. Setup does not write a server file or activate policy itself.',
      changes: 'SAP bootstrap seeds missing ids only. Existing SAP policies change through the reviewed policy lifecycle; new published thresholds govern eligibility reads. Other rules change through a newly approved setup configuration.',
      credentials: 'No credential is required, so nothing is rotated; the file contains policy rules only.',
    } }
  },
}
