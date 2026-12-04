import { POLICY_TAXONOMY } from '../../../src/contracts/policy.js'

export const POLICY_CATALOG_SETUP_GUIDE = 'Use the existing durable policy store, signed audit ledger and authenticated platform API. The institutional administrator approves organizations, actor assignments, taxonomy additions and requirement mappings with POST /v1/platform/policy-catalog/configuration. Assign least-privilege read/write/review actions independently. Institution policy owners approve real obligation sources and expected tests before coverage is assessed; an empty matrix means unknown coverage. Synthetic examples are not institutional compliance evidence. No new credential is introduced; existing sign-in, record-encryption and audit-signing setup owns their rotation. Configuration exports contain identifiers and source references, never credentials.'
const prompts = [
  { id: 'policy_catalog_owner', label: 'Who owns the policy inventory? Enter the accountable actor identifier.', kind: 'text', required: true },
  { id: 'policy_requirements_owner', label: 'Who approves obligation sources and the coverage requirement matrix? Enter the actor identifier.', kind: 'text', required: true },
  { id: 'policy_catalog_scope_review', label: 'Has the institution owner reviewed organization mappings, independent role assignments, taxonomy and the synthetic-to-approved requirement transition?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'Institution owner has reviewed the configuration responsibility' }] },
]
export const policyCatalogSetupAdapter = {
  id: 'policy-catalog', title: 'Policy inventory and requirement coverage',
  detect() { return { detections: {}, suggestions: [] } },
  getPrompts(run) { return prompts.filter((prompt) => !run.answers?.[prompt.id]) },
  buildConfig(run) { return { ownerId: run.answers?.policy_catalog_owner || '', requirementsOwnerId: run.answers?.policy_requirements_owner || '', scopeReviewed: run.answers?.policy_catalog_scope_review === 'confirmed' } },
  validate(run) {
    const config = run.moduleConfig?.['policy-catalog'] || this.buildConfig(run)
    return [...['ownerId', 'requirementsOwnerId'].filter((key) => !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(config[key] || '')).map((key) => `Record a valid policy ${key}.`), ...(config.scopeReviewed ? [] : ['Institution owner must review scope and requirement stewardship.'])]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.['policy-catalog'] || this.buildConfig(run)
    return { resources: { ...config, taxonomy: POLICY_TAXONOMY, configurationRoute: '/v1/platform/policy-catalog/configuration', activation: 'requires_authenticated_administrator_configuration', coverage: 'unknown_until_approved_requirements', envKeys: [], credentialReferences: {}, instructions: POLICY_CATALOG_SETUP_GUIDE } }
  },
}
