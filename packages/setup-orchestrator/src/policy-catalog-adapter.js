import {policyAssuranceConfigurationErrors} from '../../../src/contracts/policy-assurance.js'
import { POLICY_TAXONOMY } from '../../../src/contracts/policy.js'

const parseAssurance=text=>{try{return JSON.parse(text)}catch{return null}}
export const POLICY_CATALOG_SETUP_GUIDE = 'Use the existing durable policy store, signed audit ledger and authenticated platform API. The institutional administrator approves organizations, actor assignments, taxonomy additions and requirement mappings with POST /v1/platform/policy-catalog/configuration. Assign least-privilege read/write/review actions independently. Institution policy owners approve real obligation sources and expected tests before coverage is assessed; an empty matrix means unknown coverage. Synthetic examples are not institutional compliance evidence. No new credential is introduced; existing sign-in, record-encryption and audit-signing setup owns their rotation. Configuration exports contain identifiers and source references, never credentials. Review and expiry reminders use only the scoped policy workspace inbox, a local IANA-timezone schedule and explicit recipient routes. Failures remain visible; reminders never renew or publish a policy. Reminder retention controls delivered inbox copies only; finding/review audit evidence is retained. An administrator separately approves POST /v1/platform/policy-assurance/configuration. No external delivery credential is introduced; any future transport needs separate setup-owned secret references and rotation instructions.'
const prompts = [
  { id: 'policy_catalog_owner', label: 'Who owns the policy inventory? Enter the accountable actor identifier.', kind: 'text', required: true },
  { id: 'policy_requirements_owner', label: 'Who approves obligation sources and the coverage requirement matrix? Enter the actor identifier.', kind: 'text', required: true },
  { id:'policy_assurance_mode',label:'Configure policy review and expiry reminders?',kind:'choice',required:true,options:[{value:'disabled',label:'Keep scheduled reminders disabled'},{value:'configure',label:'Record an administrator-approved workspace inbox schedule'}]},
  { id: 'policy_catalog_scope_review', label: 'Has the institution owner reviewed organization mappings, independent role assignments, taxonomy and the synthetic-to-approved requirement transition?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'Institution owner has reviewed the configuration responsibility' }] },
]
export const policyCatalogSetupAdapter = {
  id: 'policy-catalog', title: 'Policy inventory and requirement coverage',
  detect() { return { detections: {}, suggestions: [] } },
  getPrompts(run) {const result=prompts.filter(prompt=>!run.answers?.[prompt.id]);if(run.answers?.policy_assurance_mode==='configure'&&!run.answers?.policy_assurance_json)result.push({id:'policy_assurance_json',label:'Enter non-secret assurance JSON: enabled, IANA timezone, local hour (0–23), leadDays (0–365), repeatDays (1–30), reminderRetentionDays (30–3650), evidenceRetention: retain-audit-history, destination: policy-workspace-inbox, routes [{organizationId, recipientIds}]. Recipients must have current scoped read assignments. No tokens or external destinations.',kind:'text',required:true});return result},
  buildConfig(run) { return { ownerId: run.answers?.policy_catalog_owner || '', requirementsOwnerId: run.answers?.policy_requirements_owner || '', scopeReviewed: run.answers?.policy_catalog_scope_review === 'confirmed', assuranceMode:run.answers?.policy_assurance_mode||'', assurance:run.answers?.policy_assurance_mode==='configure'?parseAssurance(run.answers?.policy_assurance_json):{enabled:false,timezone:'UTC',hour:9,leadDays:30,repeatDays:7,reminderRetentionDays:90,evidenceRetention:'retain-audit-history',destination:'policy-workspace-inbox',routes:[]} } },
  validate(run) {
    const config = run.moduleConfig?.['policy-catalog'] || this.buildConfig(run)
    return [...(!['disabled','configure'].includes(config.assuranceMode)?['Choose an assurance reminder mode.']:[]),...(config.assuranceMode==='configure'?policyAssuranceConfigurationErrors(config.assurance):[]),...['ownerId', 'requirementsOwnerId'].filter((key) => !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(config[key] || '')).map((key) => `Record a valid policy ${key}.`), ...(config.scopeReviewed ? [] : ['Institution owner must review scope and requirement stewardship.'])]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.['policy-catalog'] || this.buildConfig(run)
    return { resources: { ...config, taxonomy: POLICY_TAXONOMY, assuranceConfigurationRoute:'/v1/platform/policy-assurance/configuration',assuranceActivation:'requires_authenticated_administrator_configuration',configurationRoute: '/v1/platform/policy-catalog/configuration', activation: 'requires_authenticated_administrator_configuration', coverage: 'unknown_until_approved_requirements', envKeys: [], credentialReferences: {}, instructions: POLICY_CATALOG_SETUP_GUIDE } }
  },
}
