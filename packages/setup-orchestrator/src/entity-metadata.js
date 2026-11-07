import { PMO_ENTITY_CONFIGURATION, PMO_ENTITY_SOURCES, PMO_ENTITY_BOUNDS } from '../../../src/contracts/pmo-entities.js'

/** Setup guidance only: no schema write, records, credentials or browser binding.
 * Installation is gated by 6.1.42, declarations/conflicts by 6.1.43.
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
  review: [
    'Review source-lock drift and syntax-only descriptors; never bless changed field authority by updating hashes alone',
    'Keep CSV import, logical declarations and partial demo member names as separate variants',
    'No rows, examples, defaults, private text, datasets or application execution',
    'No production schema or freshness claim; null schemaVersion is unknown, SHA-256 is content identity',
    'Customer declarations require their own step 6.1.43 review; module overlays are not entity extensions',
    'Integrate fixed public JSON only in step 6.1.42 with verified upstream receipts',
  ],
})