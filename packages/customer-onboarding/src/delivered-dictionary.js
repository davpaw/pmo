/**
 * The delivered data dictionary for the onboarding entities (steps 3.10.4 and 3.10.15).
 *
 * Built from what already describes them, so the three cannot drift: the templates (columns, keys, references), the
 * entity descriptors (types, classifications, owners, lifecycle) and the supply list (source and owner). Each entity
 * becomes a `delivered` dictionary entity, each column an attribute, and each template reference a relationship with its
 * key columns. Its physical layouts are derived by the dictionary contract: the CSV layout reproduces the template
 * header exactly, and the relational layout is the table the records land in.
 *
 * Retention: the descriptors say each value is kept for the period the college's retention policy sets for its data
 * class. The dictionary needs a duration, so each class has a delivered default below (RETENTION_DEFAULTS), and the
 * permanent academic record (students, enrollments, grades) is kept indefinitely. A college changes a period by
 * tightening the attribute in its own layer.
 *
 * Security (step 3.10.16): every entity names its owner (from the descriptor), the data steward and the custodian, and
 * an entity that holds personal data is encrypted at rest under its workspace key. Every identifier, name, email and
 * every sensitive or restricted personal attribute carries a protection (protectionFor): key and foreign-key columns
 * are masked (they join tables, so they are never encrypted); amounts, grades, quantities and free text are encrypted
 * with AES-256-GCM under the owning module's column key and shown masked; codes are masked in full and dates to the
 * year. Only the owning office's roles (UNMASK_ROLES) see a value unmasked. Keys are references to the secret store,
 * never key material; a person's access to their own record is decided by the platform, not by unmaskedFor.
 */
import { DATA_DICTIONARY_VERSION, csvTemplate, postgresDdl, resolveStorage, validateDictionary } from '../../../src/contracts/data-dictionary.js'
import { describeAllEntities } from './entity-descriptors.js'
import { REFERENCES } from './templates.js'

/** The module and workspace that own each onboarding entity. */
export const ENTITY_HOMES = Object.freeze({
  terms: ['catalog', 'academic'],
  programs: ['catalog', 'academic'],
  courses: ['catalog', 'academic'],
  sections: ['catalog', 'academic'],
  staff: ['people', 'people'],
  role_assignments: ['people', 'people'],
  students: ['student-records', 'records'],
  enrollments: ['student-records', 'records'],
  class_assignments: ['student-records', 'records'],
  class_grades: ['student-records', 'records'],
  grades: ['student-records', 'records'],
  holds: ['student-records', 'records'],
  transcript_requests: ['student-records', 'records'],
  release_consents: ['student-records', 'records'],
  transfer_credits: ['student-records', 'records'],
  program_requirements: ['catalog', 'academic'],
  advising_relationships: ['advising', 'academic'],
  aid_awards: ['student-aid', 'money'],
  aid_verifications: ['student-aid', 'money'],
  sap_reviews: ['student-aid', 'money'],
  charges: ['finances', 'money'],
  payment_plans: ['finances', 'money'],
  refunds: ['finances', 'money'],
  id_credentials: ['student-id', 'campus'],
  compliance_obligations: ['compliance', 'operations'],
  compliance_attestations: ['compliance', 'operations'],
})

/** Delivered retention defaults by data class (entity-descriptors.js), as ISO 8601 durations. */
export const RETENTION_DEFAULTS = Object.freeze({ catalog: 'indefinite', education: 'P7Y', financial: 'P7Y', workforce: 'P7Y', compliance: 'P7Y' })
/** The permanent academic record. */
export const PERMANENT_RECORD = Object.freeze(['students', 'enrollments', 'grades'])
const retentionFor = (descriptor) => (PERMANENT_RECORD.includes(descriptor.id) ? 'indefinite' : RETENTION_DEFAULTS[descriptor.dataClass] ?? 'P7Y')

const relationshipName = (column) => column.replace(/_(id|code)$/, '')

/** The platform roles of the office that owns each entity; only they see its protected values unmasked. */
export const UNMASK_ROLES = Object.freeze({
  registrar: Object.freeze(['registrar']),
  'HR office': Object.freeze(['institution-admin']),
  'financial aid office': Object.freeze(['financial_aid_reviewer', 'aid-director']),
  bursar: Object.freeze(['student-accounts']),
  'IT access administrator': Object.freeze(['institution-admin']),
  'compliance officer': Object.freeze(['institution-admin', 'auditor']),
  'advising office': Object.freeze(['advisor']),
  'ID office': Object.freeze(['id-office']),
})
export const DATA_STEWARD = 'data-steward'
export const DATA_CUSTODIAN = 'platform-operations'
/** Secret references (never key material) for column keys, by owning module, and at-rest keys, by workspace. */
export const columnKeyRef = (module) => `vault://highered/column-keys/${module}`
export const atRestKeyRef = (workspace) => `vault://highered/at-rest/${workspace}`
/** Every role the delivered dictionary unmasks for, for checks against the platform's known roles. */
export const deliveredUnmaskRoles = () => [...new Set(Object.values(UNMASK_ROLES).flat())].sort()

const IDENTIFIER = /(^|_)id$/
const NAME_FIELDS = Object.freeze(['first_name', 'last_name', 'name', 'recipient'])
const ENCRYPTED_TYPES = Object.freeze(['money', 'quantity', 'number', 'integer', 'text'])
const RANGE_BUCKET_MINOR_UNITS = 100000

