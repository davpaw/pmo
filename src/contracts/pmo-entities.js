/** HigherEd public metadata producer contract, compatible with PMO public metadata v1.
 * No record values or executable discovery. The binding is installed by step 6.1.42.
 */
export const PMO_ENTITY_FORMAT = 1
export const PMO_ENTITY_UPSTREAM = Object.freeze({
  repository: 'davpaw/pmo',
  browser: '8f4ba3f1ea4d2846e25cb2a6a8785be0fa64ea86',
  agent: 'e63809480b602214658c78427c43caf800165770',
})
export const PMO_ENTITY_SOURCES = Object.freeze({
  templates: 'packages/customer-onboarding/src/templates.js',
  supply: 'packages/customer-onboarding/src/beta-entities.js',
  catalog: 'packages/setup-orchestrator/src/catalog-import.js',
  registry: 'src/contracts/gw-mcp-work-units.js',
  lifecycle: 'src/contracts/student-lifecycle.js',
  designs: 'src/contracts/module-designs.js',
  demo: 'packages/synthetic-data/src/gen/people.js',
})
export const PMO_ENTITY_BOUNDS = Object.freeze({ files: 7, fileBytes: 512 * 1024, bytes: 2 * 1024 * 1024, tokens: 50000, entities: 200, fields: 100, evidence: 20 })
export const PMO_ENTITY_CONFIGURATION = Object.freeze({
  artifact: 'syntax-only metadata:print output (public metadata v1)',
  binding: 'packages/pmo/data/entities.json',
  report: 'packages/customer-onboarding/metadata/source-lock.json',
  command: 'npm --workspace @highered/customer-onboarding run metadata:check',
  production: 'unverified',
  credentials: 'none',
  customerDeclarations: 'deferred to step 6.1.43',
})

const safe = value => typeof value === 'string' && value.trim() && value.length <= 240 && !/(?:Bearer\s|(?:sk|ghp|gho)_[\w-]+|-----BEGIN|\b(?:password|token|secret)\s*[:=]|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|[\x00-\x1f])/i.test(value)
export const publicMetadataText = value => {
  if (!safe(value)) throw Error('Unsafe public metadata text')
  return value
}
/** Fail closed; no universal field-absence assertion exists in this API. */
export const pmoFieldPresence = (metadata, entityId, fieldName) => {
  const entity = metadata.entities.find(item => item.id === entityId)
  if (!entity || metadata.coverage.truncated || entity.stale || entity.conflict) return 'unknown'
  if (entity.fields.some(field => field.name === fieldName)) return 'present'
  return entity.coverage === 'complete' ? 'absent-in-variant' : 'unknown'
}