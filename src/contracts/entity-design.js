/**
 * Entity design standard (step 3.9.1). One agreed shape for how an entity is designed before any entity is built or
 * retrofitted (G-001): the record envelope every stored record carries, the metadata every field carries, the
 * lifecycle a record moves through, effective dating, and the rule that a change makes a new version.
 *
 * The standard is built to be adopted in stages. Every item is marked required, recommended or optional, with the
 * reason, and an item that cannot exist for an entity (a source record id for a computed entity) is not applicable
 * and never required. A conformance function scores an entity descriptor and reports exactly what is missing, so the
 * gap is measured.
 *
 * Rules the standard fixes:
 *  - A change creates a new version. The old version is kept, marked superseded, and can still be read. Nothing is
 *    overwritten or deleted in place; an entry made in error is voided, not removed.
 *  - The record envelope is added by the platform when it stores a record. A file or feed does not have to carry it.
 *  - A person-owned or source-owned value has one authority. A load never overwrites a value another authority owns.
 *  - Only fields classified `public` may reach a model; the classification maps to the PMO public privacy classes
 *    without ever widening what the entity browser may show.
 *
 * This file holds no behaviour beyond pure validation and the pure versioning rule.
 */

export const ENTITY_DESIGN_VERSION = '2026-11-08.entity-design.v1'

/** How an entity comes to exist; it decides which envelope items apply (see beta-entities.js SUPPLY_KINDS). */
export const SUPPLY_KINDS = Object.freeze(['import', 'authored', 'derived', 'later'])

export const LEVELS = Object.freeze(['required', 'recommended', 'optional'])
/** An item that cannot exist for that kind of entity. Never counted as missing. */
export const NOT_APPLICABLE = 'n/a'

/**
 * Classification of a field, by what its value is:
 *   public      no person data and no education record; safe in a model context and in the entity browser
 *   identity    identifies a person (name, email, an id that points at a person)
 *   sensitive   a protected characteristic or a private detail (sex, race, citizenship, language, contact)
 *   restricted  an education or financial record value, or health data; leaves the platform only by policy
 */
export const CLASSIFICATIONS = Object.freeze(['public', 'identity', 'sensitive', 'restricted'])
export const MODEL_ELIGIBLE_CLASSIFICATIONS = Object.freeze(['public'])

/** The PMO public metadata privacy classes (src/contracts/pmo-entities.js PMO_PRIVACY_CLASSES), most restrictive first. */
export const PMO_PRIVACY_ORDER = Object.freeze(['unknown', 'sensitive-schema', 'public-metadata'])

