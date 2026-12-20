export { API_FEEDS, ENTITIES, REFERENCES, convertRows, entityNames, recordKey, templateCsv } from './templates.js'
export {
  ONBOARDING_DEFAULTS, THROUGHPUT, WORKING_DAY_MINUTES, buildOnboardingPlan, formatMinutes, normalizeProfile, renderPlanText, schedulePlan, validatePlan,
} from './plan.js'
export { IDENTITY_PROVIDERS, identityProvider } from './identity-providers.js'
export { BETA_UNIT_NEEDS, ENTITY_SUPPLY, SOURCES, SUPPLY_KINDS, betaEntityPlan } from './beta-entities.js'
export { planToView } from './view.js'
export * from './entity-declarations.js'
export { MIN_MAPPING_CONFIDENCE, approveMappings, buildMappingRequest, buildProfileRequest, proposeProfile, suggestHeaderMappings } from './intake.js'

export const customerOnboardingPackage = {
  name: '@highered/customer-onboarding',
  scope: 'shared',
  title: 'Customer onboarding',
  summary: 'Phased onboarding plans with honest time estimates, plus AI-proposed profiles and column mappings that a person approves.',
  approach: {
    plan: 'phases-steps-owner-time-and-tool-with-best-typical-worst-estimates-and-honest-gaps',
    ai: 'proposes-a-profile-and-column-mappings-from-names-only-a-person-approves',
    data: 'templates-and-deterministic-header-resolution-with-rejects-that-carry-no-values',
  },
}

export default customerOnboardingPackage

export { SETUP_COVERAGE } from './setup-coverage.js'
export { FEED_TEMPLATES, FEED_EXCEPTIONS, onboardingDrift } from './onboarding-drift.js'
export { deliveredDictionary, deliveredStorage, validateDeliveredDictionary } from './delivered-dictionary.js'
export { WORKFLOW_DATA } from './workflow.js'
export { policyInventoryExample } from './policy-inventory.js'
export { lifecycleDataPlan } from './lifecycle-data.js'

export * from './atlas-access-setup.js'
export { requestTypesListing } from './request-types-listing.js'
