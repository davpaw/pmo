import { INSTITUTION_ENV, institutionIdentity } from '../../../src/contracts/institution-identity.js'
export const INSTITUTION_SETUP_ENV = Object.freeze([...Object.values(INSTITUTION_ENV), 'PLATFORM_OIDC_ROLE_MAP_JSON'])
export const INSTITUTION_SETUP_GUIDE = 'Use one data directory or database per college. Set HIGHERED_INSTITUTION_ID and HIGHERED_INSTITUTION_NAME before first configured start; the platform records both under a durable lock and checks them at every start, before resealing personal records. Verify an unbound legacy store belongs to this college before first binding. A mismatch requires restoring the original configuration or using this college’s separate store/verified backup. Never edit or delete the binding to reuse another college’s data. These public settings are not credentials and are immutable for a bound store. Provider role maps may use PLATFORM_OIDC_ROLE_MAP_JSON instead of PLATFORM_OIDC_ROLE_MAP_FILE; serialize only the institution-reviewed group-to-role mapping, never tokens or passwords, and configure exactly one source. Review mapping changes with the identity owner; sign-in setup owns provider/session credential references and rotation.'
export const institutionSetupAdapter = {
 id: 'institution', title: 'Institution identity',
 detect({ env = {} } = {}) {
  const result = institutionIdentity({ id: env[INSTITUTION_ENV.id], displayName: env[INSTITUTION_ENV.displayName] })
  return { detections: { institutionIdentityPresent: result.errors.length === 0, roleMapEnvironmentPresent: Boolean(env.PLATFORM_OIDC_ROLE_MAP_JSON) }, suggestions: result.errors.length ? ['Record the institution id and display name before connecting its durable store.'] : [] }
 },
 getPrompts(run) {
  const answers = run.answers || {}
  return [
   ...(!answers.institution_id ? [{ id: 'institution_id', label: 'What stable institution id identifies this college? (lower-case letters, digits, dots, dashes or underscores)', kind: 'text', required: true, placeholder: 'college-id' }] : []),
   ...(!answers.institution_display_name ? [{ id: 'institution_display_name', label: 'What exact institution display name belongs with that id?', kind: 'text', required: true, placeholder: 'College name' }] : []),
   ...(!answers.institution_store_review ? [{ id: 'institution_store_review', label: 'Has the institution owner verified that this separate data directory or database belongs to this college, including any unbound legacy records?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'The institution owner verified this college’s separate store' }] }] : []),
  ]
 },
 buildConfig(run) { const answers = run.answers || {}; return { id: answers.institution_id || '', displayName: answers.institution_display_name || '', storeReviewed: answers.institution_store_review === 'confirmed' } },
 validate(run) {
  const config = run.moduleConfig?.institution || this.buildConfig(run)
  return [...institutionIdentity(config).errors, ...(config.storeReviewed ? [] : ['The institution owner must verify the separate store before first binding.'])]
 },
 install(run) {
  const errors = this.validate(run); if (errors.length) return { errors }
  const config = run.moduleConfig?.institution || this.buildConfig(run)
  return { resources: { connectionState: 'configured_not_activated', institution: institutionIdentity(config).identity, publicSettings: { [INSTITUTION_ENV.id]: config.id, [INSTITUTION_ENV.displayName]: config.displayName }, envKeys: [...INSTITUTION_SETUP_ENV], credentialReferences: {}, storeBinding: 'policy/institution-identity-v1', instructions: INSTITUTION_SETUP_GUIDE } }
 },
}
