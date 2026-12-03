import { PMO_ENTITY_CONFIGURATION, PMO_ENTITY_SOURCES, PMO_ENTITY_BOUNDS, PMO_DECLARATION_FORMAT, PMO_DECLARATION_KEYS, PMO_PERSISTENCE_CONFIGURATION, PMO_PERSISTENCE_SOURCES, PMO_PERSISTENCE_LIMITS, PMO_PERSISTENCE_FORMAT, governPmoEntityDeclarations, validatePmoPersistence } from '../../../src/contracts/pmo-entities.js'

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
    registration: 'Explicit reviewed public descriptors against the producer-bound entity sources; not module settings',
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
  // Persistence provenance (6.1.52): where delivered entities are stored, from a second finite source list.
  persistence: {
    format: { ...PMO_PERSISTENCE_FORMAT },
    configuration: { ...PMO_PERSISTENCE_CONFIGURATION },
    sources: Object.values(PMO_PERSISTENCE_SOURCES),
    limits: { ...PMO_PERSISTENCE_LIMITS },
    services: [],
    credentials: [],
    ports: [],
    readiness: 'Produced and drift-checked by customer-onboarding; the PMO binding is step 6.1.53',
    lifecycle: [
      { stage: 'register', how: 'Add a source path to PMO_PERSISTENCE_SOURCES and a reviewed declaration to the producer, with tests, in one step that lists customer-onboarding' },
      { stage: 'refresh', how: 'metadata:check compares the reviewed persistence facts in source-lock.json; the PMO binding recomputes the document and exact source hashes at scan time' },
      { stage: 'review', how: 'Review layers, limitations, owners and reviewed edges in metadata:persistence output; a changed reviewed declaration makes the whole document unknown' },
      { stage: 'upgrade', how: 'Produce a new extension version only after the upstream reader supports it; HigherEd produces version 1 only and runs no store introspection' },
      { stage: 'remove', how: 'Remove the source and its declaration; persistence for the affected entities becomes unknown, never absent' },
    ],
    freshness: 'Source content identity is checked at scan time; deployment freshness is unverified: no database, store key, setting or value is read',
    review: [
      'Layers never vouch for each other: platform_kv columns hold no entity field, so they prove no field present or absent',
      'Logical, import, payload and physical layers stay separate; complete covers only its own artifact',
      'There is no Person entity: Person persistence is unknown; students and staff are separate entities',
      'Dependencies are reviewed dictionary relationships; consumer modules are review scope, not observed field use',
      'No rows, examples, defaults, tenant keys, runtime paths, URLs or credentials; new storage configuration needs its own setup step',
    ],
  },
})

/** The same closed persistence check the producer applies. No writes. */
export const reviewEntityPersistence = (document, metadata = null) => validatePmoPersistence(document, metadata)

/** Setup review is the same pure boundary used by the host producer. No writes. */
export const reviewEntityMetadataDeclarations = configuration => governPmoEntityDeclarations(configuration)