/** The protection of one delivered attribute, or null when it needs none. */
export const protectionFor = (field, descriptor, keyColumns) => {
  const unmaskedFor = [...(UNMASK_ROLES[descriptor.owner] ?? [])]
  const owner = descriptor.owner
  const mask = (rule, extra = {}) => ({ kind: 'mask', mask: { rule, unmaskedFor, ...extra }, owner })
  const encrypt = (rule, extra = {}) => ({ kind: 'encrypt', algorithm: 'AES-256-GCM', keyRef: columnKeyRef(ENTITY_HOMES[descriptor.id][0]), mask: { rule, unmaskedFor, ...extra }, owner })
  const protectedClass = field.personalData && ['sensitive', 'restricted'].includes(field.classification)
  const identity = field.personalData && field.classification === 'identity'
  if (!protectedClass && !identity) return null
  if (field.type === 'email') return mask('partial-email')
  if (keyColumns.has(field.id) || (identity && IDENTIFIER.test(field.id))) return mask(field.type === 'string' ? 'last-four' : 'full')
  if (NAME_FIELDS.includes(field.id)) return field.id === 'recipient' ? encrypt('first-initial') : mask('first-initial')
  if (identity) return null
  if (field.type === 'money') return encrypt('range-bucket', { size: RANGE_BUCKET_MINOR_UNITS })
  if (ENCRYPTED_TYPES.includes(field.type)) return encrypt('full')
  if (field.type === 'date' || field.type === 'datetime') return mask('year-only')
  if (field.type === 'string') return encrypt('full')
  return mask('full')
}

const attributeOf = (field, retention, protection) => ({
  name: field.id,
  type: field.type,
  cardinality: field.required ? 'one' : 'optional',
  label: field.label,
  description: field.description,
  classification: field.classification,
  personalData: field.personalData,
  ...(field.authority ? { authority: field.authority } : {}),
  ...(field.vocabulary ? { vocabulary: field.vocabulary } : {}),
  ...(field.unit ? { unit: field.unit } : {}),
  retention,
  ...(protection ? { protection } : {}),
})

const entityOf = (descriptor) => {
  const [module, workspace] = ENTITY_HOMES[descriptor.id] ?? []
  if (!module) throw new RangeError(`No owning module is declared for ${descriptor.id}.`)
  const required = new Set(descriptor.fields.filter((field) => field.required).map((field) => field.id))
  const references = REFERENCES[descriptor.id] ?? []
  const keyColumns = new Set([...descriptor.businessKeys, ...references.map((reference) => reference.column)])
  return {
    id: descriptor.id,
    kind: 'delivered',
    module,
    workspace,
    title: descriptor.title,
    description: descriptor.description,
    status: 'approved',
    version: 1,
    owner: descriptor.owner,
    source: descriptor.source,
    supply: descriptor.supply,
    holdsPersonalData: descriptor.holdsPersonalData,
    changesOverTime: descriptor.changesOverTime,
    businessKeys: [...descriptor.businessKeys],
    lifecycle: { states: [...descriptor.lifecycle.states] },
    security: {
      owner: descriptor.owner,
      steward: DATA_STEWARD,
      custodian: DATA_CUSTODIAN,
      encryptionAtRest: descriptor.holdsPersonalData ? { required: true, keyRef: atRestKeyRef(workspace) } : { required: false },
    },
    attributes: descriptor.fields.map((field) => attributeOf(field, retentionFor(descriptor), protectionFor(field, descriptor, keyColumns))),
    relationships: references.map((reference) => ({
      name: relationshipName(reference.column),
      to: reference.entity,
      cardinality: required.has(reference.column) ? 'one' : 'optional',
      ownership: 'references',
      keys: [{ attribute: reference.column, targetAttribute: reference.targetColumn }],
    })),
  }
}

let built = null

/** The delivered dictionary of the onboarding entities. Built once; callers receive a copy. */
export const deliveredDictionary = () => {
  built ??= Object.freeze({ dictionary: { version: DATA_DICTIONARY_VERSION, namespace: null, types: [], extensions: [], entities: describeAllEntities().map(entityOf) } })
  return structuredClone(built.dictionary)
}

/** The CSV layout and relational table of one delivered entity. */
export const deliveredStorage = (entityId) => resolveStorage(deliveredDictionary(), entityId)

/** The import template of an entity, generated from its CSV layout in the dictionary. */
export const dictionaryTemplateCsv = (entityId) => {
  const storage = deliveredStorage(entityId)
  if (!storage.ok || !storage.csv) throw new RangeError(`No CSV layout for ${entityId}.`)
  return csvTemplate(storage.csv)
}

/** PostgreSQL DDL for every delivered entity, in an order that creates referenced tables first. */
export const deliveredDdl = () => {
  const dictionary = deliveredDictionary()
  const layouts = new Map(dictionary.entities.map((entity) => [entity.id, resolveStorage(dictionary, entity.id).relational]))
  const done = new Set()
  const out = []
  const visit = (id, path = new Set()) => {
    if (done.has(id) || path.has(id)) return
    path.add(id)
    for (const key of layouts.get(id)?.foreignKeys ?? []) visit(key.references.entity, path)
    done.add(id)
    out.push(postgresDdl(layouts.get(id)))
  }
  for (const id of layouts.keys()) visit(id)
  return `${out.join('\n\n')}\n`
}

/** The dictionary contract's verdict on the delivered dictionary; pass the platform's known roles to check unmaskedFor. */
export const validateDeliveredDictionary = ({ roles = null } = {}) => validateDictionary(deliveredDictionary(), { roles })