export const FIELD_TYPES = Object.freeze(['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'email', 'money', 'quantity', 'code', 'text'])

/**
 * The record envelope. `levels` gives the level for each supply kind. An `until` clause raises a recommended item to
 * required when the entity changes over time or holds a person's data (the first-adoption default for effective
 * dating); `reason` says why the item exists.
 */
export const RECORD_ENVELOPE = Object.freeze({
  internalId: { levels: { import: 'required', authored: 'required', derived: 'recommended', later: NOT_APPLICABLE }, type: 'id', reason: 'A stable id that never carries meaning and is never reused, so a business key can be corrected without breaking a reference.' },
  businessKeys: { levels: { import: 'required', authored: 'required', derived: 'required', later: NOT_APPLICABLE }, type: 'list', reason: 'The natural key that identifies the record in its source; without it a reload cannot tell a change from a new record.' },
  createdAt: { levels: { import: 'required', authored: 'required', derived: 'required', later: NOT_APPLICABLE }, type: 'instant', reason: 'When this version was written, in UTC; the base of every audit and as-of question.' },
  updatedAt: { levels: { import: 'required', authored: 'required', derived: 'recommended', later: NOT_APPLICABLE }, type: 'instant', reason: 'When the record last changed (the newest version\'s createdAt), so a reader can tell stale from fresh.' },
  sourceSystem: { levels: { import: 'required', authored: 'required', derived: 'recommended', later: NOT_APPLICABLE }, type: 'code', reason: 'Which system the value came from (the platform itself for an authored record), so a correction goes to its owner.' },
  sourceRecordId: { levels: { import: 'required', authored: NOT_APPLICABLE, derived: NOT_APPLICABLE, later: NOT_APPLICABLE }, type: 'string', reason: 'The record\'s id in the source system; only an imported record has one.' },
  loadId: { levels: { import: 'required', authored: NOT_APPLICABLE, derived: 'recommended', later: NOT_APPLICABLE }, type: 'id', reason: 'The load or run that wrote the record, so one bad load can be found and reversed; for a derived record, the run that computed it.' },
  version: { levels: { import: 'required', authored: 'required', derived: 'optional', later: NOT_APPLICABLE }, type: 'integer', reason: 'Counts the changes to one record from 1; a change adds a version and never replaces one.' },
  effectiveFrom: { levels: { import: 'recommended', authored: 'recommended', derived: NOT_APPLICABLE, later: NOT_APPLICABLE }, until: 'changesOrPersonal', type: 'date', reason: 'The day the version takes effect, which may differ from the day it was written; required where the record changes over time or holds a person\'s data.' },
  effectiveTo: { levels: { import: 'recommended', authored: 'recommended', derived: NOT_APPLICABLE, later: NOT_APPLICABLE }, until: 'changesOrPersonal', type: 'date', reason: 'The day the version stops applying; empty while it is open. Required where the record changes over time or holds a person\'s data.' },
  lifecycle: { levels: { import: 'required', authored: 'required', derived: 'optional', later: NOT_APPLICABLE }, type: 'code', reason: 'The record\'s own state (see LIFECYCLE_STATES), separate from any business status such as a hold being released.' },
  supersedes: { levels: { import: 'required', authored: 'required', derived: NOT_APPLICABLE, later: NOT_APPLICABLE }, type: 'id', reason: 'The previous version\'s internal id, or empty for the first version, so the history can be walked.' },
})

/**
 * What each field of an entity carries. `level` is the adoption default. `until` raises the level where it applies;
 * `when` limits an item to fields of certain types. Only items with a level of `required` make a field non-conforming.
 */
export const FIELD_METADATA = Object.freeze({
  id: { level: 'required', reason: 'The field\'s stable name.' },
  type: { level: 'required', reason: 'One of FIELD_TYPES; decides how a value is checked and converted.' },
  label: { level: 'recommended', reason: 'The name a person sees on a screen or a template.' },
  description: { level: 'required', reason: 'What the value means, in a sentence; without it two people read one column two ways.' },
  classification: { level: 'required', reason: 'One of CLASSIFICATIONS; decides who and what may see the value (G-006).' },
  personalData: { level: 'required', reason: 'Whether the value relates to a person; decides consent, retention and the entity-level flag.' },
  format: { level: 'recommended', when: ['date', 'datetime', 'string'], reason: 'The expected layout (ISO 8601 for a date, a pattern for an identifier).' },
  unit: { level: 'optional', whenRequired: ['money', 'quantity'], reason: 'The unit of a quantity (credits, minutes) or the currency of money; a required item for those two types.' },
  vocabulary: { level: 'recommended', whenRequired: ['code'], reason: 'The registered code set a value must come from; a required item for type code, so a status never depends on spelling.' },
  authority: { level: 'recommended', until: 'changesOrPersonal', reason: 'Who may change the value (the person, the registrar, a source system); required where the entity changes over time or holds a person\'s data.' },
  retention: { level: 'recommended', until: 'changesOrPersonal', reason: 'How long the value is kept and what happens after; required where the entity changes over time or holds a person\'s data.' },
  deprecated: { level: 'optional', reason: 'A field being phased out, with the field that replaces it.' },
})

/** Entity-level declarations; the platform cannot guess these. */
export const ENTITY_DECLARATIONS = Object.freeze({
  owner: { level: 'required', reason: 'The office that corrects the data; every error needs an owner.' },
  source: { level: 'required', reason: 'The system or process that supplies the data.' },
  supply: { level: 'required', reason: 'One of SUPPLY_KINDS; decides which envelope items apply.' },
  businessKeys: { level: 'required', reason: 'The columns that identify a record; see the envelope item of the same name.' },
  holdsPersonalData: { level: 'required', reason: 'Whether any field relates to a person; raises effective dating, authority and retention to required.' },
  changesOverTime: { level: 'required', reason: 'Whether a record\'s values change during its life; raises effective dating to required.' },
  lifecycle: { level: 'recommended', reason: 'The subset of LIFECYCLE_STATES the entity uses.' },
})

/**
 * The record's own state. It is not a business status: a hold that is released is still an `active` record.
 * `reads` says whether a read of the current records includes the state.
 */
export const LIFECYCLE_STATES = Object.freeze({
  draft: { meaning: 'Written but not yet in effect (its effectiveFrom is in the future, or it awaits approval).', reads: false, terminal: false },
  active: { meaning: 'In effect now; the version a read of the current record returns.', reads: true, terminal: false },
  superseded: { meaning: 'Replaced by a newer version; kept so history and as-of reads work. Terminal.', reads: false, terminal: true },
  ended: { meaning: 'Its effective period closed (effectiveTo reached) with no successor. Kept; a reopening is a new version.', reads: false, terminal: false },
  voided: { meaning: 'Entered in error. Kept for the audit trail and excluded from every read; never physically deleted. Terminal.', reads: false, terminal: true },
})

export const LIFECYCLE_TRANSITIONS = Object.freeze({
  draft: ['active', 'voided'],
  active: ['superseded', 'ended', 'voided'],
  ended: ['voided'],
  superseded: [],
  voided: [],
})

export const canTransition = (from, to) => Boolean(LIFECYCLE_TRANSITIONS[from]?.includes(to))

/** What a change does, stated once so no module invents another rule. */
export const VERSIONING_RULE = Object.freeze({
  statement: 'A change creates a new version and keeps the old one; nothing is overwritten and nothing is deleted in place.',
  steps: Object.freeze([
    'The current version is marked superseded and keeps its values.',
    'A new version is written with version + 1, a new internal id, supersedes set to the old internal id and the new effective dates.',
    'A record entered in error is voided, not removed.',
    'A load never overwrites a value whose authority is not the loading source; it records what it skipped.',
  ]),
})

const isText = (value) => typeof value === 'string' && value.trim() !== ''
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** The level an item has for an entity, after kind, `until` and the entity's own flags. */
export const effectiveLevel = (item, { supply = 'import', changesOverTime = false, holdsPersonalData = false } = {}) => {
  const kindLevel = item.levels ? item.levels[supply] : item.level
  if (kindLevel === undefined || kindLevel === NOT_APPLICABLE) return NOT_APPLICABLE
  if (item.until === 'changesOrPersonal' && kindLevel !== 'required' && (changesOverTime || holdsPersonalData)) return 'required'
  return kindLevel
}

/** Envelope items that apply to an entity, with their level. Items that cannot exist are left out. */
export const envelopeFor = (entity = {}) => Object.entries(RECORD_ENVELOPE)
  .map(([name, item]) => ({ name, level: effectiveLevel(item, entity), reason: item.reason }))
  .filter((item) => item.level !== NOT_APPLICABLE)

/** The level of a field metadata item for one field of an entity. */
export const fieldItemLevel = (name, field = {}, entity = {}) => {
  const item = FIELD_METADATA[name]
  if (!item) return NOT_APPLICABLE
  let level = effectiveLevel(item, entity)
  if (item.when && !item.when.includes(field.type) && level !== 'required') level = field.type ? 'optional' : level
  if (item.whenRequired?.includes(field.type)) level = 'required'
  return level
}

export const isFieldItemPresent = (name, field = {}) => {
  const value = field[name]
  if (name === 'personalData') return typeof value === 'boolean'
  if (name === 'deprecated') return value !== undefined
  return isText(value)
}

/**
 * Check one field against the standard. `errors` are missing required items or invalid values; `warnings` are missing
 * recommended items. A field with an invalid value is an error whatever the item's level.
 */
export const validateField = (field, entity = {}) => {
  const errors = []
  const warnings = []
  if (!isObject(field)) return { errors: [{ item: 'field', message: 'A field is described by an object.' }], warnings }
  for (const name of Object.keys(FIELD_METADATA)) {
    const level = fieldItemLevel(name, field, entity)
    if (level === NOT_APPLICABLE) continue
    if (!isFieldItemPresent(name, field)) {
      if (level === 'required') errors.push({ item: name, message: `${name} is required (${FIELD_METADATA[name].reason})` })
      else if (level === 'recommended') warnings.push({ item: name, message: `${name} is recommended (${FIELD_METADATA[name].reason})` })
    }
  }
  if (field.type !== undefined && !FIELD_TYPES.includes(field.type)) errors.push({ item: 'type', message: `type must be one of ${FIELD_TYPES.join(', ')}` })
  if (field.classification !== undefined && !CLASSIFICATIONS.includes(field.classification)) errors.push({ item: 'classification', message: `classification must be one of ${CLASSIFICATIONS.join(', ')}` })
  if (field.classification === 'public' && field.personalData === true) errors.push({ item: 'classification', message: 'A field that relates to a person cannot be classified public.' })
  if (['identity', 'sensitive', 'restricted'].includes(field.classification) && field.personalData === false && field.classification !== 'restricted') {
    errors.push({ item: 'personalData', message: `A ${field.classification} field relates to a person, so personalData must be true.` })
  }
  return { errors, warnings }
}

/**
 * Check an entity descriptor against the standard.
 *
 * descriptor: { id, owner, source, supply, businessKeys, holdsPersonalData, changesOverTime, lifecycle?: { states },
 *   envelope?: string[] (the envelope items the platform provides for it), fields: [...] }
 * @returns {{ ok: boolean, errors: object[], warnings: object[], applicable: object[] }}
 */
export const validateEntityDesign = (descriptor) => {
  const errors = []
  const warnings = []
  if (!isObject(descriptor)) return { ok: false, errors: [{ path: '', item: 'entity', message: 'An entity is described by an object.' }], warnings, applicable: [] }
  const where = descriptor.id || '(unnamed entity)'
  const add = (list, path, item, message) => list.push({ path: `${where}${path ? `.${path}` : ''}`, item, message })
  if (!isText(descriptor.id)) add(errors, '', 'id', 'An entity needs an id.')
  for (const [name, spec] of Object.entries(ENTITY_DECLARATIONS)) {
    const value = descriptor[name]
    const present = name === 'businessKeys' ? Array.isArray(value) && value.length > 0 && value.every(isText)
      : name === 'holdsPersonalData' || name === 'changesOverTime' ? typeof value === 'boolean'
        : name === 'lifecycle' ? isObject(value) && Array.isArray(value.states) && value.states.length > 0
          : isText(value)
    if (!present) add(spec.level === 'required' ? errors : warnings, '', name, `${name} is ${spec.level} (${spec.reason})`)
  }
  if (descriptor.supply !== undefined && !SUPPLY_KINDS.includes(descriptor.supply)) add(errors, '', 'supply', `supply must be one of ${SUPPLY_KINDS.join(', ')}`)
  if (descriptor.lifecycle?.states) {
    const unknown = descriptor.lifecycle.states.filter((state) => !LIFECYCLE_STATES[state])
    if (unknown.length) add(errors, 'lifecycle', 'lifecycle', `Unknown lifecycle state: ${unknown.join(', ')}`)
  }
  const traits = { supply: SUPPLY_KINDS.includes(descriptor.supply) ? descriptor.supply : 'import', changesOverTime: descriptor.changesOverTime === true, holdsPersonalData: descriptor.holdsPersonalData === true }
  const applicable = envelopeFor(traits)
  const provided = new Set(Array.isArray(descriptor.envelope) ? descriptor.envelope : [])
  for (const name of provided) if (!RECORD_ENVELOPE[name]) add(errors, 'envelope', name, `${name} is not an envelope item`)
  for (const item of applicable) {
    if (provided.has(item.name)) continue
    if (item.level === 'required') add(errors, 'envelope', item.name, `${item.name} is required (${item.reason})`)
    else if (item.level === 'recommended') add(warnings, 'envelope', item.name, `${item.name} is recommended (${item.reason})`)
  }
  if (!Array.isArray(descriptor.fields) || descriptor.fields.length === 0) add(errors, 'fields', 'fields', 'An entity has at least one field.')
  else {
    const seen = new Set()
    descriptor.fields.forEach((field, index) => {
      const fieldName = isObject(field) && isText(field.id) ? field.id : `#${index}`
      if (seen.has(fieldName)) add(errors, `fields.${fieldName}`, 'id', 'A field name appears once.')
      seen.add(fieldName)
      const result = validateField(field, traits)
      for (const entry of result.errors) add(errors, `fields.${fieldName}`, entry.item, entry.message)
      for (const entry of result.warnings) add(warnings, `fields.${fieldName}`, entry.item, entry.message)
    })
    if (Array.isArray(descriptor.businessKeys)) {
      const names = new Set(descriptor.fields.filter(isObject).map((field) => field.id))
      for (const key of descriptor.businessKeys) if (!names.has(key)) add(errors, '', 'businessKeys', `The business key ${key} is not a field of the entity.`)
    }
    const flagged = descriptor.fields.some((field) => isObject(field) && field.personalData === true)
    if (flagged && descriptor.holdsPersonalData === false) add(errors, '', 'holdsPersonalData', 'A field relates to a person, so holdsPersonalData must be true.')
  }
  return { ok: errors.length === 0, errors, warnings, applicable }
}

/**
 * The most the standard permits the entity browser to show for a classification: public and identity fields may show
 * their name and description (`public-metadata`), sensitive and restricted fields only as `sensitive-schema`, and an
 * unknown or unrecognised classification stays `unknown`. This is a ceiling, never a grant.
 */
export const pmoClassCeiling = (classification) => (classification === 'public' || classification === 'identity' ? 'public-metadata'
  : classification === 'sensitive' || classification === 'restricted' ? 'sensitive-schema'
    : 'unknown')

/**
 * The PMO public privacy class for a field: the more restrictive of the standard's ceiling and the class the field has
 * today. A field with no declared class today is `unknown`, so adopting the standard can narrow what the entity
 * browser shows and can never widen it; a class is widened only by a reviewed public declaration (pmo-entities.js).
 */
export const pmoPrivacyClassFor = (classification, declared) => {
  const ceiling = pmoClassCeiling(classification)
  const current = PMO_PRIVACY_ORDER.includes(declared) ? declared : 'unknown'
  return PMO_PRIVACY_ORDER.indexOf(current) < PMO_PRIVACY_ORDER.indexOf(ceiling) ? current : ceiling
}

/** Only a field classified public may enter a model context. */
export const modelEligible = (field) => isObject(field) && MODEL_ELIGIBLE_CLASSIFICATIONS.includes(field.classification) && field.personalData === false

const ID_COLUMNS = /(^|_)(student|staff|advisor|instructor|owner|person)_id$|^(first|last)_name$|^email$/
const CHANGE_COLUMNS = /(^|_)status$|^(released|expires|granted|effective)_date$/
const VOCABULARY_COLUMNS = /(^|_)(status|kind|type)$|^(level|role|scope|category|cadence|regulation|delivery_mode|method)$/

/**
 * What the platform can infer about a template entity when its owner has not declared the traits yet. It is an
 * inference for the baseline report only; the retrofit (step 3.9.3) declares both flags on each entity.
 * @param {{ columns: Array<{ id: string }> }} entity
 */
export const inferEntityTraits = (entity = {}) => {
  const ids = (entity.columns || []).map((column) => column.id)
  return {
    holdsPersonalData: ids.some((id) => ID_COLUMNS.test(id)),
    changesOverTime: ids.some((id) => CHANGE_COLUMNS.test(id)),
  }
}

/** A column that looks like a status, kind or type, so a vocabulary is expected for it. */
export const expectsVocabulary = (columnId) => VOCABULARY_COLUMNS.test(columnId)

const TYPE_MAP = Object.freeze({ string: 'string', number: 'number', date: 'date', email: 'email' })

/**
 * Score one template entity (from customer-onboarding templates.js) against the standard.
 *
 * @param {{ id: string, entity: { key: string[], columns: object[], title?: string }, supply?: { kind: string, source: string, owner: string }, provided?: string[] }} input
 *   `provided` lists the envelope items the platform stores for the entity today (none until step 3.9.4).
 */
export const conformanceFor = ({ id, entity, supply, provided = [] }) => {
  const traits = inferEntityTraits(entity)
  const kind = SUPPLY_KINDS.includes(supply?.kind) ? supply.kind : 'import'
  const entityTraits = { supply: kind, ...traits }
  const applicable = envelopeFor(entityTraits)
  const have = new Set(provided)
  const envelopeMissing = applicable.filter((item) => item.level === 'required' && !have.has(item.name)).map((item) => item.name)
  const envelopeRecommended = applicable.filter((item) => item.level === 'recommended' && !have.has(item.name)).map((item) => item.name)
  const declarationsMissing = []
  if (!supply?.owner) declarationsMissing.push('owner')
  if (!supply?.source) declarationsMissing.push('source')
  if (!supply?.kind) declarationsMissing.push('supply')
  declarationsMissing.push('holdsPersonalData', 'changesOverTime') // templates do not declare them; the retrofit does
  const columns = (entity.columns || []).map((column) => {
    const field = { id: column.id, type: column.oneOf ? 'code' : TYPE_MAP[column.type] || column.type, ...(column.oneOf ? { vocabulary: 'inline' } : {}) }
    const result = validateField(field, entityTraits)
    return {
      id: column.id,
      missing: result.errors.map((entry) => entry.item),
      recommended: result.warnings.map((entry) => entry.item),
      expectsVocabulary: expectsVocabulary(column.id),
      hasVocabulary: Boolean(column.oneOf),
      hasConstraint: Boolean(column.oneOf || column.min !== undefined),
      moneyAsDecimal: /(^|_)amount$/.test(column.id) && column.type === 'number',
    }
  })
  return {
    id,
    title: entity.title || id,
    supply: kind,
    owner: supply?.owner || null,
    source: supply?.source || null,
    businessKeys: entity.key,
    traits,
    envelope: { applicable: applicable.length, requiredMissing: envelopeMissing, recommendedMissing: envelopeRecommended },
    declarationsMissing,
    columns,
    conforming: envelopeMissing.length === 0 && declarationsMissing.length === 0 && columns.every((column) => column.missing.length === 0),
  }
}

/** Totals over the entities `conformanceFor` returned, for the report summary. */
export const summarizeConformance = (reports = []) => {
  const columns = reports.flatMap((report) => report.columns)
  const missingByItem = {}
  for (const column of columns) for (const item of column.missing) missingByItem[item] = (missingByItem[item] || 0) + 1
  const envelopeByItem = {}
  for (const report of reports) for (const item of report.envelope.requiredMissing) envelopeByItem[item] = (envelopeByItem[item] || 0) + 1
  return {
    entities: reports.length,
    conformingEntities: reports.filter((report) => report.conforming).length,
    columns: columns.length,
    columnsMissingRequired: columns.filter((column) => column.missing.length > 0).length,
    columnsWithConstraint: columns.filter((column) => column.hasConstraint).length,
    vocabularyExpected: columns.filter((column) => column.expectsVocabulary).length,
    vocabularyExpectedWithVocabulary: columns.filter((column) => column.expectsVocabulary && column.hasVocabulary).length,
    moneyAsDecimal: columns.filter((column) => column.moneyAsDecimal).length,
    entitiesHoldingPersonalData: reports.filter((report) => report.traits.holdsPersonalData).length,
    entitiesChangingOverTime: reports.filter((report) => report.traits.changesOverTime).length,
    envelopeRequiredMissingTotal: reports.reduce((sum, report) => sum + report.envelope.requiredMissing.length, 0),
    missingByFieldItem: missingByItem,
    missingByEnvelopeItem: envelopeByItem,
  }
}

/**
 * The versioning rule as a pure function. Returns the superseded old version and the new version; the input is not
 * changed. `context` gives the new internal id, the time of the change, who or what made it, and optional effective
 * dates and source details.
 */
export const versionChange = (current, changes = {}, context = {}) => {
  if (!isObject(current)) throw new Error('A change needs the current record.')
  if (current.lifecycle !== 'active') throw new Error(`Only an active version can change; this one is ${current.lifecycle}.`)
  if (!isText(context.newId)) throw new Error('A change needs the new internal id.')
  if (!isText(context.at)) throw new Error('A change needs the time it was made.')
  if (context.newId === current.internalId) throw new Error('A new version has its own internal id.')
  const effectiveFrom = context.effectiveFrom || context.at.slice(0, 10)
  if (current.effectiveFrom && effectiveFrom < current.effectiveFrom) throw new Error('A new version cannot take effect before the version it replaces.')
  const protectedKeys = ['internalId', 'version', 'supersedes', 'createdAt', 'updatedAt', 'lifecycle', 'effectiveFrom', 'effectiveTo']
  const stray = Object.keys(changes).filter((key) => protectedKeys.includes(key))
  if (stray.length) throw new Error(`A change cannot set the envelope item ${stray.join(', ')}.`)
  const superseded = { ...current, lifecycle: 'superseded', effectiveTo: effectiveFrom, updatedAt: context.at }
  const next = {
    ...current,
    ...changes,
    internalId: context.newId,
    version: (Number.isInteger(current.version) ? current.version : 0) + 1,
    supersedes: current.internalId,
    createdAt: context.at,
    updatedAt: context.at,
    lifecycle: 'active',
    effectiveFrom,
    effectiveTo: null,
    ...(context.sourceSystem ? { sourceSystem: context.sourceSystem } : {}),
    ...(context.loadId ? { loadId: context.loadId } : {}),
  }
  return { superseded, next }
}

/** Void a record entered in error: it is kept and never returned by a read. */
export const voidRecord = (current, context = {}) => {
  if (!isObject(current)) throw new Error('Voiding needs the record.')
  if (!canTransition(current.lifecycle, 'voided')) throw new Error(`A ${current.lifecycle} version cannot be voided.`)
  if (!isText(context.at)) throw new Error('Voiding needs the time.')
  return { ...current, lifecycle: 'voided', updatedAt: context.at }
}

/** The current record of a list of versions of one record: the active version, or null. */
export const currentVersion = (versions = []) => versions.filter((item) => item.lifecycle === 'active').sort((a, b) => b.version - a.version)[0] || null

/** The version that applied on a date (YYYY-MM-DD): effective on it, not voided. Superseded versions answer as-of reads. */
export const versionAsOf = (versions = [], day) => versions
  .filter((item) => item.lifecycle !== 'voided' && item.lifecycle !== 'draft' && item.effectiveFrom <= day && (!item.effectiveTo || day < item.effectiveTo))
  .sort((a, b) => b.version - a.version)[0] || null
