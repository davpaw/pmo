import { describeAllEntities, publicDescription } from './entity-descriptors.js'

/**
 * The reviewed public declarations that carry the entity descriptions to the PMO entity browser (step 3.9.3).
 *
 * The produced public metadata is a closed descriptor: it names fields, types, keys and constraints and carries no
 * descriptions. The governed path accepts a description only through a reviewed enrichment declaration pinned to the
 * identity of the sources it describes. This builds one enrichment per import entity from the descriptors, so the
 * descriptions are written once (entity-descriptors.js) and the browser reads the same words as the standard checks.
 *
 * It sets no privacy class. A field's class stays whatever the metadata already says (`unknown`), because the standard's
 * classification is a ceiling for what the browser may show and never a grant (entity-design.js pmoPrivacyClassFor).
 *
 * Declarations pin the source hashes, so a change to a source makes them stale until they are built again from the
 * metadata of the changed sources; `npm --workspace @highered/customer-onboarding run metadata:declarations` prints them.
 */
export const ENRICHMENT_VERSION = '2.0.0'
export const ENRICHMENT_SCOPE = 'HigherEd import metadata'

/** What an entity is, in public words: its summary, where it comes from, who corrects it and whether it holds data about people. */
export const entityDescription = (descriptor) => `${descriptor.description} Loaded from the ${descriptor.source} and corrected by the ${descriptor.owner}. ${descriptor.holdsPersonalData ? 'Holds data about people.' : 'Holds no data about people.'}`

/**
 * @param {{ entities: Array<{ id: string, evidence: Array<{ id: string, path: string, sha256: string }> }> }} metadata
 *   the produced public metadata (producePmoEntityMetadata)
 * @returns {object[]} reviewed enrichment declarations, one for each import entity
 */
export const entityEnrichmentDeclarations = (metadata, descriptors = describeAllEntities()) => descriptors.map((descriptor) => {
  const entity = metadata.entities.find((item) => item.id === `highered.${descriptor.id}.csv`)
  const template = entity?.evidence.find((item) => item.id === 'template')
  if (!entity || !template) throw new Error(`The public metadata has no import entity ${descriptor.id}.`)
  const description = entityDescription(descriptor)
  if (!publicDescription(description)) throw new Error(`The description of ${descriptor.id} cannot be shown publicly.`)
  const fields = {}
  for (const field of descriptor.fields) {
    if (!publicDescription(field.description)) throw new Error(`The description of ${descriptor.id}.${field.id} cannot be shown publicly.`)
    fields[field.id] = { description: field.description }
  }
  return {
    id: `review.${descriptor.id}`,
    kind: 'enrichment',
    owner: descriptor.owner,
    steward: descriptor.owner,
    scope: ENRICHMENT_SCOPE,
    version: ENRICHMENT_VERSION,
    base: { entityId: entity.id, identities: [...new Map(entity.evidence.map((item) => [item.path, item.sha256]))].map(([path, sha256]) => ({ path, sha256 })) },
    provenance: structuredClone(template),
    enrichment: { description, fields },
  }
})
