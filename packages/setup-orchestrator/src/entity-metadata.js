import { PMO_ENTITY_CONFIGURATION, PMO_ENTITY_SOURCES, PMO_ENTITY_BOUNDS, PMO_DECLARATION_FORMAT, PMO_DECLARATION_KEYS, governPmoEntityDeclarations } from '../../../src/contracts/pmo-entities.js'

/** Setup guidance only: no schema write, records, credentials or browser binding.
 * Installation is gated by 6.1.42; declaration governance is delivered in 6.1.43.
 */
export const entityMetadataSetup = () => ({
  id: 'public-entity-metadata',
  owner: '@highered/customer-onboarding',
  configuration: { ...PMO_ENTITY_CONFIGURATION },
  sources: Object.values(PMO_ENTITY_SOURCES),
  limits: { ...PMO_ENTITY_BOUNDS },
  services: [],
  credentials: [],
  ports: [],
  readiness: 'Metadata generation and drift checks only; PMO binding not installed',
  declarations: {
    version: PMO_DECLARATION_FORMAT,
    enrichmentKeys: [...PMO_DECLARATION_KEYS],
    registration: 'Explicit reviewed public descriptors against the seven producer-bound sources; not module settings',
    lifecycle: ['register', 'refresh', 'review', 'upgrade', 'remove'],
    freshness: 'Local source digest/revision/dirty identity and generation time are separate from source version and unverified deployment freshness; static snapshots are dated only',
  },
  review: [
    'Review source-lock drift and syntax-only descriptors; never bless changed field authority by updating hashes alone',
    'Keep CSV import, logical declarations and partial demo member names as separate variants',
    'No rows, examples, defaults, private text, datasets or application execution',
    'No production schema or freshness claim; null schemaVersion is unknown, SHA-256 is content identity',
    '6.1.43 requires declaration owner/steward, scope, semantic version, all base identities and reviewed provenance; module overlays are not entity extensions',
    'Register using the host governance contract; refresh source bindings, review conflicts and privacy, upgrade with a new reviewed version/base, remove the registration to restore discovered metadata',
    'Integrate fixed public JSON only in step 6.1.42 with verified upstream receipts',
  ],
})

/** Setup review is the same pure boundary used by the host producer. No writes. */
export const reviewEntityMetadataDeclarations = configuration => governPmoEntityDeclarations(configuration)